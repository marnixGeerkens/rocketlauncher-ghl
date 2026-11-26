#!/usr/bin/env node
/**
 * WhatsApp Web AI-call CLI — drive web.whatsapp.com with Playwright, hijack the call audio, and
 * bridge a GoHighLevel Voice AI agent into a WhatsApp voice call (same technique as the softphone).
 *
 * WhatsApp Web stores its session in IndexedDB, so we use a PERSISTENT browser profile (userDataDir)
 * — scan the QR once and it stays logged in.
 *
 * Commands:
 *   node scripts/whatsapp.mjs login                 # open WhatsApp Web, scan the QR once
 *   node scripts/whatsapp.mjs status                # is the profile logged in?
 *   node scripts/whatsapp.mjs explore [phone]       # map the chat + call UI (no call placed)
 *   node scripts/whatsapp.mjs call <phone> [--agent <configId>] [--seconds N] [--yes]
 *
 * Reuses scripts/lib/inject.js (mic hijack + callee capture) and the GHL Voice AI LiveKit bridge.
 */
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOME = join(os.homedir(), '.rlu-ghl');
const PROFILE = join(HOME, 'sessions', 'whatsapp', 'profile');
mkdirSync(PROFILE, { recursive: true });
const SHOTS = join(HOME, 'sessions', 'whatsapp', 'shots'); mkdirSync(SHOTS, { recursive: true });
const INJECT = readFileSync(join(__dirname, 'lib', 'inject.js'), 'utf8');

function env() {
  const e = { ...process.env }; const p = join(HOME, '.env');
  if (existsSync(p)) for (const l of readFileSync(p, 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !e[m[1]]) e[m[1]] = m[2]; }
  return e;
}
const ENV = env();
const LOC = ENV.GHL_LOCATION_ID;

const A = process.argv.slice(2);
const CMD = A[0] || 'status';
const arg = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? (A[i + 1] && !A[i + 1].startsWith('--') ? A[i + 1] : true) : d; };
const log = (...a) => console.log('[wa]', ...a);

// GHL Voice AI bridge constants (same as the softphone bridge).
const GHL = {
  sdk: 'https://cdn.jsdelivr.net/npm/livekit-client@1.15.4/dist/livekit-client.umd.min.js',
  host: 'wss://retell-ai-4ihahnq7.livekit.cloud',
  services: 'https://services.leadconnectorhq.com',
  widget: '69e390300518610c4bff3ceb',
};

async function openContext() {
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    headless: false,
    channel: 'chrome',
    viewport: { width: 1400, height: 950 },
    args: ['--use-fake-ui-for-media-stream'], // auto-accept mic permission (real device)
  }).catch(async () => chromium.launchPersistentContext(PROFILE, { headless: false, viewport: { width: 1400, height: 950 }, args: ['--use-fake-ui-for-media-stream'] }));
  try { await ctx.grantPermissions(['microphone'], { origin: 'https://web.whatsapp.com' }); } catch {}
  await ctx.addInitScript(INJECT);
  return ctx;
}

// Is the page logged into WhatsApp Web (chat list visible) vs showing the QR?
async function loginState(page) {
  return page.evaluate(() => {
    const hasChats = !!document.querySelector('#pane-side, [aria-label="Chat list"], div[role="grid"]');
    const hasSearch = !!document.querySelector('[aria-label="Search input textbox"], div[contenteditable="true"][data-tab="3"]');
    const qr = document.querySelector('canvas[aria-label*="scan" i], div[data-ref] canvas, canvas');
    return { loggedIn: hasChats || hasSearch, qr: !!qr && !(hasChats || hasSearch) };
  }).catch(() => ({ loggedIn: false, qr: false }));
}

let shotN = 0;
const shot = async (page, nm) => { await page.screenshot({ path: join(SHOTS, `${String(++shotN).padStart(2, '0')}-${nm}.png`) }).catch(() => {}); log('shot', nm); };

async function cmdLogin() {
  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  log('opening web.whatsapp.com …');
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  let st = await loginState(page);
  await shot(page, st.loggedIn ? 'already-logged-in' : 'qr');
  if (st.loggedIn) { log('✅ already logged in.'); await ctx.close(); return; }
  log('🔗 NOT logged in — a QR code is on screen. Open WhatsApp on your phone → Settings → Linked Devices → Link a device, and scan it. Waiting up to 15 min…');
  for (let i = 0; i < 360; i++) { await page.waitForTimeout(2500); st = await loginState(page); if (st.loggedIn) { log('linked! finishing load…'); await page.waitForTimeout(4000); break; } }
  await shot(page, st.loggedIn ? 'logged-in' : 'still-qr');
  log(st.loggedIn ? '✅ logged in — session saved to the persistent profile.' : '⚠️ still not logged in (timed out). Re-run `login`.');
  await page.waitForTimeout(1500);
  await ctx.close();
}

async function cmdStatus() {
  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  const st = await loginState(page);
  await shot(page, 'status');
  log(st.loggedIn ? '✅ logged in' : (st.qr ? '🔗 not logged in (QR shown) — run `login`' : '❓ unknown state'));
  await ctx.close();
}

