/**
 * Private Integration tokens (Tier-2) — unit tests. fetch is mocked; we assert the request
 * shapes (paths/bodies/verbs) decoded + live-verified from a real session on 2026-06-30.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import {
  listPrivateIntegrations,
  createPrivateIntegration,
  deletePrivateIntegration,
  buildCreateBody,
  previewCreatePrivateIntegration,
  ALL_SCOPES,
  allScopesCount,
  type PitCtx,
} from '../src/tier2/private-integrations.js';

function jwt(claims: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.sig`;
}
const TOKEN = jwt({ authClass: 'User', authClassId: 'USER123', exp: 9999999999 });
const ctx = (): PitCtx => ({ nowMs: Date.now(), token: TOKEN });

type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];
function mockFetch(handler: (c: Call) => { status?: number; text: string }) {
  calls = [];
  (globalThis as unknown as { fetch: unknown }).fetch = async (url: string, init: { method?: string; body?: string } = {}) => {
    const c: Call = { url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined };
    calls.push(c);
    const { status = 200, text } = handler(c);
    return { ok: status >= 200 && status < 300, status, text: async () => text } as unknown as Response;
  };
}

const LOC = 'MT30USBv25zz6g7uQYEX';

describe('Private Integration scopes catalog', () => {
  it('bundles the full scope set', () => {
    expect(Array.isArray(ALL_SCOPES)).toBe(true);
    expect(ALL_SCOPES.length).toBeGreaterThan(100);
    expect(allScopesCount()).toBe(ALL_SCOPES.length);
    expect(ALL_SCOPES).toContain('contacts.write');
    expect(ALL_SCOPES).toContain('workflows.readonly');
  });
});

describe('buildCreateBody', () => {
  it('defaults description to name and scopes to ALL_SCOPES, and includes locationId', () => {
    const b = buildCreateBody(LOC, { name: 'Acme' });
    expect(b).toMatchObject({ name: 'Acme', description: 'Acme', locationId: LOC });
    expect((b.scopes as string[]).length).toBe(ALL_SCOPES.length);
  });
  it('honors explicit scopes', () => {
    const b = buildCreateBody(LOC, { name: 'X', description: 'Y', scopes: ['contacts.readonly'] });
    expect(b.description).toBe('Y');
    expect(b.scopes).toEqual(['contacts.readonly']);
  });
});

describe('listPrivateIntegrations', () => {
  it('GETs the collection path and returns the array', async () => {
    mockFetch(() => ({ text: JSON.stringify([{ _id: 'a', name: 'one', scopes: [] }]) }));
    const r = await listPrivateIntegrations(LOC, ctx());
    expect(calls[0].method).toBe('GET');
    expect(calls[0].url).toBe(`https://backend.leadconnectorhq.com/marketplace/private-integration/location/${LOC}`);
    expect(r).toHaveLength(1);
  });
});

describe('createPrivateIntegration', () => {
  it('POSTs name/description/scopes/locationId and returns the token', async () => {
    mockFetch((c) => ({ status: 201, text: JSON.stringify({ _id: 'pid1', name: c.body && (c.body as any).name, scopes: (c.body as any).scopes, activeToken: 'pit-abcd-1234' }) }));
    const r = await createPrivateIntegration(LOC, { name: 'Client A' }, ctx());
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe(`https://backend.leadconnectorhq.com/marketplace/private-integration/location/${LOC}`);
    expect((calls[0].body as any).locationId).toBe(LOC);
    expect((calls[0].body as any).scopes.length).toBe(ALL_SCOPES.length);
    expect(r.activeToken).toBe('pit-abcd-1234');
  });
  it('throws if the create response has no activeToken', async () => {
    mockFetch(() => ({ status: 201, text: JSON.stringify({ _id: 'pid1', scopes: [] }) }));
    await expect(createPrivateIntegration(LOC, { name: 'NoTok' }, ctx())).rejects.toThrow(/no activeToken/i);
  });
  it('surfaces the 5-per-location cap as an error', async () => {
    mockFetch(() => ({ status: 400, text: JSON.stringify({ message: 'No of 5 private integrations per location has been reached' }) }));
    await expect(createPrivateIntegration(LOC, { name: 'Over' }, ctx())).rejects.toThrow(/5 private integrations/);
  });
});

describe('deletePrivateIntegration', () => {
  it('DELETEs the /integration/{id} path', async () => {
    mockFetch(() => ({ text: '{}' }));
    await deletePrivateIntegration(LOC, 'pid9', ctx());
    expect(calls[0].method).toBe('DELETE');
    expect(calls[0].url).toBe(`https://backend.leadconnectorhq.com/marketplace/private-integration/location/${LOC}/integration/pid9`);
  });
});

describe('previewCreatePrivateIntegration', () => {
  it('redacts the token and summarizes scope count (no secret leak)', () => {
    const p = previewCreatePrivateIntegration(LOC, { name: 'P' }, TOKEN) as any;
    expect(p.method).toBe('POST');
    expect(p.headers.authorization).not.toContain(TOKEN);
    expect(String(p.body.scopes)).toMatch(/\d+ scopes/);
  });
});

describe('auth rejection', () => {
  it('throws Tier2AuthError on 401', async () => {
    mockFetch(() => ({ status: 401, text: '{"message":"Invalid JWT"}' }));
    await expect(listPrivateIntegrations(LOC, ctx())).rejects.toThrow(/auth rejected/i);
  });
});
