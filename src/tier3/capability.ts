/**
 * Tier-3 UI-only capabilities (read-only) + the selector-drift canary.
 *
 * GHL's DOM changes often, so every selector we depend on is named in SELECTORS and checked by
 * the canary. If GHL ships a redesign, the canary fails loudly instead of silently breaking a
 * capability.
 */
import type { Browser } from 'playwright';
import { launchBrowser, newContext } from './browser.js';
import { hasStorageState } from './session.js';

/** Stable-ish anchors in the logged-in GHL app shell. Update here when GHL redesigns. */
export const SELECTORS: Record<string, string> = {
  // The left navigation sidebar is present on every authenticated page.
  appSidebar: '#sidebar-v2, nav[aria-label="Sidebar"], .hl_nav-header, #app-sidebar-v2',
  // The location/agency switcher.
  locationSwitcher: '#location-switcher-sidbar-v2, .location-switcher, [id*="location-switcher"]',
};

export interface WhoAmIResult {
  account: string;
  url: string;
  title: string;
  /** Which named selectors resolved (drift signal). */
  selectorsPresent: string[];
  selectorsMissing: string[];
}

/**
 * A minimal UI-only read: open the saved session headless, load the app, report the resolved
 * URL/title and which anchor selectors are present. Proves the session works end-to-end without
 * mutating anything.
 */
export async function whoami(account: string, appUrl = 'https://app.gohighlevel.com/'): Promise<WhoAmIResult> {
  if (!hasStorageState(account)) {
    throw new Error(`No saved session for "${account}". Run: rlu-ghl auth login --account ${account}`);
  }
  let browser: Browser | undefined;
  try {
    browser = await launchBrowser({ headless: true });
    const context = await newContext(browser, account);
    const page = await context.newPage();
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const present: string[] = [];
    const missing: string[] = [];
    for (const [name, selector] of Object.entries(SELECTORS)) {
      const count = await page.locator(selector).count().catch(() => 0);
      (count > 0 ? present : missing).push(name);
    }

    return {
      account,
      url: page.url(),
      title: await page.title().catch(() => ''),
      selectorsPresent: present,
      selectorsMissing: missing,
    };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}
