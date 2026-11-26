/**
 * `rlu-ghl kit import` — rebuild a kit in a target location, in dependency order:
 *   tags / custom fields / custom values -> pipelines / calendars / knowledge bases -> forms / funnels
 *   -> workflow folders / workflows (ids remapped) -> agents / courses / rentals / dashboards / AI studio.
 *
 * Dry-run by default: reads the target to decide create-vs-exists and prints the plan, writes nothing.
 * Real writes only when the context gate is open (--yes --confirm) and every write is audited.
 * Existing assets are matched by name and never overwritten; their ids still feed the id map.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { redactText } from '../cli/config.js';
import { createFolder } from '../tier2/folders.js';
import { persistSteps, type TemplateStep, type TriggerInput } from '../tier2/inject.js';
import { resolveCompanyId, buildSuperAgent, updateSuperAgent, listSuperAgents, type SuperAgentConfig } from '../tier2/super-agents.js';
import { createVibeProject, editVibeCode, listVibeProjects } from '../tier2/vibe.js';
import { createDashboard, listDashboards } from '../tier2/dashboards.js';
import { listVoiceAgents } from '../voice-ai.js';
import { createWorkflow } from '../tier2/workflows.js';
import type { KitContext } from './context.js';
import { collectIds, makeRemapper, unresolvedRefs, type IdMap } from './remap.js';
import { COMPANY_TOKEN, LOCATION_TOKEN } from './strip.js';
import { ASSET_ORDER, type AssetType, type Manifest } from './types.js';

type Rec = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Action = 'create' | 'created' | 'exists' | 'manual' | 'unsupported' | 'failed';
export interface Row { name: string; action: Action; note?: string }
export interface TypeResult { type: AssetType; tier?: 1 | 2; rows: Row[]; notes: string[]; blocked?: string }
export interface Plan {
  dryRun: boolean;
  location: string;
  kit?: string;
  types: TypeResult[];
  unresolved: Array<{ assetType: string; refs: number; usedBy: number }>;
  errors: number;
}
export interface ImportOptions { dir: string; manifest: Manifest; companyId?: string; only?: string[]; write: boolean }

export interface Env {
  ctx: KitContext;
  idmap: IdMap;
  remap: <T>(v: T) => T;
  dry: boolean;
  /** read-only pass over a type that is NOT being imported, only to feed the id map (existing assets matched by name) */
  mapOnly?: boolean;
  companyId?: string;
  loaded: Map<AssetType, Rec[]>;
  rebuild(): void;
}

const arr = (r: unknown, ...keys: string[]): Rec[] => {
  const o = r as Rec;
  for (const k of keys) { const v = o?.[k] ?? o?.data?.[k]; if (Array.isArray(v)) return v; }
  return Array.isArray(r) ? (r as Rec[]) : [];
};
const low = (s: unknown): string => String(s ?? '').trim().toLowerCase();
const pick = (o: Rec, keys: string[]): Rec => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
/** Retry a call that races a just-created page (eventual consistency), backing off 1.5s, 3s, ... up to 8 tries. */
export async function whilePageSettles<T>(fn: () => Promise<T>, waitMs = 1500): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= 7 || !/does not exist or is deleted/i.test((e as Error).message)) throw e;
      await new Promise((r) => setTimeout(r, waitMs * (i + 1)));
    }
  }
}
/** A cloned/custom voice of the source account does not exist in the target: create the agent with the default voice instead. */
export async function retryWithoutVoice<T>(fn: (args: Rec) => Promise<T>, args: Rec): Promise<T> {
  try { return await fn(args); } catch (e) {
    if (!args.voiceId || !/voice id is invalid/i.test((e as Error).message)) throw e;
    const { voiceId: _dropped, ...rest } = args; // eslint-disable-line @typescript-eslint/no-unused-vars
    return fn(rest);
  }
}
const errMsg = (e: unknown): string => redactText((e as Error)?.message ?? String(e)).slice(0, 200);

interface EachOpts {
  name(it: Rec): string;
  existing(it: Rec): string | undefined;
  create?(it: Rec): Promise<string | undefined>;
  manual?(it: Rec): string | undefined;
  /** extra id-map entries after exists/create (stages, field keys) */
  after?(it: Rec, newId: string): void;
  /** how many creates run at once (default 1); the id map and row order stay deterministic */
  concurrency?: number;
}

