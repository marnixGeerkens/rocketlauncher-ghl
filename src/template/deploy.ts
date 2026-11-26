/**
 * Template Sales Factory — deploy primitives (tier 1 only, per PLAN.md).
 *
 * The CLI action in src/cli/index.ts orchestrates: create sub-account from snapshot
 * → mint PIT → upsertCustomValues → uploadLogo → verifyDeployedPages.
 */
import type { Dispatcher } from '../cli/dispatcher.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Tier-1 call with throttle + read-only 429/5xx retry. The custom-value client methods bypass
 * the EnhancedGHLClient retry layer (raw axios), so a 60-value burst would hard-fail
 * on the first 429 without this. 150ms gap keeps us under the 100 req/10s burst cap.
 */
async function call(
  d: Dispatcher,
  tool: string,
  args: Record<string, unknown>,
  attempt = 1,
): Promise<unknown> {
  await sleep(150);
  try {
    const res = await d.dispatch(tool, args, { allowWrite: true, tier: 1 });
    return res.data;
  } catch (e) {
    const msg = (e as Error)?.message ?? '';
    const readOnly = tool.startsWith('get_') ||
      tool === 'official_funnels_getfunnels' || tool === 'official_funnels_getpagesbyfunnelid';
    if (readOnly && attempt < 4 && /\b(?:429|5\d\d)\b|rate.?limit/i.test(msg)) {
      await sleep(1000 * 2 ** attempt);
      return call(d, tool, args, attempt + 1);
    }
    throw e;
  }
}

export interface UpsertResult {
  created: number;
  updated: number;
  unchanged: number;
  /** name -> fieldKey as GHL derived it (read back, never assumed). */
  fieldKeys: Record<string, string>;
}

interface ExistingCv { id: string; name: string; value: string; fieldKey?: string }

/**
 * A custom value containing a raw newline makes GHL's page renderer give up on the
 * WHOLE page: every merge tag on it ships to the browser unsubstituted (live-verified
 * 2026-07-29 — the 9 pages carrying service_N_long / about_text failed, every other page
 * passed). Paragraph breaks therefore travel as <br>, which the template renders as HTML.
 */
export function sanitizeValue(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
}

/** Idempotent: list existing values, create missing, update changed, skip identical. */
export async function upsertCustomValues(
  d: Dispatcher,
  locationId: string,
  values: Record<string, string>,
  log: (line: string) => void,
  dryRun = false,
): Promise<UpsertResult> {
  const listData = (await call(d, 'get_location_custom_values', { locationId })) as {
    customValues?: ExistingCv[];
  };
  const existing = new Map<string, ExistingCv>();
  const ids = new Set<string>();
  if (!Array.isArray(listData?.customValues)) throw new Error('Invalid custom value listing; no writes performed');
  for (const cv of listData.customValues) {
    if (!cv || typeof cv.id !== 'string' || !cv.id || typeof cv.name !== 'string' ||
        !cv.name || typeof cv.value !== 'string' || existing.has(cv.name) || ids.has(cv.id)) {
      throw new Error('Invalid or duplicate custom value listing; no writes performed');
    }
    existing.set(cv.name, cv);
    ids.add(cv.id);
  }

  const res: UpsertResult = { created: 0, updated: 0, unchanged: 0, fieldKeys: {} };
  const entries = Object.entries(values)
    .filter(([k]) => k !== 'schema_version')
    .map(([k, v]) => [k, sanitizeValue(v)] as const);
  for (const [name, value] of entries) {
    const prior = existing.get(name);
    if (prior && prior.value === value) {
      res.unchanged++;
      if (prior.fieldKey) res.fieldKeys[name] = prior.fieldKey;
      continue;
    }
    if (dryRun) {
      log(`   [dry-run] ${prior ? 'update' : 'create'} ${name} = ${value.slice(0, 60)}${value.length > 60 ? '…' : ''}`);
      prior ? res.updated++ : res.created++;
      continue;
    }
    const data = prior
      ? ((await call(d, 'update_location_custom_value', { locationId, customValueId: prior.id, name, value })) as { customValue?: ExistingCv })
      : ((await call(d, 'create_location_custom_value', { locationId, name, value })) as { customValue?: ExistingCv });
    prior ? res.updated++ : res.created++;
    if (data?.customValue?.fieldKey) res.fieldKeys[name] = data.customValue.fieldKey;
  }
  log(`   custom values: ${res.created} created, ${res.updated} updated, ${res.unchanged} unchanged (${entries.length} total)`);
  return res;
}

/** Template form name (as built in the master) → the custom value holding its embed URL. */
const FORM_CV: Record<string, string> = {
  'gratis offerte': 'form_offerte_url',
  contact: 'form_contact_url',
  'gegevens bijwerken': 'form_selfserve_url',
};

/**
 * Resolve the sub-account's own form embed URLs into custom values. Form ids are
 * regenerated on every snapshot import, so the template can only reference them
 * through custom values that this step fills in. Missing forms are skipped (the
 * template falls back to the phone/mail CTA) and reported.
 */
export async function resolveFormUrls(
  d: Dispatcher,
  locationId: string,
  values: Record<string, string>,
  log: (line: string) => void,
): Promise<string[]> {
  const missing: string[] = [];
  try {
    const data = (await call(d, 'get_forms', { locationId, limit: 100, skip: 0 })) as {
      forms?: Array<{ id?: string; _id?: string; name?: string }>;
    };
    const forms = data?.forms ?? [];
    for (const [needle, cv] of Object.entries(FORM_CV)) {
      const hit = forms.find((f) => (f.name ?? '').toLowerCase().includes(needle));
      const id = hit?.id ?? hit?._id;
      if (id) values[cv] = `https://api.leadconnectorhq.com/widget/form/${id}`;
      else missing.push(needle);
    }
    log(`   forms: ${Object.keys(FORM_CV).length - missing.length}/${Object.keys(FORM_CV).length} embed URLs resolved${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`);
  } catch (e) {
    log(`   forms: lookup failed (${(e as Error).message.slice(0, 80)}) — pages fall back to phone/mail CTA`);
    return Object.keys(FORM_CV);
  }
  return missing;
}

