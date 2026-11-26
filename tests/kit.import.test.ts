import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importKit, whilePageSettles, retryWithoutVoice, eachItem, type Env } from '../src/kit/import.js';
import type { KitContext } from '../src/kit/context.js';
import { KitGateError } from '../src/kit/context.js';
import type { Manifest } from '../src/kit/types.js';

const manifest = { format: 'rlu-ghl-kit', version: 1, assets: [] } as unknown as Manifest;

function kitDir(files: Record<string, unknown[]>): string {
  const dir = mkdtempSync(join(tmpdir(), 'kit-'));
  for (const [type, items] of Object.entries(files)) writeFileSync(join(dir, `${type}.json`), JSON.stringify({ type, count: items.length, items }));
  return dir;
}

/** In-memory target location. `calls` records every write that actually happened. */
function fakeCtx(allow: boolean, state: { tags: Array<{ id: string; name: string }>; pipelines: unknown[] }) {
  const calls: string[] = [];
  const ctx = {
    loc: 'TARGETLOC00000000001', hasPit: true, hasSession: true, nowMs: Date.now(), t2: { token: 'x', nowMs: 0 }, gate: { allow },
    async t1(tool: string, args: Record<string, unknown> = {}) {
      if (tool === 'get_location_tags') return { tags: state.tags };
      if (tool === 'get_pipelines') return { pipelines: state.pipelines };
      if (tool === 'create_location_tag') { const t = { id: `NEWTAG${state.tags.length}0000000`, name: String(args.name) }; state.tags.push(t); return { tag: t }; }
      throw new Error(`unexpected tool ${tool}`);
    },
    async write<T>(label: string, _p: unknown, fn: () => Promise<T>): Promise<T> {
      if (!allow) throw new KitGateError(`write "${label}" blocked`);
      calls.push(label);
      return fn();
    },
  } as unknown as KitContext;
  return { ctx, calls };
}

