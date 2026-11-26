/**
 * Tier-2 Super Agents (AI Studio "Super Agents", internal codename **Anton**).
 *
 * GHL's new prompt-built agents: one prompt → a full runnable agent (model + system prompt +
 * capabilities + skills/MCP + triggers + starter prompts), auto-saved. Distinct from the OLD
 * node-graph Agent Studio agents in `agents.ts`. Live-verified 2026-06-25 — see the full endpoint
 * decode in `skills/rlu-ghl/references/super-agents.md`.
 *
 * Base: services.leadconnectorhq.com/agent-studio. Auth = the same harvested User JWT.
 * Lifecycle (all programmatic): build → (update) → publish → execute; snapshot the location to resell.
 */
import { Tier2AuthError } from './client.js';
import { type AgentsCtx, agentHeaders, agentRequest, SERVICES_BASE } from './agents.js';

export type { AgentsCtx };

const AS = '/agent-studio';

/** One Super Agent's config — the whole agent (see super-agents.md for the full schema). */
export interface SuperAgentConfig {
  name: string;
  description?: string;
  /** e.g. "anthropic/claude-sonnet-4-6" */
  model?: string;
  systemPrompt?: string;
  /** Built-in capabilities, e.g. ["web_search", "image_generation"]. */
  tools?: string[];
  triggers?: Array<Record<string, unknown>>;
  contextManagement?: Record<string, unknown>;
  reasoning?: { effort?: 'low' | 'medium' | 'high' };
  /** Skills + MCP connectors. Each entry references a plugin slug. */
  plugins?: Array<{ slug: string; name?: string; skills?: unknown[]; allSkills?: boolean }>;
  starterPrompts?: Array<{ label: string; prompt: string }>;
  [k: string]: unknown;
}

export interface SuperAgent {
  id: string;
  locationId: string;
  agencyId?: string;
  config: SuperAgentConfig;
  status?: string;
  versionId?: string;
  hasPublishedVersion?: boolean;
  hasUnpublishedChanges?: boolean;
  isOotb?: boolean;
  updatedAt?: string;
  [k: string]: unknown;
}

export interface SuperAgentSummary {
  id: string;
  name: string;
  description?: string;
  status?: string;
  hasPublishedVersion?: boolean;
  hasUnpublishedChanges?: boolean;
  updatedAt?: string;
}

const q = (loc: string, extra = '') => `?locationId=${encodeURIComponent(loc)}${extra}`;

function unwrapAgent(data: unknown): SuperAgent {
  const d = data as Record<string, unknown>;
  return (d.agent ?? d.data ?? d) as SuperAgent;
}

/** List Super Agents in the location. */
export async function listSuperAgents(locationId: string, ctx: AgentsCtx): Promise<SuperAgentSummary[]> {
  // the server caps a page at 25 whatever `limit` says: walk the offsets until a page adds nothing new
  const arr: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();
  for (let offset = 0; offset < 4000; offset += 25) {
    const data = (await agentRequest('GET', `${AS}/super-agent/agents${q(locationId, `&limit=100&offset=${offset}`)}`, undefined, ctx)) as {
      agents?: Array<Record<string, unknown>>;
      data?: Array<Record<string, unknown>>;
    };
    const fresh = (data.agents ?? data.data ?? []).filter((a) => !seen.has(String(a.id ?? a.agentId)));
    if (!fresh.length) break;
    fresh.forEach((a) => seen.add(String(a.id ?? a.agentId)));
    arr.push(...fresh);
  }
  return arr.map((a) => {
    const cfg = (a.config ?? {}) as Record<string, unknown>;
    return {
      id: String(a.id ?? a.agentId ?? ''),
      name: String(cfg.name ?? a.name ?? '(unnamed)'),
      description: cfg.description ? String(cfg.description) : undefined,
      status: a.status ? String(a.status) : undefined,
      hasPublishedVersion: Boolean(a.hasPublishedVersion),
      hasUnpublishedChanges: Boolean(a.hasUnpublishedChanges),
      updatedAt: a.updatedAt ? String(a.updatedAt) : undefined,
    };
  });
}

/** Get one Super Agent (full record incl. `config`). */
export async function getSuperAgent(locationId: string, agentId: string, ctx: AgentsCtx): Promise<SuperAgent> {
  return unwrapAgent(await agentRequest('GET', `${AS}/super-agent/agents/${encodeURIComponent(agentId)}${q(locationId)}`, undefined, ctx));
}

