/**
 * `rlu-ghl kit export` — read-only. Dumps every asset type of a live location into one JSON file
 * per type (+ manifest.json). Config only: no contacts, conversations, opportunities or messages.
 * Secrets and personal data are stripped by ./strip.ts before anything touches the disk.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { redactText } from '../cli/config.js';
import { listAgents, getAgent } from '../tier2/agents.js';
import { listDashboards, getDashboard } from '../tier2/dashboards.js';
import { getSuperAgent, listSuperAgents } from '../tier2/super-agents.js';
import { getVibeProject, listVibeProjects, pullVibeFiles } from '../tier2/vibe.js';
import { getVoiceAgent, listVoiceAgents } from '../voice-ai.js';
import type { KitContext } from './context.js';
import { emptyReport, sanitize, stripCustomValues, tokenizeIds, type SecretPlaceholder, type CustomValueIn } from './strip.js';
import { ASSET_ORDER, KIT_FORMAT, KIT_VERSION, type AssetType, type Manifest, type ManifestEntry } from './types.js';

type Rec = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Exported { items: unknown[]; notes?: string[]; placeholders?: SecretPlaceholder[] }
interface Spec { type: AssetType; tier: 1 | 2; needs: 'pit' | 'session' | 'none'; run(ctx: KitContext): Promise<Exported> }

const arr = (r: unknown, ...keys: string[]): Rec[] => {
  const o = r as Rec;
  for (const k of keys) {
    const v = o?.[k] ?? o?.data?.[k];
    if (Array.isArray(v)) return v;
  }
  return Array.isArray(r) ? (r as Rec[]) : Array.isArray(o?.data) ? o.data : [];
};

export async function mapLimit<T, R>(list: T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (next < list.length) { const i = next++; out[i] = await fn(list[i], i); }
  }));
  return out;
}

const pick = (o: Rec, keys: string[]): Rec => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
const omit = (o: Rec, keys: string[]): Rec => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const NOISE = ['__v', 'createdAt', 'updatedAt', 'dateAdded', 'dateUpdated', 'deleted', 'deletedAt', 'versionHistory', 'previewSnapshot', 'traceId'];

/** Per-item failures never abort a type: they are counted in notes. */
async function each<T>(list: T[], fn: (x: T) => Promise<unknown>, notes: string[], label: string, limit = 4): Promise<unknown[]> {
  let failed = 0;
  const res = await mapLimit(list, limit, async (x) => {
    try { return await fn(x); } catch (e) { failed++; if (failed <= 3) notes.push(`${label}: ${redactText((e as Error).message).slice(0, 160)}`); return undefined; }
  });
  if (failed) notes.push(`${label}: ${failed} of ${list.length} failed`);
  return res.filter((x) => x !== undefined);
}

