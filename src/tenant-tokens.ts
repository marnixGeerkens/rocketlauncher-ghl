/**
 * Location access tokens for tenants, fetched from the Botchi orchestrator over loopback.
 *
 * The orchestrator owns the agency OAuth refresh token (one writer, no race); it mints a
 * location token via POST /oauth/locationToken and hands it to us. We cache per location
 * until `expires_at - 60s`.
 *
 *   GET {RLU_TOKEN_PROVIDER_URL}?location=<id>   header X-Botchi-Internal: <secret>
 *   -> { access_token, expires_at }              (expires_at = unix seconds)
 */

export interface LocationToken {
  access_token: string;
  expires_at: number;
}

export interface TokenProviderOptions {
  url: string;
  secret: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

const MARGIN_S = 60;

export class LocationTokenProvider {
  private cache = new Map<string, LocationToken>();
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly opts: TokenProviderOptions) {
    if (!opts.url) throw new Error('RLU_TOKEN_PROVIDER_URL is required in tenant mode');
    if (!opts.secret) throw new Error('BOTCHI_INTERNAL_SECRET is required in tenant mode');
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.now = opts.now ?? (() => Date.now() / 1000);
  }

  async get(locationId: string): Promise<string> {
    const hit = this.cache.get(locationId);
    if (hit && hit.expires_at - MARGIN_S > this.now()) return hit.access_token;
    const url = new URL(this.opts.url);
    url.searchParams.set('location', locationId);
    const res = await this.fetchImpl(url, {
      headers: { 'X-Botchi-Internal': this.opts.secret },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`token provider HTTP ${res.status}`);
    const body = (await res.json()) as Partial<LocationToken>;
    if (!body || typeof body.access_token !== 'string' || !body.access_token.trim() ||
        typeof body.expires_at !== 'number' || !Number.isFinite(body.expires_at) || body.expires_at <= this.now()) {
      throw new Error('token provider returned an invalid body');
    }
    const token = { access_token: body.access_token, expires_at: body.expires_at };
    this.cache.set(locationId, token);
    return token.access_token;
  }

  invalidate(locationId: string): void {
    this.cache.delete(locationId);
  }
}
