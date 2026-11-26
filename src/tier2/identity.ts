/**
 * Who am I, and the two tokens the GHL web app carries.
 *
 * `GET {oauth}/2/login/current` with the harvested User access token returns the acting
 * identity plus a fresh pair: `authToken` (the `Authorization: Bearer` value) and `token`
 * (a Firebase **custom** token). Several internal surfaces want the `token-id` header — and
 * that is NOT the custom token: the app signs the custom token in to Firebase and sends the
 * resulting **ID token**. Skipping that exchange is what makes Ask AI's browser-control
 * channel answer `Unauthorized: E003`.
 *
 * The Firebase web API key is public (it ships in GHL's own front-end bundle); override with
 * `GHL_FIREBASE_API_KEY` if GHL rotates it.
 */
import { type AgentsCtx } from './agents.js';
import { resolveInternalToken, Tier2AuthError } from './client.js';

const OAUTH_BASE = 'https://backend.leadconnectorhq.com/oauth';
const FIREBASE_SIGNIN = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken';
const FIREBASE_API_KEY = 'AIzaSyB_w3vXmsI7WeQtrIOkjR6xTRVN5uOieiE';   // project `highlevel-backend`

export interface WebIdentity {
  userId: string;
  companyId: string;
  /** Fresh `Authorization: Bearer` value (~1 h). */
  authToken: string;
  /** Firebase **ID** token — the `token-id` header value (~1 h). */
  tokenId: string;
  role?: string;
  type?: string;
  name?: string;
}

/** Resolve the acting identity and mint both tokens the web app uses. */
export async function resolveWebIdentity(ctx: AgentsCtx): Promise<WebIdentity> {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth login` (or `auth refresh`).');

  const res = await fetch(`${OAUTH_BASE}/2/login/current`, {
    headers: {
      authorization: `Bearer ${token}`,
      source: 'WEB_USER',
      channel: 'APP',
      version: ctx.version ?? '2021-07-28',
    },
  });
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError(`login/current rejected (HTTP ${res.status}). Re-login/refresh.`);
  if (!res.ok) throw new Error(`login/current failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const me = await res.json() as { userId?: string; companyId?: string; authToken?: string; token?: string; role?: string; type?: string; name?: string };
  if (!me.userId || !me.authToken || !me.token) throw new Error('login/current returned no identity — the session token is stale.');

  return {
    userId: me.userId,
    companyId: me.companyId ?? '',
    authToken: me.authToken,
    tokenId: await exchangeCustomToken(me.token),
    role: me.role,
    type: me.type,
    name: me.name,
  };
}

/** Firebase custom token → ID token. This is the step the `token-id` header needs. */
export async function exchangeCustomToken(customToken: string): Promise<string> {
  const key = process.env.GHL_FIREBASE_API_KEY ?? FIREBASE_API_KEY;
  const res = await fetch(`${FIREBASE_SIGNIN}?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: customToken, returnSecureToken: true }),
  });
  const body = await res.json() as { idToken?: string; error?: { message?: string } };
  if (!res.ok || !body.idToken) throw new Error(`Firebase sign-in failed: HTTP ${res.status} ${body.error?.message ?? ''}`);
  return body.idToken;
}
