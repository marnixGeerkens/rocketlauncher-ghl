/**
 * Tier-2 — Private Integration tokens (PITs).
 *
 * The public API cannot create a Private Integration Token; it's a UI-only action under
 * Settings -> Private Integrations. Decoded from the user's own logged-in session and
 * verified live (create -> token works -> delete) on 2026-06-30:
 *
 *   host  backend.leadconnectorhq.com   auth  RS256 User access token (mint via tier2/auth)
 *   LIST    GET    /marketplace/private-integration/location/{loc}
 *   CREATE  POST   /marketplace/private-integration/location/{loc}
 *             body { name, description, scopes:[…], locationId }
 *             -> 201 { _id, name, scopes, activeToken:"pit-…", createdBy, … }   (token shown ONCE)
 *   DELETE  DELETE /marketplace/private-integration/location/{loc}/integration/{id} -> 200
 *
 * Notes:
 *  - Hard cap of 5 private integrations per location (server returns 400 past that).
 *  - The list endpoint masks `activeToken` (pit-xxxx****); the FULL token is only in the
 *    create response — capture and store it then, or it's unrecoverable.
 *  - `scopes` is the full set GHL exposes; the 154-scope catalog is bundled so "all scopes"
 *    works without a pre-existing integration to copy from.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeJwt, isExpired, INTERNAL_BASE, Tier2AuthError, Tier2HttpError } from './client.js';
import { redact } from '../cli/config.js';

// CommonJS output → __dirname available (matches inject.ts / ai-builder.ts).
/** The full scope catalog (captured live, 2026-06-30). */
export const ALL_SCOPES: string[] = (() => {
  try {
    return JSON.parse(readFileSync(join(__dirname, 'data', 'private-integration-scopes.json'), 'utf8')) as string[];
  } catch {
    return [];
  }
})();

export interface PitCtx {
  /** RS256 User access token (from ensureFreshToken). */
  token: string;
  nowMs: number;
}

export interface PrivateIntegration {
  _id: string;
  name: string;
  description?: string;
  scopes: string[];
  /** Masked in list responses (pit-xxxx****); full value only on create. */
  activeToken?: string;
  createdBy?: { name?: string; userId?: string };
  createdAt?: string;
  lastUsed?: string;
}

function pitHeaders(token: string): Record<string, string> {
  return {
    accept: 'application/json, text/plain, */*',
    authorization: `Bearer ${token}`,
    channel: 'APP',
    source: 'WEB_USER',
    version: '2021-07-28',
    'content-type': 'application/json',
  };
}

async function pitRequest(method: string, path: string, body: unknown, ctx: PitCtx): Promise<unknown> {
  if (isExpired(ctx.token, ctx.nowMs)) {
    throw new Tier2AuthError('Access token expired — mint a fresh one (`rlu-ghl auth mint`).');
  }
  const res = await fetch(`${INTERNAL_BASE}${path}`, {
    method,
    headers: pitHeaders(ctx.token),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    throw new Tier2AuthError(`Private Integration auth rejected (HTTP ${res.status}). Token stale; re-mint/login.`);
  }
  if (!res.ok) {
    throw new Tier2HttpError(res.status, `Private Integration ${method} ${path} → HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

const base = (loc: string) => `/marketplace/private-integration/location/${loc}`;

/** List a location's private integrations (tokens masked). */
export async function listPrivateIntegrations(locationId: string, ctx: PitCtx): Promise<PrivateIntegration[]> {
  const data = await pitRequest('GET', base(locationId), undefined, ctx);
  return Array.isArray(data) ? (data as PrivateIntegration[]) : [];
}

export interface CreatePitInput {
  name: string;
  description?: string;
  /** Defaults to the full catalog (ALL_SCOPES) when omitted. */
  scopes?: string[];
}

/** Build the create request body (also used by the dry-run preview). */
export function buildCreateBody(locationId: string, input: CreatePitInput): Record<string, unknown> {
  const scopes = input.scopes && input.scopes.length ? input.scopes : ALL_SCOPES;
  return {
    name: input.name,
    description: input.description ?? input.name,
    scopes,
    locationId,
  };
}

/**
 * Create a private integration and return it WITH the full `activeToken` (pit-…).
 * The token is returned exactly once — persist it immediately.
 */
export async function createPrivateIntegration(
  locationId: string,
  input: CreatePitInput,
  ctx: PitCtx,
): Promise<PrivateIntegration> {
  const data = (await pitRequest('POST', base(locationId), buildCreateBody(locationId, input), ctx)) as PrivateIntegration;
  if (!data?.activeToken) {
    throw new Error('Create succeeded but no activeToken was returned — cannot recover the token.');
  }
  return data;
}

/** Delete a private integration by id. */
export async function deletePrivateIntegration(locationId: string, integrationId: string, ctx: PitCtx): Promise<void> {
  await pitRequest('DELETE', `${base(locationId)}/integration/${integrationId}`, undefined, ctx);
}

/** Dry-run preview of a create (token redacted). */
export function previewCreatePrivateIntegration(locationId: string, input: CreatePitInput, token?: string): unknown {
  const body = buildCreateBody(locationId, input);
  return {
    method: 'POST',
    url: `${INTERNAL_BASE}${base(locationId)}`,
    headers: { ...pitHeaders(token ?? 'REDACTED'), authorization: `Bearer ${redact(token)}` },
    body: { ...body, scopes: `[${(body.scopes as string[]).length} scopes]` },
  };
}

/** Convenience: how many scopes the full catalog has (for messaging). */
export function allScopesCount(): number {
  return ALL_SCOPES.length;
}

/** Tiny helper so callers can sanity-check a token is a User access JWT before use. */
export function isUserAccessToken(token: string, nowMs: number): boolean {
  const c = decodeJwt(token);
  return c?.authClass === 'User' && !isExpired(token, nowMs);
}
