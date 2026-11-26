#!/usr/bin/env node
/**
 * provision-client.mjs — one command to onboard a client end-to-end.
 *
 * For the AI Website Factory: turn a client name into a fully controllable GHL
 * sub-account with its own all-scope API key, saved as a per-client credential file.
 *
 *   mint session token (refresh→access, ~30-day, no browser)
 *     → [optional] create sub-account via Tier-1 with the AGENCY PIT
 *       → create an all-scope Private Integration Token (the client's API key)
 *         → save ~/.rlu-ghl/clients/<slug>.env (chmod 600) + clients/index.json registry
 *
 * Secrets are NEVER hardcoded. Agency PIT + session come from disk/env (see SECRETS below).
 *
 * USAGE
 *   node scripts/provision-client.mjs --name "Acme Plumbing"
 *   node scripts/provision-client.mjs --name "Acme" --snapshot <snapId>
 *   node scripts/provision-client.mjs --loc <existingLocId> --name "Acme"   # PIT only, no create
 *   node scripts/provision-client.mjs --batch clients.csv                   # bulk
 *   node scripts/provision-client.mjs --name "Acme" --dry-run
 *
 *   Flags: --company-id <id>  --country BE  --timezone Europe/Brussels
 *          --account <session>(default "default")  --no-subaccount  --json
 *   Batch CSV columns (header optional): name[,companyId][,snapshot][,loc]
 *
 * SECRETS (resolution order)
 *   Agency PIT (to create sub-accounts):  $GHL_AGENCY_PIT  →  $GHL_API_KEY  →
 *     ~/.rlu-ghl/agency/pits.json:.agencyPit
 *   companyId:  --company-id  →  $GHL_COMPANY_ID  →  ~/.rlu-ghl/agency/pits.json:.companyId
 *   Session (to create the PIT):  ~/.rlu-ghl/sessions/<account>/tokens.json (from `rlu-ghl auth login`)
 *
 * OUTPUT  ~/.rlu-ghl/clients/<slug>.env   (GHL_LOCATION_ID + GHL_API_KEY, mode 600)
 *         ~/.rlu-ghl/clients/index.json    (registry; NO secrets — masked token only)
 *   Act as a client:  source ~/.rlu-ghl/clients/<slug>.env  &&  rlu-ghl call <tool> ...
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOME = homedir();
const RLU = join(HOME, '.rlu-ghl');
const CLIENTS_DIR = join(RLU, 'clients');
const INDEX = join(CLIENTS_DIR, 'index.json');
const PITS = join(RLU, 'agency', 'pits.json');
const BACK = 'https://backend.leadconnectorhq.com';
const SERV = 'https://services.leadconnectorhq.com';

// ── args ────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); if (i < 0) return d; const v = argv[i + 1]; return v && !v.startsWith('--') ? v : true; };
const has = (n) => argv.includes(`--${n}`);
const opt = {
  name: flag('name'), loc: flag('loc'), companyId: flag('company-id'),
  country: flag('country', 'BE'), timezone: flag('timezone', 'Europe/Brussels'),
  snapshot: flag('snapshot'), account: flag('account', 'default'),
  batch: flag('batch'), noSub: has('no-subaccount'), dryRun: has('dry-run'), json: has('json'),
};
const log = (...a) => { if (!opt.json) console.log(...a); };
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'client';
const mask = (t) => (t && t.length > 12 ? `${t.slice(0, 8)}…${t.slice(-4)}` : '••••');

// ── secrets ─────────────────────────────────────────────────────
function readPitsFile() { try { return JSON.parse(readFileSync(PITS, 'utf8')); } catch { return {}; } }
function agencyPit() {
  return process.env.GHL_AGENCY_PIT || process.env.GHL_API_KEY || readPitsFile().agencyPit || '';
}
function companyId() {
  return opt.companyId || process.env.GHL_COMPANY_ID || readPitsFile().companyId || '';
}
const ALL_SCOPES = JSON.parse(readFileSync(join(__dirname, '..', 'src', 'tier2', 'data', 'private-integration-scopes.json'), 'utf8'));

// ── session token (mint RS256 User access from ~30-day refresh tokens) ──
async function mintToken(account) {
  const p = join(RLU, 'sessions', account, 'tokens.json');
  if (!existsSync(p)) throw new Error(`No session "${account}". Run: rlu-ghl auth login`);
  const tok = JSON.parse(readFileSync(p, 'utf8'));
  const v1 = tok.tokens?.['cookie:refresh-token-v1'], v2 = tok.tokens?.['cookie:refresh-token-v2'];
  if (!v1 || !v2) throw new Error(`Session "${account}" has no refresh tokens. Re-run: rlu-ghl auth login`);
  const res = await fetch(`${BACK}/oauth/2/login/token`, {
    method: 'POST',
    headers: { 'refresh-token': v1, channel: 'APP', source: 'WEB_USER', 'content-type': 'application/json', accept: 'application/json', version: '2021-07-28' },
    body: JSON.stringify({ refreshTokenV2: v2 }),
  });
  if (!res.ok) throw new Error(`Token mint failed (HTTP ${res.status}). Re-run: rlu-ghl auth login`);
  const b = await res.json();
  if (!b.authToken) throw new Error('Mint response had no authToken.');
  return b.authToken;
}

const userHeaders = (t) => ({ authorization: `Bearer ${t}`, channel: 'APP', source: 'WEB_USER', accept: 'application/json, text/plain, */*', version: '2021-07-28', 'content-type': 'application/json' });

