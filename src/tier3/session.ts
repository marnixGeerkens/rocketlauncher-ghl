/**
 * Tier-3/Tier-2 session storage.
 *
 * One folder per account under ~/.rlu-ghl/sessions/<account>/ (gitignored secrets):
 *   - storageState.json   — Playwright cookies + origins (the logged-in session)
 *   - tokens.json         — discovered Tier-2 bearer token(s), timestamped
 * Nothing here is ever committed; see .gitignore.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RLU_SESSIONS } from '../cli/config.js';

export interface HarvestedTokens {
  /** ISO timestamp (passed in — scripts must not call Date.now at import time). */
  capturedAt: string;
  /** Map of discovered key -> JWT-ish value (e.g. localStorage key it came from). */
  tokens: Record<string, string>;
  /** The most likely primary bearer token, if one stood out. */
  primary?: string;
}

export function sessionDir(account: string): string {
  return join(RLU_SESSIONS, sanitize(account));
}

export function storageStatePath(account: string): string {
  return join(sessionDir(account), 'storageState.json');
}

export function tokensPath(account: string): string {
  return join(sessionDir(account), 'tokens.json');
}

export function ensureSessionDir(account: string): string {
  const dir = sessionDir(account);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function hasStorageState(account: string): boolean {
  return existsSync(storageStatePath(account));
}

export function listAccounts(): string[] {
  if (!existsSync(RLU_SESSIONS)) return [];
  return readdirSync(RLU_SESSIONS, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .filter((name) => existsSync(join(RLU_SESSIONS, name, 'storageState.json')));
}

export function readTokens(account: string): HarvestedTokens | undefined {
  const p = tokensPath(account);
  if (!existsSync(p)) return undefined;
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as HarvestedTokens;
  } catch {
    return undefined;
  }
}

export function writeTokens(account: string, data: HarvestedTokens): void {
  ensureSessionDir(account);
  writeFileSync(tokensPath(account), JSON.stringify(data, null, 2), 'utf8');
}

/** Filesystem-safe account folder name. */
export function sanitize(account: string): string {
  return account.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'default';
}