describe('kit import', () => {
  let dir: string;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  const tags = [{ id: 'SRCTAG000000000001', name: 'lead' }, { id: 'SRCTAG000000000002', name: 'Hot' }];
  const pipelines = [{ id: 'SRCPIPE00000000001', name: 'Sales', stages: [{ id: 'src-stage-0000-0000-000000000001', name: 'New' }, { id: 'src-stage-0000-0000-000000000002', name: 'Won' }] }];

  it('dry-run plans creates, matches existing by name, and writes nothing', async () => {
    dir = kitDir({ tags, pipelines });
    const state = { tags: [{ id: 'EXISTINGTAG00000001', name: 'LEAD' }], pipelines: [] as unknown[] };
    const { ctx, calls } = fakeCtx(false, state);
    const plan = await importKit(ctx, { dir, manifest, write: false });
    const t = plan.types.find((x) => x.type === 'tags')!;
    expect(plan.dryRun).toBe(true);
    expect(t.rows.map((r) => `${r.name}:${r.action}`)).toEqual(['lead:exists', 'Hot:create']);
    expect(calls).toEqual([]);
    expect(state.tags).toHaveLength(1);
    expect(plan.types.find((x) => x.type === 'pipelines')!.rows[0].action).toBe('create');
  });

  it('refuses to write when the gate is closed', async () => {
    dir = kitDir({ tags });
    const state = { tags: [] as Array<{ id: string; name: string }>, pipelines: [] as unknown[] };
    const { ctx } = fakeCtx(false, state);
    const plan = await importKit(ctx, { dir, manifest, write: true });
    expect(plan.types[0].rows.every((r) => r.action === 'failed' && /blocked/.test(r.note ?? ''))).toBe(true);
    expect(plan.errors).toBe(2);
    expect(state.tags).toHaveLength(0);
  });

  it('with the gate open it creates, records new ids, and maps existing pipeline stages by name', async () => {
    dir = kitDir({ tags, pipelines });
    const state = {
      tags: [] as Array<{ id: string; name: string }>,
      pipelines: [{ id: 'TGTPIPE000000000001', name: 'sales', stages: [{ id: 'tgt-stage-0000-0000-000000000009', name: 'NEW' }] }],
    };
    const { ctx, calls } = fakeCtx(true, state);
    const plan = await importKit(ctx, { dir, manifest, write: true });
    expect(plan.errors).toBe(0);
    expect(calls).toEqual(['create_tag', 'create_tag']);
    expect(state.tags.map((t) => t.name)).toEqual(['lead', 'Hot']);
    expect(plan.types.find((x) => x.type === 'pipelines')!.rows[0].action).toBe('exists');
  });

  it('creates a missing pipeline via Tier 2 and maps its stage ids by name', async () => {
    dir = kitDir({ pipelines, calendars: [{ id: 'SRCCAL00000000000001', name: 'Call', description: 'stage src-stage-0000-0000-000000000002' }] });
    const state = { tags: [], pipelines: [] as unknown[] };
    const { ctx, calls } = fakeCtx(true, state);
    const posted: Array<{ path: string; body: any }> = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    (ctx as any).svc = async (_m: string, path: string, body: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      posted.push({ path, body });
      return { pipeline: { id: 'NEWPIPE', stages: [{ id: 'new-stage-won', name: 'Won' }, { id: 'new-stage-new', name: 'New' }] } };
    };
    (ctx as any).t1 = async () => ({ calendars: [] }); // eslint-disable-line @typescript-eslint/no-explicit-any
    (ctx as any).pit = async (_m: string, path: string, body: any) => { posted.push({ path, body }); return { calendar: { id: 'NEWCAL' } }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const plan = await importKit(ctx, { dir, manifest, write: true });
    expect(plan.errors).toBe(0);
    expect(calls).toEqual(['create_pipeline', 'create_calendar']);
    expect(posted[0]).toMatchObject({ path: '/opportunities/pipelines', body: { name: 'Sales', stages: [{ name: 'New', position: 0 }, { name: 'Won', position: 1 }] } });
    expect(posted[1].body.description).toBe('stage new-stage-won');
  });

  it('staged run: types outside --only that already exist still feed the id map, and nothing is written for them', async () => {
    dir = kitDir({ tags, calendars: [{ id: 'SRCCAL00000000000001', name: 'Call', description: 'tag SRCTAG000000000002' }] });
    const state = { tags: [{ id: 'EXISTINGTAG00000002', name: 'hot' }, { id: 'EXISTINGTAG00000009', name: 'other' }], pipelines: [] as unknown[] };
    const { ctx, calls } = fakeCtx(true, state);
    const baseT1 = ctx.t1.bind(ctx);
    (ctx as any).t1 = async (tool: string, a?: Record<string, unknown>) => (tool === 'get_calendars' ? { calendars: [] } : baseT1(tool, a)); // eslint-disable-line @typescript-eslint/no-explicit-any
    let body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    (ctx as any).pit = async (_m: string, _p: string, b: unknown) => { body = b; return { calendar: { id: 'NEWCAL' } }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const plan = await importKit(ctx, { dir, manifest, write: true, only: ['calendars'] });
    expect(plan.types.map((t) => t.type)).toEqual(['calendars']);
    expect(calls).toEqual(['create_calendar']);
    expect(state.tags).toHaveLength(2); // the lead tag (missing in target) was NOT created
    expect(body.description).toBe('tag EXISTINGTAG00000002');
  });

  it('whilePageSettles retries the page-not-ready error only', async () => {
    let n = 0;
    await expect(whilePageSettles(async () => { if (++n < 3) throw new Error('HTTP 400: Page does not exist or is deleted'); return 'ok'; }, 1)).resolves.toBe('ok');
    expect(n).toBe(3);
    let m = 0;
    await expect(whilePageSettles(async () => { m++; throw new Error('HTTP 500 boom'); }, 1)).rejects.toThrow('boom');
    expect(m).toBe(1);
  });

  it('retryWithoutVoice drops only an invalid voiceId and retries once', async () => {
    const seen: Array<Record<string, unknown>> = [];
    const r = await retryWithoutVoice(async (a) => { seen.push(a); if (a.voiceId) throw new Error('GHL API Error (400) POST /voice-ai/agents: The voice id is invalid.'); return 'ok'; }, { agentName: 'Q', voiceId: 'custom' });
    expect(r).toBe('ok');
    expect(seen).toEqual([{ agentName: 'Q', voiceId: 'custom' }, { agentName: 'Q' }]);
    await expect(retryWithoutVoice(async () => { throw new Error('HTTP 500'); }, { voiceId: 'x' })).rejects.toThrow('500');
  });

  it('creates a missing knowledge base via the public API and loads its FAQs into it', async () => {
    dir = kitDir({ 'knowledge-bases': [{ id: 'SRCKB', name: 'Help', faqs: [{ question: 'Q1', answer: 'A1' }] }] });
    const { ctx, calls } = fakeCtx(true, { tags: [], pipelines: [] });
    const posts: Array<{ path: string; body: any }> = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    (ctx as any).pit = async (m: string, path: string, body: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (m === 'GET') return path.includes('/faqs') ? { faqs: [] } : { data: { knowledgeBases: [] } };
      posts.push({ path, body });
      return { data: { id: 'NEWKB' } };
    };
    const plan = await importKit(ctx, { dir, manifest, write: true });
    expect(plan.errors).toBe(0);
    expect(calls).toEqual(['create_knowledge_base', 'create_faq']);
    expect(posts[1]).toMatchObject({ path: '/knowledge-bases/faqs', body: { knowledgeBaseId: 'NEWKB', question: 'Q1', answer: 'A1' } });
  });

  it('eachItem runs creates concurrently but keeps row order and the id map', async () => {
    const env = { dry: false, idmap: new Map<string, string>(), rebuild() {} } as unknown as Env;
    let live = 0, peak = 0;
    const items = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `S${n}`, name: `n${n}` }));
    const rows = await eachItem(env, items, {
      name: (i) => i.name, existing: () => undefined, concurrency: 3,
      create: async (i) => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 10 * (7 - Number(i.id.slice(1))))); live--; if (i.id === 'S4') throw new Error('boom'); return `N${i.id}`; },
    });
    expect(peak).toBe(3);
    expect(rows.map((r) => `${r.name}:${r.action}`)).toEqual(['n1:created', 'n2:created', 'n3:created', 'n4:failed', 'n5:created', 'n6:created']);
    expect(env.idmap.get('S5')).toBe('NS5');
  });

  it('reports source ids that no mapping resolves (e.g. forms referenced by a calendar)', async () => {
    dir = kitDir({
      forms: [{ _id: 'SRCFORM0000000000001', name: 'Intake' }],
      calendars: [{ id: 'SRCCAL00000000000001', name: 'Call', formId: 'SRCFORM0000000000001' }],
    });
    const state = { tags: [], pipelines: [] as unknown[] };
    const { ctx } = fakeCtx(false, state);
    (ctx as unknown as { t1: unknown }).t1 = async (tool: string) => (tool === 'get_forms' ? { forms: [] } : { calendars: [] });
    const plan = await importKit(ctx, { dir, manifest, write: false });
    expect(plan.unresolved).toEqual([{ assetType: 'forms', refs: 1, usedBy: 1 }]);
  });
});
