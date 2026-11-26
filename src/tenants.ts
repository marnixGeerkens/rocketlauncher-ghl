/**
 * Multi-tenant store for the hosted `/mcp` surface.
 *
 * One row per tenant: a bearer token (stored as sha256 only), the GHL location the
 * tenant may touch, and a human label for the audit log. The bearer is generated
 * here, printed once by the CLI / returned once by the internal API, and never
 * stored in clear. Lookup is by hash, so a leaked database yields no usable token.
 *
 * Enabled by RLU_TENANTS_DB=<path>. Uses node:sqlite (Node >= 22.13), no dependency.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface Tenant {
  id: number;
  location_id: string;
  company_id: string;
  label: string;
  created_at: string;
  disabled_at: string | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tenants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  location_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  disabled_at TEXT
);
CREATE INDEX IF NOT EXISTS tenants_location_idx ON tenants(location_id);
`;

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Bearer format: rlu_<48 hex>. The prefix makes leaks greppable and redactable. */
export function newToken(): string {
  return 'rlu_' + randomBytes(24).toString('hex');
}

export class TenantStore {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL');
    this.db.exec(SCHEMA);
  }

  /** Creates a tenant and returns the clear-text token exactly once. */
  add(input: { location_id: string; company_id: string; label: string }): { token: string; tenant: Tenant } {
    if (!/^[A-Za-z0-9]{10,40}$/.test(input.location_id)) throw new Error('location_id must be a GHL id');
    if (!input.label.trim()) throw new Error('label is required');
    const token = newToken();
    const now = new Date().toISOString();
    // One active tenant per location: a second `add` disables the earlier token.
    this.db.prepare('UPDATE tenants SET disabled_at = ? WHERE location_id = ? AND disabled_at IS NULL')
      .run(now, input.location_id);
    const res = this.db.prepare(
      'INSERT INTO tenants (token_hash, location_id, company_id, label, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(hashToken(token), input.location_id, input.company_id, input.label.trim(), now);
    const tenant = this.byId(Number(res.lastInsertRowid));
    if (!tenant) throw new Error('insert failed');
    return { token, tenant };
  }

  /** Disables every active tenant for a location. Returns how many were disabled. */
  disable(location_id: string): number {
    const res = this.db.prepare('UPDATE tenants SET disabled_at = ? WHERE location_id = ? AND disabled_at IS NULL')
      .run(new Date().toISOString(), location_id);
    return Number(res.changes);
  }

  /** Active tenant for a bearer, or null. Unknown and disabled look identical to the caller. */
  resolve(bearer: string): Tenant | null {
    if (!bearer) return null;
    const row = this.db.prepare(
      'SELECT id, location_id, company_id, label, created_at, disabled_at FROM tenants WHERE token_hash = ?'
    ).get(hashToken(bearer)) as Tenant | undefined;
    if (!row || row.disabled_at) return null;
    return row;
  }

  byId(id: number): Tenant | null {
    const row = this.db.prepare(
      'SELECT id, location_id, company_id, label, created_at, disabled_at FROM tenants WHERE id = ?'
    ).get(id) as Tenant | undefined;
    return row ?? null;
  }

  /** Never returns tokens or hashes. */
  list(): Tenant[] {
    return this.db.prepare(
      'SELECT id, location_id, company_id, label, created_at, disabled_at FROM tenants ORDER BY id'
    ).all() as unknown as Tenant[];
  }

  activeCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM tenants WHERE disabled_at IS NULL').get() as { n: number };
    return Number(row.n);
  }

  close(): void {
    this.db.close();
  }
}

/** Fixed-window per-key rate limiter. ponytail: in-memory, one process; fine behind one systemd unit. */
export class RateLimiter {
  private buckets = new Map<string, { windowStart: number; count: number }>();
  constructor(private readonly limitPerMinute: number) {}

  allow(key: string, now = Date.now()): boolean {
    const windowStart = Math.floor(now / 60_000) * 60_000;
    const b = this.buckets.get(key);
    if (!b || b.windowStart !== windowStart) {
      this.buckets.set(key, { windowStart, count: 1 });
      if (this.buckets.size > 10_000) this.buckets.clear();
      return true;
    }
    b.count += 1;
    return b.count <= this.limitPerMinute;
  }
}
