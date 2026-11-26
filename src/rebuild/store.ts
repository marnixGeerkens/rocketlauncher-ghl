/**
 * rebuild — working-dir + artifact store.
 *
 * Each rebuild run lives under ~/.rlu-ghl/rebuilds/<slug>/ (gitignored, like session state):
 *   extraction.json · extraction.md · blueprint.md · site/ · manifest.json · verify-report.json
 * Idempotent stages: each reads/writes its own artifact, so any stage re-runs in isolation.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export function slugify(input: string): string {
  return (input || 'site')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'site';
}

/** Root of all rebuild working dirs (under the gitignored ~/.rlu-ghl tree). */
export function rebuildsRoot(): string {
  return join(homedir(), '.rlu-ghl', 'rebuilds');
}

export function rebuildDir(slug: string): string {
  return join(rebuildsRoot(), slug);
}

export function ensureRebuildDir(slug: string): string {
  const dir = rebuildDir(slug);
  mkdirSync(join(dir, 'site'), { recursive: true });
  return dir;
}

export interface RebuildManifest {
  slug: string;
  sourceUrl?: string;
  businessName?: string;
  category?: string;
  builder?: string;
  projectId?: string;
  previewUrl?: string;
  liveUrl?: string;
  features?: string[];
  stages: Record<string, string>; // stage → ISO timestamp
}

export function readManifest(slug: string): RebuildManifest {
  const p = join(rebuildDir(slug), 'manifest.json');
  if (existsSync(p)) {
    try {
      return JSON.parse(readFileSync(p, 'utf8')) as RebuildManifest;
    } catch {
      /* fall through to a fresh manifest */
    }
  }
  return { slug, stages: {} };
}

export function writeManifest(slug: string, patch: Partial<RebuildManifest>, stage?: string, nowIso?: string): RebuildManifest {
  ensureRebuildDir(slug);
  const current = readManifest(slug);
  const next: RebuildManifest = { ...current, ...patch, slug, stages: { ...current.stages, ...patch.stages } };
  if (stage) next.stages[stage] = nowIso || '';
  writeFileSync(join(rebuildDir(slug), 'manifest.json'), JSON.stringify(next, null, 2));
  return next;
}

export function writeArtifact(slug: string, name: string, content: string): string {
  ensureRebuildDir(slug);
  const p = join(rebuildDir(slug), name);
  writeFileSync(p, content);
  return p;
}

export function readArtifact(slug: string, name: string): string | undefined {
  const p = join(rebuildDir(slug), name);
  return existsSync(p) ? readFileSync(p, 'utf8') : undefined;
}
