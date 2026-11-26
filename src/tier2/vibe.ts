/**
 * Tier-2 AI Studio — "Vibe AI" website builder.
 *
 * Discovered from the user's own session. AI Studio is GHL's Vibe AI builder (prompt → website).
 * Host: backend.leadconnectorhq.com/vibe-ai. Uses the GHL "alt id" convention
 * (?alt_id={locationId}&alt_type=location) and origin leadgen-vibe-ai-builder.leadconnectorhq.com.
 * Auth = the same harvested User JWT.
 *
 * Confirmed generation flow (captured from the user's own session):
 *   POST /vibe-ai/projects            body { name }     → { id }            (create project)
 *   POST /vibe-ai/projects/{id}/chat  body { message }  → 202 Accepted      (async generation;
 *     output streams to Firebase Firestore, same pattern as workflow steps)
 */
import { isExpired, resolveInternalToken, Tier2AuthError } from './client.js';

export const VIBE_BASE = 'https://backend.leadconnectorhq.com';
const VIBE_ORIGIN = 'https://leadgen-vibe-ai-builder.leadconnectorhq.com';

import { randomUUID } from 'node:crypto';

export interface VibeCtx {
  account?: string;
  token?: string;
  nowMs: number;
}

function requireToken(ctx: VibeCtx): string {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth login`/`auth refresh`, or set GHL_INTERNAL_TOKEN.');
  if (isExpired(token, ctx.nowMs)) throw new Tier2AuthError('Tier-2 token expired — run `rlu-ghl auth refresh`.');
  return token;
}

function vibeHeaders(token: string): Record<string, string> {
  return {
    accept: 'application/json, text/plain, */*',
    authorization: `Bearer ${token}`,
    channel: 'APP',
    source: 'WEB_USER',
    version: '2021-07-28',
    origin: VIBE_ORIGIN,
    referer: `${VIBE_ORIGIN}/`,
  };
}

export function altQuery(locationId: string): string {
  return `alt_id=${encodeURIComponent(locationId)}&alt_type=location`;
}

async function vibeGet(locationId: string, path: string, ctx: VibeCtx): Promise<unknown> {
  const token = requireToken(ctx);
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${VIBE_BASE}${path}${sep}${altQuery(locationId)}`, { headers: vibeHeaders(token) });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError(`Vibe auth rejected (HTTP ${res.status}).`);
  if (!res.ok) throw new Error(`Vibe GET ${path} → HTTP ${res.status}: ${text.slice(0, 200)}`);
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

export interface VibeProject {
  id: string;
  name: string;
  slug?: string;
  createdBy?: string;
  starred?: boolean;
  url?: string;
}

/** List the location's Vibe AI website projects. */
export async function listVibeProjects(locationId: string, ctx: VibeCtx): Promise<VibeProject[]> {
  const data = (await vibeGet(locationId, '/vibe-ai/projects', ctx)) as Array<Record<string, unknown>> | { projects?: Array<Record<string, unknown>> };
  const list = Array.isArray(data) ? data : (data.projects ?? []);
  return list.map((p) => ({
    id: String(p.id ?? ''),
    name: String(p.name ?? ''),
    slug: p.slug ? String(p.slug) : undefined,
    createdBy: p.created_by ? String(p.created_by) : undefined,
    starred: Boolean(p.starred_at),
  }));
}

/** Get one Vibe project's detail. */
export async function getVibeProject(locationId: string, projectId: string, ctx: VibeCtx): Promise<unknown> {
  return vibeGet(locationId, `/vibe-ai/projects/${encodeURIComponent(projectId)}`, ctx);
}

async function vibePost(locationId: string, path: string, body: unknown, ctx: VibeCtx): Promise<{ status: number; data: unknown }> {
  return vibeSend(locationId, 'POST', path, body, ctx);
}

