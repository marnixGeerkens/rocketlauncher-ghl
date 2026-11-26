import { Command } from 'commander';
import * as configModule from '../src/cli/config.js';
import { registerWorkflowV3, readWorkflowV3 } from '../src/cli/workflow-v3.js';

describe('workflow v3 read-only discovery', () => {
  let fetchMock: jest.SpyInstance;
  const config = { accessToken: 'fixture-secret', locationId: 'fixture-location' };
  beforeEach(() => { fetchMock = jest.spyOn(global, 'fetch'); });
  afterEach(() => { jest.restoreAllMocks(); process.exitCode = 0; });
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

  test('catalog uses official v3 route, explicit location and one bounded page', async () => {
    fetchMock.mockResolvedValue(reply({ locationId: config.locationId, total: 40, count: 0, skip: 20, stepTypes: [], warnings: [], notFound: [] }));
    await readWorkflowV3(config, 'step-types', { query: 'email', skip: '20', limit: '10', kind: 'action' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://services.leadconnectorhq.com/v3/workflows/step-types?locationId=fixture-location&limit=10&skip=20&query=email&kind=action');
    expect(options).toMatchObject({ method: 'GET', redirect: 'error', headers: { Version: 'v3', Authorization: 'Bearer fixture-secret' } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  test('search POST is read-only and carries only bounded supported filters', async () => {
    fetchMock.mockResolvedValue(reply({ total: 0, count: 0, workflows: [] }));
    await readWorkflowV3(config, 'search', { name: 'welcome', limit: '5', offset: '0' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/v3/workflows/search?locationId=fixture-location');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ limit: 5, offset: 0, filters: [{ field: 'name', operator: 'contains', value: 'welcome' }] });
  });
  test('definition preserves version and rejects another workflow response', async () => {
    const data = { workflowId: 'wf-1', status: 'draft', definition: { version: 4 }, warnings: [] };
    fetchMock.mockResolvedValue(reply(data));
    await expect(readWorkflowV3(config, 'definition', {}, 'wf-1')).resolves.toEqual(data);
    fetchMock.mockResolvedValue(reply({ ...data, workflowId: 'wf-2' }));
    await expect(readWorkflowV3(config, 'definition', {}, 'wf-1')).rejects.toThrow('response');
  });
  test.each([401, 403, 429, 500])('HTTP %s does not retry, fallback or reveal response secrets', async status => {
    fetchMock.mockResolvedValue(reply({ code: 'WORKFLOW_API_NOT_ENABLED_FOR_LOCATION', message: config.accessToken }, status));
    const error = await readWorkflowV3(config, 'step-types').catch(e => e);
    expect(error.status).toBe(status);
    if (status === 403) expect(error.message).toContain('WORKFLOW_API_NOT_ENABLED_FOR_LOCATION');
    expect(error.message).not.toContain(config.accessToken);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  test('invalid credentials, location, IDs, pagination and origin fail before network', async () => {
    for (const cfg of [{ ...config, locationId: '' }, { ...config, accessToken: '' }, { ...config, baseUrl: 'https://example.test' }]) {
      await expect(readWorkflowV3(cfg, 'step-types')).rejects.toThrow();
    }
    for (const options of [{ limit: '101' }, { skip: '-1' }, { limit: '1.2' }, { kind: 'write' }]) {
      await expect(readWorkflowV3(config, 'step-types', options)).rejects.toThrow();
    }
    await expect(readWorkflowV3(config, 'definition', {}, '../escape')).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  test('malformed, oversized and cross-location responses are rejected', async () => {
    for (const response of [reply({}), reply({ locationId: 'other', stepTypes: [], total: 0, count: 0, skip: 0 }), new Response('x'.repeat(2 * 1024 * 1024 + 1))]) {
      fetchMock.mockResolvedValue(response);
      await expect(readWorkflowV3(config, 'step-types')).rejects.toThrow();
    }
  });
  test('registers only read commands', () => {
    const program = new Command(); registerWorkflowV3(program);
    expect(program.commands[0].commands.map(c => c.name())).toEqual(['step-types', 'definition', 'search']);
  });
  test('CLI dry-run shows a redacted plan and never contacts the provider', async () => {
    jest.spyOn(configModule, 'resolveConfig').mockReturnValue({ ...config, baseUrl: 'https://services.leadconnectorhq.com' } as ReturnType<typeof configModule.resolveConfig>);
    const output = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    const program = new Command().option('--json').option('--dry-run');
    registerWorkflowV3(program);
    await program.parseAsync(['--json', '--dry-run', 'workflow-v3', 'step-types'], { from: 'user' });
    const text = output.mock.calls.map(c => c[0]).join('');
    expect(JSON.parse(text)).toMatchObject({ dryRun: true, readOnly: true, apiVersion: 'v3' });
    expect(text).not.toContain(config.accessToken);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  test('unreadable authentication errors retain HTTP status without retry', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Denied</html>', { status: 401 }));
    await expect(readWorkflowV3(config, 'step-types')).rejects.toMatchObject({ status: 401, code: 'HTTP_401' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
