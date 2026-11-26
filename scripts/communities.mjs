#!/usr/bin/env node
/**
 * communities — CLI for GHL Communities (Skool-style member portal, Tier-2, firebase token).
 *
 *   node scripts/communities.mjs login                                  (one-time, headful)
 *   node scripts/communities.mjs groups                        [--json]
 *   node scripts/communities.mjs group     <gid>               [--json]
 *   node scripts/communities.mjs channels  <gid>               [--json]
 *   node scripts/communities.mjs channel   <gid> --name "X"    [--announce] [--json]
 *   node scripts/communities.mjs posts     <gid> <channelId>   [--json]
 *   node scripts/communities.mjs post      <gid> <channelId> --title "X" [--content "<html>"] [--image URL ...] [--json]
 *   node scripts/communities.mjs del-post  <gid> <postId> [--yes]
 *   node scripts/communities.mjs courses   <gid>               [--json]
 *   node scripts/communities.mjs attach-course <gid> <productId> [--name "X"] [--json]
 *   node scripts/communities.mjs del-channel <gid> <channelId> [--yes]
 *
 * Location: --loc <id> or $GHL_LOCATION_ID (REQUIRED). Token: persistent profile or $RLU_PORTAL_TOKEN.
 */
import {
  getPortalToken, portalLogin, uidFromToken,
  listGroups, getGroup, listChannels, createChannel, deleteChannel,
  listPosts, createPost, deletePost, listGroupCourses, attachCourse,
} from './lib/community-core.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const has = (n) => argv.includes(`--${n}`);
const many = (n) => { const o = []; argv.forEach((a, i) => { if (a === `--${n}` && argv[i + 1]) o.push(argv[i + 1]); }); return o; };
const positional = argv.slice(1).filter((a, i, arr) => !a.startsWith('--') && !(arr[i - 1] || '').startsWith('--'));
const JSON_OUT = has('json');
const LOC = flag('loc', process.env.GHL_LOCATION_ID);
const out = (o) => console.log(JSON.stringify(o, null, 2));
const needYes = () => { if (!has('yes')) { console.error('refusing destructive op without --yes'); process.exit(1); } };

if (cmd === 'login') { await portalLogin(); process.exit(0); }
if (!LOC) { console.error('ERROR: no location. Pass --loc <id> or set GHL_LOCATION_ID.'); process.exit(1); }

const commands = {
  async groups(t) {
    const g = await listGroups(t, LOC);
    if (JSON_OUT) return out(g);
    console.log(`${g.length} group(s):`);
    g.forEach((x) => console.log(`  ${x._id}  ${x.name}  [${x.status}]`));
  },
  async group(t) { out(await getGroup(t, LOC, positional[0])); },
  async channels(t) {
    const c = await listChannels(t, LOC, positional[0]);
    if (JSON_OUT) return out(c);
    console.log(`${c.length} channel(s):`);
    c.forEach((x) => console.log(`  ${x._id}  ${x.name}${x.isAnnouncement ? '  📢' : ''}`));
  },
  async channel(t) {
    const gid = positional[0]; const name = flag('name');
    if (!gid || !name) { console.error('ERROR: usage channel <gid> --name "X"'); process.exit(1); }
    const c = await createChannel(t, LOC, gid, { name, description: flag('desc', ''), createdBy: uidFromToken(t), isAnnouncement: has('announce') });
    if (JSON_OUT) return out(c);
    console.log('✓ channel', c._id, '—', name);
  },
  async posts(t) {
    const p = await listPosts(t, LOC, positional[0], positional[1]);
    if (JSON_OUT) return out(p);
    console.log(`${p.length} post(s):`);
    p.forEach((x) => console.log(`  ${x._id}  ${x.title}${x.attachments?.length ? `  🖼${x.attachments.length}` : ''}`));
  },
  async post(t) {
    const [gid, channelId] = positional; const title = flag('title');
    if (!gid || !channelId || !title) { console.error('ERROR: usage post <gid> <channelId> --title "X"'); process.exit(1); }
    const p = await createPost(t, LOC, gid, channelId, { title, content: flag('content', ''), images: many('image'), createdBy: uidFromToken(t) });
    if (JSON_OUT) return out(p);
    console.log('✓ post', p._id, '—', title);
  },
  async 'del-post'(t) { needYes(); await deletePost(t, LOC, positional[0], positional[1]); console.log('✓ deleted post', positional[1]); },
  async courses(t) {
    const c = await listGroupCourses(t, LOC, positional[0]);
    if (JSON_OUT) return out(c);
    console.log(`${c.length} course(s) in group:`);
    c.forEach((x) => console.log(`  ${x.id || x.productId}  ${x.title}`));
  },
  async 'attach-course'(t) {
    const [gid, productId] = positional;
    if (!gid || !productId) { console.error('ERROR: usage attach-course <gid> <productId>'); process.exit(1); }
    const r = await attachCourse(t, LOC, gid, { productId, productName: flag('name') });
    if (JSON_OUT) return out(r);
    console.log('✓ attached course', productId, '→ group', gid);
  },
  async 'del-channel'(t) { needYes(); await deleteChannel(t, LOC, positional[0], positional[1]); console.log('✓ deleted channel', positional[1]); },
};

if (!commands[cmd]) {
  console.error('usage: communities <login|groups|group|channels|channel|posts|post|del-post|courses|attach-course|del-channel> [...opts]');
  process.exit(1);
}
try {
  const token = await getPortalToken();
  await commands[cmd](token);
} catch (e) { console.error('FATAL:', e.message); process.exit(1); }
