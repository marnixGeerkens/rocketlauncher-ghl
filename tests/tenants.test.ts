import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RateLimiter, TenantStore, hashToken } from '../src/tenants.js';
import { LocationTokenProvider } from '../src/tenant-tokens.js';
import { ToolRegistry, TENANT_PAGE_LIMIT, slimResult } from '../src/tool-registry.js';
import { isOutgoingTool, readAudit } from '../src/mcp-gate.js';

let auditDir: string;
beforeAll(() => {
  auditDir = mkdtempSync(join(tmpdir(), 'rlu-tenants-'));
  process.env.RLU_GHL_AUDIT_DIR = auditDir;
});
afterAll(() => {
  rmSync(auditDir, { recursive: true, force: true });
  delete process.env.RLU_GHL_AUDIT_DIR;
});

describe('TenantStore', () => {
  it('adds, resolves, disables; unknown and disabled both resolve to null', () => {
    const store = new TenantStore(':memory:');
    const { token, tenant } = store.add({ location_id: 'locTestAAAAAAAAAAAA', company_id: 'c1', label: 'Owner' });
    expect(token.startsWith('rlu_')).toBe(true);
    expect(store.resolve(token)?.id).toBe(tenant.id);
    expect(store.resolve('rlu_nope')).toBeNull();
    expect(store.resolve('')).toBeNull();
    // list never leaks the token or its hash
    const listed = JSON.stringify(store.list());
    expect(listed).not.toContain(token);
    expect(listed).not.toContain(hashToken(token));
    expect(store.activeCount()).toBe(1);
    expect(store.disable('locTestAAAAAAAAAAAA')).toBe(1);
    expect(store.resolve(token)).toBeNull();
    expect(store.activeCount()).toBe(0);
  });

  it('a second add for the same location disables the first token', () => {
    const store = new TenantStore(':memory:');
    const first = store.add({ location_id: 'locTestAAAAAAAAAAAA', company_id: 'c1', label: 'a' });
    const second = store.add({ location_id: 'locTestAAAAAAAAAAAA', company_id: 'c1', label: 'b' });
    expect(store.resolve(first.token)).toBeNull();
    expect(store.resolve(second.token)?.label).toBe('b');
  });

  it('rejects a non-id location', () => {
    const store = new TenantStore(':memory:');
    expect(() => store.add({ location_id: '../x', company_id: 'c', label: 'l' })).toThrow();
  });
});

describe('RateLimiter', () => {
  it('allows N per minute then refuses, resets on the next window', () => {
    const rl = new RateLimiter(2);
    const t0 = 1_700_000_000_000;
    expect(rl.allow('a', t0)).toBe(true);
    expect(rl.allow('a', t0 + 1)).toBe(true);
    expect(rl.allow('a', t0 + 2)).toBe(false);
    expect(rl.allow('b', t0 + 2)).toBe(true);
    expect(rl.allow('a', t0 + 60_000)).toBe(true);
  });
});

describe('LocationTokenProvider', () => {
  it('caches until expires_at - 60 s and refetches after', async () => {
    let calls = 0;
    let now = 1000;
    const fetchImpl = (async (url: URL | RequestInfo, init?: RequestInit) => {
      calls++;
      expect(String(url)).toContain('location=loc1');
      expect((init?.headers as Record<string, string>)['X-Botchi-Internal']).toBe('s3cret');
      expect(init?.redirect).toBe('error');
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return new Response(JSON.stringify({ access_token: `tok${calls}`, expires_at: now + 120 }), { status: 200 });
    }) as unknown as typeof fetch;
    const p = new LocationTokenProvider({ url: 'http://127.0.0.1:1/x', secret: 's3cret', fetchImpl, now: () => now });
    expect(await p.get('loc1')).toBe('tok1');
    expect(await p.get('loc1')).toBe('tok1');
    now += 61; // 59 s left < 60 s margin
    expect(await p.get('loc1')).toBe('tok2');
    expect(calls).toBe(2);
  });

  it('throws on a non-2xx provider response', async () => {
    const fetchImpl = (async () => new Response('nope', { status: 401 })) as unknown as typeof fetch;
    const p = new LocationTokenProvider({ url: 'http://127.0.0.1:1/x', secret: 's', fetchImpl });
    await expect(p.get('loc1')).rejects.toThrow('HTTP 401');
  });

  it.each([
    null,
    { access_token: '', expires_at: 2000 },
    { access_token: 'token', expires_at: 999 },
    { access_token: 'token', expires_at: 1000 },
  ])('rejects unusable token provider results %#', async body => {
    const fetchImpl = (async () => new Response(JSON.stringify(body))) as typeof fetch;
    const p = new LocationTokenProvider({ url: 'http://127.0.0.1:1/x', secret: 's', fetchImpl, now: () => 1000 });
    await expect(p.get('loc1')).rejects.toThrow('invalid body');
  });
});

