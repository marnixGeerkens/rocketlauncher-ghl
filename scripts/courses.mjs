#!/usr/bin/env node
/**
 * courses — CLI for GHL Memberships → Courses (Tier-2, admin JWT via session).
 *
 *   node scripts/courses.mjs list                         [--json]
 *   node scripts/courses.mjs get      <productId> [--tree] [--json]
 *   node scripts/courses.mjs create   --title "X" [--desc "..."] [--json]
 *   node scripts/courses.mjs module   <productId> --title "X" [--json]
 *   node scripts/courses.mjs lesson   <productId> <categoryId> --title "X" [--desc "<html>"] [--json]
 *   node scripts/courses.mjs build    --file course.json   [--json]   (whole course from a spec)
 *   node scripts/courses.mjs delete   <productId> [--yes]
 *   node scripts/courses.mjs del-module <categoryId> [--yes]
 *   node scripts/courses.mjs del-lesson <postId> [--yes]
 *
 * Location: --loc <id> or $GHL_LOCATION_ID (REQUIRED, no default).
 */
import { readFileSync } from 'node:fs';
import {
  withSession, listProducts, getProduct, createProduct, deleteProduct,
  createCategory, listCategories, deleteCategory,
  createPost, listPosts, deletePost, buildCourse,
} from './lib/membership-core.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const has = (n) => argv.includes(`--${n}`);
const positional = argv.slice(1).filter((a, i, arr) => !a.startsWith('--') && !(arr[i - 1] || '').startsWith('--'));
const JSON_OUT = has('json');
const LOC = flag('loc', process.env.GHL_LOCATION_ID);
if (!LOC) { console.error('ERROR: no location. Pass --loc <id> or set GHL_LOCATION_ID.'); process.exit(1); }
const out = (o) => console.log(JSON.stringify(o, null, 2));
const needYes = () => { if (!has('yes')) { console.error('refusing destructive op without --yes'); process.exit(1); } };

const commands = {
  async list(s) {
    const items = await listProducts(s);
    if (JSON_OUT) return out(items);
    console.log(`${items.length} course(s) @ ${LOC}:`);
    items.forEach((p) => console.log(`  ${p.id}  ${p.title}${p.membersCount != null ? `  members:${p.membersCount}` : ''}`));
  },
  async get(s) {
    const prod = await getProduct(s, positional[0], has('tree'));
    if (JSON_OUT || has('tree')) return out(prod);
    console.log(`${prod.id}  ${prod.title}\n  ${prod.description || ''}`);
  },
  async create(s) {
    const title = flag('title'); if (!title) { console.error('ERROR: --title required'); process.exit(1); }
    const p = await createProduct(s, { title, description: flag('desc', '') });
    if (JSON_OUT) return out(p);
    console.log('✓ course', p.id, '—', title);
  },
  async module(s) {
    const productId = positional[0]; const title = flag('title');
    if (!productId || !title) { console.error('ERROR: usage module <productId> --title "X"'); process.exit(1); }
    const c = await createCategory(s, { title, productId, description: flag('desc', '') });
    if (JSON_OUT) return out(c);
    console.log('✓ module', c.id, '—', title);
  },
  async lesson(s) {
    const [productId, categoryId] = positional; const title = flag('title');
    if (!productId || !categoryId || !title) { console.error('ERROR: usage lesson <productId> <categoryId> --title "X"'); process.exit(1); }
    const p = await createPost(s, { title, categoryId, productId, description: flag('desc', ''), contentType: flag('type') });
    if (JSON_OUT) return out(p);
    console.log('✓ lesson', p.id, '—', title);
  },
  async build(s) {
    const file = flag('file'); if (!file) { console.error('ERROR: --file course.json required'); process.exit(1); }
    const spec = JSON.parse(readFileSync(file, 'utf8'));
    const res = await buildCourse(s, spec);
    if (JSON_OUT) return out(res);
    console.log(`✓ built course ${res.productId} — ${res.title}`);
    res.modules.forEach((m) => { console.log(`  ▸ ${m.title} (${m.lessons.length} lessons)`); });
  },
  async delete(s) { needYes(); await deleteProduct(s, positional[0]); if (JSON_OUT) return out({ deleted: positional[0] }); console.log('✓ deleted course', positional[0]); },
  async 'del-module'(s) { needYes(); await deleteCategory(s, positional[0]); console.log('✓ deleted module', positional[0]); },
  async 'del-lesson'(s) { needYes(); await deletePost(s, positional[0]); console.log('✓ deleted lesson', positional[0]); },
};

if (!commands[cmd]) {
  console.error('usage: courses <list|get|create|module|lesson|build|delete|del-module|del-lesson> [...opts]');
  process.exit(1);
}
withSession(LOC, (s) => commands[cmd](s)).catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