// Open the chat for a phone number (digits, no +).
async function openChat(page, phone) {
  const digits = String(phone).replace(/[^\d]/g, '');
  await page.goto(`https://web.whatsapp.com/send?phone=${digits}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  // Wait for the conversation header (or an "invalid number" dialog).
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(2500);
    const ok = await page.evaluate(() => !!document.querySelector('header [title], header [role="button"]')).catch(() => false);
    if (ok) return true;
  }
  return false;
}

// Dismiss a blocking "What's new"/promo modal if present.
async function dismissModals(page) {
  await page.evaluate(() => {
    document.querySelectorAll('[aria-label="Close"], [data-icon="x"], [data-icon="x-viewer"], div[role="dialog"] button').forEach((el) => {
      const t = (el.getAttribute('aria-label') || el.textContent || '').toLowerCase();
      if (/close|ok|got it|continue/.test(t) || el.getAttribute('data-icon') === 'x') { try { el.click(); } catch {} }
    });
  }).catch(() => {});
  await page.waitForTimeout(800);
}

// Find the voice/video-call buttons (WhatsApp's chat-header call icons). Searches the whole doc
// for data-icon ~ call, in the top bar region, plus aria-labels in several languages.
async function findCallButtons(page) {
  return page.evaluate(() => {
    const out = [];
    const seen = new Set();
    document.querySelectorAll('[data-icon], button[aria-label], [role="button"][aria-label], [title]').forEach((el) => {
      const al = el.getAttribute('aria-label') || ''; const ti = el.getAttribute('title') || '';
      const di = el.getAttribute('data-icon') || el.querySelector('[data-icon]')?.getAttribute('data-icon') || '';
      const isCall = /voice call|audio call|video call|^call$|bel|spraakoproep|videogesprek/i.test(al + ' ' + ti) || /(^|-)(audio|voice|video)-call$|^call$/i.test(di);
      if (!isCall) return;
      const btn = el.closest('button,[role="button"]') || el;
      const r = btn.getBoundingClientRect();
      if (r.width < 4 || r.y > 200) return; // call icons live in the chat-header top bar
      const key = Math.round(r.x) + ',' + Math.round(r.y);
      if (seen.has(key)) return; seen.add(key);
      const kind = /video/i.test(al + ti + di) ? 'video' : 'voice';
      out.push({ kind, aria: al, title: ti, dataIcon: di, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });
    });
    return out;
  }).catch(() => []);
}

async function cmdExplore() {
  const phone = A[1];
  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('console', (m) => { const t = m.text(); if (t.includes('[RLU]')) log('PAGE>', t); });
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  const st = await loginState(page);
  if (!st.loggedIn) { log('not logged in — run `login` first.'); await shot(page, 'not-logged-in'); await ctx.close(); return; }
  log('✅ logged in.');
  if (phone) {
    log('opening chat for', phone);
    const ok = await openChat(page, phone);
    await shot(page, 'chat');
    log('chat opened:', ok);
    const btns = await findCallButtons(page);
    log('call buttons found:', JSON.stringify(btns));
  } else {
    await shot(page, 'main');
    // Open the first existing chat and inspect its header for a voice-call button.
    const opened = await page.evaluate(() => {
      const row = document.querySelector('#pane-side [role="listitem"], #pane-side [role="row"], #pane-side a, div[role="grid"] [role="listitem"]');
      if (row) { (row.querySelector('[role="button"], span[title]') || row).click(); return true; }
      return false;
    }).catch(() => false);
    await page.waitForTimeout(3500);
    await shot(page, 'first-chat');
    const btns = await findCallButtons(page);
    // Also dump ALL header buttons so we can see what's there even if our filter missed it.
    const allHeader = await page.evaluate(() => Array.from(document.querySelectorAll('header button, header [role="button"], header [data-icon]')).map((el) => ({ aria: el.getAttribute('aria-label'), title: el.getAttribute('title'), di: el.getAttribute('data-icon') || el.querySelector('[data-icon]')?.getAttribute('data-icon') })).slice(0, 20)).catch(() => []);
    log('opened first chat:', opened);
    log('call buttons (filtered):', JSON.stringify(btns));
    log('ALL header buttons:', JSON.stringify(allHeader));
  }
  await page.waitForTimeout(2000);
  await ctx.close();
}

// Search the chat list for a contact name and open the matching chat.
// allowSelf=true also matches your own "(You)" self-chat (normally skipped).
async function searchAndOpenChat(page, name, allowSelf = false) {
  await dismissModals(page);
  // Click the real search box (top-left) with the mouse, then type — JS focus won't accept keys.
  const box = await page.evaluate(() => { const el = document.querySelector('[aria-label="Search input textbox"], div[contenteditable="true"][data-tab="3"]') || Array.from(document.querySelectorAll('div[contenteditable="true"]')).find((e) => { const r = e.getBoundingClientRect(); return r.y < 130 && r.x < 500; }); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; }).catch(() => null);
  await page.mouse.click(box ? box.x : 260, box ? box.y : 86);
  await page.waitForTimeout(500);
  await page.keyboard.press('Control+A').catch(() => {});
  await page.keyboard.press('Delete').catch(() => {});
  await page.keyboard.type(name, { delay: 60 });
  await page.waitForTimeout(2500);
  // Pick the best result. WhatsApp TRUNCATES chat titles (e.g. "Ben Vandersanden" → "Ben Vandersand"),
  // and unnamed GROUPS show their member list as the title (e.g. "Alex, Arno, Ben, …") which can contain
  // the person's first name. So we PREFIX-MATCH (query starts-with title, or title starts-with query):
  // that uniquely selects the 1:1 contact and rejects member-list group titles. Poll until results load.
  let target = null;
  for (let attempt = 0; attempt < 8 && !target; attempt++) {
    target = await page.evaluate(({ q, allowSelf }) => {
      const ql = q.toLowerCase().trim(); const words = ql.split(/\s+/).filter(Boolean);
      const rows = Array.from(document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"], [aria-label="Search results."] [role="listitem"]'));
      const info = rows.map((r) => ({ title: (r.querySelector('span[title]')?.getAttribute('title') || '').trim(), text: (r.textContent || '').trim(), rect: r.getBoundingClientRect() }))
        .filter((x) => x.rect.width > 0 && x.title);
      const usable = (x) => (allowSelf || !/\(you\)/i.test(x.text)) && !/is also in this group|groups in common/i.test(x.text);
      const tl = (x) => x.title.toLowerCase();
      // 1) prefix either direction (tolerates truncation) — the strong 1:1 signal
      const byPrefix = info.find((x) => usable(x) && tl(x).length >= 3 && (ql.startsWith(tl(x)) || tl(x).startsWith(ql)));
      // 2) title contains ALL query words
      const byAll = info.find((x) => usable(x) && words.every((w) => tl(x).includes(w)));
      const pick = byPrefix || byAll;
      if (!pick) return null;
      const rect = pick.rect;
      return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2), text: pick.title.slice(0, 50) };
    }, { q: name, allowSelf }).catch(() => null);
    if (!target) await page.waitForTimeout(800);
  }
  // Fallback: original loose match (any query word in whole-row text) if no title match at all.
  if (!target) {
    target = await page.evaluate(({ q, allowSelf }) => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const rows = Array.from(document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"]'));
      for (const r of rows) { const t = (r.textContent || '').toLowerCase(); if ((!allowSelf && /\(you\)/.test(t)) || /is also in this group|groups in common/.test(t)) continue; if (words.some((w) => t.includes(w))) { const rect = r.getBoundingClientRect(); if (rect.width > 0) return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2), text: (r.textContent || '').trim().slice(0, 50) }; } }
      return null;
    }, { q: name, allowSelf }).catch(() => null);
  }
  if (!target) return null;
  await page.mouse.click(target.x, target.y); // real click opens the conversation in the right pane
  await page.waitForTimeout(3000);
  return target.text;
}

async function cmdSend() {
  const name = arg('to');
  const text = arg('text');
  if (!name || !text || text === true) { log('usage: send --to "<contact name>" --text "<message>"'); return; }
  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  if (!(await loginState(page)).loggedIn) { log('not logged in — run `login` first.'); await ctx.close(); return; }
  log('searching for contact:', JSON.stringify(name));
  const opened = await searchAndOpenChat(page, name);
  if (!opened) { log('contact not found in chat list. Try the exact name.'); await shot(page, 'send-nochat'); await ctx.close(); return; }
  log('opened chat:', JSON.stringify(opened));
  await shot(page, 'send-chat');
  // Locate the compose box and click it (mouse) before typing — JS focus won't take keystrokes.
  const compose = await page.evaluate(() => { const el = document.querySelector('footer div[contenteditable="true"], div[contenteditable="true"][data-tab="10"], [aria-label="Type a message"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; }).catch(() => null);
  if (!compose) { log('compose box not found (chat may not have opened)'); await shot(page, 'send-nocompose'); await ctx.close(); return; }
  await page.mouse.click(compose.x, compose.y);
  await page.waitForTimeout(400);
  await page.keyboard.type(text, { delay: 18 });
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);
  // Verify the outgoing message bubble shows our text.
  const sent = await page.evaluate((t) => { const snippet = t.slice(0, 24); return Array.from(document.querySelectorAll('[data-pre-plain-text], .message-out, div.copyable-text, span.selectable-text')).some((e) => (e.textContent || '').includes(snippet)); }, text).catch(() => false);
  await shot(page, 'send-after');
  // While we're here, check whether this chat has voice/video call buttons (for the later AI call).
  const callBtns = await findCallButtons(page);
  log(sent ? '✅ message sent to ' + opened : '⚠️ sent Enter, but could not verify the bubble — check send-after.png');
  log('call buttons in this chat:', JSON.stringify(callBtns));
  await page.waitForTimeout(1200);
  await ctx.close();
}

async function cmdCall() {
  const toName = arg('to'); // call by contact name
  const phone = (A[1] && !A[1].startsWith('--')) ? A[1] : null; // or by number
  if (!toName && !phone) { log('usage: call <phone> | call --to "<name>"  [--agent <id>] [--yes]'); return; }
  if (!LOC) { log('GHL_LOCATION_ID unset'); return; }
  const AGENT = arg('agent', '6a09d0695ea63da47e642867'); // Jessica
  const SECONDS = parseInt(arg('seconds', '180'), 10);
  const YES = A.includes('--yes');

  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('console', (m) => { const t = m.text(); if (t.includes('[RLU]')) log('PAGE>', t.replace('[RLU]', '').trim()); });
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  if (!(await loginState(page)).loggedIn) { log('not logged in — run `login` first.'); await ctx.close(); return; }

  let opened;
  if (toName) { log('searching contact:', JSON.stringify(toName)); opened = await searchAndOpenChat(page, toName); }
  else { log('opening chat for', phone); opened = (await openChat(page, phone)) ? phone : null; }
  if (!opened) { log('could not open the chat.'); await shot(page, 'chat-fail'); await ctx.close(); return; }
  await dismissModals(page);
  await shot(page, 'chat');

  // Dump all top-bar call buttons and prefer the VOICE one.
  const headerBtns = await page.evaluate(() => Array.from(document.querySelectorAll('[role="button"],button,[data-icon]')).map((el) => { const b = el.closest('button,[role="button"]') || el; const r = b.getBoundingClientRect(); return { aria: b.getAttribute('aria-label') || '', di: b.getAttribute('data-icon') || b.querySelector('[data-icon]')?.getAttribute('data-icon') || '', x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width) }; }).filter((b) => b.y < 130 && b.w > 0 && (/call|bel|gesprek|spraak/i.test(b.aria) || /call/i.test(b.di))).filter((b, i, a) => a.findIndex((z) => z.x === b.x && z.y === b.y) === i)).catch(() => []);
  log('header call buttons:', JSON.stringify(headerBtns));
  if (!headerBtns.length) { log('no call button found — calling may not be enabled here. See chat.png'); await ctx.close(); return; }
  const voice = headerBtns.find((b) => /voice|audio|spraak/i.test(b.aria) || /audio-call|voice/i.test(b.di))
    || headerBtns.find((b) => !/video/i.test(b.aria) && !/video/i.test(b.di))
    || headerBtns[0];
  if (!YES) { log('REFUSING to place the call without --yes. Call button @ ' + voice.x + ',' + voice.y + ' (' + (voice.aria || voice.di) + '). Re-run with --yes.'); await ctx.close(); return; }
  log('pressing call button @', voice.x, voice.y, '(' + (voice.aria || voice.di) + ') — video call; inject supplies a branded tile + Jessica audio');
  await page.mouse.click(voice.x, voice.y);

  // The call's getUserMedia may fire in ANOTHER page (popup) or an iframe. Scan every page × every
  // frame for our hijack (gumCalls>0) and bridge wherever it actually fired.
  log('waiting for WhatsApp call to connect — scanning all pages/frames for the mic hijack…');
  let target = null; // a Playwright Frame
  for (let i = 0; i < 70; i++) {
    for (const pg of ctx.pages()) {
      for (const fr of pg.frames()) {
        const g = await fr.evaluate(() => (window.__rlu && window.__rlu.gumCalls) || 0).catch(() => 0);
        if (g > 0) { target = fr; break; }
      }
      if (target) break;
    }
    if (target) break;
    if (i % 8 === 0) { const pgs = ctx.pages(); log('  …pages=' + pgs.length + ' | ' + pgs.map((p) => { try { return p.url().replace(/^https?:\/\//, '').slice(0, 28); } catch { return '?'; } }).join(' , ')); }
    await page.waitForTimeout(500);
  }
  if (!target) { log('❌ getUserMedia never fired on any page/frame — the call did not start or Ben did not answer. See after-call.png'); await shot(page, 'after-call').catch(() => {}); await ctx.close(); return; }
  log('✅ mic hijack engaged in frame: ' + (target.url() || 'main').slice(0, 60));
  target.on?.('console', () => {});
  await target.evaluate(() => {}).catch(() => {});

  // Bridge to the GHL Voice AI agent in the frame that owns the call.
  const res = await target.evaluate(async (o) => {
    const R = window.__rlu; const L = (m) => console.log('[RLU] bridge: ' + m);
    if (!R || !R.ctx || !R.dest) return { ok: false, err: 'inject/audio context missing' };
    const ctx = R.ctx; try { await ctx.resume(); } catch {}
    for (let i = 0; i < 60 && !R.calleeTrack; i++) await new Promise((r) => setTimeout(r, 250));
    if (!R.calleeTrack) return { ok: false, err: 'no recipient track — did they answer?' };
    const calleeTrack = R.calleeTrack;
    if (!window.LivekitClient) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = o.sdk; s.onload = res; s.onerror = () => rej(new Error('sdk')); document.head.appendChild(s); });
    const LK = window.LivekitClient;
    const B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const cid = () => { const a = crypto.getRandomValues(new Uint8Array(20)); let s = ''; for (let i = 0; i < 20; i++) s += B62[a[i] % 62]; return s; };
    const oid = () => { const ts = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0'); const r = crypto.getRandomValues(new Uint8Array(8)); let h = ''; for (let i = 0; i < 8; i++) h += r[i].toString(16).padStart(2, '0'); return ts + h; };
    const sid = crypto.randomUUID();
    const payload = { contactId: cid(), callId: oid(), widgetId: o.widget, locationId: o.loc, sessionId: sid, sessionFingerprint: crypto.randomUUID(), eventData: { source: 'direct', referrer: '', keyword: '', adSource: '', url_params: {}, page: { url: location.href, title: document.title }, timestamp: Date.now(), campaign: '', contactSessionIds: { ids: [sid] }, type: 'page-visit', pageVisitType: 'text-widget', domain: location.hostname, version: 'v3', parentId: '', parentName: '', fingerprint: null, documentURL: location.href } };
    let r; try { r = await fetch(o.services + '/chat-widget/public/start-voice-ai-call/' + o.config, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: '*/*' }, body: JSON.stringify(payload) }); } catch (e) { return { ok: false, err: 'start fetch ' + e.message }; }
    if (!r.ok) { const t = await r.text().catch(() => ''); return { ok: false, err: 'start-call ' + r.status + ' ' + t.slice(0, 160) }; }
    const tok = (await r.json()).accessToken; if (!tok) return { ok: false, err: 'no token' };
    L('LiveKit token ok; connecting room');
    const room = new LK.Room({ adaptiveStream: false, dynacast: false }); window.__rluRoom = room;
    room.on(LK.RoomEvent.TrackSubscribed, (track) => {
      if (track.kind !== LK.Track.Kind.Audio) return;
      // Un-muted so the operator can MONITOR Jessica on the PC speakers (no feedback: the WhatsApp mic
      // is our synthetic stream, not the real microphone). Ben is heard via WhatsApp's own playback.
      const el = track.attach(); el.muted = false; el.volume = 1.0; document.body.appendChild(el);
      try { ctx.createMediaStreamSource(new MediaStream([track.mediaStreamTrack])).connect(R.dest); L('agent voice -> WhatsApp mic wired (+ local monitor)'); } catch (e) { L('route agent fail ' + e.message); }
    });
    await room.connect(o.host, tok);
    try { const cel = document.createElement('audio'); cel.muted = true; cel.srcObject = new MediaStream([calleeTrack]); document.body.appendChild(cel); cel.play().catch(() => {}); } catch {}
    await room.localParticipant.publishTrack(calleeTrack, { source: LK.Track.Source.Microphone, name: 'callee' });
    L('recipient audio published — BRIDGE LIVE');
    return { ok: true };
  }, { ...GHL, config: AGENT, loc: LOC }).catch((e) => ({ ok: false, err: String(e) }));

  log('bridge result: ' + JSON.stringify(res));
  if (res.ok) {
    log('🌉 WHATSAPP BRIDGE LIVE for ' + SECONDS + 's — the GHL agent and the recipient are talking.');
    const t0 = Date.now();
    while (Date.now() - t0 < SECONDS * 1000) { await page.waitForTimeout(2500); }
    await target.evaluate(() => { try { window.__rluRoom && window.__rluRoom.disconnect(); } catch {} }).catch(() => {});
  }
  await shot(page, 'after-call').catch(() => {});
  await ctx.close();
  log('DONE');
}

const EXPORTS = join(HOME, 'sessions', 'whatsapp', 'exports');

// Scroll a scrollable container to load lazy content.
async function scrollPane(page, selector, frac = 0.85) {
  await page.evaluate(({ selector, frac }) => { const el = document.querySelector(selector); if (el) el.scrollTop += el.clientHeight * frac; }, { selector, frac });
  await page.waitForTimeout(450);
}

// `chats` — list all conversations (name + last message + time + unread).
async function cmdChats() {
  const limit = parseInt(arg('limit', '500'), 10);
  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  if (!(await loginState(page)).loggedIn) { log('not logged in — run `login`.'); await ctx.close(); return; }
  await dismissModals(page);
  const seen = new Map();
  for (let i = 0; i < 60 && seen.size < limit; i++) {
    const rows = await page.evaluate(() => [...document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"]')].map((r) => {
      const name = r.querySelector('span[title]')?.getAttribute('title') || null;
      const subs = [...r.querySelectorAll('span[dir="auto"]')].map((s) => (s.textContent || '').trim()).filter(Boolean);
      const time = (r.querySelector('div[class*="_ak8i"], div[role="gridcell"] + div, ._ak8i')?.textContent || '').trim();
      const unread = r.querySelector('[aria-label*="unread" i]')?.getAttribute('aria-label') || '';
      return { name, last: subs.filter((s) => s !== name).slice(-1)[0] || '', time, unread };
    })).catch(() => []);
    rows.forEach((r) => { if (r.name && !seen.has(r.name)) seen.set(r.name, r); });
    const before = seen.size; await scrollPane(page, '#pane-side');
    if (i > 3 && seen.size === before && rows.length) { /* keep going a bit */ }
  }
  const list = [...seen.values()].slice(0, limit);
  mkdirSync(EXPORTS, { recursive: true }); writeFileSync(join(EXPORTS, 'chats.json'), JSON.stringify(list, null, 2));
  log(`📋 ${list.length} chats (saved exports/chats.json):`);
  list.slice(0, 60).forEach((c) => console.log('  • ' + c.name + (c.unread ? '  [' + c.unread + ']' : '') + (c.last ? '  — ' + c.last.slice(0, 50) : '')));
  if (list.length > 60) log('  …and ' + (list.length - 60) + ' more (full list in exports/chats.json)');
  await ctx.close();
}

// `contacts` — open New chat and scrape the full contact list (names + numbers).
async function cmdContacts() {
  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  if (!(await loginState(page)).loggedIn) { log('not logged in — run `login`.'); await ctx.close(); return; }
  await dismissModals(page);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button,[role="button"],[data-icon]')].find((el) => /new chat/i.test(el.getAttribute('aria-label') || '') || el.getAttribute('data-icon') === 'new-chat-outline' || el.querySelector?.('[data-icon="new-chat-outline"]')); (b?.closest('button,[role="button"]') || b)?.click(); }).catch(() => {});
  await page.waitForTimeout(2500);
  // The contact list scrolls inside a dialog pane.
  const seen = new Map();
  const paneSel = 'div[role="dialog"] [style*="overflow"], div[role="application"] [tabindex] , #pane-side';
  for (let i = 0; i < 80; i++) {
    const rows = await page.evaluate(() => [...document.querySelectorAll('[role="listitem"], [role="row"], [role="button"]')].map((r) => { const nm = r.querySelector('span[title]')?.getAttribute('title'); const sub = [...r.querySelectorAll('span[dir="auto"]')].map((s) => (s.textContent || '').trim()).filter(Boolean); return nm ? { name: nm, info: sub.filter((s) => s !== nm)[0] || '' } : null; }).filter(Boolean)).catch(() => []);
    rows.forEach((r) => { if (!seen.has(r.name)) seen.set(r.name, r); });
    const before = seen.size;
    await page.evaluate(() => { const cands = [...document.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 50 && d.clientHeight > 200); const pane = cands.sort((a, b) => b.clientHeight - a.clientHeight)[0]; if (pane) pane.scrollTop += pane.clientHeight * 0.85; });
    await page.waitForTimeout(400);
    if (i > 5 && seen.size === before) break;
  }
  const list = [...seen.values()];
  mkdirSync(EXPORTS, { recursive: true }); writeFileSync(join(EXPORTS, 'contacts.json'), JSON.stringify(list, null, 2));
  log(`👥 ${list.length} contacts (saved exports/contacts.json):`);
  list.slice(0, 80).forEach((c) => console.log('  • ' + c.name + (c.info ? '  (' + c.info + ')' : '')));
  if (list.length > 80) log('  …and ' + (list.length - 80) + ' more (full list in exports/contacts.json)');
  await ctx.close();
}

// `read` — open a chat and read its messages (sender, time, direction, text).
async function cmdRead() {
  const name = arg('to') || A.slice(1).filter((a) => !a.startsWith('--')).join(' ');
  const limit = parseInt(arg('limit', '60'), 10);
  if (!name) { log('usage: read --to "<name>" [--limit N]'); return; }
  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  if (!(await loginState(page)).loggedIn) { log('not logged in — run `login`.'); await ctx.close(); return; }
  const opened = await searchAndOpenChat(page, name);
  if (!opened) { log('chat not found.'); await ctx.close(); return; }
  // Scroll the message pane UP to load history until we have enough.
  const msgPaneSel = 'div[role="application"]';
  let msgs = [];
  for (let i = 0; i < Math.ceil(limit / 12) + 4; i++) {
    msgs = await page.evaluate(() => {
      const out = [];
      const main = document.querySelector('#main');
      const mr = main ? main.getBoundingClientRect() : null;
      const center = mr ? mr.x + mr.width / 2 : 700;
      document.querySelectorAll('[data-pre-plain-text]').forEach((el) => {
        const pre = el.getAttribute('data-pre-plain-text') || '';
        const m = pre.match(/^\[(.*?),\s*(.*?)\]\s*(.*?):\s*$/);
        const text = (el.querySelector('span.selectable-text') || el.querySelector('.selectable-text'))?.textContent || '';
        const media = el.closest('div')?.querySelector('img[src^="blob"], [data-icon="audio-play"], video') ? '[media]' : '';
        // Direction: class hint if present, else bubble horizontal alignment (outgoing = right side).
        let dir;
        if (el.closest('.message-out, [class*="message-out"]')) dir = 'out';
        else if (el.closest('.message-in, [class*="message-in"]')) dir = 'in';
        else { const r = el.getBoundingClientRect(); dir = (r.x + r.width / 2 > center) ? 'out' : 'in'; }
        out.push({ time: m ? m[1] : '', date: m ? m[2] : '', sender: m ? m[3] : '', text: text || media, dir });
      });
      return out;
    }).catch(() => []);
    if (msgs.length >= limit) break;
    await page.evaluate((sel) => { const el = document.querySelector(sel) || document.querySelector('#main'); if (el) el.scrollTop = 0; }, msgPaneSel);
    await page.waitForTimeout(700);
  }
  // Determine owner name (outgoing) from the contact's display title.
  const contactName = await page.evaluate(() => document.querySelector('header span[title]')?.getAttribute('title') || '').catch(() => '');
  const rows = msgs.slice(-limit);
  mkdirSync(EXPORTS, { recursive: true }); writeFileSync(join(EXPORTS, 'read-' + name.replace(/\W+/g, '_') + '.json'), JSON.stringify(rows, null, 2));
  log(`💬 last ${rows.length} messages with ${contactName || name}:`);
  rows.forEach((m) => console.log(`  [${m.time}] ${m.dir === 'out' ? '→ me' : '← ' + (m.sender || 'them')}: ${(m.text || '').slice(0, 90)}`));
  await ctx.close();
}

// `media` — send an image/video/document to a chat (with optional caption).
async function cmdMedia() {
  const name = arg('to');
  const file = arg('file');
  const caption = arg('caption');
  if (!name || !file || file === true) { log('usage: media --to "<name>" --file "<path>" [--caption "..."]'); return; }
  if (!existsSync(file)) { log('file not found: ' + file); return; }
  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  if (!(await loginState(page)).loggedIn) { log('not logged in — run `login`.'); await ctx.close(); return; }
  const opened = await searchAndOpenChat(page, name);
  if (!opened) { log('chat not found.'); await ctx.close(); return; }
  log('attaching ' + file + ' …');
  // Click the Attach (+) button to reveal the file inputs, then set the file on the matching input.
  await page.evaluate(() => { const b = [...document.querySelectorAll('button,[role="button"],[data-icon]')].find((el) => /attach/i.test(el.getAttribute('aria-label') || '') || el.getAttribute('data-icon') === 'plus-rounded'); (b?.closest('button,[role="button"]') || b)?.click(); }).catch(() => {});
  await page.waitForTimeout(1200);
  const isDoc = !/\.(jpe?g|png|gif|webp|bmp|mp4|mov|avi|mkv|webm)$/i.test(file);
  const inputs = await page.locator('input[type="file"]').elementHandles();
  let set = false;
  for (const h of inputs) {
    const accept = (await h.getAttribute('accept')) || '';
    const wantMedia = !isDoc && /image|video/.test(accept);
    const wantDoc = isDoc && (accept === '' || accept === '*' || /\*\/\*/.test(accept));
    if (wantMedia || wantDoc) { await h.setInputFiles(file).catch(() => {}); set = true; break; }
  }
  if (!set && inputs.length) { await inputs[0].setInputFiles(file).catch(() => {}); set = true; }
  if (!set) { log('no file input found'); await shot(page, 'media-noinput'); await ctx.close(); return; }
  await page.waitForTimeout(2500); // preview dialog
  await shot(page, 'media-preview');
  if (caption && caption !== true) {
    const capBox = await page.evaluate(() => { const el = document.querySelector('div[contenteditable="true"][aria-label*="aption" i], div[contenteditable="true"][data-tab="10"], footer div[contenteditable="true"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; }).catch(() => null);
    if (capBox) { await page.mouse.click(capBox.x, capBox.y); await page.waitForTimeout(300); await page.keyboard.type(caption, { delay: 16 }); }
  }
  // Send: locate the green send button and click it by coordinates (synthetic click misses it).
  const sendBtn = await page.evaluate(() => {
    const cands = [...document.querySelectorAll('[data-icon], button, [role="button"]')];
    const b = cands.find((el) => { const di = el.getAttribute('data-icon') || el.querySelector?.('[data-icon]')?.getAttribute('data-icon') || ''; const al = el.getAttribute('aria-label') || ''; return /(^|[-_])send([-_]|$)|send-filled/i.test(di) || /^send$/i.test(al); });
    if (!b) return null; const btn = b.closest('button,[role="button"]') || b; const r = btn.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  }).catch(() => null);
  if (sendBtn) { await page.mouse.click(sendBtn.x, sendBtn.y); }
  else { await page.keyboard.press('Enter').catch(() => {}); }
  await page.waitForTimeout(3500);
  await shot(page, 'media-sent');
  // Verify: the most recent outgoing message should now be media.
  const ok = await page.evaluate(() => { const imgs = [...document.querySelectorAll('#main img[src^="blob"], #main video')]; return imgs.length > 0; }).catch(() => false);
  log((ok ? '✅' : '⚠️') + ' media ' + (ok ? 'sent' : 'send unconfirmed') + ' to ' + opened + (caption && caption !== true ? ' (with caption)' : '') + ' [send btn ' + (sendBtn ? 'clicked' : 'not found→Enter') + ']');
  await ctx.close();
}

// Collect all currently-rendered messages (with links + a stable key for dedup).
async function collectVisible(page) {
  return page.evaluate(() => {
    const main = document.querySelector('#main'); const mr = main ? main.getBoundingClientRect() : null; const center = mr ? mr.x + mr.width / 2 : 700;
    const res = [];
    document.querySelectorAll('[data-pre-plain-text]').forEach((el) => {
      const pre = el.getAttribute('data-pre-plain-text') || '';
      const m = pre.match(/^\[(.*?),\s*(.*?)\]\s*(.*?):\s*$/);
      const textEl = el.querySelector('span.selectable-text') || el.querySelector('.selectable-text');
      const text = textEl ? textEl.textContent || '' : '';
      const links = [...el.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /^https?:/i.test(h));
      const container = el.closest('[data-id]');
      const key = (container && container.getAttribute('data-id')) || (pre + '|' + text).slice(0, 160);
      let dir; if (el.closest('[class*="message-out"]')) dir = 'out'; else if (el.closest('[class*="message-in"]')) dir = 'in'; else { const r = el.getBoundingClientRect(); dir = (r.x + r.width / 2 > center) ? 'out' : 'in'; }
      res.push({ key, time: m ? m[1] : '', date: m ? m[2] : '', sender: m ? m[3] : '', text, dir, links });
    });
    return res;
  }).catch(() => []);
}
// Find the message scroller (scrollable ancestor of a message); read state or scroll up a page.
async function msgScroller(page, mode) {
  return page.evaluate((mode) => {
    let node = document.querySelector('[data-pre-plain-text]');
    let scroller = null;
    while (node && node !== document.body) { const cs = getComputedStyle(node); if (node.scrollHeight > node.clientHeight + 40 && /(auto|scroll)/.test(cs.overflowY)) { scroller = node; break; } node = node.parentElement; }
    if (!scroller) { const main = document.querySelector('#main'); const c = main ? [...main.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 40 && d.clientHeight > 200) : []; scroller = c.sort((a, b) => b.clientHeight - a.clientHeight)[0]; }
    if (!scroller) return { ok: false };
    if (mode === 'up') scroller.scrollTop = Math.max(0, scroller.scrollTop - scroller.clientHeight * 0.8);
    return { ok: true, top: scroller.scrollTop, scrollHeight: scroller.scrollHeight, clientHeight: scroller.clientHeight };
  }, mode).catch(() => ({ ok: false }));
}

// `export` — scroll a whole chat, collect all messages + links, write to a folder on the PC.
async function cmdExport() {
  const name = arg('to');
  if (!name) { log('usage: export --to "<name>" [--out "<folder>"] [--max N]'); return; }
  const MAX = parseInt(arg('max', '5000'), 10);
  const self = /\byou\b|master brain|self/i.test(name) || A.includes('--self');
  const ts = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); };
  const safe = name.replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '');
  const desktop = join(os.homedir(), 'Desktop');
  const baseOut = (arg('out') && arg('out') !== true) ? String(arg('out')) : (existsSync(desktop) ? desktop : os.homedir());
  const outDir = join(baseOut, 'wa-export-' + safe + '-' + ts());

  const ctx = await openContext();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(7000);
  if (!(await loginState(page)).loggedIn) { log('not logged in — run `login`.'); await ctx.close(); return; }
  const opened = await searchAndOpenChat(page, name, self);
  if (!opened) { log('chat not found: ' + name); await ctx.close(); return; }
  const contactName = await page.evaluate(() => document.querySelector('header span[title]')?.getAttribute('title') || '').catch(() => '');
  log('exporting "' + (contactName || name) + '" — scrolling up to load history (this can take a while)…');

  const byKey = new Map();
  let stale = 0;
  for (let i = 0; i < 2000 && byKey.size < MAX; i++) {
    const batch = await collectVisible(page);
    let added = 0; batch.forEach((m) => { if (!byKey.has(m.key)) { byKey.set(m.key, m); added++; } });
    const st = await msgScroller(page, 'state');
    if (st.ok && st.top > 4) {
      // Still messages above the fold — scroll up a page to walk through them.
      await msgScroller(page, 'up');
      if (added > 0) stale = 0;
      await page.waitForTimeout(450);
    } else {
      // At the top of what's loaded — wait for WhatsApp to fetch older messages from the phone.
      await page.waitForTimeout(1600);
      const st2 = await msgScroller(page, 'state');
      const grew = st.ok && st2.ok && st2.scrollHeight > st.scrollHeight + 20;
      if (grew || added > 0) { stale = 0; if (st2.ok && st2.top <= 4) await msgScroller(page, 'up'); }
      else stale++;
    }
    if (i % 12 === 0) log('  …' + byKey.size + ' messages so far');
    if (stale >= 6) { log('  reached the start of the chat.'); break; }
  }

  // Sort chronologically (M/D/YYYY, HH:MM); undated keep insertion order at the end.
  const parse = (m) => { if (!m.date || !m.time) return Infinity; const [mo, d, y] = m.date.split('/').map(Number); const [hh, mm] = m.time.split(':').map(Number); const t = new Date(y, (mo || 1) - 1, d || 1, hh || 0, mm || 0).getTime(); return isNaN(t) ? Infinity : t; };
  const msgs = [...byKey.values()].sort((a, b) => parse(a) - parse(b));

  // Gather links: anchor hrefs + URLs found in text.
  const urlRe = /https?:\/\/[^\s<>"')]+/gi;
  const linkRows = []; const linkSet = new Set();
  for (const m of msgs) {
    const found = new Set([...(m.links || []), ...((m.text || '').match(urlRe) || [])]);
    for (const u of found) { if (!linkSet.has(u)) { linkSet.add(u); linkRows.push({ date: m.date, time: m.time, url: u }); } }
  }

  // Write outputs.
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'messages.json'), JSON.stringify(msgs, null, 2));
  const transcript = msgs.map((m) => `[${m.date} ${m.time}] ${m.dir === 'out' ? 'me' : (m.sender || 'them')}: ${m.text || '[media]'}`).join('\n');
  writeFileSync(join(outDir, 'transcript.txt'), transcript);
  writeFileSync(join(outDir, 'links.txt'), [...linkSet].join('\n'));
  writeFileSync(join(outDir, 'links.csv'), 'date,time,url\n' + linkRows.map((r) => `${r.date},${r.time},"${r.url}"`).join('\n'));

  log(`✅ exported ${msgs.length} messages and ${linkSet.size} unique links`);
  log('   folder: ' + outDir);
  log('   files: messages.json · transcript.txt · links.txt · links.csv');
  await ctx.close();
}

// ─────────────────────────────────────────────────────────────────────────────
// WhatsApp DESKTOP APP bridge (Path A) — the desktop app is web.whatsapp.com inside
// a WebView2, and UNLIKE plain web it has working voice/video calling. We attach to
// its Chromium via CDP (the app must be launched with --remote-debugging-port, set
// once via the WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS env var), inject the SAME mic
// hijack, and bridge in the GHL Voice AI agent. No audio cables, no VoiceMeeter.
// ─────────────────────────────────────────────────────────────────────────────
const APP_PORT = parseInt(arg('port', '9223'), 10);

// Restore (un-minimize) + foreground the WhatsApp app window. A MINIMIZED webview reports garbage
// off-screen layout coordinates, so the call buttons can't be located/clicked — restoring fixes it.
function restoreAppWindow() {
  const ps = [
    'Add-Type @\'',
    'using System;using System.Runtime.InteropServices;',
    'public class U{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);}',
    '\'@',
    '$p=Get-Process WhatsApp.Root -ErrorAction SilentlyContinue|Select-Object -First 1;if($p){$h=$p.MainWindowHandle;[void][U]::ShowWindow($h,9);[void][U]::SetForegroundWindow($h);Write-Output ok}else{Write-Output noproc}',
  ].join("\n");
  try { const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 12000, encoding: 'utf8' }); return (r.stdout || '').trim(); }
  catch (e) { return 'err ' + e.message; }
}

// Connect to the running WhatsApp desktop app's WebView2 over CDP and find its page.
async function connectApp() {
  const base = `http://127.0.0.1:${APP_PORT}`;
  let ver;
  try { ver = await (await fetch(base + '/json/version')).json(); }
  catch (e) { return { err: 'no CDP endpoint on ' + base + ' — launch the WhatsApp app after `setx WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS "--remote-debugging-port=' + APP_PORT + ' --remote-allow-origins=*"` (' + e.message + ')' }; }
  const browser = await chromium.connectOverCDP(base);
  let page = null;
  for (const c of browser.contexts()) {
    for (const p of c.pages()) { try { if (/web\.whatsapp\.com/.test(p.url())) { page = p; break; } } catch {} }
    if (page) break;
  }
  return { browser, page, ver }; // NOTE: never browser.close() — that would close the user's WhatsApp app.
}

// Locate the chat-header call buttons (prefer voice), language-agnostic. ON-SCREEN, top bar only.
async function headerCallButtons(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('[role="button"],button,[data-icon]')).map((el) => {
    const b = el.closest('button,[role="button"]') || el; const r = b.getBoundingClientRect();
    return { aria: b.getAttribute('aria-label') || '', di: b.getAttribute('data-icon') || b.querySelector('[data-icon]')?.getAttribute('data-icon') || '', x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), y0: Math.round(r.y), x0: Math.round(r.x) };
  }).filter((b) => b.y0 > 0 && b.y0 < 130 && b.x0 > 200 && b.w > 0 && (/voice call|video call|bel|gesprek|spraak/i.test(b.aria) || /call/i.test(b.di)))
    .filter((b, i, a) => a.findIndex((z) => z.x === b.x && z.y === b.y) === i)).catch(() => []);
}

