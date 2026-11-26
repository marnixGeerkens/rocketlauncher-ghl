/**
 * Communities core — Tier-2 driver for GHL Communities (the Skool-style member portal,
 * e.g. community.rocketlauncher.ai). Reverse-engineered + live-verified.
 *
 * Host: services.leadconnectorhq.com   base: /communities/{locationId}
 * Auth: token-id = a FIREBASE idToken (source:PORTAL_USER), distinct from the admin JWT.
 *   headers: channel:APP, source:PORTAL_USER, version:2023-02-21, x-app-version:web, x-cp-core-version:3.2.84
 *
 *   GET    /groups                                   list communities (groups)
 *   GET    /groups/{gid}                             one group
 *   GET    /groups/{gid}/channels                    channels
 *   POST   /groups/{gid}/channels                    create channel
 *   DELETE /groups/{gid}/channels/{chId}
 *   GET    /groups/{gid}/channels/{chId}/posts       list posts
 *   POST   /groups/{gid}/channels/{chId}/posts       create post (attachments = external URLs OK)
 *   DELETE /groups/{gid}/posts/{postId}
 *   GET    /groups/{gid}/courses                      courses attached to the group
 *   POST   /groups/{gid}/courses  {productId,productName}   attach a membership course
 *
 * Token harvest: firebase persists auth in IndexedDB, so we use a PERSISTENT browser profile
 * (~/.rlu-ghl/community-profile) — seeded once by `communities.mjs login` (headful), reused
 * headless by every run. Nothing is hardcoded and the token never leaves the process. An
 * RLU_PORTAL_TOKEN env var overrides the harvest (handy for a fresh token / CI).
 */
import { chromium } from 'playwright';
import { join } from 'node:path';
import os from 'node:os';
import { existsSync } from 'node:fs';

const HOST = 'https://services.leadconnectorhq.com';
const PORTAL_URL = process.env.RLU_COMMUNITY_URL || 'https://community.rocketlauncher.ai';
const PROFILE = process.env.RLU_COMMUNITY_PROFILE || join(os.homedir(), '.rlu-ghl', 'community-profile');

const H = (token) => ({
  'token-id': token, channel: 'APP', source: 'PORTAL_USER',
  version: '2023-02-21', 'x-app-version': 'web', 'x-cp-core-version': '3.2.84',
});

/** Harvest a fresh firebase idToken by loading the portal in the persistent profile. */
export async function getPortalToken() {
  if (process.env.RLU_PORTAL_TOKEN) return process.env.RLU_PORTAL_TOKEN;
  if (!existsSync(PROFILE)) throw new Error(`no community profile at ${PROFILE} — run: node scripts/communities.mjs login`);
  const ctx = await chromium.launchPersistentContext(PROFILE, { headless: true, viewport: { width: 1280, height: 800 } });
  try {
    const page = ctx.pages()[0] || (await ctx.newPage());
    let token = null;
    page.on('request', (r) => { const t = r.headers()['token-id']; if (t && !token) token = t; });
    await page.goto(PORTAL_URL, { waitUntil: 'domcontentloaded' }).catch(() => {});
    for (let i = 0; i < 20 && !token; i++) await page.waitForTimeout(1000);
    if (/\/login|sign-in|oauth/i.test(page.url()) && !token) throw new Error('community session invalid — run: node scripts/communities.mjs login');
    if (!token) throw new Error('no token-id harvested from community portal (session expired?)');
    return token;
  } finally { await ctx.close(); }
}

/** Headful login to seed the persistent profile (one-time, like `rlu-ghl auth login`). */
export async function portalLogin() {
  const ctx = await chromium.launchPersistentContext(PROFILE, { headless: false, viewport: { width: 1280, height: 900 } });
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.goto(PORTAL_URL);
  console.error('A browser opened. Log into your community, then return here and press Enter.');
  await new Promise((res) => process.stdin.once('data', res));
  await ctx.close();
  console.error('✓ community session saved to', PROFILE);
}

/** Extract the firebase user id (the `createdBy` value) from the idToken payload — no storage needed. */
export function uidFromToken(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString('utf8'));
    return payload.user_id || payload.sub || payload.uid || null;
  } catch { return null; }
}

/** Node-side JSON fetch (no CORS in Node) against the communities host. */
export async function cApi(token, loc, method, path, body) {
  const headers = H(token);
  if (body != null) headers['content-type'] = 'application/json';
  const r = await fetch(`${HOST}/communities/${loc}${path}`, { method, headers, body: body != null ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  if (r.status >= 400) throw new Error(`${method} ${path} -> ${r.status}: ${text.slice(0, 300)}`);
  return json ?? text;
}

// ---- Groups (communities) ----
export const listGroups = (t, loc) => cApi(t, loc, 'GET', '/groups').then((r) => (Array.isArray(r) ? r : r.groups || []));
export const getGroup = (t, loc, gid) => cApi(t, loc, 'GET', `/groups/${gid}`);

// ---- Channels ----
export const listChannels = (t, loc, gid) => cApi(t, loc, 'GET', `/groups/${gid}/channels`).then((r) => (Array.isArray(r) ? r : r.channels || []));
export const createChannel = (t, loc, gid, { name, description = '', visibility = 'PUBLIC', createdBy, isAnnouncement = false }) =>
  cApi(t, loc, 'POST', `/groups/${gid}/channels`, { locationId: loc, groupId: gid, name, description, visibility, createdBy, isAnnouncement });
export const deleteChannel = (t, loc, gid, chId) => cApi(t, loc, 'DELETE', `/groups/${gid}/channels/${chId}`);

// ---- Posts ----
export const listPosts = (t, loc, gid, chId) => cApi(t, loc, 'GET', `/groups/${gid}/channels/${chId}/posts`).then((r) => (Array.isArray(r) ? r : r.posts || []));
export const createPost = (t, loc, gid, chId, { title, content = '', createdBy, images = [], attachments, isCommentDisabled = false, notifyAllGroupMembers = false }) => {
  const atts = attachments || images.map((url, i) => ({ url, name: `image-${i + 1}.jpg`, type: 'image', mimeType: 'image/jpeg' }));
  return cApi(t, loc, 'POST', `/groups/${gid}/channels/${chId}/posts`, {
    locationId: loc, groupId: gid, channelId: chId, title, content,
    mentions: [], channelMentions: [], eventMentions: [], courseMentions: [],
    attachments: atts, createdBy, notifyAllGroupMembers, isCommentDisabled,
  });
};
export const deletePost = (t, loc, gid, postId) => cApi(t, loc, 'DELETE', `/groups/${gid}/posts/${postId}`);

// ---- Courses in group ----
export const listGroupCourses = (t, loc, gid) => cApi(t, loc, 'GET', `/groups/${gid}/courses`).then((r) => (Array.isArray(r) ? r : r.courses || []));
export const attachCourse = (t, loc, gid, { productId, productName }) => cApi(t, loc, 'POST', `/groups/${gid}/courses`, { productId, productName });
