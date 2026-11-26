/**
 * Unit Tests for Funnels Tools
 * Asserts every handler hits the official HighLevel V2 funnels paths (offline, mocked client).
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { FunnelsTools } from '../../src/tools/funnels-tools.js';

describe('FunnelsTools', () => {
  let tools: FunnelsTools;
  let makeRequest: jest.Mock<any>;

  beforeEach(() => {
    makeRequest = jest.fn<any>().mockResolvedValue({ success: true, data: {} });
    const client = { getConfig: () => ({ locationId: 'loc_1' }), makeRequest };
    tools = new FunnelsTools(client as any);
  });

  it('exposes 8 tool definitions', () => {
    expect(tools.getToolDefinitions().map(t => t.name)).toEqual([
      'get_funnels', 'get_funnel', 'get_funnel_pages', 'count_funnel_pages',
      'create_funnel_redirect', 'update_funnel_redirect', 'delete_funnel_redirect', 'get_funnel_redirects'
    ]);
  });

  it('get_funnels -> GET /funnels/funnel/list, skip mapped to offset', async () => {
    await tools.handleToolCall('get_funnels', { skip: 5, limit: 10, name: 'x', type: 'funnel' });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/funnels/funnel/list?locationId=loc_1&limit=10&offset=5&name=x&type=funnel');
  });

  it('get_funnel filters the list client-side', async () => {
    makeRequest.mockResolvedValue({ success: true, data: { funnels: [{ _id: 'f1' }, { _id: 'f2' }] } });
    await expect(tools.handleToolCall('get_funnel', { funnelId: 'f2' })).resolves.toEqual({ funnel: { _id: 'f2' } });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/funnels/funnel/list?locationId=loc_1');
    await expect(tools.handleToolCall('get_funnel', { funnelId: 'nope' })).rejects.toThrow('not found');
  });

  it('get_funnel_pages -> GET /funnels/page with required limit/offset defaults', async () => {
    await tools.handleToolCall('get_funnel_pages', { funnelId: 'f1' });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/funnels/page?locationId=loc_1&funnelId=f1&limit=20&offset=0');
  });

  it('count_funnel_pages -> GET /funnels/page/count', async () => {
    await tools.handleToolCall('count_funnel_pages', { funnelId: 'f1', name: 'home' });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/funnels/page/count?locationId=loc_1&funnelId=f1&name=home');
  });

  it('get_funnel_redirects -> GET /funnels/lookup/redirect/list, funnelId ignored', async () => {
    await tools.handleToolCall('get_funnel_redirects', { funnelId: 'f1', search: 'old' });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/funnels/lookup/redirect/list?locationId=loc_1&limit=20&offset=0&search=old');
  });

  it('create_funnel_redirect -> POST /funnels/lookup/redirect, pathName alias', async () => {
    await tools.handleToolCall('create_funnel_redirect', { domain: 'a.com', pathName: '/old', target: 'https://b', action: 'url' });
    expect(makeRequest).toHaveBeenCalledWith('POST', '/funnels/lookup/redirect',
      { locationId: 'loc_1', domain: 'a.com', path: '/old', target: 'https://b', action: 'url' });
  });

  it('update_funnel_redirect -> PATCH /funnels/lookup/redirect/{id}', async () => {
    await tools.handleToolCall('update_funnel_redirect', { redirectId: 'r1', target: 'https://b', action: 'url' });
    expect(makeRequest).toHaveBeenCalledWith('PATCH', '/funnels/lookup/redirect/r1',
      { target: 'https://b', action: 'url', locationId: 'loc_1' });
  });

  it('delete_funnel_redirect -> DELETE /funnels/lookup/redirect/{id}?locationId', async () => {
    await tools.handleToolCall('delete_funnel_redirect', { redirectId: 'r1' });
    expect(makeRequest).toHaveBeenCalledWith('DELETE', '/funnels/lookup/redirect/r1?locationId=loc_1');
  });
});