const VIBE_MAX_BYTES = 400_000;
/** AI Studio source files that are not worth versioning: chunked binaries, lockfiles, build output, huge files. */
export function vibeSkipReason(path: string, bytes: number): string | undefined {
  if (/\.b64$/i.test(path)) return 'binary asset chunk';
  if (/(^|\/)(bun\.lockb?|yarn\.lock|pnpm-lock\.yaml|package-lock\.json|[^/]+\.lock)$/i.test(path)) return 'lockfile';
  if (/(^|\/)(node_modules|dist|\.output)\//.test(path)) return 'build output';
  if (bytes > VIBE_MAX_BYTES) return 'file over size cap';
  return undefined;
}

const SPECS: Spec[] = [
  { type: 'tags', tier: 1, needs: 'pit', async run(c) {
    return { items: arr(await c.t1('get_location_tags'), 'tags').map((t) => ({ id: t.id, name: t.name })) };
  } },
  { type: 'custom-fields', tier: 1, needs: 'pit', async run(c) {
    return { items: arr(await c.t1('get_location_custom_fields', { model: 'all' }), 'customFields').map((f) => omit(f, NOISE)) };
  } },
  { type: 'custom-values', tier: 1, needs: 'pit', async run(c) {
    const raw = arr(await c.t1('get_location_custom_values'), 'customValues').map((v) => omit(v, NOISE)) as CustomValueIn[];
    const { values, placeholders } = stripCustomValues(raw);
    return { items: values, placeholders };
  } },
  { type: 'pipelines', tier: 1, needs: 'pit', async run(c) {
    return { items: arr(await c.t1('get_pipelines'), 'pipelines').map((p) => omit(p, NOISE)) };
  } },
  { type: 'calendars', tier: 1, needs: 'pit', async run(c) {
    const cals = arr(await c.t1('get_calendars'), 'calendars').map((x) => omit(x, NOISE));
    return { items: cals, notes: ['calendar groups, team members and availability are exported as returned; users are dropped'] };
  } },
  { type: 'knowledge-bases', tier: 1, needs: 'pit', async run(c) {
    const kbs = arr(await c.pit('GET', `/knowledge-bases/?locationId=${c.loc}`), 'knowledgeBases');
    const notes: string[] = [];
    const items = await each(kbs, async (kb) => {
      let faqs: Rec[] = [];
      try { faqs = arr(await c.pit('GET', `/knowledge-bases/faqs?locationId=${c.loc}&knowledgeBaseId=${kb.id}`), 'faqs'); } catch (e) { notes.push(`faqs for ${kb.name}: ${redactText((e as Error).message).slice(0, 120)}`); }
      return { ...omit(kb, NOISE), faqs: faqs.map((f) => ({ question: f.question, answer: f.answer })) };
    }, notes, 'knowledge base');
    notes.push('crawler/website sources and uploaded documents are not exported (FAQs only)');
    return { items, notes };
  } },
  { type: 'forms', tier: 1, needs: 'pit', async run(c) {
    const forms = arr(await c.t1('get_forms'), 'forms').map((f) => omit(f, NOISE));
    return { items: forms, notes: ['public API returns form metadata only; form field layouts cannot be read or created, rebuild forms by name'] };
  } },
  { type: 'funnels', tier: 2, needs: 'session', async run(c) {
    const funnels: Rec[] = [];
    for (let off = 0; ; off += 100) {
      const page = arr(await c.bk('GET', `/funnels/funnel/list?locationId=${c.loc}&limit=100&offset=${off}`), 'funnels');
      funnels.push(...page);
      if (page.length < 100) break;
    }
    const notes: string[] = [];
    const items = await each(funnels, async (f) => {
      const pages = arr(await c.bk('GET', `/funnels/page/list?locationId=${c.loc}&funnelId=${f._id}`));
      const outPages = await each(pages, async (p) => {
        const pageData = await c.bk('GET', `/funnels/builder/page/data?pageId=${p._id}`);
        return { id: p._id, stepId: p.stepId, name: p.name, url: p.url, templateType: p.templateType, pageData };
      }, notes, `funnel "${f.name}" page`, 3);
      return { id: f._id, name: f.name, type: f.type, url: f.url, steps: f.steps, pages: outPages };
    }, notes, 'funnel', 2);
    notes.push('native pages need one builder Ctrl+S compile after import to render (see docs/tier2-funnel-builder.md)');
    return { items, notes };
  } },
  { type: 'workflow-folders', tier: 2, needs: 'session', async run(c) {
    const r = (await c.bk('GET', `/workflow/${c.loc}/directory`)) as Rec;
    const rows = arr(r, 'rows').filter((x) => x.type === 'directory' && !x.deleted);
    return { items: rows.map((x) => ({ id: x._id ?? x.id, name: x.name, parentId: x.parentId ?? null })) };
  } },
  { type: 'workflows', tier: 2, needs: 'session', async run(c) {
    const list = arr(await c.bk('GET', `/workflow/${c.loc}`)).filter((w) => w.type !== 'directory' && !w.deleted);
    const notes: string[] = [];
    const items = await each(list, async (w) => {
      const id = w._id ?? w.id;
      const det = (await c.bk('GET', `/workflow/${c.loc}/${id}`)) as Rec;
      let templates: unknown[] = Array.isArray(det.workflowData?.templates) ? det.workflowData.templates : [];
      if (!templates.length && det.fileUrl) {
        const r = await fetch(det.fileUrl);
        if (r.ok) { const j = (await r.json()) as Rec; templates = Array.isArray(j.templates) ? j.templates : []; }
      }
      const trg = arr(await c.bk('GET', `/workflow/${c.loc}/trigger?workflowId=${id}`));
      return {
        id, name: w.name, status: w.status, parentId: w.parentId ?? null, version: det.version,
        allowMultiple: det.allowMultiple, allowMultipleOpportunity: det.allowMultipleOpportunity, stopOnResponse: det.stopOnResponse,
        autoMarkAsRead: det.autoMarkAsRead, removeContactFromLastStep: det.removeContactFromLastStep, timezone: det.timezone,
        templates,
        triggers: trg.filter((t) => !t.deleted).map((t) => omit(t, ['workflow_id', 'location_id', 'date_added', 'date_updated', 'deleted', 'last_conditions_change_at', 'active', ...NOISE])),
      };
    }, notes, 'workflow', 5);
    notes.push('workflows import as DRAFT; connect integrations/numbers/domains, then publish by hand');
    return { items, notes };
  } },
  { type: 'super-agents', tier: 2, needs: 'session', async run(c) {
    const list = await listSuperAgents(c.loc, c.t2);
    const notes: string[] = [];
    const items = await each(list, async (a) => {
      const full = await getSuperAgent(c.loc, a.id, c.t2);
      return { id: a.id, name: a.name, status: full.status, hasPublishedVersion: full.hasPublishedVersion, config: full.config };
    }, notes, 'super agent', 4);
    notes.push('plugin/MCP connections (marketplace app accounts) are account-bound: reconnect them after import');
    return { items, notes };
  } },
  { type: 'voice-agents', tier: 2, needs: 'session', async run(c) {
    const list = await listVoiceAgents(c.loc, c.t2);
    const notes: string[] = [];
    const items = await each(list, async (a) => ({ id: a.id, language: a.language, voiceId: a.voiceId, ...omit(await getVoiceAgent(a.id, c.loc, c.t2), NOISE) }), notes, 'voice agent', 4);
    return { items, notes };
  } },
  { type: 'conversation-ai', tier: 1, needs: 'pit', async run(c) {
    const r = await c.pit('GET', '/conversation-ai/agents/search');
    return { items: arr(r, 'agents').map((a) => omit(a, NOISE)), notes: ['export only: no importer'] };
  } },
  { type: 'agent-studio', tier: 2, needs: 'session', async run(c) {
    const list = await listAgents(c.loc, c.t2);
    const notes: string[] = [];
    const items = await each(list, async (a) => ({ id: a.id, ...omit((await getAgent(c.loc, a.id, c.t2)) as Rec, NOISE) }), notes, 'agent studio agent', 4);
    return { items, notes: [...notes, 'classic Agent Studio agents; the 38 "agent studio" agents of the Master Snapshot are Super Agents (see super-agents)'] };
  } },
  { type: 'courses', tier: 2, needs: 'session', async run(c) {
    const base = `/membership/locations/${c.loc}`;
    const products = arr(await c.svc('GET', `${base}/products`), 'products');
    const cats = arr(await c.svc('GET', `${base}/categories`), 'categories');
    const notes: string[] = [];
    const items = await each(products, async (p) => {
      const mods = cats.filter((x) => x.productId === p.id).sort((a, b) => (a.sequenceNo ?? 0) - (b.sequenceNo ?? 0));
      const modules = await each(mods, async (m) => {
        const posts = arr(await c.svc('GET', `${base}/posts?category_id=${m.id}`), 'posts').sort((a, b) => (a.sequenceNo ?? 0) - (b.sequenceNo ?? 0));
        return {
          id: m.id, title: m.title, description: m.description, visibility: m.visibility, dripDays: m.dripDays, sequenceNo: m.sequenceNo,
          lessons: posts.map((l) => ({ id: l.id, title: l.title, description: l.description, contentType: l.contentType, visibility: l.visibility, sequenceNo: l.sequenceNo })),
        };
      }, notes, `course "${p.title}" module`, 3);
      return { id: p.id, title: p.title, description: p.description, posterImage: p.posterImage, customCss: p.customCss, customJs: p.customJs, customHeader: p.customHeader, customFooter: p.customFooter, modules };
    }, notes, 'course', 2);
    notes.push('lesson text/HTML only; uploaded videos, files and offers are not exported');
    return { items, notes };
  } },
  { type: 'rentals', tier: 2, needs: 'session', async run(c) {
    const items: unknown[] = [];
    for (const industryType of ['rental', 'service']) {
      const cats = arr(await c.svc('GET', `/calendars/service-categories?locationId=${c.loc}&industryType=${industryType}`), 'serviceCategories');
      const svcs = arr(await c.svc('GET', `/calendars/services?locationId=${c.loc}&industryType=${industryType}`), 'services');
      for (const x of cats) items.push({ kind: 'category', industryType, ...omit(x, [...NOISE, 'associationId', 'associationType']) });
      for (const x of svcs) items.push({ kind: 'service', industryType, ...omit(x, NOISE) });
    }
    return { items, notes: ['image URLs point at the source media library; re-upload if the source account is closed'] };
  } },
  { type: 'dashboards', tier: 2, needs: 'session', async run(c) {
    const { dashboards } = await listDashboards(c.loc, c.t2);
    const notes: string[] = [];
    const items = await each(dashboards.filter((d) => !d.shared), async (d) => {
      const det = await getDashboard(c.loc, d.id, c.t2);
      return { id: d.id, title: d.title, isDefault: d.isDefault, dashboard: det.dashboard, widgets: det.widgets, dashboardWidgets: det.dashboardWidgets };
    }, notes, 'dashboard', 3);
    return { items, notes: [...notes, 'import creates an empty dashboard per entry; widget layout is exported but not replayed'] };
  } },
  { type: 'vibe-projects', tier: 2, needs: 'session', async run(c) {
    const list = await listVibeProjects(c.loc, c.t2);
    const notes: string[] = [];
    const items = await each(list, async (p) => {
      const meta = (await getVibeProject(c.loc, p.id, c.t2)) as Rec;
      const all = await pullVibeFiles(c.loc, p.id, c.t2);
      const files = all.filter((f) => !vibeSkipReason(f.path, f.content.length));
      const skippedFiles = all.map((f) => ({ path: f.path, bytes: f.content.length, reason: vibeSkipReason(f.path, f.content.length) })).filter((f) => f.reason);
      return { id: p.id, name: p.name, slug: p.slug, settings: pick(meta, ['tech_stack', 'description']), files, ...(skippedFiles.length ? { skippedFiles } : {}) };
    }, notes, 'AI studio project', 3);
    const skippedBytes = items.reduce((n: number, it) => n + ((it as Rec).skippedFiles ?? []).reduce((m: number, f: Rec) => m + f.bytes, 0), 0);
    notes.push(`skipped ${(skippedBytes / 1e6).toFixed(1)} MB of binary asset chunks (*.b64), lockfiles, build output and files over ${VIBE_MAX_BYTES / 1000} KB; each project lists them under skippedFiles. Re-upload media after import`);
    notes.push('project secrets/env values are never exported; set them again after import');
    return { items, notes };
  } },
  { type: 'design-kit', tier: 1, needs: 'pit', async run(c) {
    return { items: arr(await c.pit('GET', `/brand-boards/${c.loc}`), 'brandBoards').map((b) => omit(b, NOISE)), notes: ['export only: no importer'] };
  } },
];

const SKIP_REASONS: Partial<Record<AssetType, string>> = {
  'review-settings': 'public API review-settings endpoints return 404 (get_review_links/get_review_widget_settings); set review links/widget by hand',
  'contact-views': 'no readable endpoint identified for the contact detail view layout (UI-only); recreate by hand',
};

export interface ExportOptions {
  out: string;
  companyId?: string;
  only?: string[];
  name?: string;
  snapshot?: string;
}

const pretty = new Set<AssetType>(['tags', 'custom-fields', 'custom-values', 'pipelines', 'calendars', 'forms', 'workflow-folders', 'super-agents', 'voice-agents', 'courses', 'rentals', 'knowledge-bases']);

export async function exportKit(ctx: KitContext, o: ExportOptions, log: (s: string) => void = () => {}): Promise<Manifest> {
  mkdirSync(o.out, { recursive: true });
  const report = emptyReport();
  const placeholders: SecretPlaceholder[] = [];
  const assets: ManifestEntry[] = [];
  const only = o.only?.length ? new Set(o.only) : undefined;

  for (const type of ASSET_ORDER) {
    if (only && !only.has(type)) continue;
    const spec = SPECS.find((s) => s.type === type);
    if (!spec) { assets.push({ type, count: 0, status: 'skipped', reason: SKIP_REASONS[type] ?? 'no exporter' }); continue; }
    if (spec.needs === 'pit' && !ctx.hasPit) { assets.push({ type, tier: spec.tier, count: 0, status: 'skipped', reason: `no Tier-1 PIT for ${ctx.loc}` }); continue; }
    if (spec.needs === 'session' && !ctx.hasSession) { assets.push({ type, tier: spec.tier, count: 0, status: 'skipped', reason: 'no Tier-2 session (run `rlu-ghl auth refresh`)' }); continue; }
    try {
      log(`export ${type} …`);
      const res = await spec.run(ctx);
      if (res.placeholders) placeholders.push(...res.placeholders);
      const clean = tokenizeIds(sanitize(res.items, report), { locationId: ctx.loc, companyId: o.companyId });
      const file = `${type}.json`;
      const body = { type, count: clean.length, items: clean };
      writeFileSync(join(o.out, file), JSON.stringify(body, null, pretty.has(type) ? 2 : undefined) + '\n', 'utf8');
      assets.push({ type, file, count: clean.length, tier: spec.tier, status: 'exported', ...(res.notes?.length ? { notes: res.notes } : {}) });
    } catch (e) {
      assets.push({ type, tier: spec.tier, count: 0, status: 'failed', reason: redactText((e as Error).message).slice(0, 240) });
    }
  }

  const manifest: Manifest = {
    format: KIT_FORMAT,
    version: KIT_VERSION,
    ...(o.name ? { name: o.name } : {}),
    exportedAt: new Date().toISOString(),
    source: { locationId: ctx.loc, ...(o.companyId ? { companyId: o.companyId } : {}), ...(o.snapshot ? { snapshot: o.snapshot } : {}) },
    tool: 'rlu-ghl kit export',
    assets,
    secretPlaceholders: placeholders,
    stripped: report,
    note: 'Config only. No contacts, conversations, opportunities or messages. Secrets, emails and phone numbers are replaced by placeholders.',
  };
  writeFileSync(join(o.out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return manifest;
}
