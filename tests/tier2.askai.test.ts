/**
 * Ask AI platform (Tier 2) — unit tests for the copilot client. fetch is mocked; we assert the
 * request shapes decoded from a real logged-in session (see docs/ask-ai-platform.md).
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import {
  resolveUserId,
  listSkills,
  updateSkill,
  deleteSkill,
  importSkill,
  getConnectorConfig,
  setConnectorEnabled,
  setConnectorTools,
  setBrowserControl,
  listMcpApps,
  listScheduledTasks,
  runScheduledTask,
  listSessions,
  askAiChat,
  type AskAiScope,
  type AgentsCtx,
} from '../src/tier2/askai.js';

function jwt(claims: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.sig`;
}
const TOKEN = jwt({ authClass: 'User', authClassId: 'USER123', exp: 9999999999 });
const ctx = (): AgentsCtx => ({ nowMs: Date.now(), token: TOKEN });
const scope: AskAiScope = { companyId: 'COMP1', userId: 'USER123', locationId: 'LOC1' };

type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];
function mockFetch(text = '{}') {
  calls = [];
  (globalThis as unknown as { fetch: unknown }).fetch = async (url: string, init: { method?: string; body?: unknown } = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    return { ok: true, status: 200, text: async () => text } as unknown as Response;
  };
}

describe('askai: identity', () => {
  it('prefers an explicit userId, then env, then the JWT authClassId', () => {
    expect(resolveUserId(ctx(), 'EXPLICIT')).toBe('EXPLICIT');
    process.env.GHL_USER_ID = 'FROM_ENV';
    expect(resolveUserId(ctx())).toBe('FROM_ENV');
    delete process.env.GHL_USER_ID;
    expect(resolveUserId(ctx())).toBe('USER123');
  });
});

describe('askai: skills', () => {
  it('lists skills under company/user with a locationId filter', async () => {
    mockFetch(JSON.stringify({ skills: [{ skillId: 'LOC1_demo', name: 'Demo', description: 'd', body: '# Demo' }] }));
    const skills = await listSkills(scope, ctx());
    expect(skills).toHaveLength(1);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].url).toBe(
      'https://services.leadconnectorhq.com/copilot/ask-ai/company/COMP1/users/USER123/skills?locationId=LOC1',
    );
  });

  // Regression: the server rejects an extra locationId with
  // `422 property locationId should not exist`, which broke enable/disable/update.
  it('PATCHes only the changed fields and never sends locationId', async () => {
    mockFetch();
    await updateSkill(scope, 'LOC1_demo', { enabled: false }, ctx());
    expect(calls[0].method).toBe('PATCH');
    expect(calls[0].url).toContain('/skills/LOC1_demo');
    expect(calls[0].body).toEqual({ enabled: false });
  });

  it('DELETEs a single skill', async () => {
    mockFetch();
    await deleteSkill(scope, 'LOC1_demo', ctx());
    expect(calls[0].method).toBe('DELETE');
    expect(calls[0].url).toContain('/skills/LOC1_demo');
  });

  it('imports a .md as multipart and lets fetch set the boundary', async () => {
    mockFetch();
    await importSkill(scope, 'SKILL.md', '# Hello', ctx());
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toContain('/skills/import');
    const form = calls[0].body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get('locationId')).toBe('LOC1');
    expect(await (form.get('file') as File).text()).toBe('# Hello');
  });
});

describe('askai: connectors', () => {
  it('reads connector-config with the full user/location/company scope', async () => {
    mockFetch(JSON.stringify({ apps: [{ marketplaceAppId: 'A1', appName: 'Apify MCP', skillCount: 11 }], browserControlEnabled: true }));
    const cfg = await getConnectorConfig(scope, ctx());
    expect(cfg.apps).toHaveLength(1);
    expect(cfg.browserControlEnabled).toBe(true);
    expect(calls[0].url).toContain('/ask-ai/connector-config?');
    for (const q of ['userId=USER123', 'locationId=LOC1', 'companyId=COMP1']) expect(calls[0].url).toContain(q);
  });

  it('toggles a connector and its tool allowlist', async () => {
    mockFetch();
    await setConnectorEnabled(scope, 'A1', false, ctx());
    expect(calls[0].url).toContain('/connector-config/enabled');
    expect(calls[0].body).toEqual({ ...scope, marketplaceAppId: 'A1', enabled: false });

    mockFetch();
    await setConnectorTools(scope, 'A1', ['search-actors'], false, ctx());
    expect(calls[0].url).toContain('/connector-config/skills');
    expect(calls[0].body).toEqual({ ...scope, marketplaceAppId: 'A1', selectedSkills: ['search-actors'], allSkills: false });

    mockFetch();
    await setBrowserControl(scope, true, ctx());
    expect(calls[0].url).toContain('/connector-config/browser-control');
    expect(calls[0].body).toEqual({ ...scope, enabled: true });
  });

  it('reads the MCP app directory from the backend host, not the services host', async () => {
    mockFetch(JSON.stringify({ apps: [{ appId: 'A1', slug: 'mcp-app-A1', name: 'Custom', mcpUrl: 'https://x/mcp' }] }));
    const apps = await listMcpApps('LOC1', ctx());
    expect(apps).toHaveLength(1);
    expect(calls[0].url).toBe('https://backend.leadconnectorhq.com/oauth/locations/LOC1/mcp-apps');
  });
});

describe('askai: chat (SSE)', () => {
  function mockSse(frames: string) {
    calls = [];
    (globalThis as unknown as { fetch: unknown }).fetch = async (url: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) => {
      calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined });
      return {
        ok: true,
        status: 200,
        headers: init.headers,
        // Node's fetch body is async-iterable; the parser only needs that.
        body: (async function* () { yield new TextEncoder().encode(frames); })(),
      } as unknown as Response;
    };
  }

  it('POSTs the captured body shape and concatenates message:delta into text', async () => {
    mockSse(
      'event: run:start\ndata: {}\n\n' +
      'event: message:delta\ndata: {"delta":"PO"}\n\n' +
      'event: message:delta\ndata: {"delta":"NG."}\n\n' +
      ': keepalive\n' +
      'event: tool:start\ndata: {"toolName":"full_audit"}\n\n' +
      'event: run:end\ndata: {}\n\n',
    );
    const r = await askAiChat(scope, { message: 'hi', sessionId: 'S1' }, ctx());
    expect(r.text).toBe('PONG.');
    expect(r.sessionId).toBe('S1');
    expect(r.toolCalls).toEqual(['full_audit']);
    expect(calls[0].url).toBe('https://services.leadconnectorhq.com/copilot/ask-ai/stream');
    expect(calls[0].body).toMatchObject({
      message: 'hi',
      sessionId: 'S1',
      locationId: 'LOC1',
      companyId: 'COMP1',
      userId: 'USER123',
      provider: 'anthropic',
      model: 'claude-sonnet-4-6',
      browserControlEnabled: false,
    });
  });

  it('mints a sessionId when none is given, so a bare message starts a new chat', async () => {
    mockSse('event: run:end\ndata: {}\n\n');
    const r = await askAiChat(scope, { message: 'hi' }, ctx());
    expect(r.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect((calls[0].body as { sessionId: string }).sessionId).toBe(r.sessionId);
  });
});

describe('askai: scheduled tasks + sessions', () => {
  it('lists tasks under the scope query and runs one by id', async () => {
    mockFetch(JSON.stringify({ tasks: [{ id: 'T1', name: 'Daily digest' }] }));
    expect(await listScheduledTasks(scope, ctx())).toHaveLength(1);
    expect(calls[0].url).toContain('/ask-ai/scheduled-tasks?');

    mockFetch();
    await runScheduledTask('T1', ctx());
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toContain('/ask-ai/scheduled-tasks/T1/run');
  });

  it('lists sessions under location/user', async () => {
    mockFetch(JSON.stringify({ sessions: [{ sessionId: 'S1', title: 'hi' }] }));
    expect(await listSessions(scope, ctx(), 25)).toHaveLength(1);
    expect(calls[0].url).toBe(
      'https://services.leadconnectorhq.com/copilot/ask-ai/locations/LOC1/users/USER123/sessions?limit=25',
    );
  });
});
