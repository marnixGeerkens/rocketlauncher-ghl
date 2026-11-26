/**
 * `rlu-ghl studio` (alias of `vibe`) — the rest of the AI Studio surface.
 *
 * UNOFFICIAL: this drives the same internal API the AI Studio editor uses
 * (backend.leadconnectorhq.com/vibe-ai), captured from the user's own session on
 * 2026-09-11. See docs/ai-studio-api.md. Version pin: src/tier2/vibe.verified.ts.
 *
 * The basic commands (list/get/create/chat/files/file/pull/edit/push/routes/status/sandbox/
 * rebuild/publish) live in cli/index.ts; this file adds the commands that needed the HAR
 * capture. Same safe-mode: writes preview under --dry-run and refuse without --yes;
 * delete also needs --force.
 */
import type { Command } from 'commander';
import { readFileSync, writeFileSync } from 'node:fs';
import { redactText } from './config.js';
import { json } from './format.js';
import { getGlobals, out, type GlobalOpts } from './globals.js';
import { interactiveLogin } from '../tier3/login.js';
import {
  VIBE_BASE, altQuery, deleteVibeProject, deleteVibeSecret, deriveApiRoutes, deriveServerFns, getVibeDownloadUrl,
  getVibeProject, getVibeRemixStatus, getVibeSandbox, getVibeSettings, getVibeUsagePolicy, listVibeMessages,
  listVibeSecrets, patchVibeDomain, patchVibeSettings, previewVibeWrite, pullVibeFiles, remixVibeProject,
  renameVibeProject, restoreVibeVersion, setVibeSecrets, setVibeSlug, unpublishVibe, versionsFromMessages,
  vibeChat, waitForVibeIdle, messageText, pendingQuestion, answerVibeQuestion, type VibeCtx, type VibeDomainAction,
} from '../tier2/vibe.js';

const P = (id: string) => `/vibe-ai/projects/${encodeURIComponent(id)}`;

function locationId(): string {
  const loc = process.env.GHL_LOCATION_ID;
  if (!loc) throw new Error('GHL_LOCATION_ID is not set (no default; put it in ~/.rlu-ghl/.env)');
  return loc;
}
const ctx = (o: { account?: string }, g: GlobalOpts): VibeCtx => ({ nowMs: Date.now(), account: o.account ?? g.account });

function fail(g: GlobalOpts, what: string, e: unknown): void {
  const msg = redactText((e as Error)?.message || String(e));
  out(g, `✗ studio ${what} failed: ${msg}`, { ok: false, error: msg });
  process.exitCode = 1;
}

/** Shared write gate: dry-run plan → blocked without --yes → run. Returns false when it did not run. */
function gate(g: GlobalOpts, plan: unknown, warn: string, destructive = false): boolean {
  if (g.dryRun) { out(g, `🛡  DRY-RUN — would run:\n${json(plan)}`, plan); return false; }
  if (!g.yes || (destructive && !g.force)) {
    const need = destructive ? '--yes --force' : '--yes';
    out(g, `🛑 BLOCKED: ${warn}. Re-run with --dry-run to preview or ${need} to execute.\n${json(plan)}`, { blocked: true, plan });
    process.exitCode = 1;
    return false;
  }
  return true;
}