// ── Tier-1: create sub-account with the agency PIT ──────────────
async function createSubaccount(name, { companyId, country, timezone, snapshot }) {
  const pit = agencyPit();
  if (!pit) throw new Error('No agency PIT. Set $GHL_AGENCY_PIT (or $GHL_API_KEY), or add .agencyPit to ~/.rlu-ghl/agency/pits.json.');
  if (!companyId) throw new Error('No companyId. Pass --company-id, set $GHL_COMPANY_ID, or add .companyId to pits.json.');
  const body = { name, companyId, country, timezone };
  if (snapshot) body.snapshotId = snapshot;
  const res = await fetch(`${SERV}/locations/`, {
    method: 'POST',
    headers: { authorization: `Bearer ${pit}`, version: '2021-07-28', accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Sub-account create HTTP ${res.status}: ${JSON.stringify(j).slice(0, 200)}`);
  const id = j?.id || j?._id || j?.location?.id || j?.location?._id;
  if (!id) throw new Error(`Sub-account created but no id in response: ${JSON.stringify(j).slice(0, 200)}`);
  return id;
}

// ── Tier-2: create the all-scope PIT (the client's API key) ─────
async function createPit(locationId, name, token) {
  const body = { name: `${name} Automation`, description: 'RocketLauncher client API key', scopes: ALL_SCOPES, locationId };
  const res = await fetch(`${BACK}/marketplace/private-integration/location/${locationId}`, { method: 'POST', headers: userHeaders(token), body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`PIT create HTTP ${res.status}: ${JSON.stringify(j).slice(0, 200)}`);
  if (!j.activeToken) throw new Error('PIT created but no activeToken returned.');
  return { pit: j.activeToken, pitId: j._id, scopes: (j.scopes || []).length };
}

// ── registry + per-client env ───────────────────────────────────
function readIndex() { try { return JSON.parse(readFileSync(INDEX, 'utf8')); } catch { return []; } }
function saveClient({ name, locationId, pit, pitId, scopes }) {
  mkdirSync(CLIENTS_DIR, { recursive: true, mode: 0o700 });
  const s = slug(name);
  const envPath = join(CLIENTS_DIR, `${s}.env`);
  writeFileSync(envPath, [`# rlu-ghl client — ${name}`, `# secret; never commit. \`source\` to act as this client.`, `GHL_LOCATION_ID=${locationId}`, `GHL_API_KEY=${pit}`, ''].join('\n'), { mode: 0o600 });
  const rec = { name, slug: s, locationId, pitId, pitMasked: mask(pit), scopes, createdAt: new Date().toISOString() };
  const idx = readIndex().filter((r) => r.slug !== s);
  idx.push(rec);
  mkdirSync(CLIENTS_DIR, { recursive: true });
  writeFileSync(INDEX, JSON.stringify(idx, null, 2) + '\n');
  return { envPath, rec };
}

// ── one client ──────────────────────────────────────────────────
async function provisionOne(spec, token) {
  const name = spec.name;
  if (!name) throw new Error('client needs a --name');
  const s = slug(name);
  const existing = readIndex().find((r) => r.slug === s);
  if (existing && !spec.loc) { log(`↩︎  ${name}: already provisioned [${existing.locationId}] — skip`); return { ...existing, skipped: true }; }

  if (opt.dryRun) {
    const willCreate = !spec.loc && !opt.noSub;
    log(`🛡  DRY-RUN ${name}: ${willCreate ? 'create sub-account → ' : ''}all-scope PIT (${ALL_SCOPES.length} scopes)${spec.loc ? ` on ${spec.loc}` : ''} → save`);
    return { name, dryRun: true };
  }

  let locationId = spec.loc;
  if (!locationId) {
    if (opt.noSub) throw new Error(`${name}: --no-subaccount needs --loc`);
    locationId = await createSubaccount(name, { companyId: spec.companyId || companyId(), country: opt.country, timezone: opt.timezone, snapshot: spec.snapshot || opt.snapshot });
    log(`🏢 ${name}: sub-account ${locationId}`);
  }
  const { pit, pitId, scopes } = await createPit(locationId, name, token);
  const { envPath, rec } = saveClient({ name, locationId, pit, pitId, scopes });
  log(`✅ ${name}: PIT ${mask(pit)} (${scopes} scopes) → ${envPath}`);
  return { ...rec, pit, envPath };
}

// ── batch parse ─────────────────────────────────────────────────
function parseBatch(file) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = [];
  for (const line of lines) {
    if (/^name\s*,/i.test(line)) continue; // header
    const [name, companyId, snapshot, loc] = line.split(',').map((x) => (x ?? '').trim());
    if (name) out.push({ name, companyId: companyId || undefined, snapshot: snapshot || undefined, loc: loc || undefined });
  }
  return out;
}

// ── main ────────────────────────────────────────────────────────
(async () => {
  try {
    const specs = opt.batch ? parseBatch(opt.batch) : (opt.name || opt.loc ? [{ name: opt.name, loc: opt.loc, companyId: opt.companyId, snapshot: opt.snapshot }] : []);
    if (!specs.length) { console.error('Nothing to do. Pass --name "Client" or --batch file.csv. See header for usage.'); process.exit(1); }
    const token = opt.dryRun ? '' : await mintToken(opt.account);
    const results = [];
    for (const spec of specs) {
      try { results.push(await provisionOne(spec, token)); }
      catch (e) { log(`✗ ${spec.name || spec.loc}: ${e.message}`); results.push({ name: spec.name, error: e.message }); }
    }
    if (opt.json) process.stdout.write(JSON.stringify(results, null, 2) + '\n');
    const ok = results.filter((r) => r.pit || r.skipped || r.dryRun).length;
    log(`\n— ${ok}/${results.length} ok —`);
    if (results.some((r) => r.error)) process.exitCode = 1;
  } catch (e) {
    console.error('✗', e.message);
    process.exit(1);
  }
})();