/** Resolve the agency/companyId needed by `build`. Caller may also pass it explicitly. */
export async function resolveCompanyId(locationId: string, ctx: AgentsCtx, explicit?: string): Promise<string> {
  if (explicit) return explicit;
  if (process.env.GHL_COMPANY_ID) return process.env.GHL_COMPANY_ID;
  // any existing super-agent or old agent-studio agent carries agencyId
  for (const path of [`${AS}/super-agent/agents${q(locationId, '&limit=1')}`, `${AS}/agents${q(locationId, '&productId=agent_studio&limit=1')}`]) {
    try {
      const d = (await agentRequest('GET', path, undefined, ctx)) as { agents?: Array<Record<string, unknown>> };
      const a = d.agents?.[0];
      if (a?.agencyId) return String(a.agencyId);
    } catch {
      /* try next */
    }
  }
  throw new Error('Could not resolve companyId — pass --company-id or set GHL_COMPANY_ID.');
}

// ── SSE helpers ─────────────────────────────────────────────────────────────
export interface SseEvent {
  event: string;
  data: string;
}

/** POST an SSE endpoint and collect every event (streams are short-lived). */
async function postSse(path: string, body: unknown, ctx: AgentsCtx): Promise<{ events: SseEvent[]; raw: string }> {
  const token = ctx.token || (await import('./client.js')).resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth refresh`.');
  const headers = agentHeaders(token, ctx.version);
  headers['content-type'] = 'application/json';
  headers.accept = 'text/event-stream';
  const res = await fetch(`${SERVICES_BASE}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const raw = await res.text();
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError(`Super Agents auth rejected (HTTP ${res.status}). Re-login/refresh.`);
  if (!res.ok) throw new Error(`Super Agents POST ${path} → HTTP ${res.status}: ${raw.slice(0, 300)}`);
  const events: SseEvent[] = [];
  for (const block of raw.split(/\n\n/)) {
    const ev = /event: (.*)/.exec(block)?.[1];
    const dm = /data: ([\s\S]*)/.exec(block)?.[1];
    if (ev) events.push({ event: ev.trim(), data: dm ?? '' });
  }
  return { events, raw };
}

const parseData = (e: SseEvent): unknown => {
  try {
    return JSON.parse(e.data);
  } catch {
    return undefined;
  }
};

export interface BuildResult {
  agentId?: string;
  config?: SuperAgentConfig;
  reply?: string;
  durationMs?: number;
  eventCounts: Record<string, number>;
}

/**
 * Build (create) a Super Agent from a natural-language prompt. Auto-saves a draft.
 * SSE: …→ config_update(full config) → agent_saved({id}) → done({agentId}).
 */
export async function buildSuperAgent(
  locationId: string,
  companyId: string,
  message: string,
  ctx: AgentsCtx,
  opts: { mode?: 'fast' } = {},
): Promise<BuildResult> {
  const { events } = await postSse(`${AS}/super-agents/build`, { message, locationId, context: { locationId, companyId }, mode: opts.mode ?? 'fast' }, ctx);
  const counts: Record<string, number> = {};
  let config: SuperAgentConfig | undefined;
  let agentId: string | undefined;
  let durationMs: number | undefined;
  const out: string[] = [];
  for (const e of events) {
    counts[e.event] = (counts[e.event] ?? 0) + 1;
    const d = parseData(e) as Record<string, unknown> | undefined;
    if (e.event === 'config_update' && d) config = d as SuperAgentConfig;
    if (e.event === 'agent_saved' && d?.id) agentId = String(d.id);
    if (e.event === 'done' && d) {
      if (d.agentId) agentId = String(d.agentId);
      if (typeof d.durationMs === 'number') durationMs = d.durationMs;
    }
    if (e.event === 'output_delta' && d?.delta) out.push(String(d.delta));
  }
  let reply: string | undefined;
  try {
    reply = (JSON.parse(out.join('')) as { reply?: string }).reply;
  } catch {
    /* partial */
  }
  return { agentId, config, reply, durationMs, eventCounts: counts };
}

/** Update a Super Agent's config (GET → mutate → PUT this). */
export async function updateSuperAgent(locationId: string, agentId: string, config: SuperAgentConfig, ctx: AgentsCtx): Promise<SuperAgent> {
  return unwrapAgent(await agentRequest('PUT', `${AS}/super-agent/agents/${encodeURIComponent(agentId)}`, { locationId, config }, ctx));
}

