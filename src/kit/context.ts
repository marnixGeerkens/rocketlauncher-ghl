/**
 * Kit context: the one object exporters/importers talk to.
 *
 *  - t1()   Tier-1 registry tools (existing src/tools) through the Dispatcher, scoped to ONE location PIT
 *  - pit()  public v2 endpoints that have no registry tool, same location PIT (Tier 1)
 *  - svc()  services.leadconnectorhq.com with the Tier-2 session JWT (agents, voice-ai, membership, …)
 *  - bk()   backend.leadconnectorhq.com with the Tier-2 session JWT (workflows, funnels)
 *
 * Credentials are resolved by location id and never printed. Writes need an explicit gate.
 */
import { DEFAULT_BASE_URL, DEFAULT_API_VERSION, loadEnvFiles, redactText, type ResolvedConfig } from '../cli/config.js';
import { readLocationPit } from '../cli/locations.js';
import { appendAudit, redactDeep } from '../mcp-gate.js';
import { agentRequest, type AgentsCtx } from '../tier2/agents.js';
import { ensureFreshToken } from '../tier2/auth.js';
import { internalRequest, isExpired, resolveInternalToken } from '../tier2/client.js';
import type { Dispatcher, Tier } from '../cli/dispatcher.js';

export interface WriteGate {
  /** true only when the caller passed --yes AND --confirm (safe-mode gate) and not --dry-run */
  allow: boolean;
}

export interface KitContext {
  loc: string;
  hasPit: boolean;
  hasSession: boolean;
  nowMs: number;
  account?: string;
  /** Tier-2 ctx accepted by src/tier2/* modules */
  t2: AgentsCtx & { token: string };
  gate: WriteGate;
  /** Tier-1 registry tool. Returns the tool result; throws on confirmation_required. */
  t1(tool: string, args?: Record<string, unknown>, opts?: { write?: boolean }): Promise<unknown>;
  pit(method: string, path: string, body?: unknown): Promise<unknown>;
  svc(method: string, path: string, body?: unknown): Promise<unknown>;
  bk(method: string, path: string, body?: unknown): Promise<unknown>;
  /** Audit + gate a write; the callback does the actual call. */
  write<T>(label: string, params: unknown, fn: () => Promise<T>): Promise<T>;
}

export class KitGateError extends Error {}

export function resolveLocationPit(loc: string): string | undefined {
  const saved = readLocationPit(loc);
  if (saved) return saved;
  loadEnvFiles();
  if (process.env.GHL_LOCATION_ID === loc) return process.env.GHL_API_KEY || process.env.GHL_PRIVATE_INTEGRATION_TOKEN || undefined;
  return undefined;
}

