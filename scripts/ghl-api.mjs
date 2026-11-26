#!/usr/bin/env node
/**
 * Reusable in-session GHL backend caller. Opens a logged-in page, harvests the live
 * token-id, and runs backend.leadconnectorhq.com requests from inside the page context
 * (so cookies + auth match the real app). Sub-commands:
 *
 *   node scripts/ghl-api.mjs get <pageId>                      -> dump page/data JSON
 *   node scripts/ghl-api.mjs raw GET <path>                    -> arbitrary backend GET
 *   node scripts/ghl-api.mjs raw POST <path> <jsonFileOrInline>-> arbitrary backend POST
 *
 * Always navigates to the funnel first to establish the builder session/headers.
 */
import { chromium } from 'playwright';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

const SESS = join(os.homedir(), '.rlu-ghl', 'sessions', 'default');
const STATE = join(SESS, 'storageState.json');
const OUT = join(SESS, 'explore', 'funnel-builder', 'api');
mkdirSync(OUT, { recursive: true });

const LOC = process.env.GHL_LOC || process.env.GHL_LOCATION_ID;
if (!LOC) { console.error('Set GHL_LOCATION_ID (or GHL_LOC).'); process.exit(1); }
const FUNNEL = process.env.GHL_FUNNEL || 'dCBpIGTOhX9E6xK9D4Mv';

const [cmd, a1, a2, a3] = process.argv.slice(2);
const log = (...a) => console.log('[api]', ...a);

async function withSession(fn) {
  const b = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, channel: 'chrome' }));
  const ctx = await b.newContext({ storageState: STATE, viewport: { width: 1600, height: 1000 } });
  const page = await ctx.newPage();
  let tokenId = null;
  page.on('request', (r) => { const h = r.headers(); if (h['token-id'] && !tokenId) tokenId = h['token-id']; });
  page.setDefaultTimeout(20000);
  await page.goto(`https://app.gohighlevel.com/v2/location/${LOC}/funnels-websites/funnels/${FUNNEL}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  for (let i = 0; i < 12 && !tokenId; i++) await page.waitForTimeout(1500);
  if (!tokenId) { await b.close(); throw new Error('no token-id harvested — session likely expired'); }
  const result = await fn(page, tokenId);
  await b.close();
  return result;
}

function backendFetch() {
  // returns a function string evaluated in-page
  return async (page, { method, path, body, tokenId }) => page.evaluate(async ({ method, path, body, tokenId }) => {
    const headers = { 'token-id': tokenId, channel: 'APP', source: 'WEB_USER', version: '2021-07-28' };
    if (body != null) headers['content-type'] = 'application/json';
    const r = await fetch(`https://backend.leadconnectorhq.com${path}`, { method, headers, body: body != null ? JSON.stringify(body) : undefined });
    const text = await r.text();
    return { status: r.status, text };
  }, { method, path, body, tokenId });
}

(async () => {
  if (cmd === 'get') {
    const pageId = a1;
    await withSession(async (page, tokenId) => {
      const call = backendFetch();
      const res = await call(page, { method: 'GET', path: `/funnels/builder/page/data?pageId=${pageId}`, body: null, tokenId });
      log('status', res.status, 'len', res.text.length);
      const file = join(OUT, `page-${pageId}.json`);
      writeFileSync(file, res.text);
      log('wrote', file);
    });
  } else if (cmd === 'raw') {
    const method = a1; const path = a2;
    let body = null;
    if (a3) body = existsSync(a3) ? JSON.parse(readFileSync(a3, 'utf8')) : JSON.parse(a3);
    await withSession(async (page, tokenId) => {
      const call = backendFetch();
      const res = await call(page, { method, path, body, tokenId });
      log('status', res.status, 'len', res.text.length);
      console.log(res.text.slice(0, 4000));
      writeFileSync(join(OUT, 'last-raw.json'), res.text);
    });
  } else {
    console.error('usage: get <pageId> | raw <METHOD> <path> [json]');
    process.exitCode = 1;
  }
})().catch((e) => { console.error('FATAL', e.message); process.exitCode = 1; });
