/**
 * Lead Miner client — the only place that talks to the RocketLauncher Lead Miner app.
 *
 * Lead Miner is a first-party Cloudflare-Worker app (built with ChatGPT Sites) that drives Apify's
 * Google-Maps scraper + BuiltWith and pushes the results into GoHighLevel. It is installed in a
 * location as a dashboard `object-embed` widget pointing at:
 *
 *   /embed?locationId={{location.id}}&embedKey={{ custom_values.lead_miner_embed_key }}
 *
 * AUTH (verified live 2026-08-27). Two paths; the CLI always prefers the first:
 *
 *   1. EMBED KEY (no writes) — read the `lead_miner_embed_key` custom value with the location's own
 *      PIT, then POST /api/session/embed. This is exactly what the dashboard iframe does.
 *   2. PIT CONNECT (writes!) — POST /api/session/connect {locationId, token}. This ROTATES the
 *      embed key custom value on every call, so it is exposed only as an explicit repair command
 *      (`rlu-ghl leads connect --repair`) and is never called implicitly.
 *
 * Sessions are opaque bearer tokens valid 8 hours; they are cached per location under
 * ~/.rlu-ghl/leadminer/<locationId>.json (mode 600) and refreshed on expiry or a 401.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RLU_HOME, DEFAULT_BASE_URL, loadEnvFiles } from '../cli/config.js';
import { readLocationPit, sanitizeLocationId } from '../cli/locations.js';

/** Production host of the Lead Miner app. Override with --app-origin / LEADMINER_ORIGIN. */
export const DEFAULT_LEADMINER_ORIGIN =
  'https://rocketlauncher-lead-miner.marnix-geerkens.chatgpt.site';

/** The custom value the embed widget reads its key from. */
export const EMBED_KEY_FIELD = '{{ custom_values.lead_miner_embed_key }}';

const SESSIONS_DIR = join(RLU_HOME, 'leadminer');
/** Refresh a little before the real expiry so a long command never dies mid-flight. */
const EXPIRY_SKEW_MS = 60_000;

export class LeadMinerError extends Error {
  constructor(
    message: string,
    readonly code = 'LEADMINER_ERROR',
    readonly status = 0,
    readonly action?: string,
    readonly retryable = false,
  ) {
    super(message);
  }
}

export interface LeadMinerCtx {
  locationId: string;
  origin: string;
  token: string;
  expiresAt: string;
  /** How the session was obtained, for `leads status` reporting. */
  via: 'cache' | 'embed-key' | 'connect';
}

export interface ResolveOptions {
  /** Override the app origin (default LEADMINER_ORIGIN or the production host). */
  origin?: string;
  /** Explicit location PIT; else GHL_LEADMINER_PIT, else the saved per-location PIT. */
  pit?: string;
  /** Ignore the cached session and mint a fresh one. */
  force?: boolean;
}

// ── session cache ──────────────────────────────────────────────────────────

interface CachedSession {
  locationId: string;
  origin: string;
  token: string;
  expiresAt: string;
}

function sessionPath(locationId: string): string {
  return join(SESSIONS_DIR, `${sanitizeLocationId(locationId)}.json`);
}

function readCache(locationId: string, origin: string, nowMs: number): CachedSession | undefined {
  const p = sessionPath(locationId);
  if (!existsSync(p)) return undefined;
  try {
    const s = JSON.parse(readFileSync(p, 'utf8')) as CachedSession;
    if (s.origin !== origin || !s.token) return undefined;
    if (new Date(s.expiresAt).getTime() - EXPIRY_SKEW_MS <= nowMs) return undefined;
    return s;
  } catch {
    return undefined;
  }
}

