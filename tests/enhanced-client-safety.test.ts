import { EnhancedGHLClient } from '../src/enhanced-ghl-client.js';
import { GHLApiClient } from '../src/clients/ghl-api-client.js';

describe('enhanced client safe retries and credential cache', () => {
  let client: EnhancedGHLClient;
  beforeEach(() => {
    jest.useFakeTimers();
    client = new EnhancedGHLClient({ accessToken: 'old', locationId: 'fixture', baseUrl: 'https://example.invalid', version: '2021-07-28' });
  });
  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'] as const)('never replays %s after upstream 503', async method => {
    const request = jest.spyOn(GHLApiClient.prototype, 'makeRequest').mockRejectedValue(new Error('provider (503)'));
    await expect(client.makeRequest(method, '/contacts/')).rejects.toThrow('503');
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('retries a GET after upstream 503', async () => {
    const request = jest.spyOn(GHLApiClient.prototype, 'makeRequest')
      .mockRejectedValueOnce(new Error('provider (503)')).mockResolvedValue({ success: true, data: {} });
    const pending = client.makeRequest('GET', '/contacts/');
    await jest.advanceTimersByTimeAsync(2000);
    await expect(pending).resolves.toMatchObject({ success: true });
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('invalidates reads after an uncertain write', async () => {
    const request = jest.spyOn(GHLApiClient.prototype, 'makeRequest').mockResolvedValue({ success: true, data: {} });
    await client.makeRequest('GET', '/contacts/');
    request.mockRejectedValueOnce(new Error('provider (503)'));
    await expect(client.makeRequest('POST', '/contacts/')).rejects.toThrow();
    await client.makeRequest('GET', '/contacts/');
    expect(request).toHaveBeenCalledTimes(3);
  });
  it('does not reuse a response cached under old credentials', async () => {
    const request = jest.spyOn(GHLApiClient.prototype, 'makeRequest').mockResolvedValue({ success: true, data: {} });
    await client.makeRequest('GET', '/contacts/');
    client.updateAccessToken('new');
    await client.makeRequest('GET', '/contacts/');
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('invalidates collection searches after a detail mutation', async () => {
    const request = jest.spyOn(GHLApiClient.prototype, 'makeRequest').mockResolvedValue({ success: true, data: {} });
    await client.makeRequest('GET', '/contacts?locationId=fixture');
    await client.makeRequest('DELETE', '/contacts/id');
    await client.makeRequest('GET', '/contacts?locationId=fixture');
    expect(request).toHaveBeenCalledTimes(3);
  });
  it.each(['before', 'during'])('fences stale GET begun %s a mutation', async timing => {
    let finishRead!: (value: any) => void;
    let finishWrite!: (value: any) => void;
    const response = { success: true, data: {} };
    const request = jest.spyOn(GHLApiClient.prototype, 'makeRequest').mockImplementation((method) => {
      if (method === 'GET') return new Promise(resolve => { finishRead = resolve; });
      return new Promise(resolve => { finishWrite = resolve; });
    });
    let read: Promise<unknown>;
    let write: Promise<unknown>;
    if (timing === 'before') {
      read = client.makeRequest('GET', '/contacts?locationId=fixture');
      write = client.makeRequest('DELETE', '/contacts/id');
    } else {
      write = client.makeRequest('DELETE', '/contacts/id');
      read = client.makeRequest('GET', '/contacts?locationId=fixture');
    }
    finishWrite(response);
    await write;
    finishRead(response);
    await read;
    request.mockResolvedValue(response);
    await client.makeRequest('GET', '/contacts?locationId=fixture');
    expect(request).toHaveBeenCalledTimes(3);
  });
  it('does not repopulate the new cache with an in-flight old-credential response', async () => {
    let finish!: (value: any) => void;
    const request = jest.spyOn(GHLApiClient.prototype, 'makeRequest').mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValue({ success: true, data: {} });
    const pending = client.makeRequest('GET', '/contacts/');
    client.updateAccessToken('new');
    finish({ success: true, data: { old: true } });
    await pending;
    await client.makeRequest('GET', '/contacts/');
    expect(request).toHaveBeenCalledTimes(2);
  });
});
