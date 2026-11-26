/**
 * Tier-2 Ask AI platform — skills, MCP connectors, memory, scheduled tasks, sessions.
 *
 * GHL turned Ask AI into an agent platform: markdown Skills, custom remote-MCP Connectors,
 * persistent Memory and cron-like Scheduled runs. None of it is in the public API. Endpoints
 * were decoded from a logged-in session + the `copilot` micro-frontend bundle — see
 * `docs/ask-ai-platform.md` for the full reference and the repeatable discovery method.
 *
 * Base: services.leadconnectorhq.com/copilot. Auth = the same harvested User JWT as Agent
 * Studio, so `agentRequest`/`agentHeaders` from `agents.ts` are reused verbatim.
 *
 * Vocabulary warning: inside a *connector*, "skills" means MCP **tools** (`selectedSkills`,
 * `skillCount`). A "skill" everywhere else is a markdown document. Two different things.
 */
import { randomUUID } from 'node:crypto';

import { type AgentsCtx, actingUserId, agentHeaders, agentRequest, SERVICES_BASE } from './agents.js';
import { resolveInternalToken, Tier2AuthError } from './client.js';

export type { AgentsCtx };

const CP = '/copilot';
export const INTERNAL_BASE = 'https://backend.leadconnectorhq.com';

/** Ask AI scopes everything by company + user, filtered by location. */
export interface AskAiScope {
  companyId: string;
  userId: string;
  locationId: string;
}

/** Resolve the acting userId from the harvested JWT (`authClassId`). */
export function resolveUserId(ctx: AgentsCtx, explicit?: string): string {
  const userId = explicit ?? process.env.GHL_USER_ID ?? actingUserId(ctx);
  if (!userId) throw new Error('Could not resolve userId — pass --user-id or set GHL_USER_ID.');
  return userId;
}

function scopeQuery(scope: AskAiScope, extra?: Record<string, string | undefined>): string {
  const p = new URLSearchParams({ userId: scope.userId, locationId: scope.locationId, companyId: scope.companyId });
  for (const [k, v] of Object.entries(extra ?? {})) if (v !== undefined) p.set(k, v);
  return `?${p.toString()}`;
}

// ── Skills (markdown) ───────────────────────────────────────────────────────

export interface AskAiSkill {
  /** `{locationId}_{slug}` */
  skillId: string;
  name: string;
  description: string;
  /** Plain markdown — no YAML frontmatter; name/description are separate fields. */
  body: string;
  supportFiles?: unknown[];
  /** "agent" when Ask AI wrote/patched it itself. */
  createdBy?: string;
  state?: string;
  enabled?: boolean;
  pinned?: boolean;
  useCount?: number;
  viewCount?: number;
  patchCount?: number;
  lastUsedAt?: number | null;
  lastPatchedAt?: number | null;
  createdAt?: number;
  archivedAt?: number | null;
  /** Set when this skill was merged into a successor. */
  absorbedInto?: string | null;
  locationId?: string;
  [k: string]: unknown;
}

function skillsPath(scope: AskAiScope): string {
  return `${CP}/ask-ai/company/${encodeURIComponent(scope.companyId)}/users/${encodeURIComponent(scope.userId)}/skills`;
}

export async function listSkills(scope: AskAiScope, ctx: AgentsCtx, states?: string): Promise<AskAiSkill[]> {
  const p = new URLSearchParams({ locationId: scope.locationId });
  if (states) p.set('states', states);
  const d = (await agentRequest('GET', `${skillsPath(scope)}?${p.toString()}`, undefined, ctx)) as { skills?: AskAiSkill[] };
  return d.skills ?? [];
}

export async function getSkill(scope: AskAiScope, skillId: string, ctx: AgentsCtx): Promise<AskAiSkill | undefined> {
  // No single-skill GET exists; the list response already carries the full body.
  return (await listSkills(scope, ctx)).find((s) => s.skillId === skillId);
}

/**
 * PATCH takes the changed fields only. Do NOT add `locationId` — the server rejects it with
 * `422 property locationId should not exist` (the skillId already carries the location).
 */