export function registerStudioExtras(vibe: Command): void {
  const acc = (c: Command) => c.option('--account <name>', 'which saved session/token to use');

  acc(vibe.command('login'))
    .description('interactive browser login → saves session + harvests the Tier-2 token AI Studio needs (same as `auth login`)')
    .option('--headless', 'run headless (only if already logged in / CI)')
    .option('--timeout <ms>', 'how long to wait for login', '300000')
    .action(async (o: { account?: string; headless?: boolean; timeout: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      out(g, 'LOG IN TO GHL IN THE BROWSER WINDOW, THEN PRESS ENTER HERE', { starting: true });
      try {
        const r = await interactiveLogin({ account: o.account ?? g.account ?? 'default', headless: o.headless, timeoutMs: Number(o.timeout), nowIso: new Date().toISOString() });
        out(g, `✓ logged in — session "${r.account}", ${r.tokenCount} token(s) harvested`, r);
      } catch (e) { fail(g, 'login', e); }
    });

  const parsePairs = (pairs: string[] | undefined): Record<string, string> => {
    const o: Record<string, string> = {};
    for (const p of pairs ?? []) { const i = p.indexOf('='); if (i < 1) throw new Error(`expected NAME=value, got "${p}"`); o[p.slice(0, i)] = p.slice(i + 1); }
    return o;
  };
  const putSecrets = async (loc: string, projectId: string, sub: Record<string, string>, c: VibeCtx) => {
    try { await setVibeSecrets(loc, projectId, sub, 'create', c); } catch { await setVibeSecrets(loc, projectId, sub, 'update', c); }
  };

  /** Wait for idle; auto-answer secret_input questions when values were supplied; report anything else. */
  async function waitAndReport(g: GlobalOpts, loc: string, projectId: string, c: VibeCtx, secretsGiven: Record<string, string>, timeoutMs: number, messageId?: string): Promise<void> {
    for (let hops = 0; hops < 5; hops++) {
      const msgs = await waitForVibeIdle(projectId, c, { timeoutMs });
      const q = pendingQuestion(msgs);
      if (!q) {
        const last = [...msgs].reverse().find((m) => m.role === 'assistant') ?? {};
        const versions = versionsFromMessages(msgs);
        const r = { messageId, version: versions[0]?.id, buildStatus: versions[0]?.buildStatus, completed: last.completed, reply: messageText(last).slice(0, 600) };
        out(g, `✓ done — version ${r.version ?? '?'} (${r.buildStatus ?? '?'})\n${r.reply}`, r);
        return;
      }
      const missing = q.secretNames.filter((n) => !(n in secretsGiven));
      if (q.kind !== 'secret_input' || missing.length) {
        out(g, `⏸ the agent is waiting for input (${q.kind}${q.title ? ': ' + q.title : ''})${q.secretNames.length ? ' — secrets: ' + q.secretNames.join(', ') : ''}\n   answer with: studio answer ${projectId} --secret NAME=value --wait --yes`, { waiting: true, question: q });
        process.exitCode = 2;
        return;
      }
      if (!g.json) process.stderr.write(`… agent asked for secret(s) ${q.secretNames.join(', ')} — setting and resuming\n`);
      await putSecrets(loc, projectId, Object.fromEntries(q.secretNames.map((n) => [n, secretsGiven[n]])), c);
      await answerVibeQuestion(loc, projectId, q, c);
      await new Promise((r) => setTimeout(r, 3000));
    }
    throw new Error('too many question round-trips');
  }

  acc(vibe.command('prompt <projectId> [message]'))
    .description('send a prompt and WAIT for the build to finish (chat + Firestore polling); message inline or --file. --secret answers "add secret" questions automatically.')
    .option('--file <path>', 'read the message from a file (UTF-8)')
    .option('--secret <kv...>', 'NAME=value secrets to supply when the agent asks (values never printed)')
    .option('--timeout <ms>', 'max wait', '600000')
    .action(async (projectId: string, msgArg: string | undefined, o: { account?: string; file?: string; secret?: string[]; timeout: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const loc = locationId();
      const message = o.file ? readFileSync(o.file, 'utf8').trim() : msgArg;
      if (!message) throw new Error('message required: pass <message> or --file <path>');
      if (!gate(g, previewVibeWrite(loc, 'POST', `${P(projectId)}/chat`, { message }), 'this spends AI credits and edits the app')) return;
      try {
        const c = ctx(o, g);
        const sent = await vibeChat(loc, projectId, message, c);
        if (!g.json) process.stderr.write(`… accepted (message ${sent.messageId ?? '?'}), waiting for the build\n`);
        await waitAndReport(g, loc, projectId, c, parsePairs(o.secret), Number(o.timeout), sent.messageId);
      } catch (e) { fail(g, 'prompt', e); }
    });

  acc(vibe.command('answer <projectId>'))
    .description('answer the agent\'s pending question (e.g. after `create` asks for a secret): --secret NAME=value sets it and resumes; --wait waits for the build')
    .option('--secret <kv...>', 'NAME=value secrets the agent asked for')
    .option('--wait', 'wait for the build to finish afterwards')
    .option('--timeout <ms>', 'max wait', '600000')
    .action(async (projectId: string, o: { account?: string; secret?: string[]; wait?: boolean; timeout: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const loc = locationId();
      const c = ctx(o, g);
      try {
        const q = pendingQuestion(await listVibeMessages(projectId, c));
        if (!q) { out(g, 'no pending question', { waiting: false }); return; }
        const given = parsePairs(o.secret);
        const plan = previewVibeWrite(loc, 'POST', `${P(projectId)}/chat`, { is_answer: true, answer_type: q.kind, question_message_id: q.messageId, secrets: Object.keys(given) });
        if (!gate(g, plan, 'this resumes generation (spends AI credits)')) return;
        const missing = q.secretNames.filter((n) => !(n in given));
        if (missing.length) throw new Error(`agent asked for secrets ${q.secretNames.join(', ')}; missing: ${missing.join(', ')}`);
        if (o.wait) { await waitAndReport(g, loc, projectId, c, given, Number(o.timeout)); return; }
        if (Object.keys(given).length) await putSecrets(loc, projectId, given, c);
        out(g, '✓ answered — generation resumed (follow with `studio logs` / `studio versions`)', await answerVibeQuestion(loc, projectId, q, c));
      } catch (e) { fail(g, 'answer', e); }
    });

  const secrets = vibe.command('secrets').description('secrets vault (server-only env vars; values are write-only)');
  acc(secrets.command('list <projectId>'))
    .description('list secret names (values are never returned by the API)')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const s = await listVibeSecrets(locationId(), projectId, ctx(o, g));
        out(g, s.length ? s.map((x) => `🔑 ${x.name}  (updated ${x.updated_at ?? '?'})`).join('\n') : '(no secrets)', s);
      } catch (e) { fail(g, 'secrets list', e); }
    });
  acc(secrets.command('set <projectId> <pairs...>'))
    .description('create/update secrets: NAME=value ... (UPPER_SNAKE_CASE; VITE_* and VIBE_* are refused). Rebuild sandbox afterwards.')
    .option('--update', 'update existing names instead of creating (mode:update)')
    .action(async (projectId: string, pairs: string[], o: { account?: string; update?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      const loc = locationId();
      const secretsObj: Record<string, string> = {};
      for (const p of pairs) {
        const i = p.indexOf('=');
        if (i < 1) throw new Error(`expected NAME=value, got "${p}"`);
        secretsObj[p.slice(0, i)] = p.slice(i + 1);
      }
      const mode = o.update ? 'update' : 'create';
      const redacted = Object.fromEntries(Object.keys(secretsObj).map((k) => [k, '<redacted>']));
      if (!gate(g, previewVibeWrite(loc, 'PUT', `${P(projectId)}/secrets`, { secrets: redacted, mode }), 'this writes secrets')) return;
      try {
        const r = await setVibeSecrets(loc, projectId, secretsObj, mode, ctx(o, g));
        out(g, `✓ ${Object.keys(secretsObj).length} secret(s) ${mode}d: ${Object.keys(secretsObj).join(', ')}`, r);
      } catch (e) { fail(g, 'secrets set', e); }
    });
  acc(secrets.command('rm <projectId> <name>'))
    .description('delete one secret')
    .action(async (projectId: string, name: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const loc = locationId();
      if (!gate(g, previewVibeWrite(loc, 'DELETE', `${P(projectId)}/secrets/${name}`), 'this deletes a secret')) return;
      try { out(g, `✓ deleted secret ${name}`, await deleteVibeSecret(loc, projectId, name, ctx(o, g))); } catch (e) { fail(g, 'secrets rm', e); }
    });

  acc(vibe.command('functions <projectId>'))
    .description('list server functions (createServerFn) and /api routes derived from the project source (no API endpoint exists for this)')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const files = await pullVibeFiles(locationId(), projectId, ctx(o, g));
        const api = deriveApiRoutes(files);
        const fns = deriveServerFns(files);
        const pretty = [
          `🛣  ${api.length} API route(s):`, ...api.map((r) => `   ${r.methods.join(',') || '?'}  ${r.path}  (${r.file})`),
          `⚙  ${fns.length} server function(s):`, ...fns.map((f) => `   ${f.method}  ${f.name}()  (${f.file})`),
        ].join('\n');
        out(g, pretty, { apiRoutes: api, serverFunctions: fns });
      } catch (e) { fail(g, 'functions', e); }
    });

  acc(vibe.command('preview <projectId>'))
    .description('print the sandbox preview URL (and published URL if any)')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const c = ctx(o, g);
        const [sb, proj] = await Promise.all([getVibeSandbox(locationId(), projectId, c), getVibeProject(locationId(), projectId, c) as Promise<Record<string, unknown>>]);
        const p = (proj.project as Record<string, unknown>) ?? proj;
        const live = p.published_version_id ? `https://${p.slug}.vibepreview.app` : undefined;
        const r = { sandbox: sb.url, ready: sb.ready, live, publishedVersion: p.published_version_id ?? null };
        out(g, `🔍 sandbox: ${sb.url || '(none)'} ${sb.ready ? '(ready)' : '(building)'}${live ? `\n🌐 live:    ${live}` : ''}`, r);
      } catch (e) { fail(g, 'preview', e); }
    });

  acc(vibe.command('unpublish <projectId>'))
    .description('take the published site offline (project + sandbox stay)')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const loc = locationId();
      if (!gate(g, previewVibeWrite(loc, 'POST', `${P(projectId)}/unpublish`), 'this takes the live site offline')) return;
      try { out(g, '✓ unpublished', await unpublishVibe(loc, projectId, ctx(o, g))); } catch (e) { fail(g, 'unpublish', e); }
    });

  const domain = vibe.command('domain').description('custom domains (DNS: A 162.159.140.166 or CNAME vibe.ludicrous.cloud, then add)');
  acc(domain.command('list <projectId>'))
    .description('show custom domains + primary')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const proj = (await getVibeProject(locationId(), projectId, ctx(o, g))) as Record<string, unknown>;
        const p = (proj.project as Record<string, unknown>) ?? proj;
        const r = { domains: p.custom_domains ?? [], primary: p.primary_custom_domain ?? null };
        out(g, `🌐 domains: ${json(r.domains)}\n   primary: ${r.primary ?? '(none)'}`, r);
      } catch (e) { fail(g, 'domain list', e); }
    });
  const domainWrite = async (g: GlobalOpts, o: { account?: string }, projectId: string, action: VibeDomainAction, dom?: string) => {
    const loc = locationId();
    if (!gate(g, previewVibeWrite(loc, 'PATCH', `${P(projectId)}/domain`, { action, domain: dom }), 'this changes the live domain mapping')) return;
    try { out(g, `✓ domain ${action} ok`, await patchVibeDomain(loc, projectId, action, dom, ctx(o, g))); } catch (e) { fail(g, `domain ${action}`, e); }
  };
  for (const [sub, action] of [['add', 'add'], ['rm', 'remove'], ['primary', 'set_primary']] as Array<[string, VibeDomainAction]>) {
    acc(domain.command(`${sub} <projectId> <domain>`)).description(`${action.replace('_', ' ')} a custom domain`)
      .action((projectId: string, dom: string, o: { account?: string }, cmd: Command) => domainWrite(getGlobals(cmd), o, projectId, action, dom));
  }
  acc(domain.command('clear <projectId>')).description('clear the primary custom domain')
    .action((projectId: string, o: { account?: string }, cmd: Command) => domainWrite(getGlobals(cmd), o, projectId, 'clear_primary'));

  acc(vibe.command('versions <projectId>'))
    .description('version history (newest first) — read from the Firestore chat stream the editor uses')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const v = versionsFromMessages(await listVibeMessages(projectId, ctx(o, g)));
        out(g, v.length ? v.map((x) => `${x.bookmarked ? '🔖' : '·'} ${x.id}  ${x.createdAt}  ${x.buildStatus ?? ''}  ${x.label}`).join('\n') : '(no versions)', v);
      } catch (e) { fail(g, 'versions', e); }
    });

  acc(vibe.command('rollback <projectId> <versionId>'))
    .description('restore a previous version as a new head version (then `publish` to make it live)')
    .action(async (projectId: string, versionId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const loc = locationId();
      if (!gate(g, previewVibeWrite(loc, 'POST', `${P(projectId)}/versions/${versionId}/restore`), 'this rewrites the project source')) return;
      try { out(g, `✓ restored ${versionId}`, await restoreVibeVersion(loc, projectId, versionId, ctx(o, g))); } catch (e) { fail(g, 'rollback', e); }
    });

  acc(vibe.command('logs <projectId>'))
    .description('build/agent log: chat messages with status + build state (AI Studio has no runtime log endpoint; runtime errors only surface in the editor)')
    .option('--tail <n>', 'last n messages', '20')
    .action(async (projectId: string, o: { account?: string; tail: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const c = ctx(o, g);
        const [msgs, sb] = await Promise.all([listVibeMessages(projectId, c), getVibeSandbox(locationId(), projectId, c)]);
        const tail = msgs.slice(-Number(o.tail)).map((m) => ({ id: m._id, role: m.role ?? m.sender, status: m.status, buildStatus: m.buildStatus, version: m.versionId, at: m.timestamp, text: (String(m.editTitle ?? '') || messageText(m)).slice(0, 160) }));
        const pretty = [`📜 sandbox ready=${sb.ready} builds=${sb.hasBuilds}`, ...tail.map((t) => `${String(t.at ?? '').slice(0, 19)} ${String(t.role ?? '?').padEnd(9)} ${String(t.status ?? '').padEnd(10)} ${t.version ? `v:${t.version} ` : ''}${t.text}`)].join('\n');
        out(g, pretty, { sandbox: sb, messages: tail });
      } catch (e) { fail(g, 'logs', e); }
    });

  acc(vibe.command('settings <projectId>'))
    .description('show project settings; --set key=value (repeatable) patches them')
    .option('--set <kv...>', 'key=value pairs to PATCH (JSON values accepted)')
    .action(async (projectId: string, o: { account?: string; set?: string[] }, cmd: Command) => {
      const g = getGlobals(cmd);
      const loc = locationId();
      try {
        if (!o.set?.length) { const s = await getVibeSettings(loc, projectId, ctx(o, g)); out(g, json(s), s); return; }
        const patch: Record<string, unknown> = {};
        for (const kv of o.set) { const i = kv.indexOf('='); if (i < 1) throw new Error(`expected key=value, got "${kv}"`); const v = kv.slice(i + 1); try { patch[kv.slice(0, i)] = JSON.parse(v); } catch { patch[kv.slice(0, i)] = v; } }
        if (!gate(g, previewVibeWrite(loc, 'PATCH', `${P(projectId)}/settings`, patch), 'this changes project settings')) return;
        out(g, '✓ settings updated', await patchVibeSettings(loc, projectId, patch, ctx(o, g)));
      } catch (e) { fail(g, 'settings', e); }
    });

  acc(vibe.command('rename <projectId> <name>'))
    .description('rename a project')
    .action(async (projectId: string, name: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd); const loc = locationId();
      if (!gate(g, previewVibeWrite(loc, 'PATCH', `${P(projectId)}/name`, { name }), 'this renames the project')) return;
      try { out(g, `✓ renamed to "${name}"`, await renameVibeProject(loc, projectId, name, ctx(o, g))); } catch (e) { fail(g, 'rename', e); }
    });
  acc(vibe.command('slug <projectId> <slug>'))
    .description('change the {slug}.vibepreview.app address')
    .action(async (projectId: string, slug: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd); const loc = locationId();
      if (!gate(g, previewVibeWrite(loc, 'PATCH', `${P(projectId)}/slug`, { slug }), 'this changes the public URL')) return;
      try { out(g, `✓ slug → ${slug}`, await setVibeSlug(loc, projectId, slug, ctx(o, g))); } catch (e) { fail(g, 'slug', e); }
    });

  acc(vibe.command('duplicate <projectId>'))
    .description('clone a project (remix), optionally into another sub-account; waits for the clone build')
    .option('--name <name>', 'name for the clone')
    .option('--to <locationId>', 'target sub-account (default: same)')
    .option('--history', 'include chat history')
    .option('--no-wait', 'return right after the remix is accepted')
    .action(async (projectId: string, o: { account?: string; name?: string; to?: string; history?: boolean; wait: boolean }, cmd: Command) => {
      const g = getGlobals(cmd); const loc = locationId();
      const body = { name: o.name, target_alt_id: o.to ?? loc, include_history: !!o.history };
      if (!gate(g, previewVibeWrite(loc, 'POST', `${P(projectId)}/remix`, body), 'this creates a new project')) return;
      try {
        const c = ctx(o, g);
        const r = await remixVibeProject(loc, projectId, { name: o.name, targetLocationId: o.to, includeHistory: o.history }, c);
        let status = 'accepted';
        if (o.wait && r.projectId) {
          for (let i = 0; i < 60; i++) {
            status = (await getVibeRemixStatus(o.to ?? loc, r.projectId, c)).status;
            if (status && !/building|pending|in_progress|queued/i.test(status)) break;
            await new Promise((res) => setTimeout(res, 5000));
          }
        }
        out(g, `✓ duplicated → ${r.projectId} (${status})`, { projectId: r.projectId, status, data: r.data });
      } catch (e) { fail(g, 'duplicate', e); }
    });

  acc(vibe.command('delete <projectId>'))
    .description('DELETE a project (irreversible; needs --yes --force)')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd); const loc = locationId();
      if (!gate(g, previewVibeWrite(loc, 'DELETE', P(projectId)), 'this permanently deletes the project and its live site', true)) return;
      try { out(g, `🗑  deleted ${projectId}`, await deleteVibeProject(loc, projectId, ctx(o, g))); } catch (e) { fail(g, 'delete', e); }
    });

  acc(vibe.command('export <projectId> [file]'))
    .description('download a version as a zip (default: latest version → studio-<id>.zip); --url only prints the signed link')
    .option('--version <id>', 'version id (default: latest)')
    .option('--url', 'print the signed download URL instead of saving')
    .action(async (projectId: string, file: string | undefined, o: { account?: string; version?: string; url?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const c = ctx(o, g);
        const version = o.version ?? versionsFromMessages(await listVibeMessages(projectId, c))[0]?.id;
        if (!version) throw new Error('no version found to export');
        const url = await getVibeDownloadUrl(locationId(), projectId, version, c);
        if (o.url) { out(g, url, { version, url }); return; }
        const res = await fetch(url);
        if (!res.ok) throw new Error(`download → HTTP ${res.status}`);
        const dest = file ?? `studio-${projectId}.zip`;
        writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
        out(g, `✓ exported version ${version} → ${dest}`, { version, file: dest });
      } catch (e) { fail(g, 'export', e); }
    });

  acc(vibe.command('usage <projectId>'))
    .description('AI credit / fair-use policy for this project')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try { const u = await getVibeUsagePolicy(locationId(), projectId, ctx(o, g)); out(g, json(u), u); } catch (e) { fail(g, 'usage', e); }
    });

  vibe.addHelpText('after', `\nUNOFFICIAL: internal API (${VIBE_BASE}/vibe-ai, alt-id query ${altQuery('<loc>')}). May break without notice; see docs/ai-studio-api.md.`);
}