export async function makeKitContext(o: { loc: string; account?: string; gate: WriteGate; tier2?: boolean }): Promise<KitContext> {
  if (!o.loc) throw new Error('--loc <locationId> is required (no default location).');
  const nowMs = Date.now();
  const pitToken = resolveLocationPit(o.loc);
  loadEnvFiles();
  let jwt = '';
  if (o.tier2 !== false) {
    try {
      jwt = (await ensureFreshToken(o.account || 'default', nowMs)) || '';
    } catch {
      jwt = resolveInternalToken(o.account) || '';
    }
  }
  const baseUrl = process.env.GHL_BASE_URL || DEFAULT_BASE_URL;
  const version = process.env.GHL_API_VERSION || DEFAULT_API_VERSION;
  const t2 = { account: o.account, token: jwt, nowMs };

  let dispatcher: Dispatcher | undefined;
  const getDispatcher = async (): Promise<Dispatcher> => {
    if (!pitToken) throw new Error(`No Tier-1 PIT for location ${o.loc} (save one with \`rlu-ghl pit create\` or set GHL_API_KEY + GHL_LOCATION_ID).`);
    if (!dispatcher) {
      const { Dispatcher } = await import('../cli/dispatcher.js');
      const config: ResolvedConfig = { accessToken: pitToken, agencyToken: pitToken, locationId: o.loc, baseUrl, version, source: 'env', hasOAuth: false };
      dispatcher = new Dispatcher(config);
    }
    return dispatcher;
  };

  // one transient 5xx/reset must not lose an asset
  const retry = async <T>(fn: () => Promise<T>): Promise<T> => {
    for (let i = 0; ; i++) {
      try { return await fn(); } catch (e) {
        if (i >= 2 || !/HTTP (5\d\d|429)|ECONNRESET|fetch failed|ETIMEDOUT/.test((e as Error).message)) throw e;
        await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
      }
    }
  };

  const need2 = (): void => {
    if (!jwt) throw new Error('No Tier-2 session token (run `rlu-ghl auth refresh` or `rlu-ghl auth login`).');
  };

  // an import can outlive the ~1h session JWT: renew it shortly before it expires and keep t2 (shared by reference) current
  const renew = async (): Promise<void> => {
    t2.nowMs = Date.now();
    if (!jwt || o.tier2 === false || !isExpired(jwt, t2.nowMs, 5 * 60_000)) return;
    try { jwt = (await ensureFreshToken(o.account || 'default', t2.nowMs)) || jwt; } catch { /* keep the old token, the call will report the 401 */ }
    t2.token = jwt;
  };

  const ctx: KitContext = {
    loc: o.loc,
    hasPit: Boolean(pitToken),
    hasSession: Boolean(jwt),
    nowMs,
    account: o.account,
    t2,
    gate: o.gate,
    async t1(tool, args = {}, opts) {
      const d = await getDispatcher();
      const res = await d.dispatch(tool, { locationId: o.loc, ...args }, { tier: 1 as Tier, allowWrite: Boolean(opts?.write && o.gate.allow), confirm: o.gate.allow });
      const data = res.data as { confirmation_required?: boolean } | undefined;
      if (data?.confirmation_required) throw new KitGateError(`${tool}: GHL_SAFE_MODE=strict wants a confirm_token; unset it for kit import or run the single call by hand.`);
      return res.data;
    },
    async pit(method, path, body) {
      if (!pitToken) throw new Error(`No Tier-1 PIT for location ${o.loc}.`);
      for (let attempt = 0; ; attempt++) {
        const res = await fetch(`${baseUrl}${path}`, {
          method,
          headers: {
            authorization: `Bearer ${pitToken}`,
            version,
            accept: 'application/json',
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const text = await res.text();
        if (res.status === 429 && attempt < 3) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
        if (!res.ok) throw new Error(redactText(`${method} ${path.split('?')[0]} -> HTTP ${res.status}: ${text.slice(0, 200)}`));
        try { return text ? JSON.parse(text) : {}; } catch { return { raw: text }; }
      }
    },
    async svc(method, path, body) {
      need2();
      await renew();
      return retry(() => agentRequest(method, path, body, t2));
    },
    async bk(method, path, body) {
      need2();
      await renew();
      // funnels/builder endpoints 401 without the version header; harmless for /workflow
      return retry(() => internalRequest(method, path, body, { token: jwt, nowMs }, { version, origin: 'https://app.gohighlevel.com', referer: 'https://app.gohighlevel.com/' }));
    },
    async write(label, params, fn) {
      if (!o.gate.allow) throw new KitGateError(`write "${label}" blocked: kit import needs --yes --confirm (and no --dry-run).`);
      const started = Date.now();
      try {
        await renew();
        const r = await fn();
        appendAudit({ ts: new Date().toISOString(), surface: 'cli', tool: `kit.${label}`, access: 'write', params: redactDeep(params), outcome: 'ok', duration_ms: Date.now() - started });
        return r;
      } catch (e) {
        appendAudit({ ts: new Date().toISOString(), surface: 'cli', tool: `kit.${label}`, access: 'write', params: redactDeep(params), outcome: 'error', error: redactText((e as Error).message), duration_ms: Date.now() - started });
        throw e;
      }
    },
  };
  return ctx;
}