export async function updateSkill(
  scope: AskAiScope,
  skillId: string,
  patch: Partial<AskAiSkill>,
  ctx: AgentsCtx,
): Promise<unknown> {
  return agentRequest('PATCH', `${skillsPath(scope)}/${encodeURIComponent(skillId)}`, patch, ctx);
}

export async function deleteSkill(scope: AskAiScope, skillId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('DELETE', `${skillsPath(scope)}/${encodeURIComponent(skillId)}`, undefined, ctx);
}

/**
 * Upload a `.md` file as a skill — the same multipart path the UI's "Upload a skill" uses.
 * Preferred over `createSkill` because the payload shape is exactly what the app sends.
 */
export async function importSkill(
  scope: AskAiScope,
  fileName: string,
  markdown: string,
  ctx: AgentsCtx,
): Promise<unknown> {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth refresh`.');
  const form = new FormData();
  form.append('file', new Blob([markdown], { type: 'text/markdown' }), fileName);
  form.append('locationId', scope.locationId);
  const headers = agentHeaders(token, ctx.version);
  delete headers['content-type']; // let fetch set the multipart boundary
  const res = await fetch(`${SERVICES_BASE}${skillsPath(scope)}/import`, { method: 'POST', headers, body: form });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError(`Ask AI auth rejected (HTTP ${res.status}). Re-login/refresh.`);
  if (!res.ok) throw new Error(`Ask AI skill import → HTTP ${res.status}: ${text.slice(0, 300)}`);
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

// ── Connectors (MCP) ────────────────────────────────────────────────────────

export interface ConnectorApp {
  marketplaceAppId: string;
  appName: string;
  accountDisplayName?: string;
  /** Per-tool allowlist; empty + allSkills=true means every tool is on. */
  selectedSkills?: string[];
  allSkills?: boolean;
  /** Number of MCP tools the app exposes. */
  skillCount?: number;
  enabled?: boolean;
  [k: string]: unknown;
}

export interface ConnectorConfig {
  apps: ConnectorApp[];
  browserControlEnabled?: boolean;
  [k: string]: unknown;
}

export async function getConnectorConfig(scope: AskAiScope, ctx: AgentsCtx): Promise<ConnectorConfig> {
  const d = (await agentRequest('GET', `${CP}/ask-ai/connector-config${scopeQuery(scope)}`, undefined, ctx)) as ConnectorConfig;
  return { ...d, apps: d.apps ?? [] };
}

export async function getConnectorTools(scope: AskAiScope, appId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('GET', `${CP}/ask-ai/connector-config/apps/${encodeURIComponent(appId)}/tools${scopeQuery(scope)}`, undefined, ctx);
}

export async function setConnectorEnabled(scope: AskAiScope, appId: string, enabled: boolean, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('PATCH', `${CP}/ask-ai/connector-config/enabled`, { ...scope, marketplaceAppId: appId, enabled }, ctx);
}

/** Set a connector's per-tool allowlist. `allSkills: true` re-enables everything. */
export async function setConnectorTools(
  scope: AskAiScope,
  appId: string,
  selectedSkills: string[],
  allSkills: boolean,
  ctx: AgentsCtx,
): Promise<unknown> {
  return agentRequest('PATCH', `${CP}/ask-ai/connector-config/skills`, { ...scope, marketplaceAppId: appId, selectedSkills, allSkills }, ctx);
}

export async function setBrowserControl(scope: AskAiScope, enabled: boolean, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('PATCH', `${CP}/ask-ai/connector-config/browser-control`, { ...scope, enabled }, ctx);
}

export interface McpApp {
  appId: string;
  slug: string;
  name: string;
  /** none | basic | oauth2 */
  authType?: string;
  installed?: boolean;
  skillCount?: number;
  custom?: boolean;
  mcpUrl?: string;
  [k: string]: unknown;
}

/** The MCP app directory (first-party + your custom MCPs). Lives on the backend host. */
export async function listMcpApps(locationId: string, ctx: AgentsCtx): Promise<McpApp[]> {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth refresh`.');
  const res = await fetch(`${INTERNAL_BASE}/oauth/locations/${encodeURIComponent(locationId)}/mcp-apps`, {
    headers: agentHeaders(token, ctx.version),
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError(`Ask AI auth rejected (HTTP ${res.status}). Re-login/refresh.`);
  if (!res.ok) throw new Error(`mcp-apps → HTTP ${res.status}: ${text.slice(0, 300)}`);
  return (JSON.parse(text) as { apps?: McpApp[] }).apps ?? [];
}

// ── Memory ──────────────────────────────────────────────────────────────────

export async function listMemory(scope: AskAiScope, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('GET', `${CP}/ask-ai/memory${scopeQuery(scope)}`, undefined, ctx);
}

export async function deleteMemory(memoryId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('DELETE', `${CP}/ask-ai/memory/${encodeURIComponent(memoryId)}`, undefined, ctx);
}

/** Bulk-load business context so Ask AI knows the account without being told. */
export async function importMemory(payload: unknown, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('POST', `${CP}/ask-ai/memory/import`, payload, ctx);
}

// ── Scheduled tasks (agent cron on GHL's infra) ─────────────────────────────

export interface ScheduledTask {
  id?: string;
  name?: string;
  status?: string;
  [k: string]: unknown;
}

export async function listScheduledTasks(scope: AskAiScope, ctx: AgentsCtx, limit = 50): Promise<ScheduledTask[]> {
  const d = (await agentRequest('GET', `${CP}/ask-ai/scheduled-tasks${scopeQuery(scope, { limit: String(limit) })}`, undefined, ctx)) as {
    tasks?: ScheduledTask[];
    scheduledTasks?: ScheduledTask[];
  };
  return d.tasks ?? d.scheduledTasks ?? [];
}

export async function getScheduledTask(taskId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('GET', `${CP}/ask-ai/scheduled-tasks/${encodeURIComponent(taskId)}`, undefined, ctx);
}

export async function createScheduledTask(task: unknown, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('POST', `${CP}/ask-ai/scheduled-tasks`, task, ctx);
}

export async function updateScheduledTask(taskId: string, patch: unknown, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('PATCH', `${CP}/ask-ai/scheduled-tasks/${encodeURIComponent(taskId)}`, patch, ctx);
}

export async function setScheduledTaskStatus(taskId: string, status: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('PATCH', `${CP}/ask-ai/scheduled-tasks/${encodeURIComponent(taskId)}/status`, { status }, ctx);
}

export async function runScheduledTask(taskId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('POST', `${CP}/ask-ai/scheduled-tasks/${encodeURIComponent(taskId)}/run`, undefined, ctx);
}

export async function listScheduledTaskRuns(taskId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('GET', `${CP}/ask-ai/scheduled-tasks/${encodeURIComponent(taskId)}/runs`, undefined, ctx);
}

export async function deleteScheduledTask(taskId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('DELETE', `${CP}/ask-ai/scheduled-tasks/${encodeURIComponent(taskId)}`, undefined, ctx);
}

// ── Chat (SSE) — drive Ask AI headlessly ────────────────────────────────────

/**
 * Request shape captured from a live send (2026-08-12). A client-generated `sessionId` starts a
 * new chat; reusing one continues it. `browserControlEnabled: true` makes the cloud agent issue
 * `browser.tool.execute` over the Socket.IO channel instead of answering from the API alone —
 * see docs/ask-ai-platform.md for that protocol.
 */
export interface AskAiChatInput {
  message: string;
  sessionId?: string;
  provider?: string;
  model?: string;
  timezone?: string;
  contactId?: string;
  contactName?: string;
  browserControlEnabled?: boolean;
}

export interface AskAiStreamEvent {
  event: string;
  data: Record<string, unknown>;
}

export interface AskAiChatResult {
  sessionId: string;
  /** Concatenated assistant text from `message:delta` frames. */
  text: string;
  events: AskAiStreamEvent[];
  toolCalls: string[];
}

const CHAT_DEFAULTS = { provider: 'anthropic', model: 'claude-sonnet-4-6' };

/** Pull the assistant's visible text out of a frame, whatever key this event type uses. */
function deltaText(d: Record<string, unknown>): string {
  for (const k of ['delta', 'text', 'content', 'message']) {
    const v = d[k];
    if (typeof v === 'string') return v;
  }
  return '';
}

/**
 * POST /copilot/ask-ai/stream and consume the SSE response.
 * `onEvent` fires per frame so callers can stream; the resolved value is the whole run.
 */
export async function askAiChat(
  scope: AskAiScope,
  input: AskAiChatInput,
  ctx: AgentsCtx,
  onEvent?: (e: AskAiStreamEvent) => void,
): Promise<AskAiChatResult> {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth refresh`.');
  const sessionId = input.sessionId ?? randomUUID();
  const body = {
    message: input.message,
    locationId: scope.locationId,
    provider: input.provider ?? CHAT_DEFAULTS.provider,
    model: input.model ?? CHAT_DEFAULTS.model,
    sessionId,
    companyId: scope.companyId,
    userId: scope.userId,
    timezone: input.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    contactId: input.contactId ?? scope.userId,
    contactName: input.contactName ?? '',
    browserControlEnabled: input.browserControlEnabled ?? false,
  };
  const res = await fetch(`${SERVICES_BASE}${CP}/ask-ai/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      'Cache-Control': 'no-cache',
      'token-id': token,
      channel: 'APP',
      source: 'WEB_USER',
      version: ctx.version ?? '2021-07-28',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError(`Ask AI auth rejected (HTTP ${res.status}). Re-login/refresh.`);
  if (!res.ok || !res.body) throw new Error(`Ask AI stream failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);

  const events: AskAiStreamEvent[] = [];
  const toolCalls: string[] = [];
  let text = '';
  let buf = '';
  let name = '';
  let dataLines: string[] = [];

  const flush = (): void => {
    if (!name) { dataLines = []; return; }
    const raw = dataLines.join('\n').trim();
    let data: Record<string, unknown> = {};
    if (raw) {
      try { data = JSON.parse(raw) as Record<string, unknown>; } catch { data = { raw }; }
    }
    const e: AskAiStreamEvent = { event: name, data };
    events.push(e);
    if (name === 'message:delta') text += deltaText(data);
    if (name === 'tool:start' || name === 'message:toolcall') {
      const t = data.toolName ?? data.name;
      if (typeof t === 'string') toolCalls.push(t);
    }
    onEvent?.(e);
    name = '';
    dataLines = [];
  };

  const decoder = new TextDecoder();
  // Node's fetch body is an async-iterable ReadableStream.
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(chunk, { stream: true });
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? '';
    for (const line of lines) {
      const l = line.trimEnd();
      if (!l) { flush(); continue; }        // blank line ends a frame
      if (l.startsWith(':')) continue;      // keepalive comment
      if (l.startsWith('event:')) { name = l.slice(6).trim(); continue; }
      if (l.startsWith('data:')) dataLines.push(l.slice(5).replace(/^ /, ''));
    }
  }
  flush();
  return { sessionId, text: text.trim(), events, toolCalls };
}

// ── Sessions ────────────────────────────────────────────────────────────────

export interface AskAiSession {
  sessionId?: string;
  id?: string;
  title?: string;
  updatedAt?: number | string;
  [k: string]: unknown;
}

export async function listSessions(scope: AskAiScope, ctx: AgentsCtx, limit = 50): Promise<AskAiSession[]> {
  const d = (await agentRequest(
    'GET',
    `${CP}/ask-ai/locations/${encodeURIComponent(scope.locationId)}/users/${encodeURIComponent(scope.userId)}/sessions?limit=${limit}`,
    undefined,
    ctx,
  )) as { sessions?: AskAiSession[] };
  return d.sessions ?? [];
}

export async function getSession(scope: AskAiScope, sessionId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('GET', `${CP}/ask-ai/sessions/${encodeURIComponent(sessionId)}${scopeQuery(scope)}`, undefined, ctx);
}

export async function deleteSession(scope: AskAiScope, sessionId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest('DELETE', `${CP}/ask-ai/sessions/${encodeURIComponent(sessionId)}${scopeQuery(scope)}`, undefined, ctx);
}