export async function eachItem(env: Env, items: Rec[], o: EachOpts): Promise<Row[]> {
  const rows: Row[] = new Array(items.length);
  const one = async (i: number): Promise<void> => {
    const it = items[i];
    const name = o.name(it);
    const src = String(it.id ?? it._id ?? '');
    const ex = o.existing(it);
    if (ex) { if (src) env.idmap.set(src, ex); o.after?.(it, ex); env.rebuild(); rows[i] = { name, action: 'exists' }; return; }
    const manual = o.manual?.(it);
    if (manual) { rows[i] = { name, action: 'manual', note: manual }; return; }
    if (env.dry) {
      if (src && !env.mapOnly) env.idmap.set(src, `PLANNED_${src}`);
      env.rebuild();
      rows[i] = { name, action: 'create' };
      return;
    }
    try {
      const id = await o.create!(it);
      if (src && id) { env.idmap.set(src, id); o.after?.(it, id); env.rebuild(); }
      rows[i] = { name, action: 'created' };
    } catch (e) {
      rows[i] = { name, action: 'failed', note: errMsg(e) };
    }
  };
  let next = 0;
  const worker = async (): Promise<void> => { while (next < items.length) await one(next++); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(o.concurrency ?? 1, items.length)) }, worker));
  return rows;
}

type Importer = (env: Env, items: Rec[]) => Promise<{ rows: Row[]; notes?: string[] }>;
interface ImporterSpec { tier: 1 | 2; needs: 'pit' | 'session'; run: Importer }

const exportOnly = (why: string): Importer => async (_env, items) => ({
  rows: items.map((it) => ({ name: String(it.name ?? it.title ?? it.id ?? '?'), action: 'unsupported' as Action, note: why })),
});

// ───────────────────────── importers ─────────────────────────

