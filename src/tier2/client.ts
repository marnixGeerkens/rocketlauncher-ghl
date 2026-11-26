/**
 * Tier 2 — internal API client (backend.leadconnectorhq.com).
 *
 * Original code. Replays the user's own logged-in session against the web app's backend to do
 * what the public API refuses (above all: workflow create/edit). Auth is a Bearer JWT harvested
 * from the user's session (Tier 3) or supplied via GHL_INTERNAL_TOKEN for a one-off. The token,
 * headers, and paths are discovered from the user's own capture — never fabricated. Tokens are
 * short-lived (~1h); we check expiry and surface 401s so the dispatcher can fall through to Tier 3.
 */
import { redact } from '../cli/config.js';
import { listAccounts, readTokens } from '../tier3/session.js';

export const INTERNAL_BASE = 'https://backend.leadconnectorhq.com';
const WORKFLOW_ORIGIN = 'https://client-app-automation-workflows.leadconnectorhq.com';

export class Tier2AuthError extends Error {}
export class Tier2HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export interface JwtClaims {
  authClass?: string;
  authClassId?: string;
  channel?: string;
  source?: string;
  iat?: number;
  exp?: number;
  [k: string]: unknown;
}

/** Decode a JWT payload (no verification — we only read claims like authClassId/exp). */
export function decodeJwt(token: string): JwtClaims | undefined {
  const parts = token.split('.');
  if (parts.length !== 3) return undefined;
  try {
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(payload, 'base64').toString('utf8');
    return JSON.parse(json) as JwtClaims;
  } catch {
    return undefined;
  }
}

/** Token expired (or expiring within skewMs)? `nowMs` injected for testability. */
export function isExpired(token: string, nowMs: number, skewMs = 30_000): boolean {
  const claims = decodeJwt(token);
  if (!claims?.exp) return false; // unknown — let the server decide
  return claims.exp * 1000 <= nowMs + skewMs;
}

/**
 * Select the strongest harvested bearer. The workflow backend requires a USER access token
 * (`authClass: User`) — not a v1 token, not a refresh token — so we decode claims and score
 * candidates. A fresh User access token must beat an expired token from an earlier account;
 * account directories are alphabetical and therefore do not imply recency.
 */
export function selectBestInternalToken(
  candidates: Iterable<[string, string]>,
  nowMs: number,
): string | undefined {
  let best: { score: number; token: string } | undefined;
  let bestExpired: { score: number; token: string } | undefined;
  for (const [key, val] of candidates) {
    if (!val.startsWith('eyJ')) continue;
    const claims = decodeJwt(val);
    if (!claims) continue;
    let score = 0;
    if (claims.authClass === 'User') score += 10; // workflow API requires a user token
    if (/access/i.test(key)) score += 5;
    if (/refresh/i.test(key)) score -= 20; // refresh tokens are not API bearers
    if (/v2/i.test(key)) score += 3;
    if (/minted/i.test(key)) score += 4; // the freshly-minted access token (see ensureFreshToken)
    // A token that has already expired is useless as a bearer — never prefer it over a live one.
    // Track the best expired one only as a last-resort fallback (so the caller still surfaces a
    // clear "token expired — refresh" message instead of "no token at all").
    if (isExpired(val, nowMs)) {
      if (!bestExpired || score > bestExpired.score) bestExpired = { score, token: val };
      continue;
    }
    if (!best || score > best.score) best = { score, token: val };
  }
  return best?.token ?? bestExpired?.token;
}

export function resolveInternalToken(account?: string): string | undefined {
  if (process.env.GHL_INTERNAL_TOKEN) return process.env.GHL_INTERNAL_TOKEN;
  const accounts = account ? [account] : listAccounts();
  const candidates: [string, string][] = [];
  for (const acc of accounts) {
    const harvested = readTokens(acc);
    if (!harvested?.tokens) continue;
    for (const entry of Object.entries(harvested.tokens)) candidates.push(entry);
  }
  return selectBestInternalToken(candidates, Date.now());
}

export function buildHeaders(token: string): Record<string, string> {
  return {
    accept: 'application/json, text/plain, */*',
    authorization: `Bearer ${token}`,
    channel: 'APP',
    source: 'WEB_USER',
    'content-type': 'application/json',
    origin: WORKFLOW_ORIGIN,
    referer: `${WORKFLOW_ORIGIN}/`,
  };
}

export interface InternalContext {
  token: string;
  nowMs: number;
}

/** Make a raw internal-API request. Throws Tier2AuthError on expiry/401 so the caller can fall through. */
export async function internalRequest(
  method: string,
  path: string,
  body: unknown,
  ctx: InternalContext,
  extraHeaders?: Record<string, string>,
): Promise<unknown> {
  if (isExpired(ctx.token, ctx.nowMs)) {
    throw new Tier2AuthError('Tier-2 session token expired — re-run `rlu-ghl auth login` to refresh.');
  }
  const res = await fetch(`${INTERNAL_BASE}${path}`, {
    method,
    headers: { ...buildHeaders(ctx.token), ...(extraHeaders ?? {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    throw new Tier2AuthError(`Tier-2 auth rejected (HTTP ${res.status}). Token may be stale; re-login.`);
  }
  if (!res.ok) {
    throw new Tier2HttpError(res.status, `Tier-2 ${method} ${path} → HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

/** For dry-run previews: assemble the request with the token redacted. */
export function previewRequest(method: string, path: string, body: unknown, token?: string): unknown {
  const headers = token ? buildHeaders(token) : buildHeaders('REDACTED');
  headers.authorization = `Bearer ${redact(token)}`;
  return { method, url: `${INTERNAL_BASE}${path}`, headers, body };
}
