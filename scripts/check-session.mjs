#!/usr/bin/env node
/**
 * Fast liveness probe: open the funnel builder, confirm we are still logged in
 * (not redirected to login), and harvest a fresh `token-id` from live requests.
 * Usage: node scripts/check-session.mjs <locationId> <funnelId> <pageId>
 */
import { chromium } from 'playwright';
import { join } from 'node:path';
import os from 'node:os';

const SESS = join(os.homedir(), '.rlu-ghl', 'sessions', 'default');
const STATE = join(SESS, 'storageState.json');
const [LOC, FUNNEL, PAGE] = process.argv.slice(2);
const log = (...a) => console.log('[check]', ...a);

(async () => {
  const b = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, channel: 'chrome' }));
  const ctx = await b.newContext({ storageState: STATE, viewport: { width: 1600, height: 1000 } });
  const page = await ctx.newPage();
  let tokenId = null, bearer = null, sawBackend = false;
  page.on('request', (r) => {
    const h = r.headers();
    if (h['token-id'] && !tokenId) tokenId = h['token-id'];
    if (h['authorization'] && !bearer) bearer = h['authorization'];
    if (/backend\.leadconnectorhq/.test(r.url())) sawBackend = true;
  });
  page.setDefaultTimeout(20000);
  await page.goto(`https://app.gohighlevel.com/v2/location/${LOC}/funnels-websites/funnels/${FUNNEL}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(10000);
  const url = page.url();
  const loggedIn = !/login|sign-in|oauth|auth\./i.test(url);
  log('landed url:', url);
  log('looks logged in:', loggedIn);
  log('saw backend call:', sawBackend);
  log('token-id present:', !!tokenId, tokenId ? `(len ${tokenId.length})` : '');
  log('bearer present:', !!bearer);
  // Try a direct page/data fetch from inside the page context (uses live cookies/headers).
  if (loggedIn && PAGE) {
    try {
      const res = await page.evaluate(async ({ loc, pageId, tok }) => {
        const r = await fetch(`https://backend.leadconnectorhq.com/funnels/builder/page/data?pageId=${pageId}`, {
          headers: { 'token-id': tok || '', channel: 'APP', source: 'WEB_USER', version: '2021-07-28' },
        });
        const t = await r.text();
        return { status: r.status, len: t.length, head: t.slice(0, 200) };
      }, { loc: LOC, pageId: PAGE, tok: tokenId });
      log('page/data fetch:', JSON.stringify(res));
    } catch (e) { log('page/data fetch error:', e.message); }
  }
  await page.screenshot({ path: join(SESS, 'explore', 'funnel-builder', 'session-check.png') }).catch(() => {});
  await b.close();
  log('DONE. session_ok=' + (loggedIn && sawBackend));
})().catch((e) => { console.error('FATAL', e.message); process.exitCode = 1; });