/** Any JSON write against the AI Studio backend (POST/PUT/PATCH/DELETE), alt-id query appended. */
async function vibeSend(
  locationId: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body: unknown,
  ctx: VibeCtx,
): Promise<{ status: number; data: unknown }> {
  const token = requireToken(ctx);
  const headers = { ...vibeHeaders(token), 'content-type': 'application/json' };
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${VIBE_BASE}${path}${sep}${altQuery(locationId)}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError(`Vibe auth rejected (HTTP ${res.status}).`);
  if (!res.ok) throw new Error(`Vibe ${method} ${path} → HTTP ${res.status}: ${text.slice(0, 200)}`);
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

export interface VibeCreateResult {
  projectId: string;
  name: string;
  prompt: string;
  url: string;
  /** Vibe generation runs async (the chat call returns 202); the site streams into the editor. */
  generationStarted: boolean;
}

/**
 * Create an EMPTY Vibe project (POST /vibe-ai/projects {name}) — no chat, so it spends ZERO AI
 * credits. Use this to seed a project that we then populate via `edit-code` (e.g. `rebuild build`).
 */
export async function createVibeProject(
  locationId: string,
  name: string,
  ctx: VibeCtx,
): Promise<{ projectId: string; name: string; url: string }> {
  const projectName = (name || 'rlu-ghl site').slice(0, 200);
  const created = (await vibePost(locationId, '/vibe-ai/projects', { name: projectName }, ctx)).data as Record<string, unknown>;
  const proj = (created.project as Record<string, unknown>) ?? created;
  const projectId = String(proj.id ?? proj._id ?? '');
  if (!projectId) throw new Error(`Vibe create returned no project id (${JSON.stringify(created).slice(0, 160)}).`);
  return { projectId, name: projectName, url: `https://app.gohighlevel.com/v2/location/${locationId}/vibe/projects/${projectId}` };
}

/**
 * Create a Vibe AI website from a prompt: create the project, then send the prompt to the chat
 * generator. Generation runs async (output streams into the editor) — this returns once kicked off.
 */
export async function createVibeWebsite(
  locationId: string,
  prompt: string,
  ctx: VibeCtx,
  name?: string,
): Promise<VibeCreateResult> {
  if (!prompt?.trim()) throw new Error('vibe create requires a prompt.');
  const projectName = (name ?? prompt).slice(0, 200);
  const created = (await vibePost(locationId, '/vibe-ai/projects', { name: projectName }, ctx)).data as Record<string, unknown>;
  const proj = (created.project as Record<string, unknown>) ?? created;
  const projectId = String(proj.id ?? proj._id ?? '');
  if (!projectId) throw new Error(`Vibe create returned no project id (${JSON.stringify(created).slice(0, 160)}).`);

  const chat = await vibePost(locationId, `/vibe-ai/projects/${encodeURIComponent(projectId)}/chat`, { message: prompt }, ctx);
  return {
    projectId,
    name: projectName,
    prompt,
    url: `https://app.gohighlevel.com/v2/location/${locationId}/vibe/projects/${projectId}`,
    generationStarted: chat.status === 202 || chat.status === 200,
  };
}

// ── Editor surface: source files, direct code edits (NO AI credits), routes, sandbox ──
//
// Discovered live from the editor (capture-and-replay from the user's own session):
//   GET  /vibe-ai/projects/{id}/files      → [{ path, kind, content, updated_at }]  (full source)
//   POST /vibe-ai/projects/{id}/edit-code  → body { changes:[{path,content}], commit_message }
//        — writes files directly. Does NOT go through the chat/LLM, so it spends ZERO credits.
//   GET  /vibe-ai/projects/{id}/routes     → [{ path, label, order }]  (pages)
//   GET  /vibe-ai/projects/{id}/sandbox    → { has_builds, ready, url }  (live preview build)
//   POST /vibe-ai/projects/{id}/sandbox    → trigger a sandbox rebuild

export interface VibeFile {
  path: string;
  kind: string;
  size: number;
}
export interface VibeFileFull {
  path: string;
  kind: string;
  content: string;
}

async function fetchVibeFiles(locationId: string, projectId: string, ctx: VibeCtx): Promise<VibeFileFull[]> {
  const data = (await vibeGet(locationId, `/vibe-ai/projects/${encodeURIComponent(projectId)}/files`, ctx)) as Array<Record<string, unknown>>;
  const list = Array.isArray(data) ? data : [];
  return list.map((f) => ({
    path: String(f.path ?? ''),
    kind: String(f.kind ?? 'text'),
    content: typeof f.content === 'string' ? (f.content as string) : '',
  }));
}

/** List a project's source files (path + kind + byte size — content omitted for token efficiency). */
export async function listVibeFiles(locationId: string, projectId: string, ctx: VibeCtx): Promise<VibeFile[]> {
  const files = await fetchVibeFiles(locationId, projectId, ctx);
  return files.map((f) => ({ path: f.path, kind: f.kind, size: f.content.length }));
}

/** Pull every source file (with content) — for `vibe pull` and `vibe push` diffing. */
export async function pullVibeFiles(locationId: string, projectId: string, ctx: VibeCtx): Promise<VibeFileFull[]> {
  return fetchVibeFiles(locationId, projectId, ctx);
}

/** Read one source file's content by path (tolerant of a leading `./` or `src/` mismatch). */
export async function getVibeFile(locationId: string, projectId: string, path: string, ctx: VibeCtx): Promise<VibeFileFull | undefined> {
  const files = await fetchVibeFiles(locationId, projectId, ctx);
  const want = path.replace(/^\.?\//, '');
  return files.find((f) => f.path === path) ?? files.find((f) => f.path === want) ?? files.find((f) => f.path.endsWith('/' + want));
}

export interface VibeCodeChange {
  path: string;
  content: string;
}

/**
 * Write source files directly (POST /edit-code). Replaces each given path's full content.
 * This bypasses the AI chat entirely — it does NOT consume AI generation credits.
 */
export async function editVibeCode(
  locationId: string,
  projectId: string,
  changes: VibeCodeChange[],
  commitMessage: string,
  ctx: VibeCtx,
): Promise<{ status: number }> {
  if (!changes.length) throw new Error('edit-code requires at least one { path, content } change.');
  const body = {
    changes,
    commit_message: commitMessage || 'Code edited via rlu-ghl',
    alt_id: locationId,
    alt_type: 'location',
  };
  const r = await vibePost(locationId, `/vibe-ai/projects/${encodeURIComponent(projectId)}/edit-code`, body, ctx);
  return { status: r.status };
}

/** Dry-run preview of a direct code edit (nothing sent). */
export function previewEditCode(locationId: string, projectId: string, changes: VibeCodeChange[], commitMessage?: string): unknown {
  return {
    plan: `POST ${VIBE_BASE}/vibe-ai/projects/${projectId}/edit-code?${altQuery(locationId)}`,
    note: 'Direct file write — does NOT use AI credits.',
    commit_message: commitMessage || 'Code edited via rlu-ghl',
    changes: changes.map((c) => ({ path: c.path, bytes: c.content.length, preview: c.content.slice(0, 120) })),
  };
}

/** List a project's routes/pages. */
export async function getVibeRoutes(locationId: string, projectId: string, ctx: VibeCtx): Promise<Array<Record<string, unknown>>> {
  const data = (await vibeGet(locationId, `/vibe-ai/projects/${encodeURIComponent(projectId)}/routes`, ctx)) as Array<Record<string, unknown>>;
  return Array.isArray(data) ? data : [];
}

export interface VibeSandbox {
  hasBuilds: boolean;
  ready: boolean;
  url: string;
}

/** Get the live-preview sandbox build status + preview URL ({projectId}.vibepreview.com when ready). */
export async function getVibeSandbox(locationId: string, projectId: string, ctx: VibeCtx): Promise<VibeSandbox> {
  const d = (await vibeGet(locationId, `/vibe-ai/projects/${encodeURIComponent(projectId)}/sandbox`, ctx)) as Record<string, unknown>;
  return { hasBuilds: Boolean(d.has_builds), ready: Boolean(d.ready), url: String(d.url ?? '') };
}

/** Trigger a sandbox rebuild (refresh the live preview after editing code). */
export async function rebuildVibeSandbox(locationId: string, projectId: string, ctx: VibeCtx): Promise<{ status: number }> {
  const r = await vibePost(locationId, `/vibe-ai/projects/${encodeURIComponent(projectId)}/sandbox`, { alt_id: locationId, alt_type: 'location' }, ctx);
  return { status: r.status };
}

// ── Publish: ship the project to its public {slug}.vibepreview.com URL ──
//   POST /vibe-ai/projects/{id}/publish  → body { version_id }  → { live_url, published_at, … }
//   The latest BUILD version_id is delivered to the editor over the Firestore realtime channel
//   (no REST list endpoint — /versions 404s). So `--version <id>` is required for a NEW build;
//   with no id we re-publish the project's current `published_version_id`.

export interface VibePublishResult {
  status: number;
  versionId: string;
  url: string;
  data: unknown;
}

/**
 * Publish a build version live (POST /publish { version_id }). Returns the public URL the
 * backend hands back (live_url / custom domain). If versionId is omitted, re-publishes the
 * project's current published_version_id; pass --version for a freshly-built version.
 */
export async function publishVibe(
  locationId: string,
  projectId: string,
  versionId: string | undefined,
  slug: string | undefined,
  ctx: VibeCtx,
): Promise<VibePublishResult> {
  // Latest version = newest chat message carrying a versionId (Firestore); fall back to the published one.
  let vid = versionId || (await listVibeVersions(projectId, ctx).catch(() => []))[0]?.id;
  if (!vid) {
    const proj = (await getVibeProject(locationId, projectId, ctx)) as Record<string, unknown>;
    vid = proj.published_version_id ? String(proj.published_version_id) : "";
    if (!vid) throw new Error("no version to publish: the project has no builds yet (run `studio prompt` first) or pass --version <id>");
  }
  const r = await vibePost(locationId, `/vibe-ai/projects/${encodeURIComponent(projectId)}/publish`, { version_id: vid }, ctx);
  // The publish response hands back the public URL directly (live_url / primary_custom_domain).
  const d = (r.data ?? {}) as Record<string, unknown>;
  const liveUrl = String(d.primary_custom_domain || d.live_url || "");
  return {
    status: r.status,
    versionId: vid,
    url: liveUrl ? `https://${liveUrl.replace(/^https?:\/\//, "")}` : slug ? `https://${slug}.vibepreview.app` : `https://${projectId}.vibepreview.app`,
    data: r.data,
  };
}

/** Dry-run preview of a publish (nothing sent). */
export function previewPublish(locationId: string, projectId: string, versionId?: string): unknown {
  return {
    plan: `POST ${VIBE_BASE}/vibe-ai/projects/${projectId}/publish?${altQuery(locationId)}`,
    body: { version_id: versionId ?? "<latest version>" },
    note: "Publishes the build live to {slug}.vibepreview.com.",
  };
}

/** Send a follow-up prompt to an existing Vibe project (iterate on the site). */
export async function vibeChat(locationId: string, projectId: string, message: string, ctx: VibeCtx): Promise<{ status: number; messageId?: string }> {
  // Captured 2026-09-11: the editor also sends session_id/thread_id/client_state/client_request_id; {message} alone is accepted (202).
  const r = await vibePost(locationId, `/vibe-ai/projects/${encodeURIComponent(projectId)}/chat`, { message, thread_id: 'main', client_request_id: randomUUID() }, ctx);
  const d = r.data as { message_id?: string } | undefined;
  return { status: r.status, messageId: d?.message_id };
}

/** Poll Firestore until the assistant is idle (or timeout). Returns the final messages. */
export async function waitForVibeIdle(projectId: string, ctx: VibeCtx, o: { timeoutMs?: number; intervalMs?: number } = {}): Promise<Array<Record<string, unknown>>> {
  const timeoutMs = o.timeoutMs ?? 10 * 60_000;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const msgs = await listVibeMessages(projectId, { ...ctx, nowMs: Date.now() });
    if (!isVibeBusy(msgs)) return msgs;
    if (Date.now() > deadline) throw new Error(`timed out after ${timeoutMs}ms waiting for generation`);
    await new Promise((r) => setTimeout(r, o.intervalMs ?? 4000));
  }
}

export function previewVibe(locationId: string, prompt: string, name?: string): unknown {
  return {
    plan: {
      create: `POST ${VIBE_BASE}/vibe-ai/projects?${altQuery(locationId)}  body { name }`,
      generate: `POST /vibe-ai/projects/{id}/chat  body { message }  (async → Firestore)`,
    },
    name: (name ?? prompt).slice(0, 200),
    prompt,
  };
}

// ── Full AI Studio surface (captured 2026-09-11 from the user's own session, see docs/ai-studio-api.md) ──
//
//   GET    /vibe-ai/projects/{id}/secrets                  → { secrets:[{name,created_at,updated_at}] }  (values never returned)
//   PUT    /vibe-ai/projects/{id}/secrets                  body { secrets:{NAME:value}, mode:"create"|"update" }
//   DELETE /vibe-ai/projects/{id}/secrets/{NAME}
//   POST   /vibe-ai/projects/{id}/unpublish                (no body)
//   GET    /vibe-ai/projects/{id}/settings  · PATCH same   (project settings document)
//   PATCH  /vibe-ai/projects/{id}/name      body { name }  · PATCH .../slug body { slug }
//   PATCH  /vibe-ai/projects/{id}/domain    body { domain, action:"add"|"remove"|"set_primary"|"clear_primary" }
//   POST   /vibe-ai/projects/{id}/remix     body { name, source_alt_id, source_alt_type, target_alt_id, target_alt_type, target_folder_id, include_history }
//   GET    /vibe-ai/projects/{id}/remix-status
//   DELETE /vibe-ai/projects/{id}
//   GET    /vibe-ai/projects/{id}/versions/{v}/download    → { url } (signed GCS zip, ~15 min)
//   POST   /vibe-ai/projects/{id}/versions/{v}/restore     (rollback) · POST .../prewarm
//   GET    /vibe-ai/projects/{id}/usage/policy
//   Versions + chat progress are NOT an HTTP endpoint: they live in Firestore
//   (project highlevel-backend, database vibe-platform, collection vibe-messages, where projectId == id).

const p = (projectId: string) => `/vibe-ai/projects/${encodeURIComponent(projectId)}`;
const altBody = (locationId: string) => ({ alt_id: locationId, alt_type: 'location' });

export interface VibeSecret { name: string; created_at?: string; updated_at?: string }

export async function listVibeSecrets(locationId: string, projectId: string, ctx: VibeCtx): Promise<VibeSecret[]> {
  const d = (await vibeGet(locationId, `${p(projectId)}/secrets`, ctx)) as { secrets?: VibeSecret[] };
  return d.secrets ?? [];
}

/** Validate a secret name the way the editor does (throws on the first violation). */
export function assertSecretName(k: string): void {
  if (!/^[A-Z][A-Z0-9_]*$/.test(k)) throw new Error(`secret name "${k}" must be UPPER_SNAKE_CASE starting with a letter`);
  if (/^VITE_/.test(k)) throw new Error(`"${k}": VITE_ names are exposed to the browser and cannot be secrets`);
  if (/^VIBE_/.test(k)) throw new Error(`"${k}": VIBE_ names are reserved for the sandbox`);
}

/** Create or update secrets. Values are write-only: the backend never returns them. */
export async function setVibeSecrets(
  locationId: string,
  projectId: string,
  secrets: Record<string, string>,
  mode: 'create' | 'update',
  ctx: VibeCtx,
): Promise<unknown> {
  for (const k of Object.keys(secrets)) assertSecretName(k);
  return (await vibeSend(locationId, 'PUT', `${p(projectId)}/secrets`, { secrets, mode }, ctx)).data;
}

export async function deleteVibeSecret(locationId: string, projectId: string, name: string, ctx: VibeCtx): Promise<unknown> {
  return (await vibeSend(locationId, 'DELETE', `${p(projectId)}/secrets/${encodeURIComponent(name)}`, undefined, ctx)).data;
}

export async function unpublishVibe(locationId: string, projectId: string, ctx: VibeCtx): Promise<unknown> {
  return (await vibeSend(locationId, 'POST', `${p(projectId)}/unpublish`, undefined, ctx)).data;
}

export async function getVibeSettings(locationId: string, projectId: string, ctx: VibeCtx): Promise<unknown> {
  return vibeGet(locationId, `${p(projectId)}/settings`, ctx);
}

export async function patchVibeSettings(locationId: string, projectId: string, patch: Record<string, unknown>, ctx: VibeCtx): Promise<unknown> {
  return (await vibeSend(locationId, 'PATCH', `${p(projectId)}/settings`, patch, ctx)).data;
}

export async function renameVibeProject(locationId: string, projectId: string, name: string, ctx: VibeCtx): Promise<unknown> {
  return (await vibeSend(locationId, 'PATCH', `${p(projectId)}/name`, { name, ...altBody(locationId) }, ctx)).data;
}

export async function setVibeSlug(locationId: string, projectId: string, slug: string, ctx: VibeCtx): Promise<unknown> {
  return (await vibeSend(locationId, 'PATCH', `${p(projectId)}/slug`, { slug }, ctx)).data;
}

export type VibeDomainAction = 'add' | 'remove' | 'set_primary' | 'clear_primary';

/** Custom-domain attach/detach. DNS must already point at AI Studio (A 162.159.140.166 / CNAME vibe.ludicrous.cloud). */
export async function patchVibeDomain(
  locationId: string,
  projectId: string,
  action: VibeDomainAction,
  domain: string | undefined,
  ctx: VibeCtx,
): Promise<unknown> {
  const body: Record<string, unknown> = { action, ...altBody(locationId) };
  if (domain) body.domain = domain;
  return (await vibeSend(locationId, 'PATCH', `${p(projectId)}/domain`, body, ctx)).data;
}

export interface VibeRemixOpts { name?: string; targetLocationId?: string; folderId?: string | null; includeHistory?: boolean }

/** Clone ("remix") a project, optionally into another sub-account. Async: poll getVibeRemixStatus. */
export async function remixVibeProject(
  locationId: string,
  projectId: string,
  o: VibeRemixOpts,
  ctx: VibeCtx,
): Promise<{ projectId: string; data: unknown }> {
  const body = {
    name: o.name ?? '',
    source_alt_id: locationId,
    source_alt_type: 'location',
    target_alt_id: o.targetLocationId ?? locationId,
    target_alt_type: 'location',
    target_folder_id: o.folderId ?? null,
    include_history: !!o.includeHistory,
  };
  const d = (await vibeSend(locationId, 'POST', `${p(projectId)}/remix`, body, ctx)).data as Record<string, unknown>;
  const proj = (d.project as Record<string, unknown>) ?? {};
  return { projectId: String(proj.id ?? ''), data: d };
}

export async function getVibeRemixStatus(locationId: string, projectId: string, ctx: VibeCtx): Promise<{ status: string; data: unknown }> {
  const d = (await vibeGet(locationId, `${p(projectId)}/remix-status`, ctx)) as Record<string, unknown>;
  return { status: String(d.status ?? ''), data: d };
}

export async function deleteVibeProject(locationId: string, projectId: string, ctx: VibeCtx): Promise<unknown> {
  return (await vibeSend(locationId, 'DELETE', p(projectId), undefined, ctx)).data;
}

export async function getVibeDownloadUrl(locationId: string, projectId: string, versionId: string, ctx: VibeCtx): Promise<string> {
  const d = (await vibeGet(locationId, `${p(projectId)}/versions/${encodeURIComponent(versionId)}/download`, ctx)) as { url?: string };
  if (!d.url) throw new Error('download endpoint returned no url');
  return d.url;
}

export async function restoreVibeVersion(locationId: string, projectId: string, versionId: string, ctx: VibeCtx): Promise<unknown> {
  return (await vibeSend(locationId, 'POST', `${p(projectId)}/versions/${encodeURIComponent(versionId)}/restore`, altBody(locationId), ctx)).data;
}

export async function getVibeUsagePolicy(locationId: string, projectId: string, ctx: VibeCtx): Promise<unknown> {
  return vibeGet(locationId, `${p(projectId)}/usage/policy`, ctx);
}

/** Generic dry-run plan for any write on this surface. */
export function previewVibeWrite(locationId: string, method: string, path: string, body?: unknown, note?: string): unknown {
  return { plan: `${method} ${VIBE_BASE}${path}?${altQuery(locationId)}`, ...(body === undefined ? {} : { body }), ...(note ? { note } : {}) };
}

// ── Firestore side-channel: chat messages, versions, build status ────────────────────────
//
// The editor never lists versions over HTTP. It signs into Firebase with a custom token from
// GET /oauth/2/login/current (backend, user JWT) and listens on Firestore. We replay that with
// the REST API: signInWithCustomToken → runQuery. FIREBASE_WEB_KEY is the public web client key
// embedded in the AI Studio frontend bundle (not a secret).

export const FIREBASE_WEB_KEY = 'AIzaSyB_w3vXmsI7WeQtrIOkjR6xTRVN5uOieiE';
const FIRESTORE_DOCS = 'projects/highlevel-backend/databases/vibe-platform/documents';
let idTokenCache: { token: string; expMs: number } | undefined;

async function firebaseIdToken(ctx: VibeCtx): Promise<string> {
  if (idTokenCache && idTokenCache.expMs > ctx.nowMs + 60_000) return idTokenCache.token;
  const token = requireToken(ctx);
  const cur = await fetch(`${VIBE_BASE}/oauth/2/login/current`, {
    headers: { ...vibeHeaders(token), origin: 'https://app.gohighlevel.com', referer: 'https://app.gohighlevel.com/' },
  });
  if (!cur.ok) throw new Error(`oauth/2/login/current → HTTP ${cur.status}`);
  const custom = ((await cur.json()) as { token?: string }).token;
  if (!custom) throw new Error('oauth/2/login/current returned no custom token');
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${FIREBASE_WEB_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  if (!res.ok) throw new Error(`firebase signInWithCustomToken → HTTP ${res.status}`);
  const d = (await res.json()) as { idToken: string; expiresIn?: string };
  idTokenCache = { token: d.idToken, expMs: ctx.nowMs + Number(d.expiresIn ?? 3600) * 1000 };
  return d.idToken;
}

/** Firestore value → plain JS. */
export function fromFirestoreValue(v: unknown): unknown {
  if (!v || typeof v !== 'object') return v;
  const o = v as Record<string, unknown>;
  if ('stringValue' in o) return o.stringValue;
  if ('integerValue' in o) return Number(o.integerValue);
  if ('doubleValue' in o) return o.doubleValue;
  if ('booleanValue' in o) return o.booleanValue;
  if ('timestampValue' in o) return o.timestampValue;
  if ('nullValue' in o) return null;
  if ('arrayValue' in o) return ((o.arrayValue as { values?: unknown[] }).values ?? []).map(fromFirestoreValue);
  if ('mapValue' in o) return fromFirestoreFields((o.mapValue as { fields?: Record<string, unknown> }).fields ?? {});
  return v;
}
export function fromFirestoreFields(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromFirestoreValue(v);
  return out;
}

/** All chat messages of a project (ordered), as plain objects with `_id` = document id. */
export async function listVibeMessages(projectId: string, ctx: VibeCtx): Promise<Array<Record<string, unknown>>> {
  const idToken = await firebaseIdToken(ctx);
  const res = await fetch(`https://firestore.googleapis.com/v1/${FIRESTORE_DOCS}:runQuery`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'vibe-messages' }],
        where: { fieldFilter: { field: { fieldPath: 'projectId' }, op: 'EQUAL', value: { stringValue: projectId } } },
        orderBy: [{ field: { fieldPath: 'order' }, direction: 'ASCENDING' }],
      },
    }),
  });
  if (!res.ok) throw new Error(`firestore runQuery → HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const rows = (await res.json()) as Array<{ document?: { name: string; fields?: Record<string, unknown> } }>;
  return rows
    .filter((r) => r.document)
    .map((r) => ({ _id: r.document!.name.split('/').pop(), ...fromFirestoreFields(r.document!.fields ?? {}) }));
}

export interface VibeVersion { id: string; label: string; createdAt: string; messageId: string; buildStatus?: string; bookmarked: boolean }

/** Version history = chat messages that carry a versionId (same derivation as the editor). */
export function versionsFromMessages(messages: Array<Record<string, unknown>>): VibeVersion[] {
  return messages
    .filter((m) => m.versionId)
    .map((m) => ({
      id: String(m.versionId),
      label: (String(m.editTitle ?? '') || messageText(m) || 'Code edited in Code Editor').slice(0, 120),
      createdAt: String(m.timestamp ?? m.createdAt ?? ''),
      messageId: String(m._id ?? m.id ?? ''),
      buildStatus: m.buildStatus ? String(m.buildStatus) : undefined,
      bookmarked: !!m.bookmarked,
    }))
    .reverse();
}

export async function listVibeVersions(projectId: string, ctx: VibeCtx): Promise<VibeVersion[]> {
  return versionsFromMessages(await listVibeMessages(projectId, ctx));
}

/** Human-readable text of a message (user: string; assistant: completionSummary / content blocks). */
export function messageText(m: Record<string, unknown>): string {
  if (typeof m.content === 'string') return m.content;
  if (m.completionSummary) return String(m.completionSummary);
  if (Array.isArray(m.content)) return m.content.map((b) => (b as Record<string, unknown>).message ?? (b as Record<string, unknown>).text ?? '').filter(Boolean).join(' ');
  return String(m.editTitle ?? m.content ?? '');
}

export interface VibeQuestion { messageId: string; kind: string; title?: string; summary?: string; secretNames: string[]; raw: Record<string, unknown> }

/** The agent stops and asks (e.g. kind "secret_input" → add secrets, then answer). Returns the pending one, if any. */
export function pendingQuestion(messages: Array<Record<string, unknown>>): VibeQuestion | undefined {
  const last = [...messages].reverse().find((m) => m.role === 'assistant');
  const q = last?.question as Record<string, unknown> | undefined;
  if (!q || q.status !== 'pending') return undefined;
  return { messageId: String(last!._id ?? last!.id), kind: String(q.kind ?? ''), title: q.title ? String(q.title) : undefined, summary: q.summary ? String(q.summary) : undefined, secretNames: Array.isArray(q.secretNames) ? q.secretNames.map(String) : [], raw: q };
}

/** Resume the agent after a question. For secret_input, PUT the secrets first (setVibeSecrets), then call this. */
export async function answerVibeQuestion(locationId: string, projectId: string, q: { messageId: string; kind: string }, ctx: VibeCtx, extra: Record<string, unknown> = {}): Promise<{ status: number; messageId?: string }> {
  const body = { thread_id: 'main', is_answer: true, answer_type: q.kind, question_message_id: q.messageId, ...altBody(locationId), ...extra };
  const r = await vibePost(locationId, `${p(projectId)}/chat`, body, ctx);
  return { status: r.status, messageId: (r.data as { message_id?: string } | undefined)?.message_id };
}

/** Is the assistant still working? Observed: last assistant message flips `completed:true` and buildStatus "ready" when done. */
export function isVibeBusy(messages: Array<Record<string, unknown>>): boolean {
  const last = [...messages].reverse().find((m) => m.role === 'assistant' || m.role === 'user');
  if (!last) return false;
  if (last.role === 'user') return true; // prompt sent, no assistant reply yet
  if ((last.question as Record<string, unknown> | undefined)?.status === 'pending') return false; // waiting on us
  if (last.completed !== true) return true;
  return ['building', 'validating', 'pending', 'queued'].includes(String(last.buildStatus ?? '').toLowerCase());
}

// ── Code-derived views: /api routes + server functions (no endpoint exists; the editor reads files too) ──

export interface VibeApiRoute { path: string; methods: string[]; file: string }
export interface VibeServerFn { name: string; method: string; file: string }

export function deriveApiRoutes(files: Array<{ path: string; content?: string }>): VibeApiRoute[] {
  const out: VibeApiRoute[] = [];
  for (const f of files) {
    if (!/^src\/routes\/api\//.test(f.path) || !f.content) continue;
    const m = f.content.match(/createFileRoute\(\s*["'`]([^"'`]+)["'`]/);
    const methods = [...f.content.matchAll(/[{,\s](GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s*:/g)].map((x) => x[1]);
    const fallback = '/' + f.path.replace(/^src\/routes\//, '').replace(/\.tsx?$/, '').replace(/\/index$/, '');
    out.push({ path: m?.[1] ?? fallback, methods, file: f.path });
  }
  return out;
}

export function deriveServerFns(files: Array<{ path: string; content?: string }>): VibeServerFn[] {
  const out: VibeServerFn[] = [];
  for (const f of files) {
    if (!/\.tsx?$/.test(f.path) || !f.content || !f.content.includes('createServerFn')) continue;
    for (const m of f.content.matchAll(/export\s+const\s+(\w+)\s*=\s*createServerFn\(\s*(?:\{[^}]*method\s*:\s*["'](\w+)["'][^}]*\})?/g)) {
      out.push({ name: m[1], method: m[2] ?? 'POST', file: f.path });
    }
  }
  return out;
}
