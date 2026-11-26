/**
 * Hosted multi-tenant MCP server (Botchi Business Pro).
 *
 * Enabled when RLU_TENANTS_DB is set. Differences from the single-tenant main.ts:
 *  - no default GHL client: there is no GHL_API_KEY / GHL_LOCATION_ID fallback, ever;
 *  - `/mcp` maps the bearer to a tenant (sha256 lookup) and serves a per-tenant registry
 *    whose client carries a location token minted by the Botchi orchestrator;
 *  - the registry is cached per tenant so confirm tokens survive between the preview call
 *    and the confirmed call; only the access token is swapped when it rotates;
 *  - `/internal/*` (loopback + X-Botchi-Internal) lets the orchestrator add/disable tenants
 *    and read the per-tenant audit trail. `/sse`, `/execute`, `/tools/call` do not exist here.
 */
import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

import { EnhancedGHLClient } from './enhanced-ghl-client.js';
import { ToolRegistry } from './tool-registry.js';
import { RateLimiter, TenantStore, type Tenant } from './tenants.js';
import { LocationTokenProvider } from './tenant-tokens.js';
import { readAudit } from './mcp-gate.js';

const VERSION = '2.1.0-tenants';
const DEFAULT_PROVIDER_URL = 'http://127.0.0.1:8099/internal/ghl/location-token';

interface TenantRuntime {
  client: EnhancedGHLClient;
  registry: ToolRegistry;
  token: string;
}

function log(level: 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>): void {
  process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...(data || {}) }) + '\n');
}

function isLoopback(ip: string | undefined): boolean {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function secretMatches(header: unknown, expected: string): boolean {
  if (typeof header !== 'string' || !expected) return false;
  const a = Buffer.from(header, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface TenantServerDeps {
  store: TenantStore;
  tokens: LocationTokenProvider;
  internalSecret: string;
  rpm: number;
  baseUrl: string;
  apiVersion: string;
}

export function buildTenantApp(deps: TenantServerDeps): express.Application {
  const app = express();
  // Trust nothing about proxies: `req.socket.remoteAddress` is what the loopback check uses.
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  const limiter = new RateLimiter(deps.rpm);
  const runtimes = new Map<number, TenantRuntime>();
  const startTime = Date.now();

  async function runtimeFor(tenant: Tenant): Promise<TenantRuntime> {
    const token = await deps.tokens.get(tenant.location_id);
    let rt = runtimes.get(tenant.id);
    if (!rt) {
      const client = new EnhancedGHLClient({
        accessToken: token,
        baseUrl: deps.baseUrl,
        version: deps.apiVersion,
        locationId: tenant.location_id,
      });
      const registry = new ToolRegistry(client, {
        surface: 'http',
        tenant: { label: tenant.label, location_id: tenant.location_id },
      });
      rt = { client, registry, token };
      runtimes.set(tenant.id, rt);
    } else if (rt.token !== token) {
      rt.client.updateAccessToken(token);
      rt.token = token;
    }
    return rt;
  }

  app.post('/mcp', async (req, res) => {
    const header = req.headers.authorization ?? '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const tenant = deps.store.resolve(bearer);
    if (!tenant) {
      res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized' }, id: null });
      return;
    }
    if (!limiter.allow(String(tenant.id))) {
      res.status(429).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Rate limit exceeded' }, id: null });
      return;
    }
    let rt: TenantRuntime;
    try {
      rt = await runtimeFor(tenant);
    } catch (err) {
      log('error', 'location token unavailable', { tenant: tenant.label, error: (err as Error).message });
      res.status(503).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Workspace temporarily unavailable' }, id: null });
      return;
    }
    const server = new McpServer({ name: 'ghl-mcp-server', version: VERSION }, { capabilities: { tools: {} } });
    rt.registry.registerAll(server);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      log('error', 'mcp transport error', { tenant: tenant.label, error: (err as Error).message });
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
      }
    }
  });

  const notAllowed = (_req: express.Request, res: express.Response): void => {
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
  };
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);

  app.get('/health', (_req, res) => {
    res.json({
      status: 'healthy',
      server: 'ghl-mcp-server',
      version: VERSION,
      mode: 'tenants',
      profile: process.env.GHL_TOOL_PROFILE || 'full',
      tenants: deps.store.activeCount(),
      uptime: Math.floor((Date.now() - startTime) / 1000),
      timestamp: new Date().toISOString(),
    });
  });

  // ── internal (orchestrator only) ──────────────────────────────────────────────
  const internal = express.Router();
  internal.use((req, res, next) => {
    if (!isLoopback(req.socket.remoteAddress) || !secretMatches(req.headers['x-botchi-internal'], deps.internalSecret)) {
      res.status(404).end();
      return;
    }
    next();
  });

  internal.get('/tenants', (_req, res) => {
    res.json({ tenants: deps.store.list() });
  });

  internal.post('/tenants', (req, res) => {
    const { location_id, company_id, label } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof location_id !== 'string' || typeof company_id !== 'string' || typeof label !== 'string') {
      res.status(400).json({ error: 'location_id, company_id and label are required strings' });
      return;
    }
    try {
      const { token, tenant } = deps.store.add({ location_id, company_id, label });
      runtimes.delete(tenant.id);
      log('info', 'tenant added', { label: tenant.label, location_id: tenant.location_id });
      res.status(201).json({ token, tenant });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  internal.delete('/tenants/:location', (req, res) => {
    const location = String(req.params.location);
    const disabled = deps.store.disable(location);
    for (const t of deps.store.list()) if (t.location_id === location) runtimes.delete(t.id);
    deps.tokens.invalidate(location);
    log('info', 'tenant disabled', { location_id: location, disabled });
    res.json({ disabled });
  });

  internal.get('/audit', (req, res) => {
    const location = String(req.query.location ?? '');
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 200);
    if (!location) {
      res.status(400).json({ error: 'location is required' });
      return;
    }
    res.json({ entries: readAudit(location, limit) });
  });

  app.use('/internal', internal);

  app.use((_req, res) => {
    res.status(404).json({ error: 'not found' });
  });
  return app;
}

export async function tenantMain(): Promise<void> {
  const dbPath = process.env.RLU_TENANTS_DB!;
  const port = parseInt(process.env.PORT || process.env.MCP_SERVER_PORT || '8765', 10);
  const internalSecret = process.env.BOTCHI_INTERNAL_SECRET || '';
  if (!internalSecret) throw new Error('BOTCHI_INTERNAL_SECRET is required in tenant mode');
  const store = new TenantStore(dbPath);
  const tokens = new LocationTokenProvider({
    url: process.env.RLU_TOKEN_PROVIDER_URL || DEFAULT_PROVIDER_URL,
    secret: internalSecret,
  });
  const app = buildTenantApp({
    store,
    tokens,
    internalSecret,
    rpm: parseInt(process.env.RLU_TENANT_RPM || '120', 10),
    baseUrl: process.env.GHL_BASE_URL || 'https://services.leadconnectorhq.com',
    apiVersion: process.env.GHL_API_VERSION || '2021-07-28',
  });
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => {
    log('info', 'rlu-ghl tenant mode listening', {
      host, port, tenants: store.activeCount(), profile: process.env.GHL_TOOL_PROFILE || 'full',
    });
  });
}
