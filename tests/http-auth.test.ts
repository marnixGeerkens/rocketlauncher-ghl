import express from 'express';
import type { Server } from 'node:http';
import { requireHttpAuth } from '../src/http-auth.js';

describe('single-workspace HTTP boundary', () => {
  let server: Server;
  let url: string;
  const previous = process.env.MCP_HTTP_TOKEN;
  beforeAll(async () => {
    const app = express();
    app.use(requireHttpAuth);
    app.use((_req, res) => res.json({ reached: true }));
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    url = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterAll(async () => {
    if (previous === undefined) delete process.env.MCP_HTTP_TOKEN;
    else process.env.MCP_HTTP_TOKEN = previous;
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  it.each(['/mcp', '/execute', '/tools/call', '/sse', '/tools'])('protects %s with no configured secret', async path => {
    delete process.env.MCP_HTTP_TOKEN;
    expect((await fetch(url + path, { method: 'POST' })).status).toBe(503);
  });
  it.each(['/mcp', '/execute', '/tools/call', '/sse'])('rejects missing and incorrect bearers for %s', async path => {
    process.env.MCP_HTTP_TOKEN = 'test-mcp-secret';
    for (const authorization of ['', 'Bearer wrong']) {
      expect((await fetch(url + path, { method: 'POST', headers: { authorization } })).status).toBe(401);
    }
    expect((await fetch(url + path, { method: 'POST', headers: { authorization: 'Bearer test-mcp-secret' } })).status).toBe(200);
  });
  it.each(['x-ghl-access-token', 'x-ghl-location-id'])('rejects caller-controlled %s', async header => {
    process.env.MCP_HTTP_TOKEN = 'test-mcp-secret';
    const res = await fetch(url + '/execute', { method: 'POST', headers: { authorization: 'Bearer test-mcp-secret', [header]: 'foreign' } });
    expect(res.status).toBe(400);
  });
  it('keeps only GET health public', async () => {
    delete process.env.MCP_HTTP_TOKEN;
    expect((await fetch(url + '/health')).status).toBe(200);
    expect((await fetch(url + '/health', { method: 'POST' })).status).toBe(503);
  });
});