/** Upload a logo file to the sub-account media library, return the hosted URL. */
export async function uploadLogo(
  d: Dispatcher,
  locationId: string,
  filePath: string,
): Promise<string> {
  const up = (await call(d, 'upload_media_file', {
    filePath,
    name: 'logo',
    altId: locationId,
    altType: 'location',
  })) as { url?: string; fileId?: string };
  if (up?.url) return up.url;
  // Response `url` is optional on POST /medias/upload-file — fall back to a lookup.
  const files = (await call(d, 'get_media_files', {
    altId: locationId,
    altType: 'location',
    sortBy: 'createdAt',
    sortOrder: 'desc',
    limit: 10,
  })) as { files?: Array<{ _id?: string; id?: string; url?: string }> };
  const hit = (files?.files ?? []).find((f) => (f._id ?? f.id) === up?.fileId) ?? files?.files?.[0];
  if (!hit?.url) throw new Error(`logo uploaded (fileId ${up?.fileId ?? '?'}) but no hosted URL retrievable`);
  return hit.url;
}

export interface PageCheck {
  pageId: string;
  name: string;
  url: string;
  ok: boolean;
  unresolved: string[];
  error?: string;
}

/**
 * Fetch every funnel page's SSR preview HTML and assert zero unresolved
 * {{ custom_values.* }} merge tags. Preview URL pattern live-verified 2026-07-29:
 * bare GET on sites.leadconnectorhq.com/preview/{pageId} returns resolved SSR HTML.
 */
export async function verifyDeployedPages(
  d: Dispatcher,
  locationId: string,
  log: (line: string) => void,
  /** When given, every page must actually contain these strings (catches values that
   *  resolved to empty — GHL substitutes an unset custom value with nothing at all). */
  mustContain: string[] = [],
): Promise<PageCheck[]> {
  // Official spec path (/funnels/funnel/list) — the legacy /funnels/ path 401s
  // ("route is not yet supported by the IAM Service"). Response: { data: { funnels: [] } }.
  const funnelsData = (await call(d, 'official_funnels_getfunnels', { locationId })) as {
    data?: { funnels?: Array<{ _id?: string; id?: string; name?: string }> };
  };
  const funnels = funnelsData?.data?.funnels ?? [];
  const checks: PageCheck[] = [];
  for (const f of funnels) {
    const funnelId = f._id ?? f.id;
    if (!funnelId) continue;
    // Response: { data: [ {_id, name, stepId} ] }, hard cap limit=20 → paginate.
    const pages: Array<{ _id?: string; id?: string; name?: string }> = [];
    for (let offset = 0; ; offset += 20) {
      const pagesData = (await call(d, 'official_funnels_getpagesbyfunnelid', { funnelId, locationId, limit: 20, offset })) as
        { data?: Array<{ _id?: string; id?: string; name?: string }> };
      const batch = pagesData?.data ?? [];
      pages.push(...batch);
      if (batch.length < 20) break;
    }
    for (const p of pages) {
      const pageId = p._id ?? p.id;
      if (!pageId) continue;
      const url = `https://sites.leadconnectorhq.com/preview/${pageId}`;
      try {
        const resp = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (rlu-ghl verify)' }, redirect: 'follow' });
        const html = await resp.text();
        const unresolved = [...new Set([...html.matchAll(/\{\{\s*custom_values\.[\w.-]+\s*\}\}/g)].map((m) => m[0]))];
        const absent = mustContain.filter((s) => s && !html.includes(s));
        const errors = [
          resp.ok ? '' : `HTTP ${resp.status}`,
          absent.length ? `missing on page: ${absent.join(' | ')}` : '',
        ].filter(Boolean).join('; ');
        checks.push({ pageId, name: p.name ?? pageId, url, ok: resp.ok && unresolved.length === 0 && absent.length === 0, unresolved, error: errors || undefined });
      } catch (e) {
        checks.push({ pageId, name: p.name ?? pageId, url, ok: false, unresolved: [], error: (e as Error).message });
      }
    }
  }
  const bad = checks.filter((c) => !c.ok);
  log(`   verified ${checks.length} page(s) across ${funnels.length} funnel(s) — ${bad.length} problem(s)`);
  return checks;
}

/** Poll until the snapshot finishes importing into the new location. Tolerant: the
 *  status endpoints are outside the official spec, so a 404 degrades to a fixed wait. */
export async function waitForSnapshotImport(
  agencyD: Dispatcher,
  companyId: string,
  snapshotId: string,
  locationId: string,
  log: (line: string) => void,
  maxWaitMs = 300_000,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    try {
      const data = (await call(agencyD, 'get_latest_snapshot_push', { companyId, snapshotId, locationId })) as
        { status?: string; data?: { status?: string } };
      const status = data?.status ?? data?.data?.status;
      log(`   snapshot import status: ${status ?? JSON.stringify(data).slice(0, 80)}`);
      if (status && /complete|success|finished/i.test(status)) return;
    } catch (e) {
      // Endpoint is unofficial — fall back to a fixed grace period once.
      log(`   snapshot status unavailable (${(e as Error).message.slice(0, 80)}) — waiting 90s grace`);
      await sleep(90_000);
      return;
    }
    await sleep(10_000);
  }
  log('   snapshot import: max wait reached, continuing');
}
