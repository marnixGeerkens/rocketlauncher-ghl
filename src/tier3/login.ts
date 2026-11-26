/**
 * Tier-3 interactive login + session capture.
 *
 * Flow: open the GHL app headful → user logs in (password/2FA) → we detect the authenticated
 * app shell → save storageState → harvest the Tier-2 token. Headless reuse afterwards.
 */
import type { Browser } from 'playwright';
import { launchBrowser, newContext, GHL_APP_HOSTS } from './browser.js';
import { harvestTokens } from './harvest.js';
import {
  ensureSessionDir,
  hasStorageState,
  storageStatePath,
  writeTokens,
  type HarvestedTokens,
} from './session.js';

export interface LoginResult {
  account: string;
  storageState: string;
  tokenCount: number;
  hasPrimaryToken: boolean;
}

export interface LoginOptions {
  account: string;
  /** Front-end origin (white-label aware). Defaults to app.gohighlevel.com. */
  appUrl?: string;
  /** Max ms to wait for the user to complete login. */
  timeoutMs?: number;
  /** ISO now (injected; scripts must not call Date.now). */
  nowIso: string;
  headless?: boolean;
}

/** Heuristic: are we on an authenticated GHL app URL (past the login screen)? */
export function isAuthenticatedUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (!GHL_APP_HOSTS.some((h) => u.hostname.endsWith(h))) return false;
    // login/oauth screens are not "in the app"
    if (/\/(login|signin|oauth|otp|verify)/i.test(u.pathname)) return false;
    // app shell paths contain a location/agency segment
    return /\/(location|v2|agency|dashboard|settings|contacts)/i.test(u.pathname) || u.pathname === '/';
  } catch {
    return false;
  }
}

export interface RefreshOptions {
  account: string;
  appUrl?: string;
  /** Max ms to wait for the app to mint a fresh token. */
  timeoutMs?: number;
  nowIso: string;
  locationId: string;
}

/**
 * HEADLESS token refresh — no interactive login. The saved storageState holds long-lived refresh
 * cookies (~30d); loading the app with it makes GHL mint a fresh ~1h access token, which we
 * re-harvest. Keeps Tier 2 alive between interactive logins. Throws if there's no saved session.
 */
export async function refreshSession(opts: RefreshOptions): Promise<LoginResult> {
  if (!hasStorageState(opts.account)) {
    throw new Error(`No saved session for "${opts.account}". Run: rlu-ghl auth login --account ${opts.account}`);
  }
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const appUrl =
    opts.appUrl ?? `https://app.gohighlevel.com/v2/location/${opts.locationId}/automation/workflows`;

  let browser: Browser | undefined;
  try {
    browser = await launchBrowser({ headless: true });
    const context = await newContext(browser, opts.account);
    const page = await context.newPage();
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' }).catch(() => undefined);

    // Poll until a non-expired User token is present in the (refreshed) context.
    let harvested: HarvestedTokens | undefined;
    const started = Date.now();
    while (Date.now() - started <= timeoutMs) {
      await page.waitForTimeout(3000);
      const h = await harvestTokens(context, page, opts.nowIso).catch(() => undefined);
      if (h && Object.keys(h.tokens).length) {
        harvested = h;
        // Good enough once we have a User access token cookie.
        if (Object.keys(h.tokens).some((k) => /access-token-v2/i.test(k))) break;
      }
    }
    if (!harvested) throw new Error('Refresh failed: no token harvested. The saved session may have expired — run `rlu-ghl auth login`.');

    const statePath = storageStatePath(opts.account);
    await context.storageState({ path: statePath });
    writeTokens(opts.account, harvested);
    return {
      account: opts.account,
      storageState: statePath,
      tokenCount: Object.keys(harvested.tokens).length,
      hasPrimaryToken: Boolean(harvested.primary),
    };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

export async function interactiveLogin(opts: LoginOptions): Promise<LoginResult> {
  const appUrl = opts.appUrl ?? 'https://app.gohighlevel.com/';
  const timeoutMs = opts.timeoutMs ?? 5 * 60 * 1000;
  ensureSessionDir(opts.account);

  let browser: Browser | undefined;
  try {
    browser = await launchBrowser({ headless: opts.headless ?? false });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' });

    // Domain-agnostic login detection: poll until a real session token appears in the logged-in
    // context AND we're off the login screen. Works on any white-label domain (URL heuristics
    // alone miss white-label redirects).
    let harvested: HarvestedTokens | undefined;
    const started = Date.now();
    while (Date.now() - started <= timeoutMs) {
      const url = page.url();
      const onLogin = /\/(login|signin|oauth|otp|verify|forgot)/i.test(url);
      if (!onLogin) {
        const h = await harvestTokens(context, page, opts.nowIso).catch(() => undefined);
        if (h?.primary) {
          harvested = h;
          break;
        }
      }
      await page.waitForTimeout(2500);
    }

    if (!harvested) {
      throw new Error(
        'Timed out waiting for login (no session token detected). Make sure you completed login ' +
          'in the browser window; re-run `rlu-ghl auth login`.',
      );
    }

    await page.waitForLoadState('networkidle').catch(() => undefined);
    const statePath = storageStatePath(opts.account);
    await context.storageState({ path: statePath });
    writeTokens(opts.account, harvested);

    return {
      account: opts.account,
      storageState: statePath,
      tokenCount: Object.keys(harvested.tokens).length,
      hasPrimaryToken: Boolean(harvested.primary),
    };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