/** Publish a Super Agent's current draft. */
export async function publishSuperAgent(locationId: string, agentId: string, ctx: AgentsCtx): Promise<SuperAgent> {
  return unwrapAgent(await agentRequest('POST', `${AS}/super-agent/agents/${encodeURIComponent(agentId)}/publish`, { locationId }, ctx));
}

// ── Triggers (live-captured 2026-07-22 from the agent editor + a 400 that leaked the enum) ────
// A Super Agent fires on `config.triggers[]`. Each: { type, name, enabled, config:{…}, triggerMessage }.
// **GHL rule (enforced server-side):** an agent is triggered by `chat` ALONE, or by a combination
// of NON-chat triggers — never both. So adding any non-chat trigger drops the `chat` trigger.
// Verified `type` enum (from the server's 400 message):
//   chat | form | tag | schedule | appointment_booked | appointment_status
//   | contact_created | opportunity_created | opportunity_status_changed
// config shapes:
//   schedule                    → config.schedule (see ScheduleSpec)          [FULLY captured]
//   chat                        → config:{}
//   form                        → config.formIds:[]                           [field observed]
//   tag                         → config.tagNames:[], tagAction:'added'|'removed'
//   appointment_booked          → config.calendarIds:[]
//   appointment_status          → config.calendarIds:[], appointmentStatuses:[]
//   contact_created             → config:{}
//   opportunity_created         → config.pipelineIds:[], stageIds:[]
//   opportunity_status_changed  → config.pipelineIds:[], stageIds:[], opportunityStatuses:[]
// (config FIELD names are from a live trigger's config union; verify field population when first used.)

export interface AgentTrigger {
  type: string;
  name?: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
  triggerMessage?: string;
  [k: string]: unknown;
}

/** Schedule config (`config.schedule`) — three modes, byte-captured from the UI. */
export type ScheduleSpec =
  | { mode: 'once'; startDate: string; startTime: string; timezone: string }
  | {
      mode: 'interval';
      intervalValue: number;
      intervalUnit: 'minute' | 'hour' | 'day' | 'week' | 'month';
      specifyDaysOfWeek?: boolean;
      daysOfWeek?: number[];
      startDate: string;
      startTime: string;
      endCondition?: { type: 'never' } | { type: 'on_date'; date: string } | { type: 'after_runs'; runs: number };
      timezone: string;
    }
  | { mode: 'cron'; cronExpression: string; timezone: string };

const SCHEDULE_TRIGGER_MSG = 'Scheduled run triggered at {{run_time}}. Carry out the recurring task the agent was configured for.';

/** Build the `schedule` trigger object (exact shape from the live capture). */
export function buildScheduleTrigger(schedule: ScheduleSpec): AgentTrigger {
  return { type: 'schedule', name: 'Schedule', enabled: true, config: { schedule }, triggerMessage: SCHEDULE_TRIGGER_MSG };
}

/** Read an agent's triggers (from its config). */
export async function listAgentTriggers(locationId: string, agentId: string, ctx: AgentsCtx): Promise<AgentTrigger[]> {
  const agent = await getSuperAgent(locationId, agentId, ctx);
  return (agent.config.triggers ?? []) as AgentTrigger[];
}

/**
 * Set (add or replace) the schedule trigger. One schedule per agent — an existing `schedule`
 * trigger is replaced; all other triggers are kept. Optionally publish.
 */
export async function setAgentSchedule(
  locationId: string,
  agentId: string,
  schedule: ScheduleSpec,
  ctx: AgentsCtx,
  opts: { publish?: boolean } = {},
): Promise<SuperAgent> {
  const agent = await getSuperAgent(locationId, agentId, ctx);
  const cfg = agent.config;
  // Drop any existing `schedule` (one per agent) AND `chat` (GHL forbids chat + non-chat together).
  const triggers = ((cfg.triggers ?? []) as AgentTrigger[]).filter((t) => t.type !== 'schedule' && t.type !== 'chat');
  triggers.push(buildScheduleTrigger(schedule));
  cfg.triggers = triggers as Array<Record<string, unknown>>;
  const updated = await updateSuperAgent(locationId, agentId, cfg, ctx);
  if (opts.publish) await publishSuperAgent(locationId, agentId, ctx);
  return updated;
}