// Poll until the chat-header voice/video call button is rendered on-screen (after reload the SPA
// needs a moment to lay out the conversation header). Re-opens the chat once if it doesn't appear.
async function waitForCallButtons(page, toName, tries = 24) {
  for (let i = 0; i < tries; i++) {
    const btns = await headerCallButtons(page);
    if (btns.some((b) => /voice call|video call/i.test(b.aria))) return btns;
    if (i === 10 && toName) { await searchAndOpenChat(page, toName); await dismissModals(page); } // nudge: re-open chat
    await page.waitForTimeout(1000);
  }
  return headerCallButtons(page);
}

// `appinfo` — DRY: attach to the desktop app, report login + the call buttons for a contact. No call.
async function cmdAppInfo() {
  const toName = arg('to');
  const conn = await connectApp();
  if (conn.err) { log('❌ ' + conn.err); return; }
  const { browser, page, ver } = conn;
  if (!page) { log('❌ web.whatsapp.com page not found in the app. Open the WhatsApp app to its chat list.'); return; }
  log('✅ attached to WhatsApp desktop webview — ' + (ver.Browser || '') + ' @ ' + page.url().slice(0, 60));
  log('restoring app window: ' + restoreAppWindow()); await page.waitForTimeout(1200);
  const st = await loginState(page);
  log('login state: ' + JSON.stringify(st));
  if (toName) {
    log('opening contact (no call): ' + JSON.stringify(toName));
    const opened = await searchAndOpenChat(page, toName);
    log('opened: ' + JSON.stringify(opened));
    await dismissModals(page);
    await shot(page, 'appinfo-chat');
    const btns = await headerCallButtons(page);
    log('header call buttons: ' + JSON.stringify(btns));
  }
  log('(dry — connection left open, app untouched)');
}

