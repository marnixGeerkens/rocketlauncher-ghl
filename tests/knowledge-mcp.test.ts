import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createKnowledgeMcpServer } from '../src/knowledge/mcp.js';
import { readCatalog, bundledKnowledgePath } from '../src/knowledge/catalog.js';

describe('local intelligence MCP protocol', () => {
  let client: Client, server: McpServer;
  beforeEach(async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('No network allowed'));
    server = createKnowledgeMcpServer();
    client = new Client({ name: 'offline-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });
  afterEach(async () => { await client.close(); await server.close(); jest.restoreAllMocks(); });
  const data = (result: any) => JSON.parse(result.content[0].text);

  test('actual SDK handshake exposes exactly four read-only tools and no file/network parameters', async () => {
    const tools = (await client.listTools()).tools;
    expect(tools.map(tool => tool.name).sort()).toEqual(['blueprint_plan', 'capability_search', 'documentation_lookup', 'operation_schema']);
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      expect(Object.keys(tool.inputSchema.properties ?? {})).not.toContain('file');
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('exact operation schema is served locally and unknown names fail closed', async () => {
    const result = await client.callTool({ name: 'operation_schema', arguments: { name: 'official_ad_manager_fb_get_reporting' } });
    expect(data(result).operation).toMatchObject({ method: 'GET', path: '/ad-publishing/facebook/reporting', queryParams: expect.any(Array) });
    expect(data(result).provenance.commit).toMatch(/^[a-f0-9]{40}$/);
    expect((await client.callTool({ name: 'operation_schema', arguments: { name: '../../private' } })).isError).toBe(true);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('search and lookup return actual catalog provenance through the protocol', async () => {
    const entry = readCatalog(bundledKnowledgePath()).entries[0];
    const search = await client.callTool({ name: 'capability_search', arguments: { query: entry.id } });
    expect(data(search).entries.some((item: any) => item.id === entry.id)).toBe(true);
    const lookup = await client.callTool({ name: 'documentation_lookup', arguments: { id: entry.id } });
    expect(data(lookup).entry).toEqual(entry);
    expect(data(lookup).sources.length).toBeGreaterThan(0);
    expect((await client.callTool({ name: 'documentation_lookup', arguments: { id: 'nonexistent-fixture' } })).isError).toBe(true);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('rejects extra file parameters and out-of-range search limits', async () => {
    for (const args of [{ query: '', file: 'private.env' }, { query: '', limit: 1000 }]) {
      expect((await client.callTool({ name: 'capability_search', arguments: args })).isError).toBe(true);
    }
  });

  test('plans offline and rejects cross-location or malformed private inputs without reflecting secrets', async () => {
    const desired = { schemaVersion: 1, locationId: 'fixture', customValues: [{ name: 'title', value: 'New' }] };
    const snapshot = { schemaVersion: 1, locationId: 'fixture', capturedAt: '2026-10-29T12:00:00Z', customValues: [] };
    const result = await client.callTool({ name: 'blueprint_plan', arguments: { desired, snapshot } });
    expect(data(result)).toMatchObject({ mode: 'PLAN_ONLY', summary: { create: 1 }, locationId: 'fixture' });
    for (const bad of [{ ...desired, locationId: 'other' }, { secret: 'private-marker-do-not-echo' }]) {
      const rejected = await client.callTool({ name: 'blueprint_plan', arguments: { desired: bad, snapshot } });
      expect(rejected.isError).toBe(true);
      expect(JSON.stringify(rejected)).not.toContain('private-marker-do-not-echo');
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