/** Add an arbitrary trigger (advanced — supply the exact type + config). Keeps existing triggers. */
export async function superAgentTriggerAdd(
  locationId: string,
  agentId: string,
  trigger: AgentTrigger,
  ctx: AgentsCtx,
  opts: { publish?: boolean } = {},
): Promise<SuperAgent> {
  const agent = await getSuperAgent(locationId, agentId, ctx);
  const cfg = agent.config;
  let triggers = (cfg.triggers ?? []) as AgentTrigger[];
  // A non-chat trigger can't coexist with `chat` (GHL rule) — drop chat when adding one.
  if (trigger.type !== 'chat') triggers = triggers.filter((t) => t.type !== 'chat');
  triggers.push({ enabled: true, ...trigger });
  cfg.triggers = triggers as Array<Record<string, unknown>>;
  const updated = await updateSuperAgent(locationId, agentId, cfg, ctx);
  if (opts.publish) await publishSuperAgent(locationId, agentId, ctx);
  return updated;
}

/** Remove all triggers of a given `type`. Returns how many were removed. */
export async function superAgentTriggerRemove(
  locationId: string,
  agentId: string,
  type: string,
  ctx: AgentsCtx,
): Promise<{ removed: number; remaining: AgentTrigger[] }> {
  const agent = await getSuperAgent(locationId, agentId, ctx);
  const cfg = agent.config;
  const before = (cfg.triggers ?? []) as AgentTrigger[];
  const remaining = before.filter((t) => t.type !== type);
  // An agent needs ≥1 trigger — if removal empties it, fall back to the default chat trigger.
  if (remaining.length === 0) {
    remaining.push({ type: 'chat', name: 'Chat Started', enabled: true, config: {}, triggerMessage: 'A new chat conversation has started with a contact.' });
  }
  cfg.triggers = remaining as Array<Record<string, unknown>>;
  await updateSuperAgent(locationId, agentId, cfg, ctx);
  return { removed: before.length - remaining.filter((t) => t.type === type).length, remaining };
}

export interface ExecuteResult {
  reply: string;
  eventCounts: Record<string, number>;
}

/** Run/test a Super Agent with a single message. SSE: session → text_delta×N → completed. */
export async function executeSuperAgent(locationId: string, agentId: string, message: string, ctx: AgentsCtx): Promise<ExecuteResult> {
  const { events } = await postSse(`${AS}/super-agent/agents/${encodeURIComponent(agentId)}/execute`, { message, locationId }, ctx);
  const counts: Record<string, number> = {};
  const parts: string[] = [];
  for (const e of events) {
    counts[e.event] = (counts[e.event] ?? 0) + 1;
    const d = parseData(e) as Record<string, unknown> | undefined;
    if (/text_delta|output_delta|content/.test(e.event) && d) parts.push(String(d.delta ?? d.text ?? d.content ?? ''));
  }
  return { reply: parts.join(''), eventCounts: counts };
}

/** List an agent's versions (staging/published). */
export async function listSuperAgentVersions(locationId: string, agentId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('GET', `${AS}/super-agent/agents/${encodeURIComponent(agentId)}/versions${q(locationId)}`, undefined, ctx);
}

export interface PluginSummary {
  slug: string;
  name: string;
  authKind?: string;
  connectionMode?: string;
  skillCount?: number;
  categories?: string[];
  isMcp: boolean;
}

/** The skills + MCP plugin catalog. MCP plugins have authKind === "external_mcp". */
export async function listSuperAgentPlugins(locationId: string, ctx: AgentsCtx): Promise<PluginSummary[]> {
  const d = (await agentRequest('GET', `${AS}/plugins${q(locationId)}`, undefined, ctx)) as { plugins?: Array<Record<string, unknown>> };
  return (d.plugins ?? []).map((p) => ({
    slug: String(p.slug ?? ''),
    name: String(p.name ?? ''),
    authKind: p.authKind ? String(p.authKind) : undefined,
    connectionMode: p.connectionMode ? String(p.connectionMode) : undefined,
    skillCount: typeof p.skillCount === 'number' ? p.skillCount : undefined,
    categories: Array.isArray(p.categories) ? (p.categories as string[]) : undefined,
    isMcp: p.authKind === 'external_mcp',
  }));
}

/** Get one plugin's detail incl. its `skills[]`. */
export async function getSuperAgentPlugin(locationId: string, slug: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('GET', `${AS}/plugins/${encodeURIComponent(slug)}${q(locationId)}`, undefined, ctx);
}
