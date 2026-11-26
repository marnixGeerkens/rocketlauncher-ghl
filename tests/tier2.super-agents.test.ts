/**
 * Super Agents (AI Studio "Anton") — unit tests for the Tier-2 client. fetch is mocked; we assert
 * the request shapes (paths/bodies) and the SSE/JSON parsing decoded from a real captured session.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import {
  listSuperAgents,
  buildSuperAgent,
  updateSuperAgent,
  publishSuperAgent,
  executeSuperAgent,
  listSuperAgentPlugins,
  type AgentsCtx,
} from '../src/tier2/super-agents.js';

function jwt(claims: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.sig`;
}
const TOKEN = jwt({ authClass: 'User', authClassId: 'USER123', exp: 9999999999 });
const ctx = (): AgentsCtx => ({ nowMs: Date.now(), token: TOKEN });

type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];
function mockFetch(handler: (c: Call) => { status?: number; text: string }) {
  calls = [];
  (globalThis as unknown as { fetch: unknown }).fetch = async (url: string, init: { method?: string; body?: string } = {}) => {
    const c: Call = { url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined };
    calls.push(c);
    const { status = 200, text } = handler(c);
    return { ok: status < 400, status, text: async () => text, headers: { get: () => 'text/event-stream' } } as unknown as Response;
  };
}

const sse = (events: Array<[string, unknown]>) => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}`).join('\n\n');

describe('super-agents: build (create by prompt)', () => {
  it('POSTs /super-agents/build with the message+context envelope and parses agent_saved + config', async () => {
    mockFetch(() => ({
      text: sse([
        ['generating', { message: 'Building…' }],
        ['config_update', { name: 'Social Media Manager', model: 'anthropic/claude-sonnet-4-6', tools: ['web_search'] }],
        ['agent_saved', { id: 'agent-123', hasUnpublishedChanges: true }],
        ['done', { agentId: 'agent-123', durationMs: 25083, mode: 'fast' }],
      ]),
    }));
    const r = await buildSuperAgent('loc1', 'comp1', 'make a social agent', ctx());
    expect(calls[0].url).toContain('/agent-studio/super-agents/build');
    expect(calls[0].method).toBe('POST');
    expect(calls[0].body).toEqual({ message: 'make a social agent', locationId: 'loc1', context: { locationId: 'loc1', companyId: 'comp1' }, mode: 'fast' });
    expect(r.agentId).toBe('agent-123');
    expect(r.config?.name).toBe('Social Media Manager');
    expect(r.config?.model).toBe('anthropic/claude-sonnet-4-6');
    expect(r.durationMs).toBe(25083);
  });
});

describe('super-agents: execute (run)', () => {
  it('concatenates text_delta into the reply', async () => {
    mockFetch(() => ({
      text: sse([
        ['session', { id: 's1' }],
        ['text_delta', { delta: 'Here are ' }],
        ['text_delta', { delta: '2 captions.' }],
        ['completed', {}],
      ]),
    }));
    const r = await executeSuperAgent('loc1', 'agent-123', 'go', ctx());
    expect(calls[0].url).toContain('/super-agent/agents/agent-123/execute');
    expect(calls[0].body).toEqual({ message: 'go', locationId: 'loc1' });
    expect(r.reply).toBe('Here are 2 captions.');
  });
});

describe('super-agents: update + publish', () => {
  it('PUTs {locationId, config} and POSTs publish', async () => {
    mockFetch(() => ({ text: JSON.stringify({ agent: { id: 'agent-123', config: { name: 'x' } } }) }));
    const cfg = { name: 'x', plugins: [{ slug: 'default' }, { slug: 'leadconnector', allSkills: true }] };
    await updateSuperAgent('loc1', 'agent-123', cfg, ctx());
    expect(calls[0].method).toBe('PUT');
    expect(calls[0].url).toContain('/super-agent/agents/agent-123');
    expect(calls[0].body).toEqual({ locationId: 'loc1', config: cfg });

    await publishSuperAgent('loc1', 'agent-123', ctx());
    expect(calls[1].method).toBe('POST');
    expect(calls[1].url).toContain('/super-agent/agents/agent-123/publish');
    expect(calls[1].body).toEqual({ locationId: 'loc1' });
  });
});

describe('super-agents: list + plugins', () => {
  it('unwraps agent summaries from the config block', async () => {
    mockFetch(() => ({ text: JSON.stringify({ agents: [{ id: 'a1', status: 'published', config: { name: 'Agent One', description: 'd' }, hasPublishedVersion: true }] }) }));
    const list = await listSuperAgents('loc1', ctx());
    expect(calls[0].url).toContain('/super-agent/agents?locationId=loc1');
    expect(list[0]).toMatchObject({ id: 'a1', name: 'Agent One', status: 'published', hasPublishedVersion: true });
  });

  it('pages through the list when the server caps a page', async () => {
    const all = Array.from({ length: 30 }, (_, i) => ({ id: `a${i}`, config: { name: `Agent ${i}` } }));
    mockFetch((c) => ({ text: JSON.stringify({ agents: all.slice(Number(/offset=(\d+)/.exec(c.url)![1]), Number(/offset=(\d+)/.exec(c.url)![1]) + 25) }) }));
    expect(await listSuperAgents('loc1', ctx())).toHaveLength(30);
  });

  it('flags MCP plugins via authKind external_mcp', async () => {
    mockFetch(() => ({ text: JSON.stringify({ plugins: [
      { slug: 'default', name: 'Default', authKind: 'crm_internal', skillCount: 26 },
      { slug: 'leadconnector', name: 'LeadConnector', authKind: 'external_mcp' },
    ] }) }));
    const ps = await listSuperAgentPlugins('loc1', ctx());
    expect(ps.find((p) => p.slug === 'default')?.isMcp).toBe(false);
    expect(ps.find((p) => p.slug === 'leadconnector')?.isMcp).toBe(true);
  });
});
