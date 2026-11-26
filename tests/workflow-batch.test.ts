import { Command } from 'commander';
import { injectWorkflowBatch, validateWorkflowBatch } from '../src/tier2/workflow-batch.js';
import { injectWorkflow } from '../src/tier2/inject.js';
import { registerWorkflowBatch } from '../src/cli/workflow-batch.js';

const token = `e30.${Buffer.from(JSON.stringify({ exp: 9999999999, authClassId: 'test-user' })).toString('base64url')}.sig`;
const inputs = Array.from({ length: 8 }, (_, i) => ({ name: `Workflow ${i}`, steps: [{ type: 'wait' }] }));
const ctx = { token, nowMs: Date.now() };

describe('workflow batch (offline)', () => {
  let fetchMock: jest.SpyInstance;
  let active: number, peak: number, calls: number;
  let stored: Record<string, unknown>;
  let originalEnv: NodeJS.ProcessEnv;
  beforeEach(() => {
    originalEnv = { ...process.env };
    active = peak = calls = 0;
    stored = {};
    fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (url, options) => {
      calls++; active++; peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active--;
      const path = String(url);
      const body = options?.body ? JSON.parse(String(options.body)) : {};
      let data: unknown;
      if (options?.method === 'POST') data = { id: body.name.replace('Workflow ', 'wf-') };
      else if (options?.method === 'PUT') {
        const id = path.split('/').at(-2)!;
        stored[id] = body.workflowData;
        data = { version: 2, fileUrl: `https://fixture.test/${id}` };
      } else if (path.startsWith('https://fixture.test/')) data = stored[path.split('/').at(-1)!];
      else data = { name: 'Draft', version: 1 };
      return new Response(JSON.stringify(data), { status: 200 });
    });
  });
  afterEach(() => { jest.restoreAllMocks(); process.env = originalEnv; process.exitCode = 0; });

  test('bounded overlap preserves order and real injector readback', async () => {
    const result = await injectWorkflowBatch('test', inputs, ctx, 3);
    expect(result.completed).toBe(8);
    expect(result.verified).toBe(8);
    expect(result.results.map(r => r.name)).toEqual(inputs.map(i => i.name));
    expect(peak).toBe(3);
    expect(calls).toBe(32);
  });

  test.each([0, 5, 1.5, NaN])('rejects invalid concurrency %s without network', async concurrency => {
    await expect(injectWorkflowBatch('test', inputs, ctx, concurrency)).rejects.toThrow('concurrency');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('validates every definition before any create', async () => {
    for (const invalid of [null, { name: 'Bad', steps: [] }, { ...inputs[0], status: 'published' },
      { name: 'Bad branch', steps: [{ type: 'wait', branches: [{ steps: [{ type: 'wait' }] }] }] },
      { name: 'Bad child', steps: [{ type: 'if_else', branches: [{ name: 'Child', conditions: [], steps: [{}] }] }] }]) {
      await expect(injectWorkflowBatch('test', [...inputs, invalid], ctx)).rejects.toThrow();
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(() => validateWorkflowBatch([], 2)).toThrow();
    expect(() => validateWorkflowBatch(Array(101).fill(inputs[0]), 2)).toThrow();
  });

  test('single inject also rejects invalid branches before creating a draft', async () => {
    await expect(injectWorkflow('test', { name: 'Bad', steps: [{ type: 'wait', branches: [{ name: 'Bad', conditions: [], steps: [{ type: 'wait' }] }] }] }, ctx)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('retains created ID on setup failure, continues independent workflows, never retries', async () => {
    const normal = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url, options) => {
      if (String(url).endsWith('/wf-0') && options?.method === 'GET') return Promise.resolve(new Response('unavailable', { status: 503 }));
      return normal(url, options);
    });
    const result = await injectWorkflowBatch('test', inputs.slice(0, 2), ctx);
    expect(result.completed).toBe(1);
    expect(result.results[0]).toMatchObject({ ok: false, workflowId: 'wf-0', outcome: 'created_setup_failed' });
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(2);
  });

  test('lost create response is explicitly unknown and not retried', async () => {
    fetchMock.mockRejectedValue(new Error('connection lost'));
    const result = await injectWorkflowBatch('test', inputs.slice(0, 1), ctx);
    expect(result.results[0]).toMatchObject({ ok: false, outcome: 'unknown' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('unverified readback is not counted as verified', async () => {
    const normal = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url, options) => String(url).startsWith('https://fixture.test/')
      ? Promise.resolve(new Response('{}')) : normal(url, options));
    const result = await injectWorkflowBatch('test', inputs.slice(0, 1), ctx);
    expect(result.completed).toBe(1);
    expect(result.verified).toBe(0);
  });

  test.each(['attributes', 'next', 'id'])('same step count with corrupted %s fails verification', async field => {
    const normal = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url, options) => {
      const response = await normal(url, options);
      if (!String(url).startsWith('https://fixture.test/')) return response;
      const data = await response.json();
      data.templates[0][field] = field === 'attributes' ? { type: 'wrong' } : 'wrong';
      return new Response(JSON.stringify(data));
    });
    const result = await injectWorkflowBatch('test', inputs.slice(0, 1), ctx);
    expect(result.completed).toBe(1);
    expect(result.verified).toBe(0);
  });

  test.each([503, 429])('failed trigger listing (%s) cannot create duplicate triggers', async status => {
    const normal = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url, options) => String(url).includes('/trigger?')
      ? Promise.resolve(new Response('unavailable', { status })) : normal(url, options));
    const result = await injectWorkflowBatch('test', [{ ...inputs[0], triggers: [{ type: 'contact_created' }] }], ctx);
    expect(result.results[0]).toMatchObject({ ok: false, workflowId: 'wf-0' });
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
  });

  test('malformed trigger list stops setup instead of assuming no existing triggers', async () => {
    const result = await injectWorkflowBatch('test', [{ ...inputs[0], triggers: [{ type: 'contact_created' }] }], ctx);
    expect(result.results[0]).toMatchObject({ ok: false, workflowId: 'wf-0' });
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
  });

  test.each([false, true])('valid trigger listing preserves add/dedup behavior (existing=%s)', async exists => {
    const normal = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url, options) => {
      if (String(url).includes('/trigger?')) return Promise.resolve(new Response(JSON.stringify(exists ? [{ type: 'contact_created' }] : [])));
      if (String(url).endsWith('/trigger')) return Promise.resolve(new Response('{}'));
      return normal(url, options);
    });
    const result = await injectWorkflowBatch('test', [{ ...inputs[0], triggers: [{ type: 'contact_created' }] }], ctx);
    expect(result.verified).toBe(1);
    expect(fetchMock.mock.calls.filter(([url, options]) => String(url).endsWith('/trigger') && options?.method === 'POST')).toHaveLength(exists ? 0 : 1);
  });

  test.each(['setup-failure', 'unverified'])('CLI exits nonzero for %s and retains the draft ID', async mode => {
    process.env.GHL_LOCATION_ID = 'test';
    process.env.GHL_API_KEY = 'pit-fixture';
    process.env.GHL_INTERNAL_TOKEN = token;
    const normal = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url, options) => {
      if (mode === 'setup-failure' && options?.method === 'PUT') return Promise.resolve(new Response('unavailable', { status: 503 }));
      if (mode === 'unverified' && String(url).startsWith('https://fixture.test/')) return Promise.resolve(new Response('{}'));
      return normal(url, options);
    });
    const output = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    const program = new Command().option('--json').option('--dry-run').option('--yes');
    registerWorkflowBatch(program.command('workflow'));
    await program.parseAsync(['node', 'test', '--json', '--yes', 'workflow', 'batch', JSON.stringify(inputs.slice(0, 1))]);
    const result = JSON.parse(String(output.mock.calls.at(-1)![0]));
    expect(process.exitCode).toBe(1);
    expect(result.verified).toBe(0);
    expect(result.results[0].workflowId ?? result.results[0].result.workflowId).toBe('wf-0');
  });

  test.each(['--dry-run', 'blocked'])('CLI %s sends no requests', async mode => {
    process.env.GHL_LOCATION_ID = 'test';
    process.env.GHL_API_KEY = 'pit-fixture';
    const output = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    const program = new Command().option('--json').option('--dry-run').option('--yes');
    registerWorkflowBatch(program.command('workflow'));
    await program.parseAsync(['node', 'test', '--json', ...(mode === '--dry-run' ? ['--dry-run'] : []), 'workflow', 'batch', JSON.stringify(inputs)]);
    const result = JSON.parse(String(output.mock.calls.at(-1)![0]));
    expect(result.blocked).toBe(mode === 'blocked');
    expect(result.workflows).toHaveLength(8);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('comparable fixture benchmark, same 8 workflows and 32 requests', async () => {
    const serial = await injectWorkflowBatch('test', inputs, ctx, 1);
    const serialCalls = calls;
    calls = peak = 0;
    const parallel = await injectWorkflowBatch('test', inputs, ctx, 4);
    expect(calls).toBe(serialCalls);
    expect(parallel.verified).toBe(serial.verified);
    console.info(JSON.stringify({ benchmark: '8 workflows, 5ms/request fixture; not live GHL', serialMs: serial.elapsedMs, parallelMs: parallel.elapsedMs, callsPerRun: calls, peak }));
  });
});
