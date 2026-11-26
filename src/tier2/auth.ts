/**
 * Tier-2 token minting — headless access-token refresh.
 *
 * The harvested User access token (`authClass: User`, RS256) lasts ~1h, so the whole
 * Tier-2 layer would otherwise die hourly and force a browser re-login. The two refresh
 * tokens captured at login last ~30 days, and GHL's web app exchanges them for a fresh
 * access token at:
 *
 *   POST backend.leadconnectorhq.com/oauth/2/login/token
 *     header  refresh-token: <V1 HS256 refresh JWT>     (cookie refresh-token-v1)
 *     body    { refreshTokenV2: <V2 RS256 refresh JWT> } (cookie refresh-token-v2)
 *   -> { authToken: <RS256 User access ~1h>, refreshToken: <V2 refresh ~30d>,
 *        jwt / v1JWTs.{jwt,refreshJwt}: <HS256 V1 access/refresh> }
 *
 * Discovered at runtime from the user's own session (capture-and-replay) — never
 * fabricated. Refresh tokens may rotate, so we persist the fresh ones back.
 */
import { decodeJwt, isExpired, INTERNAL_BASE, Tier2AuthError } from './client.js';
import { readTokens, writeTokens, type HarvestedTokens } from '../tier3/session.js';

const V1_KEY = 'cookie:refresh-token-v1';
const V2_KEY = 'cookie:refresh-token-v2';
/** Where the freshly minted RS256 User access token is cached in tokens.json. */
export const MINTED_KEY = 'minted:access-token';

export interface MintResult {
  authToken: string;
  /** Whether refresh tokens were present and the call succeeded. */
  minted: boolean;
}

/** Mint a fresh RS256 User access token from the stored refresh tokens (no browser). */
export async function mintAccessToken(account: string, nowMs: number): Promise<string> {
  const store = readTokens(account);
  const v1 = store?.tokens?.[V1_KEY];
  const v2 = store?.tokens?.[V2_KEY];
  if (!v1 || !v2) {
    throw new Tier2AuthError(
      `No refresh tokens for account "${account}". Run \`rlu-ghl auth login\` to capture a session.`,
    );
  }
  const res = await fetch(`${INTERNAL_BASE}/oauth/2/login/token`, {
    method: 'POST',
    headers: {
      'refresh-token': v1,
      channel: 'APP',
      source: 'WEB_USER',
      'content-type': 'application/json',
      accept: 'application/json, text/plain, */*',
      version: '2021-07-28',
    },
    body: JSON.stringify({ refreshTokenV2: v2 }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Tier2AuthError(`Token mint failed (HTTP ${res.status}). Refresh tokens may be expired — re-run \`rlu-ghl auth login\`.`);
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Tier2AuthError('Token mint returned a non-JSON response.');
  }
  const authToken = body.authToken as string | undefined;
  if (!authToken) throw new Tier2AuthError('Token mint response had no authToken.');

  // Persist the fresh access token + any rotated refresh tokens back to the session store.
  const nextTokens: Record<string, string> = { ...(store!.tokens ?? {}) };
  nextTokens[MINTED_KEY] = authToken;
  if (typeof body.refreshToken === 'string') nextTokens[V2_KEY] = body.refreshToken;
  const v1Refresh = (body.v1JWTs as Record<string, unknown> | undefined)?.refreshJwt;
  if (typeof v1Refresh === 'string') nextTokens[V1_KEY] = v1Refresh;
  const next: HarvestedTokens = {
    capturedAt: new Date(nowMs).toISOString(),
    tokens: nextTokens,
    primary: authToken,
  };
  writeTokens(account, next);
  return authToken;
}

/**
 * Return a valid RS256 User access token for the account: reuse the cached minted token
 * if it's still fresh, otherwise mint a new one. This is what makes Tier-2 headless for
 * the ~30-day life of the refresh tokens.
 */
export async function ensureFreshToken(account: string, nowMs: number): Promise<string> {
  const store = readTokens(account);
  const cached = store?.tokens?.[MINTED_KEY];
  if (cached) {
    const claims = decodeJwt(cached);
    // Keep a 2-min safety margin so a token doesn't expire mid-request.
    if (claims?.authClass === 'User' && !isExpired(cached, nowMs, 120_000)) return cached;
  }
  return mintAccessToken(account, nowMs);
}
