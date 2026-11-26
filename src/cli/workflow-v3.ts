import type { Command } from 'commander';
import { DEFAULT_BASE_URL, resolveConfig, redactText } from './config.js';
import { getGlobals, out } from './globals.js';

type Operation = 'step-types' | 'definition' | 'search';
interface Config { accessToken: string; locationId: string; baseUrl?: string }
interface Options { limit?: string; skip?: string; offset?: string; query?: string; kind?: string; name?: string }
const MAX_BYTES = 2 * 1024 * 1024;

function integer(value: string | undefined, fallback: number, max: number, field: string): number {
  const n = value === undefined ? fallback : Number(value);
  if ((value !== undefined && !/^\d+$/.test(value)) || !Number.isSafeInteger(n) || n < (field === 'limit' ? 1 : 0) || n > max) {
    throw new Error(`${field} must be an integer from ${field === 'limit' ? 1 : 0} to ${max}.`);
  }
  return n;
}

function plan(config: Config, operation: Operation, options: Options, workflowId?: string) {
  if (!config.locationId.trim() || !config.accessToken.trim()) throw new Error('Explicit GHL_LOCATION_ID and an access token are required; refresh-only credentials are insufficient.');
  if (config.baseUrl && config.baseUrl.replace(/\/$/, '') !== DEFAULT_BASE_URL) throw new Error('workflow-v3 requires the official GHL_BASE_URL origin.');
  if (!['step-types', 'definition', 'search'].includes(operation)) throw new Error('Unsupported read operation.');
  if (operation === 'definition' && (!workflowId || !/^[a-zA-Z0-9_-]+$/.test(workflowId))) throw new Error('Invalid workflow ID.');
  const path = operation === 'definition' ? `${workflowId}/definition` : operation;
  const url = new URL(`/v3/workflows/${path}`, DEFAULT_BASE_URL);
  url.searchParams.set('locationId', config.locationId);
  let body: Record<string, unknown> | undefined;
  if (operation === 'step-types') {
    url.searchParams.set('limit', String(integer(options.limit, 20, 100, 'limit')));
    url.searchParams.set('skip', String(integer(options.skip, 0, 100000, 'skip')));
    if (options.query) url.searchParams.set('query', options.query);
    if (options.kind) {
      if (!['action', 'trigger'].includes(options.kind)) throw new Error('kind must be action or trigger.');
      url.searchParams.set('kind', options.kind);
    }
  }
  if (operation === 'search') {
    body = { limit: integer(options.limit, 20, 100, 'limit'), offset: integer(options.offset, 0, 10000, 'offset') };
    if (options.name) body.filters = [{ field: 'name', operator: 'contains', value: options.name }];
  }
  return { url: url.toString(), method: operation === 'search' ? 'POST' : 'GET', body };
}

async function boundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty workflow v3 response.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) throw new Error('Workflow v3 response exceeds 2 MiB; narrow the request.');
      chunks.push(value);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new Error('Invalid JSON in workflow v3 response.'); }
  } finally { await reader.cancel(); }
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** One official read request; intentionally bypasses shared retries and tier fallback. */
export async function readWorkflowV3(config: Config, operation: Operation, options: Options = {}, workflowId?: string): Promise<unknown> {
  const request = plan(config, operation, options, workflowId);
  const response = await fetch(request.url, {
    method: request.method, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${config.accessToken}`, Version: 'v3', Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(request.body ? { body: JSON.stringify(request.body) } : {}),
  });
  let data: unknown;
  try { data = await boundedJson(response); }
  catch (error) {
    if (response.ok) throw error;
    throw Object.assign(new Error(`HTTP_${response.status}: Unreadable API error response. No retry was attempted.`), { status: response.status, code: `HTTP_${response.status}` });
  }
  if (!response.ok) {
    const gated = response.status === 403 && JSON.stringify(data).includes('WORKFLOW_API_NOT_ENABLED_FOR_LOCATION');
    const code = gated ? 'WORKFLOW_API_NOT_ENABLED_FOR_LOCATION' : `HTTP_${response.status}`;
    const message = gated ? 'Ask HighLevel to enable the workflow API for this location. No fallback was attempted.' : 'Check the selected location, token scopes and official API availability. No retry was attempted.';
    throw Object.assign(new Error(`${code}: ${message}`), { status: response.status, code });
  }
  if (!record(data)) throw new Error('Invalid workflow v3 response object.');
  if (operation === 'definition') {
    if (data.workflowId !== workflowId || !record(data.definition) || !['draft', 'published'].includes(String(data.status))) throw new Error('Unexpected workflow definition response.');
  } else {
    const rows = operation === 'search' ? data.workflows : data.stepTypes;
    if (!Array.isArray(rows) || !Number.isInteger(data.total) || !Number.isInteger(data.count) || data.count !== rows.length) throw new Error('Invalid paged workflow v3 response.');
    if (operation === 'step-types' && data.locationId !== config.locationId) throw new Error('Workflow catalog response location mismatch.');
  }
  return data;
}

export function registerWorkflowV3(program: Command): void {
  const group = program.command('workflow-v3').description('read-only official workflow API beta discovery (one page, no fallback)');
  const run = async (operation: Operation, options: Options, cmd: Command, workflowId?: string) => {
    const globals = getGlobals(cmd);
    try {
      if (globals.account) throw new Error('--account selects internal sessions and is unsupported here; set explicit public API credentials and GHL_LOCATION_ID.');
      if (globals.apiVersion && globals.apiVersion !== 'v3') throw new Error('workflow-v3 requires --api-version v3.');
      const config = resolveConfig({ apiVersion: 'v3' });
      const request = plan(config, operation, options, workflowId);
      const result = globals.dryRun ? { dryRun: true, readOnly: true, apiVersion: 'v3', ...request } : await readWorkflowV3(config, operation, options, workflowId);
      out(globals, JSON.stringify(result, null, 2), result);
    } catch (error) {
      const message = redactText(error instanceof Error ? error.message : String(error));
      const details = error as { status?: number; code?: string };
      out(globals, message, { ok: false, error: message, ...(details.status ? { status: details.status } : {}), ...(details.code ? { code: details.code } : {}) });
      process.exitCode = 1;
    }
  };
  group.command('step-types').description('read one page of available action/trigger schemas')
    .option('--query <text>').option('--kind <kind>', 'action or trigger').option('--limit <n>', 'local cap 100', '20').option('--skip <n>', 'local cap 100000', '0')
    .action((options: Options, cmd: Command) => run('step-types', options, cmd));
  group.command('definition <workflowId>').description('read a workflow definition without modifying it')
    .action((id: string, options: Options, cmd: Command) => run('definition', options, cmd, id));
  group.command('search').description('read one page of workflow summaries using the official search POST')
    .option('--name <text>').option('--limit <n>', 'local cap 100', '20').option('--offset <n>', 'local cap 10000; no automatic deep paging', '0')
    .action((options: Options, cmd: Command) => run('search', options, cmd));
}
