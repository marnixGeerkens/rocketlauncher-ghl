/**
 * `rlu-ghl studio` — AI Studio client tests (offline). Fixtures are the response shapes recorded
 * from the user's own session on 2026-09-11 (har/studio-map.json, gitignored); one test per command.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import {
  answerVibeQuestion, assertSecretName, deleteVibeProject, deleteVibeSecret, deriveApiRoutes, deriveServerFns,
  fromFirestoreValue, getVibeDownloadUrl, getVibeRemixStatus, getVibeSettings, getVibeUsagePolicy, isVibeBusy,
  listVibeMessages, listVibeSecrets, messageText, patchVibeDomain, patchVibeSettings, pendingQuestion,
  previewVibeWrite, remixVibeProject, renameVibeProject, restoreVibeVersion, setVibeSecrets, setVibeSlug,
  unpublishVibe, versionsFromMessages, vibeChat, waitForVibeIdle, type VibeCtx,
} from '../src/tier2/vibe.js';

const LOC = 'loc_test';
const PID = '1789133794762955793';
const ctx: VibeCtx = { token: 'tok_test', nowMs: 1_789_000_000_000 };
type Call = { url: string; method: string; body?: any; headers: Record<string, string> };
let calls: Call[];
let routes: Array<[RegExp, unknown, number?]>;

beforeEach(() => {
  calls = [];
  routes = [];
  global.fetch = jest.fn(async (input: any, init: any = {}) => {
    const url = String(input);
    const h = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined, headers: h });
    const hit = routes.find(([re]) => re.test(url));
    if (!hit) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(hit[1]), { status: hit[2] ?? 200, headers: { 'content-type': 'application/json' } });
  }) as any;
});
const on = (re: RegExp, body: unknown, status?: number) => routes.push([re, body, status]);
const last = () => calls[calls.length - 1];

describe('studio: request conventions', () => {
  it('every vibe-ai call carries the bearer, channel/source/version headers and the alt-id query', async () => {
    on(/\/secrets\?/, { secrets: [] });
    await listVibeSecrets(LOC, PID, ctx);
    const c = last();
    expect(c.url).toBe(`https://backend.leadconnectorhq.com/vibe-ai/projects/${PID}/secrets?alt_id=loc_test&alt_type=location`);
    expect(c.headers.authorization).toBe('Bearer tok_test');
    expect(c.headers.channel).toBe('APP');
    expect(c.headers.source).toBe('WEB_USER');
    expect(c.headers.version).toBe('2021-07-28');
  });
  it('previewVibeWrite (dry-run) never touches the network', () => {
    const p = previewVibeWrite(LOC, 'DELETE', `/vibe-ai/projects/${PID}`) as { plan: string };
    expect(p.plan).toBe(`DELETE https://backend.leadconnectorhq.com/vibe-ai/projects/${PID}?alt_id=loc_test&alt_type=location`);
    expect(calls).toHaveLength(0);
  });
});

describe('studio secrets', () => {
  it('list → names only (values never returned)', async () => {
    on(/\/secrets\?/, { secrets: [{ name: 'GREETING_KEY', created_at: '2026-09-11T13:38:37Z', updated_at: '2026-09-11T13:38:37Z' }] });
    const s = await listVibeSecrets(LOC, PID, ctx);
    expect(s.map((x) => x.name)).toEqual(['GREETING_KEY']);
  });
  it('set → PUT {secrets, mode}', async () => {
    on(/\/secrets\?/, { status: 'updated' });
    await setVibeSecrets(LOC, PID, { API_KEY: 'v' }, 'create', ctx);
    expect(last().method).toBe('PUT');
    expect(last().body).toEqual({ secrets: { API_KEY: 'v' }, mode: 'create' });
  });
  it('set refuses invalid names before any request', async () => {
    await expect(setVibeSecrets(LOC, PID, { 'bad-name': 'x' }, 'create', ctx)).rejects.toThrow(/UPPER_SNAKE_CASE/);
    expect(() => assertSecretName('VITE_KEY')).toThrow(/exposed/);
    expect(() => assertSecretName('VIBE_X')).toThrow(/reserved/);
    expect(calls).toHaveLength(0);
  });
  it('rm → DELETE /secrets/{NAME}', async () => {
    on(/\/secrets\/API_KEY\?/, { status: 'deleted' });
    await deleteVibeSecret(LOC, PID, 'API_KEY', ctx);
    expect(last().method).toBe('DELETE');
  });
});

describe('studio project writes', () => {
  it('unpublish → POST /unpublish without body', async () => {
    on(/\/unpublish\?/, { status: 'unpublished' });
    await unpublishVibe(LOC, PID, ctx);
    expect(last().method).toBe('POST');
    expect(last().body).toBeUndefined();
  });
  it('settings get/patch', async () => {
    on(/\/settings\?/, { prerender_enabled: false });
    expect(await getVibeSettings(LOC, PID, ctx)).toEqual({ prerender_enabled: false });
    await patchVibeSettings(LOC, PID, { prerender_enabled: true }, ctx);
    expect(last().method).toBe('PATCH');
    expect(last().body).toEqual({ prerender_enabled: true });
  });
  it('rename → PATCH /name with alt ids; slug → PATCH /slug', async () => {
    on(/\/name\?/, { ok: true });
    on(/\/slug\?/, { ok: true });
    await renameVibeProject(LOC, PID, 'New', ctx);
    expect(last().body).toEqual({ name: 'New', alt_id: LOC, alt_type: 'location' });
    await setVibeSlug(LOC, PID, 'new-slug', ctx);
    expect(last().body).toEqual({ slug: 'new-slug' });
  });
  it('domain → PATCH /domain {domain, action}', async () => {
    on(/\/domain\?/, { ok: true });
    await patchVibeDomain(LOC, PID, 'add', 'www.example.com', ctx);
    expect(last().body).toEqual({ action: 'add', domain: 'www.example.com', alt_id: LOC, alt_type: 'location' });
    await patchVibeDomain(LOC, PID, 'clear_primary', undefined, ctx);
    expect(last().body.domain).toBeUndefined();
  });
  it('duplicate → POST /remix + remix-status', async () => {
    on(/\/remix\?/, { project: { id: '999', name: 'Copy' }, remix_log: [] }, 201);
    on(/\/remix-status\?/, { status: 'copying_media' });
    const r = await remixVibeProject(LOC, PID, { name: 'Copy', includeHistory: true }, ctx);
    expect(r.projectId).toBe('999');
    expect(last().body).toMatchObject({ name: 'Copy', source_alt_id: LOC, target_alt_id: LOC, include_history: true, target_folder_id: null });
    expect((await getVibeRemixStatus(LOC, '999', ctx)).status).toBe('copying_media');
  });
  it('delete → DELETE /projects/{id}', async () => {
    on(/\/projects\/\d+\?/, { project_id: PID, status: 'deleted' });
    await deleteVibeProject(LOC, PID, ctx);
    expect(last().method).toBe('DELETE');
  });
  it('rollback → POST /versions/{v}/restore; export → GET download url', async () => {
    on(/\/versions\/v1\/restore\?/, { project_id: PID, status: 'restored', version_id: 'v1' });
    on(/\/versions\/v1\/download\?/, { url: 'https://storage.googleapis.com/x.zip?sig=1' });
    await restoreVibeVersion(LOC, PID, 'v1', ctx);
    expect(last().body).toEqual({ alt_id: LOC, alt_type: 'location' });
    expect(await getVibeDownloadUrl(LOC, PID, 'v1', ctx)).toMatch(/^https:\/\/storage/);
  });
  it('usage → GET /usage/policy', async () => {
    on(/\/usage\/policy\?/, { allowed: true, planCode: 'USAGE' });
    expect(await getVibeUsagePolicy(LOC, PID, ctx)).toMatchObject({ allowed: true });
  });
});

describe('studio chat / prompt', () => {
  it('chat → 202 {message_id}; answer → is_answer body', async () => {
    on(/\/chat\?/, { message_id: 'm1', status: 'accepted' }, 202);
    const r = await vibeChat(LOC, PID, 'hi', ctx);
    expect(r).toMatchObject({ status: 202, messageId: 'm1' });
    expect(last().body).toMatchObject({ message: 'hi', thread_id: 'main' });
    await answerVibeQuestion(LOC, PID, { messageId: 'm1', kind: 'secret_input' }, ctx);
    expect(last().body).toMatchObject({ is_answer: true, answer_type: 'secret_input', question_message_id: 'm1', alt_id: LOC });
  });
});

// ── Firestore side-channel ─────────────────────────────────────────────────────
const fsDoc = (id: string, fields: Record<string, unknown>) => ({ document: { name: `projects/p/databases/d/documents/vibe-messages/${id}`, fields } });
const str = (s: string) => ({ stringValue: s });
const userMsg = fsDoc('u1', { role: str('user'), content: str('Build it'), order: { integerValue: '1' }, timestamp: str('2026-09-11T13:36:00Z') });
const doneMsg = fsDoc('a1', {
  role: str('assistant'), order: { integerValue: '2' }, timestamp: str('2026-09-11T13:36:38Z'), versionId: str('57yd4gccwh65'),
  buildStatus: str('ready'), completed: { booleanValue: true }, completionSummary: str('Built a 2-page SSR site'),
  content: { arrayValue: { values: [{ mapValue: { fields: { message: str('Built a 2-page SSR site'), time: { integerValue: '5' } } } }] } },
});
const askMsg = fsDoc('a2', {
  role: str('assistant'), order: { integerValue: '3' }, timestamp: str('2026-09-11T14:20:47Z'),
  question: { mapValue: { fields: { kind: str('secret_input'), status: str('pending'), title: str('Add secret'), secretNames: { arrayValue: { values: [str('VERIFY_KEY')] } } } } },
});

describe('studio versions / logs (Firestore)', () => {
  const wireFirebase = () => {
    on(/oauth\/2\/login\/current/, { token: 'custom' });
    on(/identitytoolkit.*signInWithCustomToken/, { idToken: 'id_tok', expiresIn: '3600' });
  };
  it('signs in with the custom token and runs the projectId query', async () => {
    wireFirebase();
    on(/firestore\.googleapis\.com.*runQuery/, [userMsg, doneMsg]);
    const msgs = await listVibeMessages(PID, ctx);
    const q = last();
    expect(q.headers.authorization).toBe('Bearer id_tok');
    expect(q.body.structuredQuery.from[0].collectionId).toBe('vibe-messages');
    expect(q.body.structuredQuery.where.fieldFilter.value.stringValue).toBe(PID);
    expect(msgs[1]).toMatchObject({ _id: 'a1', versionId: '57yd4gccwh65', completed: true });
    expect(calls.find((c) => /login\/current/.test(c.url))!.headers.origin).toBe('https://app.gohighlevel.com');
  });
  it('fromFirestoreValue unwraps nested values', () => {
    expect(fromFirestoreValue({ mapValue: { fields: { a: { arrayValue: { values: [{ integerValue: '2' }, { nullValue: null }] } } } } })).toEqual({ a: [2, null] });
  });
  it('versionsFromMessages: only versioned messages, newest first, label from summary', () => {
    const v = versionsFromMessages([{ _id: 'u1', role: 'user', content: 'x' }, { _id: 'a1', role: 'assistant', versionId: 'v1', buildStatus: 'ready', completionSummary: 'Built', timestamp: 't1' }, { _id: 'a2', versionId: 'v2', editTitle: 'Code edited', timestamp: 't2' }]);
    expect(v.map((x) => x.id)).toEqual(['v2', 'v1']);
    expect(v[1]).toMatchObject({ label: 'Built', buildStatus: 'ready', messageId: 'a1' });
  });
  it('messageText handles string, summary and content blocks', () => {
    expect(messageText({ content: 'hi' })).toBe('hi');
    expect(messageText({ content: [{ message: 'a' }, { text: 'b' }] })).toBe('a b');
  });
  it('isVibeBusy / pendingQuestion: user-last = busy, completed = idle, pending question = idle + question', () => {
    expect(isVibeBusy([{ role: 'user' }])).toBe(true);
    expect(isVibeBusy([{ role: 'user' }, { role: 'assistant', completed: false }])).toBe(true);
    expect(isVibeBusy([{ role: 'user' }, { role: 'assistant', completed: true, buildStatus: 'ready' }])).toBe(false);
    const q = pendingQuestion([{ role: 'user' }, { _id: 'a2', role: 'assistant', question: { kind: 'secret_input', status: 'pending', secretNames: ['K'] } }]);
    expect(q).toMatchObject({ messageId: 'a2', kind: 'secret_input', secretNames: ['K'] });
    expect(isVibeBusy([{ _id: 'a2', role: 'assistant', question: { status: 'pending' } }])).toBe(false);
  });
  it('waitForVibeIdle returns as soon as the stream is idle (question or completed)', async () => {
    wireFirebase();
    on(/runQuery/, [userMsg, askMsg]);
    const msgs = await waitForVibeIdle(PID, ctx, { timeoutMs: 2000, intervalMs: 10 });
    expect(pendingQuestion(msgs)?.kind).toBe('secret_input');
  });
});

describe('studio functions (derived from source)', () => {
  const files = [
    { path: 'src/routes/api/hello.ts', content: 'export const Route = createFileRoute("/api/hello")({ server: { handlers: { GET: async () => json({ok:true}), POST: h } } });' },
    { path: 'src/lib/greeting.functions.ts', content: 'export const getGreetingKeyLength = createServerFn({ method: "GET" }).handler(async () => (process.env.GREETING_KEY ?? "").length);\nexport const save = createServerFn().handler(fn);' },
    { path: 'src/routes/index.tsx', content: 'export const Route = createFileRoute("/")({ component: Home });' },
  ];
  it('deriveApiRoutes finds /api routes with their HTTP methods', () => {
    expect(deriveApiRoutes(files)).toEqual([{ path: '/api/hello', methods: ['GET', 'POST'], file: 'src/routes/api/hello.ts' }]);
  });
  it('deriveServerFns finds createServerFn exports (default method POST)', () => {
    expect(deriveServerFns(files)).toEqual([
      { name: 'getGreetingKeyLength', method: 'GET', file: 'src/lib/greeting.functions.ts' },
      { name: 'save', method: 'POST', file: 'src/lib/greeting.functions.ts' },
    ]);
  });
});