const IMPORTERS: Partial<Record<AssetType, ImporterSpec>> = {
  tags: { tier: 1, needs: 'pit', async run(env, items) {
    const have = new Map(arr(await env.ctx.t1('get_location_tags'), 'tags').map((t) => [low(t.name), String(t.id)]));
    const rows = await eachItem(env, items, {
      name: (t) => t.name,
      existing: (t) => have.get(low(t.name)),
      create: async (t) => {
        const r = (await env.ctx.write('create_tag', { name: t.name }, () => env.ctx.t1('create_location_tag', { name: t.name }, { write: true }))) as Rec;
        return String(r?.tag?.id ?? r?.tag?._id ?? '');
      },
    });
    return { rows };
  } },

  'custom-fields': { tier: 1, needs: 'pit', async run(env, items) {
    const have = arr(await env.ctx.t1('get_location_custom_fields', { model: 'all' }), 'customFields');
    const byKey = new Map(have.map((f) => [low(f.fieldKey), f]));
    const byName = new Map(have.map((f) => [`${low(f.model)}|${low(f.name)}`, f]));
    const notes: string[] = [];
    const rows = await eachItem(env, items.filter((f) => f.documentType !== 'folder' && !f.standard), {
      name: (f) => `${f.model}: ${f.name}`,
      existing: (f) => { const h = byKey.get(low(f.fieldKey)) ?? byName.get(`${low(f.model)}|${low(f.name)}`); return h ? String(h.id) : undefined; },
      create: async (f) => {
        const args = { ...pick(f, ['name', 'dataType', 'placeholder', 'model', 'position']), ...(f.picklistOptions ? { options: f.picklistOptions } : {}) };
        const r = (await env.ctx.write('create_custom_field', args, () => env.ctx.t1('create_location_custom_field', args, { write: true }))) as Rec;
        const cf = r?.customField ?? {};
        if (cf.fieldKey && f.fieldKey && cf.fieldKey !== f.fieldKey) env.idmap.set(String(f.fieldKey), String(cf.fieldKey));
        return String(cf.id ?? '');
      },
    });
    const skipped = items.length - rows.length;
    if (skipped) notes.push(`${skipped} field folder(s)/standard field(s) skipped (folders cannot be created via the public API; fields land ungrouped)`);
    return { rows, notes };
  } },

  'custom-values': { tier: 1, needs: 'pit', async run(env, items) {
    const have = new Map(arr(await env.ctx.t1('get_location_custom_values'), 'customValues').map((v) => [low(v.name), v]));
    const rows = await eachItem(env, items, {
      name: (v) => v.name,
      existing: (v) => { const h = have.get(low(v.name)); return h ? String(h.id) : undefined; },
      create: async (v) => {
        const args = { name: v.name, value: v.value ?? '' };
        const r = (await env.ctx.write('create_custom_value', { name: v.name }, () => env.ctx.t1('create_location_custom_value', args, { write: true }))) as Rec;
        return String(r?.customValue?.id ?? '');
      },
    });
    const todo = items.filter((v) => String(v.value).startsWith('<SET_ME:')).length;
    return { rows, notes: todo ? [`${todo} value(s) hold a <SET_ME:name> placeholder: set the real value in Settings > Custom Values`] : [] };
  } },

  pipelines: { tier: 2, needs: 'session', async run(env, items) {
    const have = new Map(arr(await env.ctx.t1('get_pipelines'), 'pipelines').map((p) => [low(p.name), p]));
    const rows = await eachItem(env, items, {
      name: (p) => `${p.name} (${(p.stages ?? []).length} stages)`,
      existing: (p) => {
        const h = have.get(low(p.name));
        if (!h) return undefined;
        const stageByName = new Map<string, string>((h.stages ?? []).map((s: Rec): [string, string] => [low(s.name), String(s.id)]));
        for (const s of p.stages ?? []) { const m = stageByName.get(low(s.name)); if (m) env.idmap.set(String(s.id), m); }
        return String(h.id);
      },
      create: async (p) => {
        const stages = ((p.stages ?? []) as Rec[]).map((s, i) => ({ name: s.name, position: s.position ?? i }));
        const r = (await env.ctx.write('create_pipeline', { name: p.name }, () => env.ctx.svc('POST', '/opportunities/pipelines', { locationId: env.ctx.loc, name: p.name, showInFunnel: p.showInFunnel ?? true, showInPieChart: p.showInPieChart ?? true, stages }))) as Rec;
        const made = (r.pipeline ?? r) as Rec;
        const byName = new Map<string, string>(((made.stages ?? []) as Rec[]).map((s): [string, string] => [low(s.name), String(s.id)]));
        for (const s of (p.stages ?? []) as Rec[]) { const m = byName.get(low(s.name)); if (m) env.idmap.set(String(s.id), m); }
        return String(made.id ?? '');
      },
    });
    return { rows };
  } },

  calendars: { tier: 1, needs: 'pit', async run(env, items) {
    const have = new Map(arr(await env.ctx.t1('get_calendars'), 'calendars').map((c) => [low(c.name), String(c.id)]));
    // round_robin calendars need a team member; the kit carries none (user ids are stripped), so use the target's users
    let users: string[] | undefined;
    const KEYS = ['name', 'description', 'calendarType', 'eventTitle', 'eventColor', 'slotDuration', 'slotDurationUnit', 'slotInterval', 'slotIntervalUnit',
      'slotBuffer', 'slotBufferUnit', 'preBuffer', 'preBufferUnit', 'appointmentPerSlot', 'appointmentPerDay', 'autoConfirm', 'allowReschedule',
      'allowCancellation', 'isActive', 'enableRecurring', 'googleInvitationEmails', 'openHours', 'formSubmitType', 'formSubmitThanksMessage', 'consentLabel'];
    const downgraded: string[] = [];
    const rows = await eachItem(env, items, {
      name: (c) => c.name,
      existing: (c) => have.get(low(c.name)),
      create: async (c) => {
        const body: Rec = { locationId: env.ctx.loc, ...env.remap(pick(c, KEYS)) };
        if (body.calendarType === 'round_robin') {
          const team = (users ??= arr(await env.ctx.pit('GET', `/users/?locationId=${env.ctx.loc}`), 'users').map((u) => String(u.id)));
          if (team.length) body.teamMembers = team.map((userId) => ({ userId, priority: 0.5, meetingLocation: '', isPrimary: team[0] === userId, selected: true }));
          else { body.calendarType = 'event'; downgraded.push(c.name); } // ponytail: no users in target, plain event calendar is the closest valid type
        }
        const r = (await env.ctx.write('create_calendar', { name: c.name }, () => env.ctx.pit('POST', '/calendars/', body))) as Rec;
        return String(r?.calendar?.id ?? r?.id ?? '');
      },
    });
    return { rows, notes: ['team members/users are not copied: assign them in the calendar settings', ...(downgraded.length ? [`${downgraded.length} round-robin calendar(s) created as plain "event" calendars because the target has no users: ${downgraded.join(', ')}`] : [])] };
  } },

  'knowledge-bases': { tier: 1, needs: 'pit', async run(env, items) {
    const have = new Map(arr(await env.ctx.pit('GET', `/knowledge-bases/?locationId=${env.ctx.loc}`), 'knowledgeBases').map((k) => [low(k.name), String(k.id)]));
    const rows = await eachItem(env, items, {
      name: (k) => `${k.name} (${(k.faqs ?? []).length} FAQs)`,
      existing: (k) => have.get(low(k.name)),
      create: async (k) => {
        const r = (await env.ctx.write('create_knowledge_base', { name: k.name }, () => env.ctx.pit('POST', '/knowledge-bases/', { locationId: env.ctx.loc, name: k.name }))) as Rec;
        const id = String((r.data ?? r).id ?? '');
        if (id) have.set(low(k.name), id); // FAQs of a just-created KB are loaded below
        return id;
      },
    });
    // existing KBs: add the FAQs whose question is not there yet
    let added = 0;
    for (const k of items) {
      const id = have.get(low(k.name));
      if (!id || !k.faqs?.length) continue;
      const cur = new Set(arr(await env.ctx.pit('GET', `/knowledge-bases/faqs?locationId=${env.ctx.loc}&knowledgeBaseId=${id}`), 'faqs').map((f) => low(f.question)));
      for (const f of k.faqs as Rec[]) {
        if (cur.has(low(f.question))) continue;
        added++;
        if (!env.dry) {
          try { await env.ctx.write('create_faq', { kb: k.name }, () => env.ctx.pit('POST', '/knowledge-bases/faqs', { locationId: env.ctx.loc, knowledgeBaseId: id, question: f.question, answer: f.answer })); }
          catch (e) { rows.push({ name: `FAQ: ${String(f.question).slice(0, 40)}`, action: 'failed', note: errMsg(e) }); }
        }
      }
    }
    return { rows, notes: [`${added} missing FAQ(s) ${env.dry ? 'would be' : 'were'} added to existing knowledge bases`] };
  } },

  forms: { tier: 1, needs: 'pit', async run(env, items) {
    const have = new Map(arr(await env.ctx.t1('get_forms'), 'forms').map((f) => [low(f.name), String(f._id ?? f.id)]));
    const rows = await eachItem(env, items, {
      name: (f) => f.name,
      existing: (f) => have.get(low(f.name)),
      manual: (f) => `form layouts are not readable/creatable via any known endpoint: rebuild "${f.name}" by hand`,
    });
    return { rows };
  } },

  funnels: { tier: 2, needs: 'session', async run(env, items) {
    const have = new Map<string, string>();
    for (let off = 0; ; off += 100) {
      const page = arr(await env.ctx.bk('GET', `/funnels/funnel/list?locationId=${env.ctx.loc}&limit=100&offset=${off}`), 'funnels');
      for (const f of page) have.set(`${low(f.type)}|${low(f.name)}`, String(f._id));
      if (page.length < 100) break;
    }
    const rows = await eachItem(env, items, {
      name: (f) => `${f.type}: ${f.name} (${(f.pages ?? []).length} pages)`,
      existing: (f) => have.get(`${low(f.type)}|${low(f.name)}`),
      create: async (f) => {
        const made = (await env.ctx.write('create_funnel', { name: f.name }, () => env.ctx.bk('POST', '/funnels/funnel/create', { locationId: env.ctx.loc, name: f.name, type: f.type || 'funnel' }))) as Rec;
        const funnelId = String(made.id ?? made._id ?? '');
        if (!funnelId) throw new Error('funnel create returned no id');
        env.idmap.set(String(f.id), funnelId);
        for (const step of (f.steps ?? []) as Rec[]) {
          const newStep = randomUUID();
          const created = (await env.ctx.write('create_funnel_step', { funnel: f.name, step: step.name }, () => env.ctx.bk('POST', '/funnels/funnel/create-step', {
            step: { id: newStep, name: step.name, url: step.url ?? '', pages: [], type: step.type || 'optin_funnel_page', split: false, control_traffic: 100 },
            funnelId,
          }))) as Rec;
          const newPage = String(created?.page?._id ?? created?.page?.id ?? '');
          env.idmap.set(String(step.id), newStep);
          const srcPage = (f.pages ?? []).find((p: Rec) => p.stepId === step.id);
          if (!newPage || !srcPage) continue;
          env.idmap.set(String(srcPage.id), newPage);
          env.rebuild();
          // a fresh page is not visible to the builder for a moment: "Page does not exist or is deleted"
          await env.ctx.write('autosave_funnel_page', { funnel: f.name, page: srcPage.name }, () => whilePageSettles(() => env.ctx.bk('POST', `/funnels/builder/autosave/${newPage}`, {
            funnelId,
            pageData: env.remap(srcPage.pageData),
            pageVersion: 1000000,
            pageType: 'draft',
            manualSave: true,
            integrations: { videoBackground: false, blogMeta: {}, customCode: 0, popup: false },
          })));
        }
        return funnelId;
      },
    });
    return { rows, notes: ['native-element pages need one builder open + Ctrl+S to compile before they render (docs/tier2-funnel-builder.md)'] };
  } },

  'workflow-folders': { tier: 2, needs: 'session', async run(env, items) {
    const dir = arr(await env.ctx.bk('GET', `/workflow/${env.ctx.loc}/directory`), 'rows').filter((x) => x.type === 'directory' && !x.deleted);
    const have = new Map(dir.map((x) => [`${low(x.name)}`, String(x._id ?? x.id)]));
    // parents before children
    const ordered: Rec[] = [];
    const seen = new Set<string>();
    const visit = (f: Rec): void => {
      if (seen.has(f.id)) return;
      seen.add(f.id);
      const p = items.find((x) => x.id === f.parentId);
      if (p) visit(p);
      ordered.push(f);
    };
    items.forEach(visit);
    const rows = await eachItem(env, ordered, {
      name: (f) => f.name,
      existing: (f) => have.get(low(f.name)),
      create: async (f) => {
        const parent = f.parentId ? env.idmap.get(String(f.parentId)) : undefined;
        const r = (await env.ctx.write('create_folder', { name: f.name }, () => createFolder(env.ctx.loc, f.name, env.ctx.t2, parent && !parent.startsWith('PLANNED_') ? parent : null))) as Rec;
        return String(r?.id ?? r?._id ?? r?.workflow?.id ?? '');
      },
    });
    return { rows };
  } },

  workflows: { tier: 2, needs: 'session', async run(env, items) {
    const have = new Map(arr(await env.ctx.bk('GET', `/workflow/${env.ctx.loc}`)).filter((w) => w.type !== 'directory' && !w.deleted).map((w) => [low(w.name), String(w._id ?? w.id)]));
    const second: Array<{ item: Rec; id: string }> = [];
    const wfIds = new Set(items.map((w) => String(w.id)));
    const tctx = env.ctx.t2; // live reference: ctx.write() keeps its token/nowMs fresh on long runs
    const triggersOf = (w: Rec): TriggerInput[] => (w.triggers ?? []).map((t: Rec) => env.remap(pick(t, ['type', 'name', 'conditions', 'filters', 'schedule_config'])) as TriggerInput);
    const rows = await eachItem(env, items, {
      name: (w) => `${w.name} (${(w.templates ?? []).length} steps, ${(w.triggers ?? []).length} triggers)`,
      existing: (w) => have.get(low(w.name)),
      create: async (w) => {
        const parent = w.parentId ? env.idmap.get(String(w.parentId)) : undefined;
        const made = (await env.ctx.write('create_workflow', { name: w.name }, () => createWorkflow(env.ctx.loc, {
          name: w.name, status: 'draft',
          extra: { parentId: parent && !parent.startsWith('PLANNED_') ? parent : null, allowMultiple: w.allowMultiple ?? true, allowMultipleOpportunity: w.allowMultipleOpportunity ?? true, stopOnResponse: w.stopOnResponse ?? false },
          ...(env.companyId ? { companyId: env.companyId } : {}),
        }, tctx))) as Rec;
        const id = String(made?.id ?? made?.workflow?.id ?? made?._id ?? '');
        if (!id) throw new Error('workflow create returned no id');
        env.idmap.set(String(w.id), id);
        env.rebuild();
        const templates = env.remap(w.templates ?? []) as TemplateStep[];
        if (templates.length) {
          await env.ctx.write('save_workflow_steps', { name: w.name, steps: templates.length }, () => persistSteps(env.ctx.loc, id, w.name, templates, triggersOf(w), tctx));
        }
        const body = JSON.stringify(w.templates ?? []);
        if ([...wfIds].some((x) => x !== String(w.id) && body.includes(x))) second.push({ item: w, id });
        return id;
      },
    });
    // second pass: workflows that point at workflows created later get their steps rewritten with the full map
    let fixed = 0;
    if (!env.dry) {
      for (const { item, id } of second) {
        try {
          await env.ctx.write('resave_workflow_steps', { name: item.name }, () => persistSteps(env.ctx.loc, id, item.name, env.remap(item.templates) as TemplateStep[], [], tctx));
          fixed++;
        } catch (e) { rows.push({ name: `${item.name} (relink)`, action: 'failed', note: errMsg(e) }); }
      }
    }
    return { rows, notes: ['workflows are created as DRAFT: connect integrations/numbers/domains, review, then publish', ...(fixed ? [`${fixed} workflow(s) re-saved to link later-created workflows`] : [])] };
  } },

  'super-agents': { tier: 2, needs: 'session', async run(env, items) {
    const have = new Map((await listSuperAgents(env.ctx.loc, env.ctx.t2)).map((a) => [low(a.name), a.id]));
    const rows = await eachItem(env, items, {
      name: (a) => a.name,
      existing: (a) => have.get(low(a.name)),
      create: async (a) => {
        const company = env.companyId || (await resolveCompanyId(env.ctx.loc, env.ctx.t2));
        const built = await env.ctx.write('build_super_agent', { name: a.name }, () => buildSuperAgent(env.ctx.loc, company, `Create an agent named "${a.name}". ${a.config?.description ?? ''}`.trim(), env.ctx.t2));
        if (!built.agentId) throw new Error('super agent build returned no id');
        const cfg = stripConnections(env.remap(a.config ?? {}) as SuperAgentConfig);
        await env.ctx.write('update_super_agent', { name: a.name }, () => updateSuperAgent(env.ctx.loc, built.agentId as string, { ...cfg, name: a.name }, env.ctx.t2));
        return built.agentId;
      },
    });
    return { rows, notes: ['created as unpublished drafts; reconnect plugin/MCP accounts, then publish'] };
  } },

  'voice-agents': { tier: 2, needs: 'session', async run(env, items) {
    const have = new Map((await listVoiceAgents(env.ctx.loc, env.ctx.t2)).map((a) => [low(a.name), a.id]));
    const rows = await eachItem(env, items, {
      name: (a) => a.agentName,
      existing: (a) => have.get(low(a.agentName)),
      create: async (a) => {
        const args = env.remap({
          agentName: a.agentName, businessName: a.businessName, welcomeMessage: a.welcomeMessage ?? a.agentWelcomeMessage, agentPrompt: a.agentPrompt,
          voiceId: a.voiceId, language: a.language, timezone: a.timezone, agentWorkingHours: a.agentWorkingHours, translation: a.translation,
          callEndWorkflowIds: a.callEndWorkflowIds,
        });
        const clean = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== null));
        const r = (await env.ctx.write('create_voice_agent', { name: a.agentName }, () => retryWithoutVoice((a) => env.ctx.t1('create_voice_ai_agent', a, { write: true }), clean))) as Rec;
        return String(r?.agent?.id ?? r?.agent?._id ?? r?.id ?? r?._id ?? '');
      },
    });
    return { rows, notes: ['listed via Tier 2, written via the Tier-1 public API: core config only (name, prompt, voice, language, hours). Actions, phone numbers and knowledge links are not replayed: re-add them in Voice AI'] };
  } },

  courses: { tier: 2, needs: 'session', async run(env, items) {
    const base = `/membership/locations/${env.ctx.loc}`;
    const have = new Map(arr(await env.ctx.svc('GET', `${base}/products`), 'products').map((p) => [low(p.title), String(p.id)]));
    const rows = await eachItem(env, items, {
      name: (c) => `${c.title} (${(c.modules ?? []).length} modules)`,
      existing: (c) => have.get(low(c.title)),
      create: async (c) => {
        const prod = (await env.ctx.write('create_course', { title: c.title }, () => env.ctx.svc('POST', `${base}/products`, { title: c.title, description: c.description ?? '' }))) as Rec;
        const productId = String(prod.id ?? '');
        let mSeq = 0;
        for (const m of (c.modules ?? []) as Rec[]) {
          const cat = (await env.ctx.write('create_module', { title: m.title }, () => env.ctx.svc('POST', `${base}/categories`, {
            title: m.title, productId, visibility: m.visibility ?? 'published', parentCategory: null, sequenceNo: m.sequenceNo ?? mSeq, dripDays: m.dripDays ?? 0, description: m.description ?? '',
          }))) as Rec;
          mSeq++;
          let lSeq = 0;
          for (const l of (m.lessons ?? []) as Rec[]) {
            await env.ctx.write('create_lesson', { title: l.title }, () => env.ctx.svc('POST', `${base}/posts`, {
              title: l.title, categoryId: cat.id, productId, visibility: l.visibility ?? 'published', description: l.description ?? '', contentType: l.contentType, sequenceNo: l.sequenceNo ?? lSeq,
            }));
            lSeq++;
          }
        }
        return productId;
      },
    });
    return { rows, notes: ['text/HTML lessons only; videos and files are not copied'] };
  } },

  rentals: { tier: 2, needs: 'session', async run(env, items) {
    const rows: Row[] = [];
    for (const industryType of ['rental', 'service']) {
      const cats = items.filter((x) => x.kind === 'category' && x.industryType === industryType);
      const svcs = items.filter((x) => x.kind === 'service' && x.industryType === industryType);
      if (!cats.length && !svcs.length) continue;
      const haveCat = new Map(arr(await env.ctx.svc('GET', `/calendars/service-categories?locationId=${env.ctx.loc}&industryType=${industryType}`), 'serviceCategories').map((c) => [low(c.name), String(c._id)]));
      const haveSvc = new Map(arr(await env.ctx.svc('GET', `/calendars/services?locationId=${env.ctx.loc}&industryType=${industryType}`), 'services').map((s) => [low(s.name), String(s._id)]));
      rows.push(...(await eachItem(env, cats, {
        name: (c) => `${industryType} category: ${c.name}`,
        existing: (c) => haveCat.get(low(c.name)),
        create: async (c) => {
          const body = { name: c.name, slug: c.slug, description: c.description || c.name, locationId: env.ctx.loc, industryType, images: c.images ?? [] };
          const r = (await env.ctx.write('create_service_category', { name: c.name }, () => env.ctx.svc('POST', '/calendars/service-categories', body))) as Rec;
          return String((r.serviceCategory ?? r.category ?? r)._id ?? '');
        },
      })));
      rows.push(...(await eachItem(env, svcs, {
        name: (s) => `${industryType}: ${s.name}`,
        existing: (s) => haveSvc.get(low(s.name)),
        create: async (s) => {
          const unit = s.bookingUnit || s.serviceDurationUnit || 'day';
          const price = s.payment?.amount ?? 0;
          const imgs = (s.images ?? []).map((im: Rec, i: number) => ({ url: im.url, name: im.name || `Image ${i + 1}`, position: im.position ?? i }));
          const qty = s.quantity ?? 1;
          const body = {
            industryType, name: s.name, slug: s.slug, description: s.description ?? '', coverImage: s.coverImage || imgs[0]?.url || '', eventColor: s.eventColor || '#66C61C',
            isActive: s.isActive !== false, isPrivate: false, locationId: env.ctx.loc, serviceDurationUnit: unit, bookingUnit: unit,
            quantity: qty, maxQuantity: s.maxQuantity ?? qty, hasQuantityEnabled: qty > 1, images: imgs,
            bookingPeriodType: s.bookingPeriodType || 'date-time-selection', hasTimeSelection: s.hasTimeSelection !== false, bookingStartTime: null, bookingEndTime: null,
            serviceCategoryId: env.idmap.get(String(s.serviceCategoryId)) ?? s.serviceCategoryId,
            payment: { amount: price, description: s.payment?.description ?? '' },
            pricingRule: { name: `${s.name} Pricing`, locationId: env.ctx.loc, targetId: '', appliesTo: industryType, priority: 1, basePrice: { value: price, strategy: `per_${unit}` }, paymentTerms: { type: 'full' }, rules: [] },
            teamMembers: [],
          };
          const r = (await env.ctx.write('create_service', { name: s.name }, () => env.ctx.svc('POST', '/calendars/services', body))) as Rec;
          return String((r.service ?? r)._id ?? '');
        },
      })));
    }
    return { rows, notes: ['images keep their source URLs: re-upload them if the source account is closed'] };
  } },

  dashboards: { tier: 2, needs: 'session', async run(env, items) {
    const have = new Map((await listDashboards(env.ctx.loc, env.ctx.t2)).dashboards.map((d) => [low(d.title), d.id]));
    const rows = await eachItem(env, items, {
      name: (d) => `${d.title} (${(d.widgets ?? []).length} widgets)`,
      existing: (d) => have.get(low(d.title)),
      create: async (d) => (await env.ctx.write('create_dashboard', { title: d.title }, () => createDashboard(env.ctx.loc, { title: d.title }, env.ctx.t2))).id,
    });
    return { rows, notes: ['empty dashboards only: add the widgets by hand (layout is in dashboards.json)'] };
  } },

  'vibe-projects': { tier: 2, needs: 'session', async run(env, items) {
    const have = new Map((await listVibeProjects(env.ctx.loc, env.ctx.t2)).map((p) => [low(p.name), p.id]));
    const rows = await eachItem(env, items, {
      name: (p) => `${p.name} (${(p.files ?? []).length} files)`,
      concurrency: 4, // ponytail: edit-code takes ~45 s server side per project; 4 at once, raise if the API tolerates it
      existing: (p) => have.get(low(p.name)),
      create: async (p) => {
        const made = await env.ctx.write('create_vibe_project', { name: p.name }, () => createVibeProject(env.ctx.loc, p.name, env.ctx.t2));
        const files = ((p.files ?? []) as Rec[]).map((f) => ({ path: f.path, content: String(env.remap(f.content ?? '')) }));
        if (files.length) await env.ctx.write('push_vibe_files', { name: p.name, files: files.length }, () => editVibeCode(env.ctx.loc, made.projectId, files, 'Imported from kit', env.ctx.t2));
        return made.projectId;
      },
    });
    return { rows, notes: ['source files are restored; set project secrets/env and publish by hand'] };
  } },

  'conversation-ai': { tier: 1, needs: 'pit', run: exportOnly('export only: recreate in Conversation AI') },
  'agent-studio': { tier: 2, needs: 'session', run: exportOnly('export only: classic Agent Studio write endpoints are not verified') },
  'design-kit': { tier: 1, needs: 'pit', run: exportOnly('export only: recreate the brand board in Brand Boards') },
};