describe('restricted (tenant) registry', () => {
  const calls: Array<{ path: string; body: unknown }> = [];
  const mockClient = {
    getConfig: () => ({ accessToken: 't', baseUrl: 'https://x', version: '2021-07-28', locationId: 'loc1' }),
    makeRequest: async (_m: string, path: string, body?: unknown) => {
      calls.push({ path, body });
      return { success: true, data: { ok: true } };
    },
    deleteContact: async () => ({ success: true, data: { succeded: true } }),
    sendSMS: async () => ({ success: true, data: { messageId: 'm1' } }),
    searchContacts: async (params: any) => {
      calls.push({ path: '/contacts/search', body: params });
      return { success: true, data: { contacts: [{ id: '1', email: '', tags: [], phone: null }], total: 1 } };
    },
  };
  const tenant = { label: 'Owner', location_id: 'loc1' };
  const registry = new ToolRegistry(mockClient as any, { surface: 'http', tenant });

  it('hides agency-only, tier-2 and bulk tools', () => {
    const names = new Set(registry.getAllToolNames());
    for (const hidden of ['search_locations', 'create_location', 'delete_location', 'bulk_update_contact_tags',
      'create_snapshot', 'get_snapshots', 'list_marketplace_installations']) {
      expect(names.has(hidden)).toBe(false);
    }
    expect(names.has('search_contacts')).toBe(true);
    expect(names.has('create_contact')).toBe(true);
    expect(names.has('send_sms')).toBe(true);
  });

  it('refuses to call a hidden tool', async () => {
    expect(await registry.callTool('search_locations', {})).toBeUndefined();
  });

  it('gates destructive AND outgoing tools with a confirm token; audit carries the tenant', async () => {
    expect(isOutgoingTool('send_sms')).toBe(true);
    expect(isOutgoingTool('create_contact')).toBe(false);
    const preview = (await registry.callTool('send_sms', { contactId: 'c1', message: 'hoi' })) as any;
    expect(preview.confirmation_required).toBe(true);
    expect(preview.access).toBe('send');
    const done = (await registry.callTool('send_sms', { contactId: 'c1', message: 'hoi', confirm_token: preview.confirm_token })) as any;
    expect(done.confirmation_required).toBeUndefined();
    const del = (await registry.callTool('delete_contact', { contactId: 'c1' })) as any;
    expect(del.confirmation_required).toBe(true);
    const audit = readFileSync(join(auditDir, 'audit.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(audit.length).toBeGreaterThanOrEqual(3);
    for (const entry of audit) expect(entry.tenant).toEqual(tenant);
    const mine = readAudit('loc1', 10);
    expect(mine.length).toBe(audit.length);
    expect(mine[0].ts >= mine[mine.length - 1].ts).toBe(true);
    expect(readAudit('other', 10)).toEqual([]);
  });

  it('clamps list sizes and slims results', async () => {
    calls.length = 0;
    const result = (await registry.callTool('search_contacts', { limit: 100 })) as any;
    expect((calls.at(-1)?.body as any).limit).toBe(TENANT_PAGE_LIMIT);
    expect(result.contacts[0]).toEqual({ id: '1' });
    expect(slimResult({ a: null, b: '', c: [], d: 'x', e: { f: undefined, g: 1 } })).toEqual({ d: 'x', e: { g: 1 } });
  });
});

describe('unrestricted registry is unchanged', () => {
  it('does not gate outgoing tools and keeps agency tools visible', async () => {
    const mockClient = {
      getConfig: () => ({ accessToken: 't', baseUrl: 'https://x', version: '2021-07-28', locationId: 'loc1' }),
      makeRequest: async () => ({ success: true, data: {} }),
      sendSMS: async () => ({ success: true, data: { messageId: 'm1' } }),
    };
    const registry = new ToolRegistry(mockClient as any, { confirmGate: true, surface: 'http' });
    expect(registry.getAllToolNames()).toContain('search_locations');
    const r = (await registry.callTool('send_sms', { contactId: 'c1', message: 'hoi' })) as any;
    expect(r.confirmation_required).toBeUndefined();
  });
});
