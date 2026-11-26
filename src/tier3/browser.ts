/**
 * Playwright browser helpers for Tier 3.
 *
 * - Headful for the first interactive login; headless afterwards (and on servers/Hetzner).
 * - Persists the logged-in session as a storageState JSON (one per account).
 * - Falls back to the user's installed Chrome channel if the bundled Chromium is unavailable.
 */
import type { Browser, BrowserContext } from 'playwright';
import { existsSync } from 'node:fs';
import { storageStatePath } from './session.js';

export const GHL_APP_HOSTS = [
  'app.gohighlevel.com',
  'app.leadconnectorhq.com',
];

export interface LaunchOptions {
  headless?: boolean;
  /** Use the user's installed Chrome instead of bundled Chromium. */
  channel?: 'chrome' | 'msedge';
}

export async function launchBrowser(opts: LaunchOptions = {}): Promise<Browser> {
  // Lazy import so the rest of the CLI never pays Playwright's load cost.
  const { chromium } = await import('playwright');
  const headless = opts.headless ?? false;
  try {
    return await chromium.launch({ headless, channel: opts.channel });
  } catch (err) {
    // Bundled browser missing: try the user's system Chrome, then re-throw with guidance.
    if (!opts.channel) {
      try {
        return await chromium.launch({ headless, channel: 'chrome' });
      } catch {
        /* fall through */
      }
    }
    throw new Error(
      `Could not launch a browser for Tier 3. Install one with "npx playwright install chromium". ` +
        `Original error: ${(err as Error).message}`,
    );
  }
}

/** A context seeded with a saved session if one exists, else a fresh one. */
export async function newContext(
  browser: Browser,
  account: string,
): Promise<BrowserContext> {
  const statePath = storageStatePath(account);
  if (existsSync(statePath)) {
    return browser.newContext({ storageState: statePath });
  }
  return browser.newContext();
}