// `appcall` — place a REAL WhatsApp call via the desktop app and bridge in the GHL Voice AI agent.
async function cmdAppCall() {
  const toName = arg('to');
  if (!toName) { log('usage: appcall --to "<name>" [--agent <id>] [--seconds N] [--video] [--port 9223] [--yes]'); return; }
  if (!LOC) { log('GHL_LOCATION_ID unset'); return; }
  const AGENT = arg('agent', '6a09d0695ea63da47e642867'); // Jessica
  const SECONDS = parseInt(arg('seconds', '180'), 10);
  const YES = A.includes('--yes');
  const WANT_VIDEO = A.includes('--video');

  const conn = await connectApp();
  if (conn.err) { log('❌ ' + conn.err); return; }
  const { browser, page, ver } = conn;
  if (!page) { log('❌ web.whatsapp.com page not found in the app. Open the WhatsApp app to its chat list.'); return; }
  log('✅ attached to WhatsApp desktop webview — ' + (ver.Browser || ''));
  log('restoring app window: ' + restoreAppWindow()); await page.waitForTimeout(1200);
  page.on('console', (m) => { const t = m.text(); if (t.includes('[RLU]')) log('PAGE>', t.replace('[RLU]', '').trim()); });

  // Install the mic hijack. WhatsApp Web calls getUserMedia/new RTCPeerConnection fresh at call time,
  // so a LIVE inject (no reload) intercepts fine AND keeps the chat UI intact. --reload forces the
  // belt-and-suspenders path (addInitScript + reload) if a build ever caches the originals at init.
  const USE_RELOAD = A.includes('--reload');
  await page.context().addInitScript(INJECT).catch(() => {}); // applies on any future navigation too
  if (USE_RELOAD) {
    log('installing mic hijack + reloading WhatsApp (forced --reload)…');
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => log('reload note: ' + e.message));
    let ready = false;
    for (let i = 0; i < 45; i++) { await page.waitForTimeout(1000); if ((await loginState(page)).loggedIn) { ready = true; break; } }
    if (!ready) { log('⚠️ WhatsApp did not return to the chat list after reload. Aborting (app left running).'); return; }
  } else {
    log('installing mic hijack (live, no reload)…');
    await page.evaluate(INJECT).catch((e) => log('inject note: ' + e.message));
  }
  const inj = await page.evaluate(() => ({ rlu: !!window.__rlu, patched: /intercepted|out\.addTrack|new MediaStream/.test((navigator.mediaDevices.getUserMedia || '').toString()) })).catch(() => ({}));
  log('hijack present: __rlu=' + inj.rlu + ' gumPatched=' + inj.patched);
  if (!inj.rlu) { await page.evaluate(INJECT).catch(() => {}); log('re-applied live inject: __rlu=' + (await page.evaluate(() => !!window.__rlu).catch(() => false))); }
  await page.waitForTimeout(1200);

  log('opening contact: ' + JSON.stringify(toName));
  const opened = await searchAndOpenChat(page, toName);
  if (!opened) { log('❌ could not open the chat for ' + toName); await shot(page, 'appcall-nochat'); return; }
  await dismissModals(page);
  await shot(page, 'appcall-chat');

  const openedTitle = await page.evaluate(() => document.querySelector('#main header span[title]')?.getAttribute('title') || (document.querySelector('#main header')?.textContent || '').slice(0, 40)).catch(() => '');
  log('opened chat header: ' + JSON.stringify(openedTitle));
  const headerBtns = await waitForCallButtons(page, toName);
  log('header call buttons: ' + JSON.stringify(headerBtns));
  if (!headerBtns.length) { log('❌ no call button in this chat — calling may not be available. See appcall-chat.png'); return; }
  // SAFETY: refuse GROUP calls. A 1:1 chat shows aria exactly "Voice call"/"Video call"; a group shows
  // "Group voice call"/"Group video call" (which open a participant picker → could ring many people).
  if (headerBtns.every((b) => /group/i.test(b.aria))) { log('🛑 GROUP chat detected (buttons: ' + headerBtns.map((b) => b.aria).join(', ') + '). Refusing to place a group call — use a more specific --to name for the 1:1 contact.'); return; }
  const isVoice = (b) => /^voice call$/i.test(b.aria) || (/voice|audio|spraak/i.test(b.aria) && !/group/i.test(b.aria));
  const isVid = (b) => /^video call$/i.test(b.aria) || (/video/i.test(b.aria) && !/group/i.test(b.aria));
  const btn = WANT_VIDEO ? headerBtns.find(isVid) : headerBtns.find(isVoice);
  if (!btn) { log('🛑 no 1:1 ' + (WANT_VIDEO ? 'Video' : 'Voice') + ' call button (buttons: ' + headerBtns.map((b) => b.aria).join(', ') + '). Refusing — may be a group/unsupported chat.'); return; }
  if (!YES) {
    log('REFUSING to place the call without --yes (safe-mode). Would press ' + (WANT_VIDEO ? 'VIDEO' : 'VOICE') + ' call @ ' + btn.x + ',' + btn.y + ' (' + (btn.aria || btn.di) + '). Re-run with --yes.');
    return;
  }
  log('📞 pressing ' + (WANT_VIDEO ? 'VIDEO' : 'VOICE') + ' call @ ' + btn.x + ',' + btn.y + ' (' + (btn.aria || btn.di) + ')');
  await page.mouse.click(btn.x, btn.y);

  // The call's getUserMedia may fire in another page (call popup window) or frame. Scan everything.
  log('waiting for the call to connect — scanning all pages/frames for the mic hijack…');
  let target = null;
  for (let i = 0; i < 80; i++) {
    for (const c of browser.contexts()) {
      for (const pg of c.pages()) {
        for (const fr of pg.frames()) {
          const g = await fr.evaluate(() => (window.__rlu && window.__rlu.gumCalls) || 0).catch(() => 0);
          if (g > 0) { target = fr; break; }
        }
        if (target) break;
      }
      if (target) break;
    }
    if (target) break;
    if (i % 8 === 0) { const us = []; for (const c of browser.contexts()) for (const pg of c.pages()) { try { us.push(pg.url().replace(/^https?:\/\//, '').slice(0, 26)); } catch {} } log('  …pages: ' + us.join(' , ')); }
    await page.waitForTimeout(500);
  }
  if (!target) { log('❌ getUserMedia never fired — the call did not start or was not answered. See appcall-after.png'); await shot(page, 'appcall-after').catch(() => {}); return; }
  log('✅ mic hijack engaged in: ' + (target.url() || 'main').slice(0, 60));

  // Bridge the call's audio to the GHL Voice AI agent (same proven cross-wired-WebRTC bridge).
  const res = await target.evaluate(async (o) => {
    const R = window.__rlu; const L = (m) => console.log('[RLU] bridge: ' + m);
    if (!R || !R.ctx || !R.dest) return { ok: false, err: 'inject/audio context missing' };
    const ctx = R.ctx; try { await ctx.resume(); } catch {}
    for (let i = 0; i < 80 && !R.calleeTrack; i++) await new Promise((r) => setTimeout(r, 250));
    if (!R.calleeTrack) return { ok: false, err: 'no recipient track — did they answer?' };
    const calleeTrack = R.calleeTrack;
    if (!window.LivekitClient) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = o.sdk; s.onload = res; s.onerror = () => rej(new Error('sdk')); document.head.appendChild(s); });
    const LK = window.LivekitClient;
    const B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const cid = () => { const a = crypto.getRandomValues(new Uint8Array(20)); let s = ''; for (let i = 0; i < 20; i++) s += B62[a[i] % 62]; return s; };
    const oid = () => { const ts = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0'); const r = crypto.getRandomValues(new Uint8Array(8)); let h = ''; for (let i = 0; i < 8; i++) h += r[i].toString(16).padStart(2, '0'); return ts + h; };
    const sid = crypto.randomUUID();
    const payload = { contactId: cid(), callId: oid(), widgetId: o.widget, locationId: o.loc, sessionId: sid, sessionFingerprint: crypto.randomUUID(), eventData: { source: 'direct', referrer: '', keyword: '', adSource: '', url_params: {}, page: { url: location.href, title: document.title }, timestamp: Date.now(), campaign: '', contactSessionIds: { ids: [sid] }, type: 'page-visit', pageVisitType: 'text-widget', domain: location.hostname, version: 'v3', parentId: '', parentName: '', fingerprint: null, documentURL: location.href } };
    let r; try { r = await fetch(o.services + '/chat-widget/public/start-voice-ai-call/' + o.config, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: '*/*' }, body: JSON.stringify(payload) }); } catch (e) { return { ok: false, err: 'start fetch ' + e.message }; }
    if (!r.ok) { const t = await r.text().catch(() => ''); return { ok: false, err: 'start-call ' + r.status + ' ' + t.slice(0, 160) }; }
    const tok = (await r.json()).accessToken; if (!tok) return { ok: false, err: 'no token' };
    L('LiveKit token ok; connecting room');
    const room = new LK.Room({ adaptiveStream: false, dynacast: false }); window.__rluRoom = room;
    room.on(LK.RoomEvent.TrackSubscribed, (track) => {
      if (track.kind !== LK.Track.Kind.Audio) return;
      // Monitor: un-muted so the operator can hear Jessica on the PC (no feedback — WhatsApp's mic is our synthetic stream).
      const el = track.attach(); el.muted = false; el.volume = 1.0; document.body.appendChild(el);
      try { ctx.createMediaStreamSource(new MediaStream([track.mediaStreamTrack])).connect(R.dest); L('agent voice -> WhatsApp mic wired (+ local monitor)'); } catch (e) { L('route agent fail ' + e.message); }
    });
    await room.connect(o.host, tok);
    try { const cel = document.createElement('audio'); cel.muted = true; cel.srcObject = new MediaStream([calleeTrack]); document.body.appendChild(cel); cel.play().catch(() => {}); } catch {}
    await room.localParticipant.publishTrack(calleeTrack, { source: LK.Track.Source.Microphone, name: 'callee' });
    L('recipient audio published — BRIDGE LIVE');
    return { ok: true };
  }, { ...GHL, config: AGENT, loc: LOC }).catch((e) => ({ ok: false, err: String(e) }));

  log('bridge result: ' + JSON.stringify(res));
  if (res.ok) {
    log('🌉 WHATSAPP-APP BRIDGE LIVE for ' + SECONDS + 's — Jessica and the recipient are talking. (You can monitor on the PC.)');
    const t0 = Date.now();
    while (Date.now() - t0 < SECONDS * 1000) { await page.waitForTimeout(2500); }
    await target.evaluate(() => { try { window.__rluRoom && window.__rluRoom.disconnect(); } catch {} }).catch(() => {});
  } else {
    log('❌ bridge failed: ' + res.err);
  }
  await shot(page, 'appcall-after').catch(() => {});
  log('DONE (app left running)');
}

(async () => {
  if (CMD === 'login') await cmdLogin();
  else if (CMD === 'appinfo') await cmdAppInfo();
  else if (CMD === 'appcall') await cmdAppCall();
  else if (CMD === 'export') await cmdExport();
  else if (CMD === 'chats') await cmdChats();
  else if (CMD === 'contacts') await cmdContacts();
  else if (CMD === 'read') await cmdRead();
  else if (CMD === 'media') await cmdMedia();
  else if (CMD === 'status') await cmdStatus();
  else if (CMD === 'explore') await cmdExplore();
  else if (CMD === 'send') await cmdSend();
  else if (CMD === 'call') await cmdCall();
  else log('commands: login | status | explore | chats | contacts | read | send | media | export | call (web) | appinfo | appcall (desktop app)');
})().catch((e) => { console.error('FATAL', e.message, e.stack); process.exitCode = 1; })
  // CDP-attached commands keep the event loop alive (open websocket to the app). Exit explicitly so
  // Node terminates WITHOUT closing the user's WhatsApp app (process exit just drops our connection).
  .finally(() => { if (CMD === 'appinfo' || CMD === 'appcall') { setTimeout(() => process.exit(process.exitCode || 0), 300); } });
