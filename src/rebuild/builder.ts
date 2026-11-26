/**
 * rebuild Stage 3 — builder adapters.
 *
 * Default = `vibe` (GoHighLevel AI Studio): it carries the native CRM features that make the
 * rebuild an upsell. We reuse the proven src/tier2/vibe.ts functions (push = ZERO AI credits).
 * `nextjs`/`v0`/`bolt` are deliberate stubs (non-GHL output) — they change ONLY the build backend.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pullVibeFiles, editVibeCode, type VibeCtx, type VibeCodeChange } from '../tier2/vibe.js';

export const BUILDERS = ['vibe', 'nextjs', 'v0', 'bolt'] as const;
export type BuilderName = (typeof BUILDERS)[number];
export const DEFAULT_BUILDER: BuilderName = 'vibe';

export function validateBuilder(name?: string): BuilderName {
  const n = (name ?? DEFAULT_BUILDER) as BuilderName;
  if (!BUILDERS.includes(n)) throw new Error(`--builder must be one of ${BUILDERS.join(', ')} (got ${name})`);
  if (n !== 'vibe') throw new Error(`Builder "${n}" is a stub (non-GHL output). Only "vibe" is live — it carries the GHL upsell. Use --builder vibe.`);
  return n;
}

const SKIP = /(^|[\\/])(node_modules|\.git|dist|build|\.next|\.cache|out)([\\/]|$)/;

export interface LocalFile {
  path: string;
  content: string;
}

/** Walk a local site/ directory into [{path, content}] (forward-slash paths, sane size cap). */
export function collectLocalFiles(dir: string): LocalFile[] {
  const files: LocalFile[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (SKIP.test(full)) continue;
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (st.size < 2_000_000) files.push({ path: relative(dir, full).split(sep).join('/'), content: readFileSync(full, 'utf8') });
    }
  };
  walk(dir);
  return files;
}

/** Diff local files against the remote project; return only the changed/new ones. */
export function computeChanges(local: LocalFile[], remote: Array<{ path: string; content: string }>): VibeCodeChange[] {
  const remoteMap = new Map(remote.map((f) => [f.path, f.content]));
  return local.filter((f) => remoteMap.get(f.path) !== f.content).map((f) => ({ path: f.path, content: f.content }));
}

export interface PushPlan {
  changes: VibeCodeChange[];
  paths: string[];
}

/** Compute what a push would change (no network write) — for the dry-run/gate preview. */
export async function planPush(locationId: string, projectId: string, dir: string, ctx: VibeCtx): Promise<PushPlan> {
  const local = collectLocalFiles(dir);
  const remote = await pullVibeFiles(locationId, projectId, ctx);
  const changes = computeChanges(local, remote);
  return { changes, paths: changes.map((c) => c.path) };
}

/** Execute the push (ZERO AI credits via edit-code). */
export async function pushSite(locationId: string, projectId: string, changes: VibeCodeChange[], ctx: VibeCtx, message: string): Promise<{ status: number; changed: number; paths: string[] }> {
  if (!changes.length) return { status: 200, changed: 0, paths: [] };
  const r = await editVibeCode(locationId, projectId, changes, message, ctx);
  return { status: r.status, changed: changes.length, paths: changes.map((c) => c.path) };
}
