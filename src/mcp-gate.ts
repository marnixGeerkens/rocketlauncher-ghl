/**
 * MCP-layer safety: confirm-token gate for destructive operations, JSONL audit of
 * every mutation, and LLM-actionable error shaping.
 *
 * The CLI keeps its own --yes/--force gates; ToolRegistry only enforces the token
 * gate when constructed with { confirmGate: true } (the MCP/HTTP surfaces, where
 * no human flag exists). Auditing applies on every surface.
 */
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const TOKEN_TTL_MS = 5 * 60_000;
const MAX_PENDING = 200;

// pit-… keys, JWTs, Bearer values — mirrors src/cli/config.ts redactText, duplicated
// so the registry keeps zero CLI imports.
const SECRET_RE = /(pit-[A-Za-z0-9-]{8,}|rlu_[a-f0-9]{16,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}|Bearer\s+\S+)/g;
const SECRET_KEY_RE = /token|key|secret|password|authorization/i;

export function redactDeep(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(SECRET_RE, '<redacted>');
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEY_RE.test(k) ? '<redacted>' : redactDeep(v);
    }
    return out;
  }
  return value;
}

export interface AuditTenant {
  label: string;
  location_id: string;
}

export interface AuditEntry {
  ts: string;
  surface: 'mcp' | 'http' | 'cli';
  tool: string;
  access: 'write' | 'delete' | 'send';
  params: unknown;
  outcome: 'ok' | 'error' | 'confirmation_required';
  error?: string;
  duration_ms: number;
  /** Hosted multi-tenant surface only. Never carries the bearer. */
  tenant?: AuditTenant;
}

/**
 * Outgoing operations: anything that pushes a message, document or publication to a
 * third party (the tenant's customer). Gated like destructive ops on the hosted surface,
 * because "sent" cannot be undone either. Names verified against src/tools (grep name: 'send_').
 */
const OUTGOING_TOOLS = new Set([
  'send_sms', 'send_email', 'send_invoice', 'send_estimate', 'send_review_request',
  'send_proposal_document', 'send_proposal_template', 'reply_to_review',
]);

export function isOutgoingTool(name: string): boolean {
  return OUTGOING_TOOLS.has(name) || name.startsWith('send_') || name.startsWith('publish_');
}

function auditPath(): string {
  const dir = process.env.RLU_GHL_AUDIT_DIR || join(homedir(), '.rlu-ghl');
  return join(dir, 'audit.jsonl');
}

/** Last `limit` audit lines for one tenant location, newest first. Read-side of the Activiteit list. */
export function readAudit(locationId: string, limit = 50): AuditEntry[] {
  let raw = '';
  try {
    raw = readFileSync(auditPath(), 'utf8');
  } catch {
    return [];
  }
  const out: AuditEntry[] = [];
  const lines = raw.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    const line = lines[i];
    if (!line) continue;
    try {
      const entry = JSON.parse(line) as AuditEntry;
      if (entry.tenant?.location_id === locationId) out.push(entry);
    } catch {
      // a torn line from a crash mid-write; skip it
    }
  }
  return out;
}

export function appendAudit(entry: AuditEntry): void {
  try {
    const file = auditPath();
    mkdirSync(join(file, '..'), { recursive: true });
    appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
  } catch (err) {
    // Audit must never break a live call.
    process.stderr.write(`[audit] write failed: ${(err as Error).message}\n`);
  }
}

function argsFingerprint(tool: string, args: unknown): string {
  return createHash('sha256').update(tool + '\0' + JSON.stringify(args ?? {})).digest('hex');
}

/**
 * One-time confirmation tokens for destructive operations. A token is bound to the
 * exact (tool, args) pair it previewed — re-calling with different args re-previews.
 */
export class ConfirmGate {
  private pending = new Map<string, { fingerprint: string; expires: number }>();

  issue(tool: string, args: unknown): { confirm_token: string; expires_in_seconds: number } {
    if (this.pending.size >= MAX_PENDING) {
      const oldest = this.pending.keys().next().value;
      if (oldest !== undefined) this.pending.delete(oldest);
    }
    const token = randomBytes(12).toString('hex');
    this.pending.set(token, { fingerprint: argsFingerprint(tool, args), expires: Date.now() + TOKEN_TTL_MS });
    return { confirm_token: token, expires_in_seconds: TOKEN_TTL_MS / 1000 };
  }

  consume(token: string, tool: string, args: unknown): boolean {
    const entry = this.pending.get(token);
    if (!entry) return false;
    this.pending.delete(token);
    return entry.expires > Date.now() && entry.fingerprint === argsFingerprint(tool, args);
  }
}

export interface StructuredError {
  error: string;
  code: string;
  hint: string;
  retryable: boolean;
}

/** Map any thrown error to something an LLM can act on. Secrets redacted. */
export function shapeError(err: unknown): StructuredError {
  const message = String((err as Error)?.message ?? err).replace(SECRET_RE, '<redacted>');
  const m = message.match(/\b(4\d\d|5\d\d)\b/);
  const status = m ? Number(m[1]) : undefined;
  if (status === 429) {
    return { error: message, code: 'RATE_LIMITED', hint: 'Rate limit hit. Wait a few seconds, then retry the same call.', retryable: true };
  }
  if (status === 401 || status === 403) {
    return { error: message, code: 'AUTH', hint: 'Credentials invalid or missing scope. Verify GHL_API_KEY / run `rlu-ghl auth status`.', retryable: false };
  }
  if (status === 404) {
    return { error: message, code: 'NOT_FOUND', hint: 'Resource id not found in this location. Re-check the id via a list/search operation.', retryable: false };
  }
  if (status !== undefined && status >= 500) {
    return { error: message, code: 'GHL_SERVER', hint: 'GoHighLevel server error. Retry once; report if it persists.', retryable: true };
  }
  if (status !== undefined) {
    return { error: message, code: `HTTP_${status}`, hint: 'Request rejected. Use describe_operation to re-check required fields and formats.', retryable: false };
  }
  return { error: message, code: 'ERROR', hint: 'Unexpected failure. Verify parameters with describe_operation, then retry once.', retryable: false };
}