const EXPORT_ONLY = new Set<AssetType>(['conversation-ai', 'agent-studio', 'design-kit']);

/** Drop account-bound connection fields from Super Agent plugin entries. */
function stripConnections(cfg: SuperAgentConfig): SuperAgentConfig {
  const plugins = (cfg.plugins ?? []).map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !/connection|account|credential/i.test(k)))) as SuperAgentConfig['plugins'];
  return { ...cfg, plugins };
}

// ───────────────────────── orchestration ─────────────────────────

function loadFile(dir: string, type: AssetType): Rec[] | undefined {
  const p = join(dir, `${type}.json`);
  if (!existsSync(p)) return undefined;
  return (JSON.parse(readFileSync(p, 'utf8')) as { items: Rec[] }).items;
}

export async function importKit(ctx: KitContext, o: ImportOptions, log: (s: string) => void = () => {}): Promise<Plan> {
  const loaded = new Map<AssetType, Rec[]>();
  for (const t of ASSET_ORDER) { const items = loadFile(o.dir, t); if (items) loaded.set(t, items); }

  const idmap: IdMap = new Map([[LOCATION_TOKEN, ctx.loc]]);
  if (o.companyId) idmap.set(COMPANY_TOKEN, o.companyId);
  const env: Env = { ctx, idmap, remap: makeRemapper(idmap), dry: !o.write, companyId: o.companyId, loaded, rebuild() { env.remap = makeRemapper(idmap); } };

  const only = o.only?.length ? new Set(o.only) : undefined;
  const types: TypeResult[] = [];
  const lastWanted = only ? Math.max(...[...only].map((t) => ASSET_ORDER.indexOf(t as AssetType))) : -1;
  for (const [idx, type] of ASSET_ORDER.entries()) {
    if (only && !only.has(type)) {
      // staged runs: earlier types that already exist in the target must still feed the id map
      const sp = IMPORTERS[type];
      const its = loaded.get(type);
      const ready = sp && its && (sp.needs === 'pit' ? ctx.hasPit : ctx.hasSession);
      if (idx < lastWanted && ready && !EXPORT_ONLY.has(type)) {
        const prev = [env.dry, env.mapOnly] as const;
        env.dry = true; env.mapOnly = true;
        try { await sp.run(env, its); } catch { /* best effort: unmapped ids are reported as unresolved */ }
        [env.dry, env.mapOnly] = prev;
      }
      continue;
    }
    const items = loaded.get(type);
    if (!items) continue;
    const spec = IMPORTERS[type];
    if (!spec) {
      types.push({ type, rows: items.map((it) => ({ name: String(it.name ?? it.id ?? '?'), action: 'unsupported' as Action, note: 'no importer' })), notes: [] });
      continue;
    }
    if (spec.needs === 'pit' && !ctx.hasPit) { types.push({ type, tier: spec.tier, rows: [], notes: [], blocked: `no Tier-1 PIT for ${ctx.loc}` }); continue; }
    if (spec.needs === 'session' && !ctx.hasSession) { types.push({ type, tier: spec.tier, rows: [], notes: [], blocked: 'no Tier-2 session (run `rlu-ghl auth refresh`)' }); continue; }
    try {
      log(`${env.dry ? 'plan' : 'import'} ${type} …`);
      const r = await spec.run(env, items);
      types.push({ type, tier: spec.tier, rows: r.rows, notes: r.notes ?? [] });
    } catch (e) {
      types.push({ type, tier: spec.tier, rows: [], notes: [], blocked: errMsg(e) });
    }
  }

  // references that no mapping can resolve (forms, users, uploaded media, unimported types)
  const idType = new Map<string, string>();
  for (const [t, items] of loaded) for (const id of collectIds(items)) idType.set(id, t);
  const agg = new Map<string, { refs: Set<string>; usedBy: number }>();
  for (const t of ['workflows', 'funnels', 'super-agents', 'voice-agents', 'calendars'] as AssetType[]) {
    for (const it of loaded.get(t) ?? []) {
      const own = collectIds(it);
      const refs = unresolvedRefs(it, [...idType.keys()].filter((id) => !own.has(id)), idmap);
      const byType = new Map<string, string[]>();
      for (const r of refs) { const k = idType.get(r) ?? '?'; byType.set(k, [...(byType.get(k) ?? []), r]); }
      for (const [k, ids] of byType) {
        const a = agg.get(k) ?? { refs: new Set<string>(), usedBy: 0 };
        ids.forEach((i) => a.refs.add(i));
        a.usedBy++;
        agg.set(k, a);
      }
    }
  }
  const unresolved = [...agg].map(([assetType, a]) => ({ assetType, refs: a.refs.size, usedBy: a.usedBy })).sort((a, b) => b.usedBy - a.usedBy);
  const errors = types.reduce((n, t) => n + t.rows.filter((r) => r.action === 'failed').length + (t.blocked ? 1 : 0), 0);
  return { dryRun: env.dry, location: ctx.loc, kit: o.manifest.name, types, unresolved, errors };
}

