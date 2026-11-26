#!/usr/bin/env node
/**
 * rentals — CLI for GHL Calendars → Services / Rentals (Tier-2, session token-id).
 *
 *   node scripts/rentals.mjs list      [--type rental|service] [--json]
 *   node scripts/rentals.mjs get       <id> [--json]
 *   node scripts/rentals.mjs cats      [--type rental|service]
 *   node scripts/rentals.mjs create    --name "X" --price 100 --unit hour|day \
 *                                       [--type rental|service] [--desc "..."] \
 *                                       [--image URL ...] [--qty N] [--dry-run]
 *   node scripts/rentals.mjs update    <id> [--name ..] [--price ..] [--unit ..] \
 *                                       [--image URL ...] [--status active|inactive] [--dry-run]
 *   node scripts/rentals.mjs add-image <id> <URL> [URL ...] [--dry-run]
 *   node scripts/rentals.mjs delete    <id> [--yes]
 *
 * Location: --loc <id> or $GHL_LOCATION_ID (REQUIRED, no default).
 */
import { withSession, listServices, getService, listCategories, createService, updateService, deleteService } from './lib/rentals-core.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const has = (n) => argv.includes(`--${n}`);
const many = (n) => { const out = []; argv.forEach((a, i) => { if (a === `--${n}` && argv[i + 1]) out.push(argv[i + 1]); }); return out; };
const positional = argv.slice(1).filter((a, i, arr) => !a.startsWith('--') && !(arr[i - 1] || '').startsWith('--'));
const JSON_OUT = has('json');
const DRY = has('dry-run');
const LOC = flag('loc', process.env.GHL_LOCATION_ID);
const TYPE = flag('type', 'rental');

if (!LOC) { console.error('ERROR: no location. Pass --loc <id> or set GHL_LOCATION_ID.'); process.exit(1); }

const money = (s) => `$${s.payment?.amount ?? 0}/${s.bookingUnit || s.serviceDurationUnit || ''}`;
const row = (s) => `${(s.isActive !== false ? '●' : '○')} ${s._id}  ${s.name}  ${money(s)}  qty:${s.quantity ?? 1}${s.images?.length ? `  🖼${s.images.length}` : ''}`;

function preview(action, obj) { console.log(`[dry-run] would ${action}:`); console.log(JSON.stringify(obj, null, 2)); }

const commands = {
  async list(s) {
    const items = await listServices(s, TYPE);
    if (JSON_OUT) return console.log(JSON.stringify(items, null, 2));
    console.log(`${items.length} ${TYPE}(s) @ ${LOC}:`);
    items.forEach((i) => console.log('  ' + row(i)));
  },
  async get(s) {
    const it = await getService(s, positional[0]);
    console.log(JSON.stringify(it, null, 2));
  },
  async cats(s) {
    const cats = await listCategories(s, TYPE);
    if (JSON_OUT) return console.log(JSON.stringify(cats, null, 2));
    console.log(`${cats.length} ${TYPE} categor(ies):`);
    cats.forEach((c) => console.log(`  ${c._id}  ${c.name}`));
  },
  async create(s) {
    const cats = await listCategories(s, TYPE);
    const opts = {
      name: flag('name'), price: Number(flag('price', 0)), unit: flag('unit', 'day'),
      industryType: TYPE, description: flag('desc', ''), images: many('image'),
      quantity: Number(flag('qty', 1)), categoryId: flag('cat', cats[0]?._id),
    };
    if (!opts.name) { console.error('ERROR: --name required'); process.exit(1); }
    if (DRY) return preview(`create ${TYPE}`, opts);
    const created = await createService(s, opts);
    if (JSON_OUT) return console.log(JSON.stringify(created, null, 2));
    console.log('✓ created', created._id, '—', created.name, money(created));
  },
  async update(s) {
    const id = positional[0];
    if (!id) { console.error('ERROR: <id> required'); process.exit(1); }
    const patch = {};
    if (flag('name')) patch.name = flag('name');
    if (flag('desc')) patch.description = flag('desc');
    if (flag('price')) patch.payment = { amount: Number(flag('price')), description: '' };
    if (flag('unit')) patch.bookingUnit = flag('unit');
    if (flag('qty')) patch.quantity = Number(flag('qty'));
    if (has('status')) patch.isActive = flag('status') !== 'inactive';
    const imgs = many('image');
    if (imgs.length) patch.images = imgs.map((url, i) => ({ url, name: `Image ${i + 1}`, position: i }));
    if (DRY) return preview(`update ${id}`, patch);
    const upd = await updateService(s, id, patch);
    if (JSON_OUT) return console.log(JSON.stringify(upd, null, 2));
    console.log('✓ updated', id, '—', upd.name, money(upd));
  },
  async 'add-image'(s) {
    const id = positional[0];
    const urls = positional.slice(1);
    if (!id || !urls.length) { console.error('ERROR: usage add-image <id> <URL> [URL...]'); process.exit(1); }
    const cur = await getService(s, id);
    const existing = cur.images || [];
    const merged = [...existing, ...urls.map((url) => ({ url }))].map((im, i) => ({ url: im.url, name: `Image ${i + 1}`, position: i }));
    if (DRY) return preview(`add ${urls.length} image(s) to ${id}`, merged);
    const upd = await updateService(s, id, { images: merged, coverImage: merged[0].url });
    if (JSON_OUT) return console.log(JSON.stringify(upd, null, 2));
    console.log(`✓ ${id} now has ${upd.images?.length} image(s)`);
  },
  async delete(s) {
    const id = positional[0];
    if (!id) { console.error('ERROR: <id> required'); process.exit(1); }
    if (!has('yes')) { console.error(`refusing to delete ${id} without --yes`); process.exit(1); }
    await deleteService(s, id);
    if (JSON_OUT) return console.log(JSON.stringify({ deleted: id }, null, 2));
    console.log('✓ deleted', id);
  },
};

if (!commands[cmd]) {
  console.error('usage: rentals <list|get|cats|create|update|add-image|delete> [...opts]');
  process.exit(1);
}
withSession(LOC, (s) => commands[cmd](s)).catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