function writeCache(session: CachedSession): void {
  mkdirSync(SESSIONS_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(sessionPath(session.locationId), JSON.stringify(session, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
  });
}

/** Exported for tests: is a cached session still usable at `nowMs`? */
export function sessionIsFresh(expiresAt: string, nowMs: number): boolean {
  const t = new Date(expiresAt).getTime();
  return Number.isFinite(t) && t - EXPIRY_SKEW_MS > nowMs;
}

// ── credential resolution ──────────────────────────────────────────────────

export function resolveOrigin(override?: string): string {
  loadEnvFiles();
  return (override || process.env.LEADMINER_ORIGIN || DEFAULT_LEADMINER_ORIGIN).replace(/\/$/, '');
}

/** Which location a `leads` command acts on. Never falls back to a hardcoded id. */
export function resolveLeadsLocation(override?: string): string {
  loadEnvFiles();
  const id = override || process.env.GHL_LEADMINER_LOCATION || process.env.GHL_LOCATION_ID || '';
  if (!id) {
    throw new LeadMinerError(
      'No location. Pass --location <id>, or set GHL_LEADMINER_LOCATION / GHL_LOCATION_ID.',
      'LOCATION_REQUIRED',
    );
  }
  return id;
}

/** The location's own PIT: --pit → GHL_LEADMINER_PIT → saved per-location env → matching GHL_API_KEY. */
export function resolveLocationPit(locationId: string, override?: string): string {
  loadEnvFiles();
  const pit =
    override ||
    process.env.GHL_LEADMINER_PIT ||
    readLocationPit(locationId) ||
    (process.env.GHL_LOCATION_ID === locationId ? process.env.GHL_API_KEY : undefined) ||
    '';
  if (!pit) {
    throw new LeadMinerError(
      `No Private Integration Token for location ${locationId}. ` +
        'Pass --pit <pit-…>, set GHL_LEADMINER_PIT, or provision one with `rlu-ghl pit create`.',
      'PIT_REQUIRED',
    );
  }
  return pit;
}

/** Read the location's `lead_miner_embed_key` custom value with its own PIT. */
export async function fetchEmbedKey(locationId: string, pit: string): Promise<string> {
  const base = process.env.GHL_BASE_URL || DEFAULT_BASE_URL;
  const response = await fetch(`${base}/locations/${encodeURIComponent(locationId)}/customValues`, {
    headers: { Authorization: `Bearer ${pit}`, Version: '2021-07-28' },
  });
  if (!response.ok) {
    throw new LeadMinerError(
      `Could not read custom values for ${locationId} (HTTP ${response.status}).`,
      'EMBED_KEY_UNREADABLE',
      response.status,
      'The PIT needs the locations.customValues.readonly scope.',
    );
  }
  const body = (await response.json()) as { customValues?: Array<{ name?: string; fieldKey?: string; value?: string }> };
  const match = (body.customValues ?? []).find(
    (c) => c.fieldKey === EMBED_KEY_FIELD || c.name?.trim().toLowerCase() === 'lead miner embed key',
  );
  const value = match?.value?.trim() ?? '';
  if (value.length < 32 || value.includes('{{')) {
    throw new LeadMinerError(
      `Lead Miner is not connected in location ${locationId} (no usable embed key).`,
      'EMBED_KEY_MISSING',
      0,
      'Open the Lead Miner dashboard once and connect the location, or run `rlu-ghl leads connect --repair`.',
    );
  }
  return value;
}

// ── HTTP ───────────────────────────────────────────────────────────────────

async function appFetch<T>(
  origin: string,
  path: string,
  init: RequestInit & { token?: string } = {},
): Promise<T> {
  const { token, ...rest } = init;
  const response = await fetch(`${origin}${path}`, {
    ...rest,
    headers: {
      accept: 'application/json',
      ...(rest.body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...rest.headers,
    },
  });
  const text = await response.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { message: text };
  }
  const envelope = body as { data?: T; error?: { code?: string; message?: string; action?: string; retryable?: boolean } };
  if (!response.ok || envelope.error) {
    const e = envelope.error;
    throw new LeadMinerError(
      e?.message ?? `Lead Miner rejected the request (HTTP ${response.status}).`,
      e?.code ?? 'LEADMINER_REQUEST_FAILED',
      response.status,
      e?.action,
      Boolean(e?.retryable) || response.status >= 500,
    );
  }
  return (envelope.data ?? (body as T)) as T;
}

// ── sessions ───────────────────────────────────────────────────────────────

/**
 * Get a usable session for a location. Cached → embed-key path. Never rotates the embed key.
 */
export async function resolveSession(
  locationId: string,
  opts: ResolveOptions = {},
  nowMs = Date.now(),
): Promise<LeadMinerCtx> {
  const origin = resolveOrigin(opts.origin);
  if (!opts.force) {
    const cached = readCache(locationId, origin, nowMs);
    if (cached) return { ...cached, via: 'cache' };
  }
  const pit = resolveLocationPit(locationId, opts.pit);
  const embedKey = await fetchEmbedKey(locationId, pit);
  const session = await appFetch<{ token: string; expiresAt: string; locationId: string }>(
    origin,
    '/api/session/embed',
    { method: 'POST', body: JSON.stringify({ locationId, embedKey }) },
  );
  const record: CachedSession = { locationId, origin, token: session.token, expiresAt: session.expiresAt };
  writeCache(record);
  return { ...record, via: 'embed-key' };
}

/**
 * Repair path: authenticate with the location PIT. This re-provisions AND ROTATES the
 * `lead_miner_embed_key` custom value — only call it when the embed key is missing or broken.
 */
export async function connectWithPit(
  locationId: string,
  opts: ResolveOptions = {},
): Promise<LeadMinerCtx & { locationName?: string; dashboardEmbed?: unknown }> {
  const origin = resolveOrigin(opts.origin);
  const pit = resolveLocationPit(locationId, opts.pit);
  const session = await appFetch<{
    token: string;
    expiresAt: string;
    locationId: string;
    locationName?: string;
    dashboardEmbed?: unknown;
  }>(origin, '/api/session/connect', {
    method: 'POST',
    body: JSON.stringify({ locationId, token: pit }),
  });
  const record: CachedSession = { locationId, origin, token: session.token, expiresAt: session.expiresAt };
  writeCache(record);
  return {
    ...record,
    via: 'connect',
    locationName: session.locationName,
    dashboardEmbed: session.dashboardEmbed,
  };
}

/** Authenticated request against the app; re-authenticates once on a 401. */
export async function lm<T>(ctx: LeadMinerCtx, path: string, init: RequestInit = {}): Promise<T> {
  try {
    return await appFetch<T>(ctx.origin, path, { ...init, token: ctx.token });
  } catch (error) {
    if (!(error instanceof LeadMinerError) || error.status !== 401) throw error;
    const fresh = await resolveSession(ctx.locationId, { origin: ctx.origin, force: true });
    ctx.token = fresh.token;
    ctx.expiresAt = fresh.expiresAt;
    return appFetch<T>(ctx.origin, path, { ...init, token: fresh.token });
  }
}

// ── typed endpoint wrappers ────────────────────────────────────────────────

export interface LeadMinerSettings {
  locationId: string;
  defaultTags: string[];
  defaultPipelineId: string | null;
  defaultStageId: string | null;
  dedupeMode: string;
  monthlySpendCapCents: number;
  autoCreateFields: boolean;
  personalRetentionDays: number;
  visibleColumns: string[];
  brand: Record<string, string>;
  credentials: Array<{ provider: string; label: string; verificationState: string; maskedHint: string; verifiedAt: string | null }>;
  dashboardEmbed: { active: boolean; keyHint: string | null; url: string; iframe: string; lastUsedAt: string | null };
}

export interface RunSummary {
  id: string;
  name: string;
  status: string;
  apifyRunId: string | null;
  builtWithRunId: string | null;
  itemsCount: number;
  websitesCount: number;
  emailsCount: number;
  estimatedCostCents: number;
  actualCostCents: number | null;
  pushedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LeadRow {
  id: string;
  title: string;
  categoryName?: string;
  address?: string;
  phone: string | null;
  emails: string[];
  website?: string;
  domain: string | null;
  totalScore?: number;
  reviewsCount?: number;
  opportunityFlag: string | null;
  pushStatus: string;
  pushError: string | null;
  contactId: string | null;
  [key: string]: unknown;
}

export interface PushProgress {
  jobId: string;
  pushed: number;
  skipped: number;
  failed: number;
  remaining: number;
  done: boolean;
  active?: boolean;
}

export interface ScheduleView {
  id: string;
  name: string;
  enabled: boolean;
  searchMode: string;
  timezone: string;
  recurrence: Record<string, unknown>;
  cronExpressions: string[];
  input: Record<string, unknown>;
  nextRunAt: string;
  lastRunAt: string | null;
  lastRunId: string | null;
  lastStatus: string | null;
  consecutiveFailures: number;
  lastError: string | null;
}

export const getSettings = (ctx: LeadMinerCtx) => lm<LeadMinerSettings>(ctx, '/api/settings');

export const getDestinations = (ctx: LeadMinerCtx) =>
  lm<{ pipelines: Array<{ id: string; name: string; stages: Array<{ id: string; name: string }> }>; users: Array<{ id: string; name: string }> }>(
    ctx,
    '/api/catalog/destinations',
  );

export const getPricing = (ctx: LeadMinerCtx) =>
  lm<{ unit: string; prices: Record<string, number>; source?: string }>(ctx, '/api/pricing');

export const listRuns = (ctx: LeadMinerCtx) => lm<RunSummary[]>(ctx, '/api/runs');

export const getRun = (ctx: LeadMinerCtx, runId: string) =>
  lm<RunSummary & { inputJson: string; stage: string; errorCode: string | null; errorMessage: string | null }>(
    ctx,
    `/api/runs/${encodeURIComponent(runId)}`,
  );

export const createRun = (ctx: LeadMinerCtx, search: unknown) =>
  lm<{ id: string; status: string; estimatedCost: { total: number; lines: Record<string, number> }; maxTotalChargeUsd: number }>(
    ctx,
    '/api/runs',
    { method: 'POST', body: JSON.stringify(search) },
  );

export const syncRun = (ctx: LeadMinerCtx, runId: string) =>
  lm<{ status: string; autoPush: boolean; ingested?: number; merged?: number }>(
    ctx,
    `/api/runs/${encodeURIComponent(runId)}/sync`,
    { method: 'POST' },
  );

export const retryRun = (ctx: LeadMinerCtx, runId: string) =>
  lm<{ id: string; queued: boolean }>(ctx, `/api/runs/${encodeURIComponent(runId)}/retry`, { method: 'POST' });

export function getResults(
  ctx: LeadMinerCtx,
  runId: string,
  query: { q?: string; limit?: number; offset?: number } = {},
) {
  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  params.set('limit', String(Math.min(1000, Math.max(1, query.limit ?? 100))));
  params.set('offset', String(Math.max(0, query.offset ?? 0)));
  return lm<{ total: number; offset: number; items: LeadRow[] }>(
    ctx,
    `/api/runs/${encodeURIComponent(runId)}/results?${params}`,
  );
}

export const pushRun = (ctx: LeadMinerCtx, runId: string, body: { leadIds?: string[]; jobId?: string } = {}) =>
  lm<PushProgress>(ctx, `/api/runs/${encodeURIComponent(runId)}/push`, {
    method: 'POST',
    body: JSON.stringify(body),
  });

export const pushStatus = (ctx: LeadMinerCtx, runId: string) =>
  lm<{ id: string; status: string; cursor: string | null; error: string | null; counts: Record<string, number> } | null>(
    ctx,
    `/api/runs/${encodeURIComponent(runId)}/push`,
  );

/** CSV export is not JSON-enveloped — fetch it raw. */
export async function exportRunCsv(ctx: LeadMinerCtx, runId: string): Promise<string> {
  const response = await fetch(`${ctx.origin}/api/runs/${encodeURIComponent(runId)}/export`, {
    headers: { authorization: `Bearer ${ctx.token}` },
  });
  if (!response.ok) {
    throw new LeadMinerError(`CSV export failed (HTTP ${response.status}).`, 'EXPORT_FAILED', response.status);
  }
  return response.text();
}

export const listSchedules = (ctx: LeadMinerCtx) => lm<ScheduleView[]>(ctx, '/api/schedules');

export const createSchedule = (ctx: LeadMinerCtx, schedule: unknown) =>
  lm<ScheduleView>(ctx, '/api/schedules', { method: 'POST', body: JSON.stringify(schedule) });

export const updateSchedule = (ctx: LeadMinerCtx, id: string, schedule: unknown) =>
  lm<ScheduleView>(ctx, `/api/schedules/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(schedule),
  });

export const deleteSchedule = (ctx: LeadMinerCtx, id: string) =>
  lm<{ deleted: boolean }>(ctx, `/api/schedules/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    body: JSON.stringify({ confirmation: 'DELETE' }),
  });

export const runSchedule = (ctx: LeadMinerCtx, id: string) =>
  lm<{ id: string; status: string }>(ctx, `/api/schedules/${encodeURIComponent(id)}/run`, { method: 'POST' });

export const provisionLocation = (ctx: LeadMinerCtx) =>
  lm<{ steps: Array<{ name: string; status: string; detail?: string }>; pipelineId: string | null; stageId: string | null; fieldsReady: number }>(
    ctx,
    '/api/provision',
    { method: 'POST' },
  );

/** Terminal run states — nothing more will happen without an explicit retry. */
export const TERMINAL_RUN_STATUSES = ['READY', 'COMPLETED', 'PARTIAL', 'FAILED', 'ABORTED', 'STALLED'];