export function formatPlan(plan: Plan, write: boolean): string {
  const L: string[] = [];
  L.push(`${write ? 'IMPORT' : '🛡  DRY-RUN (nothing written)'} -> location ${plan.location}${plan.kit ? `  kit "${plan.kit}"` : ''}`);
  L.push('type               tier  total  create  exists  manual  unsupp  failed');
  for (const t of plan.types) {
    const n = (a: Action[]): number => t.rows.filter((r) => a.includes(r.action)).length;
    if (t.blocked) { L.push(`${t.type.padEnd(18)} ${String(t.tier ?? '-').padEnd(5)} BLOCKED: ${t.blocked}`); continue; }
    L.push(`${t.type.padEnd(18)} ${String(t.tier ?? '-').padEnd(5)} ${String(t.rows.length).padStart(5)}  ${String(n(['create', 'created'])).padStart(6)}  ${String(n(['exists'])).padStart(6)}  ${String(n(['manual'])).padStart(6)}  ${String(n(['unsupported'])).padStart(6)}  ${String(n(['failed'])).padStart(6)}`);
  }
  for (const t of plan.types) {
    const manual = t.rows.filter((r) => r.action === 'manual' || r.action === 'failed').slice(0, 5);
    if (manual.length || t.notes.length) L.push(`\n[${t.type}] served by Tier ${t.tier ?? '-'}`);
    for (const r of manual) L.push(`  ${r.action.toUpperCase()}: ${r.name} - ${r.note ?? ''}`);
    for (const n of t.notes) L.push(`  note: ${n}`);
  }
  if (plan.unresolved.length) {
    L.push('\nreferences with no mapping (wire by hand):');
    for (const u of plan.unresolved) L.push(`  ${u.assetType}: ${u.refs} id(s) used by ${u.usedBy} asset(s)`);
  }
  if (!write) L.push('\nTo apply: add --yes --confirm (both are required).');
  return L.join('\n');
}
