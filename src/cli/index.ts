/**
 * rlu-ghl — Rocket Launcher MCP CLI (primary agent surface).
 *
 * Wraps the SAME capability functions as the MCP server (zero duplicated logic)
 * through the 3-tier Dispatcher. Global flags: --json, --dry-run, --yes, --tier,
 * --api-version. Writes are gated by safe-mode (--dry-run preview / --yes execute).
 */
import { Command } from 'commander';
import { ConfigError, RLU_ENV, loadEnvFiles, redact, redactText, resolveConfig } from './config.js';
// Type-only: importing a runtime value from dispatcher.js would pull the entire 968-tool registry
// at process start (even for `--help`). The Dispatcher is loaded lazily in makeDispatcher instead.
import type { Dispatcher, Tier } from './dispatcher.js';
import { formatDispatch, formatToolList, json } from './format.js';
import { getGlobals, out, type GlobalOpts } from './globals.js';
import { registerTier1Groups } from './tier1-groups.js';
import { registerSkillExport } from './skill-export.js';
import { registerChangelog } from './changelog.js';
import { registerCommands, isOfflineCommand } from './commands.js';
import { registerBlueprint } from './blueprint.js';
import { registerKnowledgeCommands } from './knowledge.js';
import { registerWorkflowV3 } from './workflow-v3.js';
import { registerWorkflowBatch } from './workflow-batch.js';
import { VIBE_VERIFIED } from '../tier2/vibe.verified.js';
import { registerLeadsCommands } from './leads.js';
import { registerStudioExtras } from './studio.js';
import { registerTenantCommands } from './tenants.js';
import { registerV3Commands } from './v3.js';
import { registerKit } from './kit.js';
import { interactiveLogin, refreshSession } from '../tier3/login.js';
import { whoami } from '../tier3/capability.js';
import { discoverWorkflowBuilder } from '../tier3/discover.js';
import { listAccounts, readTokens } from '../tier3/session.js';
import { previewCreate, createWorkflow, type CreateWorkflowInput } from '../tier2/workflows.js';
import { buildWorkflowAIResolved } from '../tier2/ai-builder.js';
import { injectWorkflow, updateWorkflow, previewInject, persistSteps, templatesFromActions, type InjectWorkflowInput, type UpdateWorkflowInput } from '../tier2/inject.js';
import { listWorkflowTriggers, deleteWorkflowTrigger, dedupeWorkflowTriggers, setWorkflowStatus } from '../tier2/workflow-triggers.js';
import { listActions, listTriggers, describe as describeBuilder, actionCategories, operatorCatalog, catalogSummary, validateWorkflow, appActionCatalog } from '../tier2/catalog.js';
import { listStickyNotes, createStickyNote, deleteStickyNote, previewStickyNote, type StickyNoteInput } from '../tier2/sticky.js';
import { listTemplates, fillTemplate } from '../tier2/templates.js';
import { listSuper, getSuper, collections as superCollections, SUPER_WORKFLOWS, type SuperWorkflow } from '../tier2/super.js';
import { createFolder } from '../tier2/folders.js';
import { resolveInternalToken, isExpired } from '../tier2/client.js';
import { ensureFreshToken, mintAccessToken } from '../tier2/auth.js';
import { listPrivateIntegrations, createPrivateIntegration, deletePrivateIntegration,
  previewCreatePrivateIntegration, allScopesCount, ALL_SCOPES, type PitCtx } from '../tier2/private-integrations.js';
import { saveLocationPit, listSavedLocations, readLocationPit } from './locations.js';
import { listAgents, getAgent, getAgentGraph } from '../tier2/agents.js';
import {
  listSuperAgents,
  getSuperAgent,
  buildSuperAgent,
  updateSuperAgent,
  publishSuperAgent,
  executeSuperAgent,
  listSuperAgentVersions,
  listSuperAgentPlugins,
  getSuperAgentPlugin,
  resolveCompanyId,
  setAgentSchedule,
  listAgentTriggers,
  superAgentTriggerAdd,
  superAgentTriggerRemove,
  type ScheduleSpec,
  type AgentTrigger,
} from '../tier2/super-agents.js';
import {
  resolveUserId,
  listSkills, getSkill, updateSkill, deleteSkill, importSkill,
  getConnectorConfig, getConnectorTools, setConnectorEnabled, setConnectorTools, setBrowserControl, listMcpApps,
  listMemory, deleteMemory, importMemory,
  listScheduledTasks, getScheduledTask, createScheduledTask, setScheduledTaskStatus,
  runScheduledTask, listScheduledTaskRuns, deleteScheduledTask,
  listSessions, getSession, deleteSession, askAiChat,
  type AskAiScope, type AgentsCtx as AskAiCtx,
} from '../tier2/askai.js';
import { listVoiceAgents, getVoiceAgent, generateFlowerWidget, listVoices } from '../voice-ai.js';
import { notify, DEFAULT_NOTIFY_TO } from '../notify.js';
import { listVibeProjects, getVibeProject, createVibeWebsite, createVibeProject, vibeChat, previewVibe,
  listVibeFiles, getVibeFile, pullVibeFiles, editVibeCode, previewEditCode,
  getVibeRoutes, getVibeSandbox, rebuildVibeSandbox,
  publishVibe, previewPublish, type VibeCodeChange } from '../tier2/vibe.js';
import { extractSite, extractionMarkdown, featuresForCategory, featuresMarkdown, renderSnippets,
  scaffoldBlueprint, verifyUrl, verifyMarkdown, slugify, rebuildDir, writeArtifact, readArtifact,
  writeManifest, readManifest, validateBuilder, planPush, pushSite, collectLocalFiles, manualTargets,
  apifyTargets, type Extraction, type EmbedIds } from '../rebuild/index.js';
import { listDashboards, getDashboard, getWidgetCatalog, queryWidgetData, createDashboard,
  previewCreateDashboard, deleteDashboard, previewDeleteDashboard, addEmbedWidget, previewAddEmbed,
  renameDashboard, buildSocialDashboard, previewBuildSocial, type EmbedType } from '../tier2/dashboards.js';
import { listIntegrationApps, listAppActions } from '../tier2/apps.js';
import { existsSync, readFileSync, mkdirSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join as pathJoin, dirname as pathDirname, relative as pathRelative, sep as pathSep } from 'node:path';

const DEFAULT_ACCOUNT = 'default';
const nowIso = (): string => new Date().toISOString();

async function makeDispatcher(g: GlobalOpts, opts?: { agency?: boolean }): Promise<Dispatcher> {
  const { Dispatcher } = await import('./dispatcher.js');
  const config = resolveConfig({ apiVersion: g.apiVersion });
  // Agency (company-scope) Tier-1 ops use the agency PIT. A location PIT 403s on
  // /locations/*; agencyToken falls back to accessToken so one agency PIT still works.
  if (opts?.agency && config.agencyToken !== config.accessToken) {
    return new Dispatcher({ ...config, accessToken: config.agencyToken });
  }
  return new Dispatcher(config);
}

function parseTier(g: GlobalOpts): Tier | undefined {
  if (!g.tier) return undefined;
  const n = Number(g.tier);
  if (n !== 1 && n !== 2 && n !== 3) throw new Error(`--tier must be 1, 2, or 3 (got ${g.tier})`);
  return n as Tier;
}

export function buildProgram(): Command {
  const program = new Command();
  program
    .name('rlu-ghl')
    .description('Rocket Launcher MCP — 3-tier GoHighLevel control (CLI surface)')
    .version('0.1.0')
    .option('--json', 'emit raw JSON instead of formatted output')
    .option('--dry-run', 'preview writes without executing them')
    .option('--yes', 'confirm and execute a write/destructive tool (safe-mode bypass)')
    .option('--confirm', 'allow a write to a location other than RLU_TEST_LOCATION')
    .option('--tier <n>', 'force a tier (1=public api, 2=internal, 3=browser)')
    .option('--api-version <v>', 'override the GHL API Version header for this call')
    .option('--account <name>', 'which saved Tier-2/3 account session to use (agency multi-account)')
    .option('--force', 'second confirmation required for destructive tools (delete)')
    .option('--verbose', 'show upstream [GHL API] debug logging on stderr');

  // Pre-warm a fresh Tier-2 token before EVERY command. resolveInternalToken() is sync and
  // used by ~12 modules; on its own it would grab a rotated-but-not-clock-expired token that GHL
  // 401s. ensureFreshToken mints (via oauth/2/login/token) only when the cached minted token has
  // actually expired — cheap (decode + expiry check) otherwise — so this is safe on every call.
  // We stash the result in GHL_INTERNAL_TOKEN, which resolveInternalToken returns first.
  program.hook('preAction', async (_thisCommand, actionCommand) => {
    try {
      if (isOfflineCommand(actionCommand)) return;
      if (actionCommand.parent?.name() === 'workflow-v3') return; // Public credentials only; never mint an internal session.
      if (process.env.GHL_INTERNAL_TOKEN) return; // explicit override wins — never clobber it
      const name = actionCommand.name();
      const parent = actionCommand.parent?.name();
      // `auth login` has no session yet; `auth status` reports readiness itself.
      if (parent === 'auth' && (name === 'login' || name === 'status')) return;
      const opts = actionCommand.optsWithGlobals?.() ?? {};
      const account = (opts.account as string) || DEFAULT_ACCOUNT;
      const tok = await ensureFreshToken(account, Date.now());
      if (tok) process.env.GHL_INTERNAL_TOKEN = tok;
    } catch {
      /* no session / Tier-1-only usage — leave token unset, tier-1 commands are unaffected */
    }
  });

  // ── auth status ────────────────────────────────────────────────
  const auth = program.command('auth').description('credentials & tier readiness');
  auth
    .command('status')
    .description('show redacted creds and which tiers are ready')
    .action(async (_o, cmd: Command) => {
      const g = getGlobals(cmd);
      await authStatus(g);
    });
  auth
    .command('login')
    .description('Tier-3 interactive browser login → save session + harvest Tier-2 token')
    .option('--account <name>', 'account label for this session', DEFAULT_ACCOUNT)
    .option('--app-url <url>', 'GHL app URL (white-label aware)', 'https://app.gohighlevel.com/')
    .option('--headless', 'run headless (only works if already logged in / CI)')
    .option('--timeout <ms>', 'how long to wait for login to complete', '300000')
    .action(async (o, cmd: Command) => {
      const g = getGlobals(cmd);
      await authLogin(g, o);
    });
  auth
    .command('refresh')
    .description('headless Tier-2 token refresh from a saved session (no interactive login)')
    .option('--account <name>', 'which saved session to refresh', DEFAULT_ACCOUNT)
    .option('--timeout <ms>', 'how long to wait for a fresh token', '60000')
    .action(async (o, cmd: Command) => {
      const g = getGlobals(cmd);
      await authRefresh(g, o);
    });
  auth
    .command('mint')
    .description('mint a fresh User access token from saved refresh tokens (no browser; ~30-day window)')
    .option('--account <name>', 'which saved session to use', DEFAULT_ACCOUNT)
    .action(async (o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const token = await mintAccessToken(o.account ?? g.account ?? DEFAULT_ACCOUNT, Date.now());
        const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString('utf8')) as { exp?: number };
        const mins = claims.exp ? Math.round((claims.exp * 1000 - Date.now()) / 60000) : 0;
        out(g, `✅ minted access token (${redact(token)}) — valid ~${mins} min; cached for reuse`, { ok: true, expiresInMin: mins });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ auth mint failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── tools list ─────────────────────────────────────────────────
  const tools = program.command('tools').description('inspect the capability registry');
  tools
    .command('list')
    .description('list available tools (Tier-1 registry)')
    .option('-s, --search <text>', 'filter by name/description substring')
    .option('-c, --category <name>', 'filter by category/module')
    .option('-a, --access <kind>', 'filter by access: read | write | delete')
    .option('-l, --limit <n>', 'max rows to print', '60')
    .action(async (o, cmd: Command) => {
      const g = getGlobals(cmd);
      const d = await makeDispatcher(g);
      let items = d.inventory();
      if (o.search) {
        const q = String(o.search).toLowerCase();
        items = items.filter(
          (t) => t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q),
        );
      }
      if (o.category) items = items.filter((t) => t.category === o.category || t.module === o.category);
      if (o.access) items = items.filter((t) => t.access === o.access);
      const limit = o.limit ? Number(o.limit) : undefined;
      out(g, formatToolList(items, limit), items);
    });

  // ── browser whoami (Tier-3 UI-only capability) ─────────────────
  const browser = program.command('browser').description('Tier-3 browser capabilities');
  browser
    .command('discover')
    .description('STAGE 6: drive the workflow builder, capture all Fetch/XHR, enumerate triggers/actions')
    .option('--account <name>', 'which saved session to use', DEFAULT_ACCOUNT)
    .option('--url <url>', 'page to open (default: the automation/workflows area)')
    .option('--duration <sec>', 'seconds to capture while clicking around', '90')
    .option('--headless', 'run headless (default headful so you can also click sections)')
    .option('--auto-enumerate', 'also auto-open the trigger/action pickers')
    .action(async (o, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const r = await discoverWorkflowBuilder({
          account: o.account,
          url: o.url,
          durationSec: Number(o.duration),
          headless: Boolean(o.headless),
          autoEnumerate: Boolean(o.autoEnumerate),
          locationId: resolveConfig({ apiVersion: g.apiVersion }).locationId,
          nowIso: nowIso(),
        });
        const pretty = [
          `✓ discovery complete for "${r.account}"`,
          `  captured calls : ${r.totalCalls}`,
          `  DOM snapshots  : ${r.domSnapshots}`,
          `  capture file   : ${r.capturePath}`,
          `  endpoints (${r.endpoints.length}):`,
          ...r.endpoints.slice(0, 40).map((e) => `    ${e}`),
          r.triggersSeen.length ? `  triggers seen (${r.triggersSeen.length}): ${r.triggersSeen.slice(0, 30).join(', ')}` : '',
          r.actionsSeen.length ? `  actions seen (${r.actionsSeen.length}): ${r.actionsSeen.slice(0, 30).join(', ')}` : '',
        ].filter(Boolean).join('\n');
        out(g, pretty, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ discover failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  browser
    .command('whoami')
    .description('open the saved session headless and report app shell + selector health')
    .option('--account <name>', 'which saved session to use', DEFAULT_ACCOUNT)
    .option('--app-url <url>', 'GHL app URL', 'https://app.gohighlevel.com/')
    .action(async (o, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const r = await whoami(o.account, o.appUrl);
        const pretty = [
          `✓ session "${r.account}" active — Tier 3 reachable`,
          `  url    : ${r.url}`,
          `  title  : ${r.title}`,
          `  anchors: present [${r.selectorsPresent.join(', ')}]` +
            (r.selectorsMissing.length ? ` · MISSING [${r.selectorsMissing.join(', ')}] ⚠ selector drift` : ''),
        ].join('\n');
        out(g, pretty, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ whoami failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── call <tool> [json] ─────────────────────────────────────────
  program
    .command('call <tool> [argsJson]')
    .description('dispatch a tool call across tiers (safe-mode gated for writes)')
    .action(async (tool: string, argsJson: string | undefined, _o, cmd: Command) => {
      const g = getGlobals(cmd);
      const d = await makeDispatcher(g);
      let args: Record<string, unknown> = {};
      if (argsJson) {
        try {
          args = JSON.parse(argsJson);
        } catch {
          throw new Error(`Invalid JSON for arguments: ${argsJson}`);
        }
      }
      await callTool(d, g, tool, args);
    });

  // ── workflow build-ai <prompt> (Tier-2 AI Workflow Builder) ────
  const wf = program.command('workflow').description('workflow building (Tier 2 + AI)');
  registerWorkflowBatch(wf);
  wf.command('build-ai <prompt>')
    .description('build a workflow from a natural-language prompt via GHL\'s AI builder')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (prompt: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const preview = {
        action: 'AI_BUILD',
        endpoint: `POST /workflow/${config.locationId}/v3/ai/build-workflow`,
        prompt,
        note: 'The AI builder may create a draft workflow in your account.',
      };
      if (g.dryRun) {
        out(g, `🛡  DRY-RUN — would ask the AI builder:\n${json(preview)}`, preview);
        return;
      }
      if (!g.yes) {
        out(g, `🛑 BLOCKED: AI build may create a workflow. Re-run with --dry-run to preview or --yes to run.\n${json(preview)}`, { blocked: true, ...preview });
        process.exitCode = 1;
        return;
      }
      try {
        const account = o.account ?? g.account;
        const nowMs = Date.now();
        // 1) create the target workflow (the AI session is keyed to a real workflow id)
        const name = `AI: ${prompt}`.slice(0, 80);
        const created = (await createWorkflow(config.locationId, { name }, { nowMs, account })) as Record<string, unknown>;
        const workflowId = String(created._id ?? created.id ?? '');
        if (!workflowId) throw new Error('Could not determine new workflow id from create response.');
        // 2) ask the AI builder to plan the workflow (auto-resolving any clarifications)
        const r = await buildWorkflowAIResolved(config.locationId, prompt, { account, nowMs, workflowId });
        // 3) PERSIST the plan so the steps actually appear in the workflow (the AI only plans).
        let persisted: { version: number; verified: boolean } | undefined;
        let templates: ReturnType<typeof templatesFromActions> = [];
        if (r.plan?.actions?.length) {
          templates = templatesFromActions(r.plan.actions);
          persisted = await persistSteps(
            config.locationId,
            workflowId,
            r.plan.name || name,
            templates,
            r.plan.triggers ?? [],
            { account, nowMs },
          );
        }
        const pretty = [
          `🤖 AI built workflow ${workflowId} (${r.events.length} events)`,
          ...r.progress.slice(0, 6).map((p) => `  · ${p}`),
          r.clarifications.length ? `\n  Needs clarification:` : '',
          ...r.clarifications.slice(0, 8).map((c) => `   ? ${c}`),
          templates.length ? `\n  Steps (${templates.length}):` : '\n  ⚠ AI produced no actions to persist',
          ...templates.map((s, i) => `   ${i + 1}. ${s.type} — ${s.name}`),
          (r.plan?.triggers?.length ?? 0) ? `   trigger(s): ${r.plan?.triggers.map((t) => t.type).join(', ')}` : '',
          persisted ? (persisted.verified ? `   ✓ verified: steps persisted to Firebase` : `   ⚠ could not verify persistence`) : '',
          `\n  open: app.gohighlevel.com/v2/location/${config.locationId}/automation/workflow/${workflowId}`,
        ].filter(Boolean).join('\n');
        out(g, pretty, { workflowId, persisted, steps: templates, plan: r.plan, progress: r.progress, clarifications: r.clarifications });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ build-ai failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── workflow inject <json> — create a workflow WITH steps + triggers (Tier 2) ────
  wf.command('inject <json>')
    .description('create a workflow WITH steps + triggers from JSON (inline or @file.json)')
    .option('--account <name>', 'which saved session/token to use')
    .option('--folder <folderId>', 'place the workflow in this folder')
    .action(async (jsonArg: string, o: { account?: string; folder?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      let input: InjectWorkflowInput;
      try {
        const text = jsonArg.startsWith('@') ? readFileSync(jsonArg.slice(1), 'utf8') : jsonArg;
        input = JSON.parse(text) as InjectWorkflowInput;
      } catch (e) {
        out(g, `✗ invalid JSON: ${(e as Error).message}`, { ok: false, error: 'invalid_json' });
        process.exitCode = 1;
        return;
      }
      if (!input?.name || !Array.isArray(input.steps) || input.steps.length === 0) {
        out(g, `✗ inject needs { "name", "steps":[{type,…}], "triggers"?:[…] }`, { ok: false, error: 'bad_input' });
        process.exitCode = 1;
        return;
      }
      if (o.folder) input.folderId = o.folder; // --folder overrides/sets the JSON folderId
      const account = o.account ?? g.account;
      const nowMs = Date.now();
      const preview = previewInject(config.locationId, input, { nowMs, account });
      if (g.dryRun) {
        out(g, `🛡  DRY-RUN — would inject workflow:\n${json(preview)}`, preview);
        return;
      }
      if (!g.yes) {
        out(g, `🛑 BLOCKED: inject creates a workflow. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) });
        process.exitCode = 1;
        return;
      }
      try {
        const r = await injectWorkflow(config.locationId, input, { nowMs, account });
        const pretty = [
          `🚀 Injected "${input.name}" → workflow ${r.workflowId}`,
          `   ${r.stepCount} step(s), ${r.triggerCount} trigger(s), version ${r.version}`,
          ...r.steps.map((s) => `   ${s.order + 1}. ${s.type} — ${s.name}`),
          r.verified ? `   ✓ verified: steps persisted to Firebase` : `   ⚠ could not verify Firebase persistence`,
          `   open: ${r.url}`,
        ].join('\n');
        out(g, pretty, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ inject failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── workflow update <id> <json> — replace an existing workflow's steps ───
  wf.command('update <workflowId> <json>')
    .description('replace an existing workflow\'s steps from JSON (inline or @file.json)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (workflowId: string, jsonArg: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      let input: UpdateWorkflowInput;
      try {
        const text = jsonArg.startsWith('@') ? readFileSync(jsonArg.slice(1), 'utf8') : jsonArg;
        input = JSON.parse(text) as UpdateWorkflowInput;
      } catch (e) {
        out(g, `✗ invalid JSON: ${(e as Error).message}`, { ok: false, error: 'invalid_json' });
        process.exitCode = 1;
        return;
      }
      if (!Array.isArray(input.steps) || input.steps.length === 0) {
        out(g, `✗ update needs { "steps":[{type,…}], "name"?, "triggers"?:[…] } — it REPLACES all steps`, { ok: false, error: 'bad_input' });
        process.exitCode = 1;
        return;
      }
      const account = o.account ?? g.account;
      const nowMs = Date.now();
      const plan = { action: 'UPDATE', workflowId, replaceWith: input.steps.map((s) => s.type), name: input.name };
      if (g.dryRun) {
        out(g, `🛡  DRY-RUN — would REPLACE steps of ${workflowId}:\n${json(plan)}`, plan);
        return;
      }
      if (!g.yes) {
        out(g, `🛑 BLOCKED: update REPLACES this workflow's steps. Re-run with --dry-run to preview or --yes to execute.\n${json(plan)}`, { blocked: true, ...plan });
        process.exitCode = 1;
        return;
      }
      try {
        const r = await updateWorkflow(config.locationId, workflowId, input, { nowMs, account });
        const pretty = [
          `✏️  Updated workflow ${r.workflowId} → ${r.stepCount} step(s), version ${r.version}`,
          ...r.steps.map((s) => `   ${s.order + 1}. ${s.type} — ${s.name}`),
          r.verified ? `   ✓ verified: steps persisted to Firebase` : `   ⚠ could not verify`,
          `   open: ${r.url}`,
        ].join('\n');
        out(g, pretty, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ update failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── workflow publish / unpublish (full-object status flip) ────
  wf.command('publish <workflowId>')
    .description('publish a workflow (draft → published). Gated write.')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (workflowId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      const plan = { action: 'PUBLISH', workflowId };
      if (g.dryRun) { out(g, `🛡  DRY-RUN — would publish ${workflowId}`, plan); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: publish makes a workflow live. Re-run with --yes.\n${json(plan)}`, { blocked: true, ...plan }); process.exitCode = 1; return; }
      try {
        const r = await setWorkflowStatus(config.locationId, workflowId, 'published', { nowMs: Date.now(), account });
        out(g, `● published ${workflowId} → status ${r.status}`, r);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ publish failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });
  wf.command('unpublish <workflowId>')
    .description('unpublish a workflow (published → draft) — the only working unpublish. Gated write.')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (workflowId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      const plan = { action: 'UNPUBLISH', workflowId };
      if (g.dryRun) { out(g, `🛡  DRY-RUN — would unpublish ${workflowId}`, plan); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: unpublish takes a workflow offline. Re-run with --yes.\n${json(plan)}`, { blocked: true, ...plan }); process.exitCode = 1; return; }
      try {
        const r = await setWorkflowStatus(config.locationId, workflowId, 'draft', { nowMs: Date.now(), account });
        out(g, `○ unpublished ${workflowId} → status ${r.status}`, r);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ unpublish failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  // ── workflow trigger management (list / rm / dedupe) — fixes accumulated duplicates ────
  const wtrig = wf.command('trigger').description('inspect/clean a workflow\'s triggers (Tier 2)');
  wtrig.command('list <workflowId>')
    .description('list a workflow\'s attached triggers')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (workflowId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const ts = await listWorkflowTriggers(config.locationId, workflowId, { nowMs: Date.now(), account: o.account ?? g.account });
        const pretty = ts.length ? ts.map((t) => `  ${t.active ? '●' : '○'} ${t.type}  ${t.name ?? ''}  [${t.id}]`).join('\n') : '  (none)';
        out(g, `${ts.length} trigger(s):\n${pretty}`, ts);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });
  wtrig.command('rm <workflowId> <triggerId>')
    .description('delete one trigger by id. Gated write.')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (workflowId: string, triggerId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const plan = { action: 'DELETE_TRIGGER', workflowId, triggerId };
      if (g.dryRun) { out(g, `🛡  DRY-RUN — would delete trigger ${triggerId}`, plan); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: deletes a trigger. Re-run with --yes.\n${json(plan)}`, { blocked: true, ...plan }); process.exitCode = 1; return; }
      try {
        await deleteWorkflowTrigger(config.locationId, triggerId, { nowMs: Date.now(), account: o.account ?? g.account });
        out(g, `✓ deleted trigger ${triggerId}`, { ok: true, triggerId });
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });
  wtrig.command('dedupe <workflowId>')
    .description('collapse duplicate triggers to one per type (keeps newest). Gated write.')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (workflowId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      if (g.dryRun) {
        const ts = await listWorkflowTriggers(config.locationId, workflowId, { nowMs: Date.now(), account });
        const dupes = ts.length - new Set(ts.map((t) => t.type)).size;
        out(g, `🛡  DRY-RUN — ${ts.length} trigger(s), would remove ${dupes} duplicate(s)`, { triggers: ts.length, dupes });
        return;
      }
      if (!g.yes) { out(g, `🛑 BLOCKED: removes duplicate triggers. Re-run with --dry-run or --yes.`, { blocked: true, workflowId }); process.exitCode = 1; return; }
      try {
        const r = await dedupeWorkflowTriggers(config.locationId, workflowId, { nowMs: Date.now(), account });
        out(g, `✓ removed ${r.removed} duplicate(s), kept ${r.kept.length} (${r.kept.map((t) => t.type).join(', ')})`, r);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  // ── workflow catalog / actions / triggers / describe / filters (the builder map) ────
  wf.command('catalog')
    .description('summary of everything you can put in a workflow (actions, triggers, operators)')
    .action((_o, cmd: Command) => {
      const g = getGlobals(cmd);
      const s = catalogSummary();
      const cats = actionCategories();
      const pretty = [
        `🧰 Workflow builder catalog (extracted from GHL's own front-end bundle + assets API):`,
        `   ${s.actions} native actions (${s.actionsWithSchema} with a field schema) across ${s.categories} categories`,
        `   ${s.appActions} built-in premium/app actions with field schemas (Voice AI, Communities, AI Actions, Conversation AI…)`,
        `   ${s.triggers} triggers · ${s.operators} filter/condition operators`,
        ``,
        `   Native action categories:`,
        ...cats.map((c) => `     • ${c.category} (${c.count})`),
        ``,
        `   Browse:  rlu-ghl workflow actions [filter] | triggers [filter] | describe <type> | filters | validate <json>`,
        `   Third-party app actions (Notion, Klaviyo…): rlu-ghl apps actions`,
        `   Build advanced (branches/conditions/webhooks): see references/building-advanced-workflows.md`,
      ].join('\n');
      out(g, pretty, { ...s, categories: cats });
    });

  wf.command('validate <json>')
    .description('pre-flight a workflow definition (inline or @file.json): structure + known types')
    .action((jsonArg: string, _o, cmd: Command) => {
      const g = getGlobals(cmd);
      let input: unknown;
      try {
        input = JSON.parse(jsonArg.startsWith('@') ? readFileSync(jsonArg.slice(1), 'utf8') : jsonArg);
      } catch (e) {
        out(g, `✗ invalid JSON: ${(e as Error).message}`, { ok: false, error: 'invalid_json' });
        process.exitCode = 1;
        return;
      }
      const r = validateWorkflow(input as { name?: unknown; steps?: unknown; triggers?: unknown });
      const pretty = [
        r.ok ? `✅ valid${r.issues.length ? ' (with warnings)' : ''}` : `❌ invalid`,
        ...r.issues.map((i) => `   ${i.level === 'error' ? '✗' : '⚠'} ${i.where}: ${i.message}`),
      ].join('\n');
      out(g, pretty, r);
      if (!r.ok) process.exitCode = 1;
    });

  wf.command('actions [filter]')
    .description('list workflow actions (optionally filter by name/category/type)')
    .action((filter: string | undefined, _o, cmd: Command) => {
      const g = getGlobals(cmd);
      const items = listActions(filter);
      const pretty = [
        `⚙️  ${items.length} action(s)${filter ? ` matching "${filter}"` : ''}:`,
        ...items.map((a) => `   ${a.hasFieldSchema ? '✓' : '·'} ${a.type}${a.beta ? ' (beta)' : ''}  — ${a.label}  [${a.category ?? '?'}]`),
        ``,
        `   ✓ = bundled field schema (defaults auto-filled on inject) · · = supply attributes yourself`,
      ].join('\n');
      out(g, pretty, items);
    });

  wf.command('triggers [filter]')
    .description('list workflow triggers (optionally filter by name/type)')
    .action((filter: string | undefined, _o, cmd: Command) => {
      const g = getGlobals(cmd);
      const items = listTriggers(filter);
      const pretty = [
        `🎯 ${items.length} trigger(s)${filter ? ` matching "${filter}"` : ''}:`,
        ...items.map((t) => `   • ${t.type}${t.beta ? ' (beta)' : ''}  — ${t.label}`),
      ].join('\n');
      out(g, pretty, items);
    });

  wf.command('describe <type>')
    .description('describe an action or trigger: kind, category, and known field schema')
    .action((type: string, _o, cmd: Command) => {
      const g = getGlobals(cmd);
      const d = describeBuilder(type);
      const pretty = [
        `🔎 ${d.type} — ${d.label}  (${d.kind}${d.category ? ', ' + d.category : ''}${d.beta ? ', beta' : ''})`,
        `   ${d.note}`,
        ...(d.attributes ? [``, `   Field schema (defaults):`, json(d.attributes).split('\n').map((l) => '   ' + l).join('\n')] : []),
      ].join('\n');
      out(g, pretty, d);
    });

  wf.command('filters')
    .description('the If/Else + trigger filter condition operators (the "filter everything" surface)')
    .action((_o, cmd: Command) => {
      const g = getGlobals(cmd);
      const op = operatorCatalog();
      const pretty = [
        `🔀 Condition / filter operators:`,
        `   UI labels:`,
        ...Object.entries(op.uiLabels).map(([k, v]) => `     • ${v}  (${k})`),
        ``,
        `   Backend operator values (use in conditions): ${Object.values(op.backendOperators).join(', ')}`,
        `   Value types: ${op.valueTypes.join(', ')}`,
      ].join('\n');
      out(g, pretty, op);
    });

  // ── workflow templates: proven, parameterized workflows ready to inject ────
  wf.command('templates')
    .description('list proven workflow templates (speed-to-lead, nurture, review-request, webhook-enrich…)')
    .action((_o, cmd: Command) => {
      const g = getGlobals(cmd);
      const items = listTemplates();
      const pretty = [
        `📦 ${items.length} workflow template(s):`,
        ...items.flatMap((t) => [
          `   • ${t.name} — ${t.title}`,
          `       ${t.description}`,
          `       params: ${t.params.map((p) => `${p.key}=${p.default ?? ''}`).join(', ') || '(none)'}`,
        ]),
        ``,
        `   Use:  rlu-ghl workflow template <name> [--set key=value …] [--inject] [--dry-run|--yes]`,
      ].join('\n');
      out(g, pretty, items);
    });

  wf.command('template <name>')
    .description('fill a template (--set key=value) → ready-to-inject JSON; add --inject to build it')
    .option('--set <pair>', 'param override key=value (repeatable)', (v: string, acc: string[]) => { acc.push(v); return acc; }, [])
    .option('--inject', 'inject the filled workflow (respects --dry-run/--yes)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (name: string, o: { set?: string[]; inject?: boolean; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const params: Record<string, string> = {};
      for (const pair of o.set ?? []) {
        const i = pair.indexOf('=');
        if (i > 0) params[pair.slice(0, i)] = pair.slice(i + 1);
      }
      let filled: ReturnType<typeof fillTemplate>;
      try {
        filled = fillTemplate(name, params);
      } catch (e) {
        out(g, `✗ ${(e as Error).message}`, { ok: false, error: 'unknown_template' });
        process.exitCode = 1;
        return;
      }
      if (filled.unknownParams.length) {
        out(g, `⚠ ignored unknown params: ${filled.unknownParams.join(', ')}`, { warn: filled.unknownParams });
      }
      if (!o.inject) {
        // Just emit the inject-ready JSON (token-efficient: agent pipes it into `workflow inject @file`).
        out(g, json(filled.workflow), filled.workflow);
        return;
      }
      // --inject: run the gated inject flow with the filled workflow.
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const input = filled.workflow as InjectWorkflowInput;
      const account = o.account ?? g.account;
      const nowMs = Date.now();
      const preview = previewInject(config.locationId, input, { nowMs, account });
      if (g.dryRun) {
        out(g, `🛡  DRY-RUN — would inject template "${name}":\n${json(preview)}`, preview);
        return;
      }
      if (!g.yes) {
        out(g, `🛑 BLOCKED: this creates a workflow. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) });
        process.exitCode = 1;
        return;
      }
      try {
        const r = await injectWorkflow(config.locationId, input, { nowMs, account });
        const pretty = [
          `🚀 Built "${input.name}" from template "${name}" → workflow ${r.workflowId}`,
          `   ${r.stepCount} step(s), ${r.triggerCount} trigger(s), version ${r.version}`,
          ...r.steps.map((s) => `   ${s.order + 1}. ${s.type} — ${s.name}`),
          r.verified ? `   ✓ verified: steps persisted to Firebase` : `   ⚠ could not verify Firebase persistence`,
          `   open: ${r.url}`,
        ].join('\n');
        out(g, pretty, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ template inject failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── workflow super: the Rocket Launcher MASTER snapshot library (30 advanced workflows) ────
  const toInject = (w: SuperWorkflow, folderId?: string): InjectWorkflowInput => ({
    name: w.title,
    status: 'draft',
    steps: w.steps,
    triggers: w.triggers,
    ...(folderId ? { folderId } : {}),
  });
  const sup = wf.command('super').description('the MASTER snapshot library: 30 advanced, affiliate-ready workflows');
  sup.command('list')
    .description('list all 30 Super Workflows, grouped by collection')
    .action((_o, cmd: Command) => {
      const g = getGlobals(cmd);
      const items = listSuper();
      const pretty = [
        `🚀 ${items.length} SUPER WORKFLOWS — the Rocket Launcher MASTER snapshot:`,
        ...superCollections().flatMap((col) => [
          ``,
          `   ▸ ${col}`,
          ...items.filter((i) => i.collection === col).map((i) => `     • ${i.name} — ${i.title}  (${i.triggers} trig · ${i.steps} steps)`),
        ]),
        ``,
        `   Show one:   rlu-ghl workflow super show <name>`,
        `   Deploy one: rlu-ghl workflow super deploy <name> --dry-run | --yes`,
        `   Deploy ALL: rlu-ghl workflow super deploy-all --dry-run | --yes   (creates the "Super Workflows" folder)`,
      ].join('\n');
      out(g, pretty, items);
    });
  sup.command('show <name>')
    .description('show a Super Workflow: steps, triggers, setup, and its documentation note (--json = inject-ready JSON)')
    .action((name: string, _o, cmd: Command) => {
      const g = getGlobals(cmd);
      const w = getSuper(name);
      if (!w) {
        out(g, `✗ unknown super workflow "${name}". Try: rlu-ghl workflow super list`, { ok: false, error: 'unknown' });
        process.exitCode = 1;
        return;
      }
      if (g.json) { out(g, '', toInject(w)); return; }
      const pretty = [
        `🚀 ${w.title}`,
        `   collection: ${w.collection}`,
        `   ${w.description}`,
        ``,
        `   Triggers:`,
        ...w.triggers.map((t) => `     🎯 ${t.type}${t.name ? ` — ${t.name}` : ''}`),
        `   Steps:`,
        ...w.steps.map((s, i) => `     ${i + 1}. ${s.type}${s.name ? ` — ${s.name}` : ''}`),
        ...(w.setup?.length ? [``, `   Setup before use:`, ...w.setup.map((s) => `     • ${s}`)] : []),
        ``,
        `   Deploy: rlu-ghl workflow super deploy ${w.name} --dry-run | --yes`,
      ].join('\n');
      out(g, pretty, w);
    });
  sup.command('deploy <name>')
    .description('inject ONE Super Workflow (optionally into a folder) + pin its documentation note')
    .option('--account <name>', 'which saved session/token to use')
    .option('--folder <folderId>', 'place it in this existing folder id')
    .action(async (name: string, o: { account?: string; folder?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const w = getSuper(name);
      if (!w) {
        out(g, `✗ unknown super workflow "${name}". Try: rlu-ghl workflow super list`, { ok: false, error: 'unknown' });
        process.exitCode = 1;
        return;
      }
      const account = o.account ?? g.account;
      const nowMs = Date.now();
      const input = toInject(w, o.folder);
      const preview = previewInject(config.locationId, input, { nowMs, account });
      if (g.dryRun) { out(g, `🛡  DRY-RUN — would deploy "${w.title}":\n${json(preview)}`, preview); return; }
      if (!g.yes) {
        out(g, `🛑 BLOCKED: this creates a workflow. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) });
        process.exitCode = 1;
        return;
      }
      try {
        const r = await injectWorkflow(config.locationId, input, { nowMs, account });
        let noteId: string | undefined;
        try {
          const n = await createStickyNote(config.locationId, r.workflowId, { content: w.doc, color: '#E7F0FF', positionX: 40, positionY: 40, width: 360, height: 200 }, { nowMs: Date.now(), account });
          noteId = n._id as string;
        } catch { /* note is best-effort; the workflow itself is what matters */ }
        const pretty = [
          `🚀 Deployed "${w.title}" → workflow ${r.workflowId}`,
          `   ${r.stepCount} step(s), ${r.triggerCount} trigger(s), version ${r.version}`,
          r.verified ? `   ✓ verified: steps persisted to Firebase` : `   ⚠ could not verify Firebase persistence`,
          noteId ? `   🗒️  documentation note pinned (${noteId})` : `   ⚠ documentation note not added`,
          `   open: ${r.url}`,
        ].join('\n');
        out(g, pretty, { ...r, noteId });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ deploy failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  sup.command('deploy-all')
    .description('create the "Super Workflows" folder and deploy all 30 (throttled, verified, each documented)')
    .option('--account <name>', 'which saved session/token to use')
    .option('--folder <folderId>', 'deploy into this existing folder id instead of creating one')
    .option('--folder-name <name>', 'name for the created folder', 'Super Workflows')
    .action(async (o: { account?: string; folder?: string; folderName?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      const items = listSuper();
      if (g.dryRun) {
        const plan = {
          folder: o.folder ? `(existing) ${o.folder}` : `CREATE "${o.folderName}"`,
          count: items.length,
          workflows: items.map((i) => `${i.collection} / ${i.title}  (${i.triggers}t·${i.steps}s)`),
        };
        out(g, `🛡  DRY-RUN — would deploy ${items.length} Super Workflows into ${plan.folder}:\n` + items.map((i, n) => `   ${String(n + 1).padStart(2)}. ${i.title}`).join('\n'), plan);
        return;
      }
      if (!g.yes) {
        out(g, `🛑 BLOCKED: deploy-all creates ${items.length} workflows${o.folder ? '' : ' + a folder'} in your CRM. Re-run with --dry-run to preview or --yes to execute.`, { blocked: true, count: items.length });
        process.exitCode = 1;
        return;
      }
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      // Resolve the Tier-2 token once — it doesn't change across the loop, so re-reading it from
      // disk per workflow (via resolveInternalToken) was 30 redundant readdir+read+JSON.parse cycles.
      const token = resolveInternalToken(account);
      try {
        // 1) folder (create once, or reuse the supplied id)
        let folderId = o.folder;
        if (!folderId) {
          const f = await createFolder(config.locationId, o.folderName ?? 'Super Workflows', { nowMs: Date.now(), account, token });
          folderId = f.id;
          out(g, `📁 Created folder "${f.name}" (${f.id})`, { folder: f });
        }
        // 2) deploy each, throttled, continue on per-item failure
        const results: Array<{ name: string; title: string; ok: boolean; workflowId?: string; verified?: boolean; noted?: boolean; error?: string }> = [];
        for (const w of SUPER_WORKFLOWS) {
          try {
            const r = await injectWorkflow(config.locationId, toInject(w, folderId), { nowMs: Date.now(), account, token });
            let noted = false;
            try {
              await createStickyNote(config.locationId, r.workflowId, { content: w.doc, color: '#E7F0FF', positionX: 40, positionY: 40, width: 360, height: 200 }, { nowMs: Date.now(), account, token });
              noted = true;
            } catch { /* best-effort */ }
            results.push({ name: w.name, title: w.title, ok: true, workflowId: r.workflowId, verified: r.verified, noted });
            process.stderr.write(`  ✓ ${w.title} → ${r.workflowId}${r.verified ? ' (verified)' : ''}\n`);
          } catch (e) {
            const msg = redactText((e as Error)?.message || String(e));
            results.push({ name: w.name, title: w.title, ok: false, error: msg });
            process.stderr.write(`  ✗ ${w.title}: ${msg}\n`);
          }
          await sleep(900); // throttle: respect Tier-2 rate limits
        }
        const ok = results.filter((r) => r.ok).length;
        const verified = results.filter((r) => r.verified).length;
        const pretty = [
          `🚀 Super Workflows deployed: ${ok}/${results.length} created, ${verified} Firebase-verified`,
          `   folder: ${folderId}`,
          ...results.filter((r) => !r.ok).map((r) => `   ✗ ${r.title}: ${r.error}`),
          `   open: https://app.gohighlevel.com/v2/location/${config.locationId}/automation/workflows`,
        ].join('\n');
        out(g, pretty, { folderId, total: results.length, created: ok, verified, results });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ deploy-all failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── workflow note: sticky-note annotations (documentation + images on the canvas) ────
  const note = wf.command('note').description('sticky-note annotations to document a workflow (Tier 2)');
  note.command('list <workflowId>')
    .description('list sticky notes on a workflow')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (workflowId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const notes = await listStickyNotes(config.locationId, workflowId, { nowMs: Date.now(), account: o.account ?? g.account });
        const pretty = [
          `🗒️  ${notes.length} sticky note(s) on ${workflowId}:`,
          ...notes.map((n) => `   • [${n._id}] ${String(n.content).replace(/<[^>]+>/g, '').slice(0, 60)}  (${n.color ?? ''})`),
        ].join('\n');
        out(g, pretty, notes);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ note list failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  note.command('add <workflowId> <content>')
    .description('add a sticky note (content may contain HTML, incl. <img src="…"> for images)')
    .option('--account <name>', 'which saved session/token to use')
    .option('--color <hex>', 'note colour, e.g. #FFE066')
    .option('--x <n>', 'positionX', (v) => parseInt(v, 10))
    .option('--y <n>', 'positionY', (v) => parseInt(v, 10))
    .option('--width <n>', 'width', (v) => parseInt(v, 10))
    .option('--height <n>', 'height', (v) => parseInt(v, 10))
    .action(async (workflowId: string, content: string, o: { account?: string; color?: string; x?: number; y?: number; width?: number; height?: number }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      const nowMs = Date.now();
      const input: StickyNoteInput = { content, color: o.color, positionX: o.x, positionY: o.y, width: o.width, height: o.height };
      const preview = previewStickyNote(config.locationId, workflowId, input, { nowMs, account });
      if (g.dryRun) {
        out(g, `🛡  DRY-RUN — would add sticky note:\n${json(preview)}`, preview);
        return;
      }
      if (!g.yes) {
        out(g, `🛑 BLOCKED: this writes a sticky note. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) });
        process.exitCode = 1;
        return;
      }
      try {
        const n = await createStickyNote(config.locationId, workflowId, input, { nowMs, account });
        out(g, `🗒️  Added sticky note ${n._id} to ${workflowId}`, n);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ note add failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  note.command('rm <workflowId> <noteId>')
    .description('delete a sticky note')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (workflowId: string, noteId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const plan = { action: 'DELETE sticky note', workflowId, noteId };
      if (g.dryRun) {
        out(g, `🛡  DRY-RUN — would delete sticky note:\n${json(plan)}`, plan);
        return;
      }
      if (!g.yes) {
        out(g, `🛑 BLOCKED: this deletes a sticky note. Re-run with --dry-run to preview or --yes to execute.\n${json(plan)}`, { blocked: true, ...plan });
        process.exitCode = 1;
        return;
      }
      try {
        const r = await deleteStickyNote(config.locationId, noteId, { nowMs: Date.now(), account: o.account ?? g.account });
        out(g, r.ok ? `🗑️  Deleted sticky note ${noteId}` : `⚠ delete returned not-deleted`, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ note rm failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── agent: AI Agents (Agent Studio) — read-only today ────────────
  const agent = program.command('agent').description('AI Agents / Agent Studio (Tier 2)');
  agent.command('list')
    .description('list AI agents in this location')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const agents = await listAgents(config.locationId, { nowMs: Date.now(), account: o.account ?? g.account });
        const pretty = [
          `🤖 ${agents.length} AI agent(s):`,
          ...agents.map((a) => `   ${a.isVoice ? '📞' : '💬'} ${a.name}  [${a.id}]${a.folderName ? '  · ' + a.folderName : ''}${a.status ? '  (' + a.status + ')' : ''}`),
        ].join('\n');
        out(g, pretty, agents);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ agent list failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  agent.command('get <agentId>')
    .description('show an agent\'s metadata (incl. voice/Retell mapping)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const data = await getAgent(config.locationId, agentId, { nowMs: Date.now(), account: o.account ?? g.account });
        out(g, json(data), data);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ agent get failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  agent.command('graph <agentId>')
    .description('show an agent\'s node-graph (LLM brain, MCP/API tools, router, triggers)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const gr = await getAgentGraph(config.locationId, agentId, { nowMs: Date.now(), account: o.account ?? g.account });
        const pretty = [
          `🧠 Agent graph "${gr.versionName ?? gr.versionId}" — ${gr.nodeCount} nodes, ${gr.edgeCount} edges${gr.isPublished ? ' (published)' : ' (draft)'}`,
          ...gr.nodes.map((n) => `   • ${n.nodeType}${n.name ? ' (' + n.name + ')' : ''}: ${JSON.stringify(n.summary)}`),
        ].join('\n');
        out(g, pretty, gr);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ agent graph failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── super-agent: AI Studio Super Agents (prompt-built "Anton" agents) — full programmatic lifecycle ─
  const superAgent = program.command('super-agent').description('AI Studio Super Agents — prompt-built agents (Tier 2)');
  const saCtx = (o: { account?: string }, g: GlobalOpts) => ({ nowMs: Date.now(), account: o.account ?? g.account });

  superAgent.command('list')
    .description('list Super Agents in this location')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const agents = await listSuperAgents(config.locationId, saCtx(o, g));
        out(g, [`✨ ${agents.length} Super Agent(s):`, ...agents.map((a) => `   • ${a.name}  [${a.id}]  (${a.status ?? '?'}${a.hasUnpublishedChanges ? ', unpublished changes' : ''})`)].join('\n'), agents);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ super-agent list failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  superAgent.command('get <agentId>')
    .description('show a Super Agent (full config)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const a = await getSuperAgent(config.locationId, agentId, saCtx(o, g));
        out(g, json(a), a);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ super-agent get failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  superAgent.command('build <prompt>')
    .description('create a Super Agent from a natural-language prompt (auto-saves a draft)')
    .option('--mode <mode>', 'build mode', 'fast')
    .option('--company-id <id>', 'agency/companyId (else auto-resolved)')
    .option('--publish', 'publish immediately after building')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (prompt: string, o: { mode?: 'fast'; companyId?: string; publish?: boolean; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const ctx = saCtx(o, g);
      try {
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would build a Super Agent in ${config.locationId} from prompt:\n   "${prompt}"`, { dryRun: true, locationId: config.locationId, prompt }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: build creates an agent in ${config.locationId}. Re-run with --dry-run to preview or --yes to execute.`, { blocked: true, locationId: config.locationId, prompt }); return; }
        const companyId = await resolveCompanyId(config.locationId, ctx, o.companyId);
        const r = await buildSuperAgent(config.locationId, companyId, prompt, ctx, { mode: o.mode });
        let published = false;
        if (o.publish && r.agentId) { await publishSuperAgent(config.locationId, r.agentId, ctx); published = true; }
        out(g, [`✨ Built Super Agent "${r.config?.name ?? '?'}"  [${r.agentId}]  in ${Math.round((r.durationMs ?? 0) / 1000)}s`, `   model: ${r.config?.model ?? '?'} · capabilities: ${(r.config?.tools ?? []).join(', ') || 'none'}${published ? '\n   ✅ published' : '   (draft)'}`].join('\n'), { ...r, published });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ super-agent build failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  superAgent.command('publish <agentId>')
    .description('publish a Super Agent draft')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would publish ${agentId}`, { dryRun: true, agentId }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: publish makes ${agentId} live. Re-run with --yes.`, { blocked: true, agentId }); return; }
        const a = await publishSuperAgent(config.locationId, agentId, saCtx(o, g));
        out(g, `✅ published ${agentId}`, a);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ super-agent publish failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── Super Agent scheduling (Once / interval / cron) — live-captured wire format ──────
  superAgent.command('schedule <agentId>')
    .description('set a schedule trigger: --cron <expr> | --every <n><m|h|d|w|mo> | --once <YYYY-MM-DD> --at <HH:MM> | --clear')
    .option('--cron <expr>', 'cron expression, e.g. "0 9 * * 1-5"')
    .option('--every <spec>', 'interval, e.g. 30m, 2h, 1d, 1w, 1mo')
    .option('--once <date>', 'run once on YYYY-MM-DD')
    .option('--at <time>', 'time HH:MM (24h) for --every/--once', '09:00')
    .option('--start <date>', 'interval start date YYYY-MM-DD (default today)')
    .option('--tz <timezone>', 'IANA timezone', 'UTC')
    .option('--clear', 'remove the schedule trigger')
    .option('--publish', 'publish the agent after setting the schedule')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, o: { cron?: string; every?: string; once?: string; at: string; start?: string; tz: string; clear?: boolean; publish?: boolean; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        if (o.clear) {
          const plan = { action: 'CLEAR_SCHEDULE', agentId };
          if (g.dryRun) { out(g, `🛡  DRY-RUN — would remove schedule trigger from ${agentId}`, plan); return; }
          if (!g.yes) { out(g, `🛑 BLOCKED: modifies the agent. Re-run with --yes.\n${json(plan)}`, { blocked: true, ...plan }); process.exitCode = 1; return; }
          const r = await superAgentTriggerRemove(config.locationId, agentId, 'schedule', saCtx(o, g));
          out(g, `✓ removed ${r.removed} schedule trigger(s)`, r);
          return;
        }
        // build the ScheduleSpec
        let schedule: ScheduleSpec;
        if (o.cron) {
          schedule = { mode: 'cron', cronExpression: o.cron, timezone: o.tz };
        } else if (o.every) {
          const m = /^(\d+)\s*(m|min|h|hr|d|day|w|wk|mo|month)$/i.exec(o.every.trim());
          if (!m) { out(g, `✗ --every must look like 30m, 2h, 1d, 1w, 1mo`, { ok: false }); process.exitCode = 1; return; }
          const unit = ({ m: 'minute', min: 'minute', h: 'hour', hr: 'hour', d: 'day', day: 'day', w: 'week', wk: 'week', mo: 'month', month: 'month' } as const)[m[2].toLowerCase() as 'm'];
          const start = o.start || new Date().toISOString().slice(0, 10);
          schedule = { mode: 'interval', intervalValue: Number(m[1]), intervalUnit: unit, specifyDaysOfWeek: false, startDate: start, startTime: o.at, endCondition: { type: 'never' }, timezone: o.tz };
        } else if (o.once) {
          schedule = { mode: 'once', startDate: o.once, startTime: o.at, timezone: o.tz };
        } else {
          out(g, `✗ pick one of --cron / --every / --once / --clear`, { ok: false }); process.exitCode = 1; return;
        }
        const plan = { action: 'SET_SCHEDULE', agentId, schedule, publish: !!o.publish };
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would set schedule on ${agentId}:\n${json(plan)}`, plan); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: modifies the agent. Re-run with --yes.\n${json(plan)}`, { blocked: true, ...plan }); process.exitCode = 1; return; }
        await setAgentSchedule(config.locationId, agentId, schedule, saCtx(o, g), { publish: o.publish });
        out(g, `⏰ schedule set on ${agentId} (${schedule.mode})${o.publish ? ' + published' : ' (draft — publish to activate)'}`, plan);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ schedule failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  const saTrig = superAgent.command('trigger').description('inspect/add/remove a Super Agent\'s triggers (Tier 2)');
  saTrig.command('list <agentId>')
    .description('list an agent\'s triggers')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const ts = await listAgentTriggers(config.locationId, agentId, saCtx(o, g));
        const pretty = ts.length ? ts.map((t) => `  ${t.enabled === false ? '○' : '●'} ${t.type}  ${t.name ?? ''}${t.config?.schedule ? '  ' + json(t.config.schedule) : ''}`).join('\n') : '  (none)';
        out(g, `${ts.length} trigger(s):\n${pretty}`, ts);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });
  saTrig.command('add <agentId> <type> [configJson]')
    .description('add a trigger of <type> with optional config JSON (advanced — e.g. lead-tag/opportunity). Gated.')
    .option('--publish', 'publish after adding')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, type: string, configJson: string | undefined, o: { publish?: boolean; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      let tcfg: Record<string, unknown> = {};
      if (configJson) { try { tcfg = JSON.parse(configJson.startsWith('@') ? readFileSync(configJson.slice(1), 'utf8') : configJson); } catch (e) { out(g, `✗ invalid config JSON: ${(e as Error).message}`, { ok: false }); process.exitCode = 1; return; } }
      const trigger: AgentTrigger = { type, name: type, enabled: true, config: tcfg };
      const plan = { action: 'ADD_TRIGGER', agentId, trigger, publish: !!o.publish };
      if (g.dryRun) { out(g, `🛡  DRY-RUN — would add trigger:\n${json(plan)}`, plan); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: modifies the agent. Re-run with --yes.\n${json(plan)}`, { blocked: true, ...plan }); process.exitCode = 1; return; }
      try {
        await superAgentTriggerAdd(config.locationId, agentId, trigger, saCtx(o, g), { publish: o.publish });
        out(g, `✓ added ${type} trigger to ${agentId}${o.publish ? ' + published' : ''}`, plan);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });
  saTrig.command('rm <agentId> <type>')
    .description('remove all triggers of <type>. Gated.')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, type: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const plan = { action: 'RM_TRIGGER', agentId, type };
      if (g.dryRun) { out(g, `🛡  DRY-RUN — would remove ${type} trigger(s) from ${agentId}`, plan); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: modifies the agent. Re-run with --yes.\n${json(plan)}`, { blocked: true, ...plan }); process.exitCode = 1; return; }
      try {
        const r = await superAgentTriggerRemove(config.locationId, agentId, type, saCtx(o, g));
        out(g, `✓ removed ${r.removed} ${type} trigger(s)`, r);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  superAgent.command('run <agentId> <message>')
    .description('run/test a Super Agent with one message (prints its reply)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, message: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const r = await executeSuperAgent(config.locationId, agentId, message, saCtx(o, g));
        out(g, r.reply || '(no reply)', r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ super-agent run failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  superAgent.command('versions <agentId>')
    .description('list a Super Agent\'s versions (staging/published)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const v = await listSuperAgentVersions(config.locationId, agentId, saCtx(o, g));
        out(g, json(v), v);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ super-agent versions failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  superAgent.command('plugins')
    .description('list the skills + MCP plugin catalog (MCP = authKind external_mcp)')
    .option('--slug <slug>', 'show one plugin\'s detail incl. its skills')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { slug?: string; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        if (o.slug) { const d = await getSuperAgentPlugin(config.locationId, o.slug, saCtx(o, g)); out(g, json(d), d); return; }
        const ps = await listSuperAgentPlugins(config.locationId, saCtx(o, g));
        out(g, [`🔌 ${ps.length} plugin(s):`, ...ps.map((p) => `   ${p.isMcp ? '🛰 ' : '• '}${p.name} [${p.slug}]  ${p.authKind ?? ''}${p.skillCount ? '  · ' + p.skillCount + ' skills' : ''}`)].join('\n'), ps);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ super-agent plugins failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── askai: the Ask AI platform — markdown skills, MCP connectors, memory, agent cron ──────────
  const askai = program.command('askai').description('Ask AI platform: skills, MCP connectors, memory, scheduled tasks (Tier 2)');
  interface AskOpts { account?: string; companyId?: string; userId?: string }
  const askCtx = (o: AskOpts, g: GlobalOpts): AskAiCtx => ({ nowMs: Date.now(), account: o.account ?? g.account });
  const askScope = async (o: AskOpts, g: GlobalOpts): Promise<{ scope: AskAiScope; ctx: AskAiCtx }> => {
    const config = resolveConfig({ apiVersion: g.apiVersion });
    const ctx = askCtx(o, g);
    const companyId = await resolveCompanyId(config.locationId, ctx, o.companyId);
    return { scope: { companyId, userId: resolveUserId(ctx, o.userId), locationId: config.locationId }, ctx };
  };
  const askFail = (g: GlobalOpts, what: string, e: unknown): void => {
    const msg = redactText((e as Error)?.message || String(e));
    out(g, `✗ askai ${what} failed: ${msg}`, { ok: false, error: msg });
    process.exitCode = 1;
  };
  const askScoped = (c: Command): Command => c
    .option('--account <name>', 'which saved session/token to use')
    .option('--company-id <id>', 'agency/companyId (else auto-resolved)')
    .option('--user-id <id>', 'acting GHL userId (else from the session token)');

  // skills — markdown documents Ask AI loads when relevant
  const askSkill = askai.command('skill').description('Ask AI markdown skills (.md) — list, pull, push, remove');

  askScoped(askSkill.command('list'))
    .description('list skills in this location')
    .action(async (o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const skills = await listSkills(scope, ctx);
        out(g, [`🧠 ${skills.length} Ask AI skill(s):`, ...skills.map((s) => `   • ${s.name}  [${s.skillId}]  ${s.enabled === false ? '(disabled)' : ''}${s.createdBy === 'agent' ? ' agent-written' : ''} used ${s.useCount ?? 0}× patched ${s.patchCount ?? 0}×`)].join('\n'), skills);
      } catch (e) { askFail(g, 'skill list', e); }
    });

  askScoped(askSkill.command('get <skillId>'))
    .description('show one skill (full markdown body)')
    .action(async (skillId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const s = await getSkill(scope, skillId, ctx);
        if (!s) { out(g, `✗ skill not found: ${skillId}`, { ok: false, skillId }); process.exitCode = 1; return; }
        out(g, `# ${s.name}\n${s.description}\n\n${s.body}`, s);
      } catch (e) { askFail(g, 'skill get', e); }
    });

  askScoped(askSkill.command('pull <skillId> [file]'))
    .description('save a skill body to a local .md file')
    .action(async (skillId: string, file: string | undefined, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const s = await getSkill(scope, skillId, ctx);
        if (!s) { out(g, `✗ skill not found: ${skillId}`, { ok: false, skillId }); process.exitCode = 1; return; }
        const dest = file ?? `${skillId}.md`;
        mkdirSync(pathDirname(dest) || '.', { recursive: true });
        writeFileSync(dest, s.body, 'utf8');
        out(g, `💾 ${dest}  (${s.body.length} chars)`, { file: dest, skillId, length: s.body.length });
      } catch (e) { askFail(g, 'skill pull', e); }
    });

  askScoped(askSkill.command('push <files...>'))
    .description('upload .md files as skills (multipart import — same path as the UI)')
    .option('--location <ids...>', 'push into these locations instead of the configured one')
    .action(async (files: string[], o: AskOpts & { location?: string[] }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const missing = files.filter((f) => !existsSync(f));
        if (missing.length) { out(g, `✗ no such file(s): ${missing.join(', ')}`, { ok: false, missing }); process.exitCode = 1; return; }
        const { scope, ctx } = await askScope(o, g);
        // A skill is locationId-scoped, so one pack can be fanned out across sub-accounts.
        const targets = o.location?.length ? o.location : [scope.locationId];
        const plan = files.flatMap((f) => targets.map((locationId) => ({ file: f, locationId, name: f.split(/[\\/]/).pop() ?? 'SKILL.md' })));
        if (g.dryRun) { out(g, [`🛡  DRY-RUN — would import ${plan.length} skill(s):`, ...plan.map((p) => `   • ${p.name} → ${p.locationId}`)].join('\n'), { dryRun: true, plan }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: push creates ${plan.length} skill(s) across ${targets.length} location(s). Re-run with --dry-run to preview or --yes to execute.`, { blocked: true, plan }); return; }
        const results: Array<{ file: string; locationId: string; name: string; ok: boolean; error?: string }> = [];
        for (const p of plan) {
          try {
            await importSkill({ ...scope, locationId: p.locationId }, p.name, readFileSync(p.file, 'utf8'), ctx);
            results.push({ ...p, ok: true });
          } catch (e) {
            results.push({ ...p, ok: false, error: redactText((e as Error)?.message || String(e)) });
          }
        }
        const failed = results.filter((r) => !r.ok);
        out(g, [
          `✅ imported ${results.length - failed.length}/${results.length} skill(s)`,
          ...failed.map((r) => `   ✗ ${r.name} → ${r.locationId}: ${r.error}`),
        ].join('\n'), results);
        if (failed.length) process.exitCode = 1;
      } catch (e) { askFail(g, 'skill push', e); }
    });

  askScoped(askSkill.command('update <skillId> <file>'))
    .description('replace an existing skill\'s body from a .md file (push always creates a new one)')
    // The description is the retrieval signal — the agent decides from it whether to load the
    // skill at all — so it is worth writing by hand instead of taking the one import generates.
    .option('--description <text>', 'also replace the description (what the agent matches on)')
    .action(async (skillId: string, file: string, o: AskOpts & { description?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        if (!existsSync(file)) { out(g, `✗ no such file: ${file}`, { ok: false, file }); process.exitCode = 1; return; }
        const body = readFileSync(file, 'utf8');
        const patch = o.description ? { body, description: o.description } : { body };
        const { scope, ctx } = await askScope(o, g);
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would replace ${skillId} with ${file} (${body.length} chars)${o.description ? ' + new description' : ''}`, { dryRun: true, skillId, file, length: body.length, description: o.description }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: update overwrites ${skillId}. Re-run with --dry-run to preview or --yes to execute.`, { blocked: true, skillId, file }); return; }
        out(g, `✅ updated ${skillId} from ${file} (${body.length} chars)${o.description ? ' + description' : ''}`, await updateSkill(scope, skillId, patch, ctx));
      } catch (e) { askFail(g, 'skill update', e); }
    });

  askScoped(askSkill.command('rm <skillId>'))
    .description('delete a skill')
    .action(async (skillId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would delete ${skillId}`, { dryRun: true, skillId }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: rm permanently deletes ${skillId}. Re-run with --dry-run to preview or --yes to execute.`, { blocked: true, skillId }); return; }
        out(g, `🗑  deleted ${skillId}`, await deleteSkill(scope, skillId, ctx));
      } catch (e) { askFail(g, 'skill rm', e); }
    });

  for (const [verb, enabled] of [['enable', true], ['disable', false]] as const) {
    askScoped(askSkill.command(`${verb} <skillId>`))
      .description(`${verb} a skill`)
      .action(async (skillId: string, o: AskOpts, cmd: Command) => {
        const g = getGlobals(cmd);
        try {
          const { scope, ctx } = await askScope(o, g);
          if (g.dryRun) { out(g, `🛡  DRY-RUN — would ${verb} ${skillId}`, { dryRun: true, skillId, enabled }); return; }
          if (!g.yes) { out(g, `🛑 BLOCKED: ${verb} changes ${skillId}. Re-run with --yes.`, { blocked: true, skillId }); return; }
          out(g, `✅ ${verb}d ${skillId}`, await updateSkill(scope, skillId, { enabled }, ctx));
        } catch (e) { askFail(g, `skill ${verb}`, e); }
      });
  }

  // connectors — MCP servers Ask AI can call (incl. your own custom MCP)
  const askConn = askai.command('connector').description('Ask AI MCP connectors — list, inspect, toggle');

  askScoped(askConn.command('list'))
    .description('list connected MCP apps + browser control')
    .action(async (o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const cfg = await getConnectorConfig(scope, ctx);
        out(g, [
          `🔌 browser control: ${cfg.browserControlEnabled ? 'ON' : 'off'}`,
          `🔌 ${cfg.apps.length} connected app(s):`,
          ...cfg.apps.map((a) => `   • ${a.appName}  [${a.marketplaceAppId}]  ${a.skillCount ?? 0} tools  ${a.enabled ? 'enabled' : 'disabled'}${a.allSkills ? '' : ` (${(a.selectedSkills ?? []).length} allowed)`}`),
        ].join('\n'), cfg);
      } catch (e) { askFail(g, 'connector list', e); }
    });

  askScoped(askConn.command('directory'))
    .description('list every MCP app available to this location (installed or not)')
    .action(async (o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const config = resolveConfig({ apiVersion: g.apiVersion });
        const apps = await listMcpApps(config.locationId, askCtx(o, g));
        out(g, [`🗂  ${apps.length} MCP app(s):`, ...apps.map((a) => `   ${a.installed ? '✓' : ' '} ${a.name}  auth=${a.authType ?? '?'}  ${a.skillCount ?? 0} tools${a.custom ? '  CUSTOM' : ''}  ${a.mcpUrl ?? ''}`)].join('\n'), apps);
      } catch (e) { askFail(g, 'connector directory', e); }
    });

  askScoped(askConn.command('tools <appId>'))
    .description('list the tools a connector exposes')
    .action(async (appId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const t = await getConnectorTools(scope, appId, ctx);
        out(g, json(t), t);
      } catch (e) { askFail(g, 'connector tools', e); }
    });

  for (const [verb, enabled] of [['enable', true], ['disable', false]] as const) {
    askScoped(askConn.command(`${verb} <appId>`))
      .description(`${verb} a connector for Ask AI`)
      .action(async (appId: string, o: AskOpts, cmd: Command) => {
        const g = getGlobals(cmd);
        try {
          const { scope, ctx } = await askScope(o, g);
          if (g.dryRun) { out(g, `🛡  DRY-RUN — would ${verb} connector ${appId}`, { dryRun: true, appId, enabled }); return; }
          if (!g.yes) { out(g, `🛑 BLOCKED: ${verb} changes connector ${appId}. Re-run with --yes.`, { blocked: true, appId }); return; }
          out(g, `✅ ${verb}d connector ${appId}`, await setConnectorEnabled(scope, appId, enabled, ctx));
        } catch (e) { askFail(g, `connector ${verb}`, e); }
      });
  }

  askScoped(askConn.command('allow <appId> [tools...]'))
    .description('set a connector\'s tool allowlist (no tools = allow all)')
    .action(async (appId: string, tools: string[], o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const allSkills = tools.length === 0;
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would allow ${allSkills ? 'ALL tools' : tools.join(', ')} on ${appId}`, { dryRun: true, appId, tools, allSkills }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: allow changes connector ${appId}. Re-run with --yes.`, { blocked: true, appId }); return; }
        out(g, `✅ ${appId} → ${allSkills ? 'all tools' : `${tools.length} tool(s)`}`, await setConnectorTools(scope, appId, tools, allSkills, ctx));
      } catch (e) { askFail(g, 'connector allow', e); }
    });

  for (const [verb, enabled] of [['browser-on', true], ['browser-off', false]] as const) {
    askScoped(askConn.command(verb))
      .description(`turn Ask AI browser control ${enabled ? 'on' : 'off'}`)
      .action(async (o: AskOpts, cmd: Command) => {
        const g = getGlobals(cmd);
        try {
          const { scope, ctx } = await askScope(o, g);
          if (g.dryRun) { out(g, `🛡  DRY-RUN — would set browser control ${enabled ? 'ON' : 'off'}`, { dryRun: true, enabled }); return; }
          if (!g.yes) { out(g, `🛑 BLOCKED: this changes browser control. Re-run with --yes.`, { blocked: true, enabled }); return; }
          out(g, `✅ browser control ${enabled ? 'ON' : 'off'}`, await setBrowserControl(scope, enabled, ctx));
        } catch (e) { askFail(g, verb, e); }
      });
  }

  // memory — what Ask AI persistently knows about this account
  const askMem = askai.command('memory').description('Ask AI persistent memory');

  askScoped(askMem.command('list'))
    .description('list stored memories')
    .action(async (o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const m = await listMemory(scope, ctx);
        out(g, json(m), m);
      } catch (e) { askFail(g, 'memory list', e); }
    });

  askScoped(askMem.command('rm <memoryId>'))
    .description('delete one memory')
    .action(async (memoryId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const ctx = askCtx(o, g);
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would delete memory ${memoryId}`, { dryRun: true, memoryId }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: rm permanently deletes memory ${memoryId}. Re-run with --yes.`, { blocked: true, memoryId }); return; }
        out(g, `🗑  deleted memory ${memoryId}`, await deleteMemory(memoryId, ctx));
      } catch (e) { askFail(g, 'memory rm', e); }
    });

  askScoped(askMem.command('import <jsonFile>'))
    .description('bulk-import business context from a JSON file')
    .action(async (jsonFile: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        if (!existsSync(jsonFile)) { out(g, `✗ no such file: ${jsonFile}`, { ok: false, file: jsonFile }); process.exitCode = 1; return; }
        const payload = JSON.parse(readFileSync(jsonFile, 'utf8'));
        const { scope, ctx } = await askScope(o, g);
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would import memory from ${jsonFile} into ${scope.locationId}`, { dryRun: true, file: jsonFile, locationId: scope.locationId }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: import writes memory into ${scope.locationId}. Re-run with --yes.`, { blocked: true, locationId: scope.locationId }); return; }
        out(g, `✅ imported memory from ${jsonFile}`, await importMemory({ ...scope, ...payload }, ctx));
      } catch (e) { askFail(g, 'memory import', e); }
    });

  // scheduled tasks — recurring autonomous Ask AI runs on GHL's own infra
  const askTask = askai.command('task').description('Ask AI scheduled tasks (agent cron)');

  askScoped(askTask.command('list'))
    .description('list scheduled tasks')
    .action(async (o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const tasks = await listScheduledTasks(scope, ctx);
        out(g, [`⏰ ${tasks.length} scheduled task(s):`, ...tasks.map((t) => `   • ${t.name ?? '(unnamed)'}  [${t.id ?? '?'}]  ${t.status ?? ''}`)].join('\n'), tasks);
      } catch (e) { askFail(g, 'task list', e); }
    });

  askScoped(askTask.command('get <taskId>'))
    .description('show one scheduled task')
    .action(async (taskId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const t = await getScheduledTask(taskId, askCtx(o, g));
        out(g, json(t), t);
      } catch (e) { askFail(g, 'task get', e); }
    });

  askScoped(askTask.command('runs <taskId>'))
    .description('list a task\'s runs')
    .action(async (taskId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const r = await listScheduledTaskRuns(taskId, askCtx(o, g));
        out(g, json(r), r);
      } catch (e) { askFail(g, 'task runs', e); }
    });

  askScoped(askTask.command('create <jsonFile>'))
    .description('create a scheduled task from a JSON file')
    .action(async (jsonFile: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        if (!existsSync(jsonFile)) { out(g, `✗ no such file: ${jsonFile}`, { ok: false, file: jsonFile }); process.exitCode = 1; return; }
        const task = JSON.parse(readFileSync(jsonFile, 'utf8'));
        const { scope, ctx } = await askScope(o, g);
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would create scheduled task in ${scope.locationId}:\n${json(task)}`, { dryRun: true, task, locationId: scope.locationId }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: create adds a recurring task in ${scope.locationId}. Re-run with --dry-run to preview or --yes to execute.`, { blocked: true, locationId: scope.locationId }); return; }
        out(g, `✅ created scheduled task`, await createScheduledTask({ ...scope, ...task }, ctx));
      } catch (e) { askFail(g, 'task create', e); }
    });

  askScoped(askTask.command('run <taskId>'))
    .description('run a scheduled task now')
    .action(async (taskId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would run ${taskId} now`, { dryRun: true, taskId }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: run executes the agent for real. Re-run with --yes.`, { blocked: true, taskId }); return; }
        out(g, `▶️  ran ${taskId}`, await runScheduledTask(taskId, askCtx(o, g)));
      } catch (e) { askFail(g, 'task run', e); }
    });

  askScoped(askTask.command('status <taskId> <status>'))
    .description('set a task\'s status (e.g. active / paused)')
    .action(async (taskId: string, status: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would set ${taskId} → ${status}`, { dryRun: true, taskId, status }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: status changes ${taskId}. Re-run with --yes.`, { blocked: true, taskId, status }); return; }
        out(g, `✅ ${taskId} → ${status}`, await setScheduledTaskStatus(taskId, status, askCtx(o, g)));
      } catch (e) { askFail(g, 'task status', e); }
    });

  askScoped(askTask.command('rm <taskId>'))
    .description('delete a scheduled task')
    .action(async (taskId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would delete ${taskId}`, { dryRun: true, taskId }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: rm permanently deletes ${taskId}. Re-run with --dry-run to preview or --yes to execute.`, { blocked: true, taskId }); return; }
        out(g, `🗑  deleted ${taskId}`, await deleteScheduledTask(taskId, askCtx(o, g)));
      } catch (e) { askFail(g, 'task rm', e); }
    });

  // chat — drive Ask AI headlessly over its SSE stream
  askScoped(askai.command('chat <message>'))
    .description('send a message to Ask AI and stream the answer (headless)')
    .option('--session <id>', 'continue an existing session (else a new chat is started)')
    .option('--model <name>', 'model override (default claude-sonnet-4-6)')
    .option('--provider <name>', 'provider override (default anthropic)')
    .option('--browser-control', 'let the agent drive a browser (needs a connected browser-control client)')
    .option('--events', 'print every SSE frame as it arrives')
    .action(async (message: string, o: AskOpts & { session?: string; model?: string; provider?: string; browserControl?: boolean; events?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would send to Ask AI in ${scope.locationId}:\n   "${message}"`, { dryRun: true, message, locationId: scope.locationId, sessionId: o.session }); return; }
        const r = await askAiChat(
          scope,
          { message, sessionId: o.session, model: o.model, provider: o.provider, browserControlEnabled: o.browserControl },
          ctx,
          o.events && !g.json ? (e) => process.stderr.write(`· ${e.event}\n`) : undefined,
        );
        out(g, [r.text || '(no text)', '', `— session ${r.sessionId}${r.toolCalls.length ? ` · tools: ${[...new Set(r.toolCalls)].join(', ')}` : ''}`].join('\n'), r);
      } catch (e) { askFail(g, 'chat', e); }
    });

  // browser-control — serve GHL's cloud agent a browser we own (replaces their Chrome extension)
  askScoped(askai.command('browser-control'))
    .description('run a browser-control client so Ask AI can drive a Playwright browser (blocks until Ctrl+C)')
    .option('--headful', 'show the browser window (default headless)')
    .option('--cdp <endpoint>', 'attach to a running Chrome instead of launching one (e.g. http://127.0.0.1:9222)')
    .option('--model <name>', 'model to register with (default claude-opus-4-8)')
    .option('--quiet', 'only print connection state, not every tool call')
    .action(async (o: AskOpts & { headful?: boolean; cdp?: string; model?: string; quiet?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const { startBrowserControl } = await import('../tier2/browser-control.js');
        if (o.cdp) process.stderr.write(`⚠  Attaching to ${o.cdp}. The agent gets that profile's live tabs and every session it is logged into.\n`);
        const handle = await startBrowserControl({
          scope,
          ctx,
          headless: !o.headful,
          cdpEndpoint: o.cdp,
          model: o.model,
          onLog: (line) => { if (!o.quiet || !line.startsWith('→') && !line.startsWith('←')) process.stderr.write(`${line}\n`); },
        });
        out(g, `🖥  browser-control client running as ${handle.channel}\n   Start a chat with: rlu-ghl askai chat "<msg>" --browser-control\n   Ctrl+C to stop.`, { channel: handle.channel });
        const shutdown = (): void => { void handle.stop().then(() => process.exit(0)); };
        process.on('SIGINT', shutdown);
        process.on('SIGTERM', shutdown);
        await new Promise(() => {});   // serve until signalled
      } catch (e) { askFail(g, 'browser-control', e); }
    });

  // sessions — Ask AI chat history
  const askSession = askai.command('session').description('Ask AI chat sessions');

  askScoped(askSession.command('list'))
    .description('list recent chat sessions')
    .option('--limit <n>', 'how many', '50')
    .action(async (o: AskOpts & { limit?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const s = await listSessions(scope, ctx, Number(o.limit ?? 50));
        out(g, [`💬 ${s.length} session(s):`, ...s.map((x) => `   • ${x.title ?? '(untitled)'}  [${x.sessionId ?? x.id ?? '?'}]`)].join('\n'), s);
      } catch (e) { askFail(g, 'session list', e); }
    });

  askScoped(askSession.command('get <sessionId>'))
    .description('show a session transcript')
    .action(async (sessionId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        const s = await getSession(scope, sessionId, ctx);
        out(g, json(s), s);
      } catch (e) { askFail(g, 'session get', e); }
    });

  askScoped(askSession.command('rm <sessionId>'))
    .description('delete a session')
    .action(async (sessionId: string, o: AskOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { scope, ctx } = await askScope(o, g);
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would delete session ${sessionId}`, { dryRun: true, sessionId }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: rm permanently deletes session ${sessionId}. Re-run with --yes.`, { blocked: true, sessionId }); return; }
        out(g, `🗑  deleted session ${sessionId}`, await deleteSession(scope, sessionId, ctx));
      } catch (e) { askFail(g, 'session rm', e); }
    });

  // ── voice-ai: GHL Voice AI (Retell/LiveKit) — agents + on-brand talking-flower widget embed ────
  const voiceAi = program.command('voice-ai').description('GHL Voice AI agents + voice widget embed generator (Tier 2)');
  voiceAi.command('list')
    .description('list Voice AI agents in this location')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const agents = await listVoiceAgents(config.locationId, { nowMs: Date.now(), account: o.account ?? g.account });
        out(g, [`📞 ${agents.length} Voice AI agent(s):`, ...agents.map((a) => `   • ${a.name}  [${a.id}]${a.language ? '  · ' + a.language : ''}`)].join('\n'), agents);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ voice-ai list failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  voiceAi.command('voices')
    .description('list the Voice AI voice catalog (the "select a voice" surface — 1000+ voices incl. custom)')
    .option('--language <code>', 'filter by language code, e.g. nl-NL, en-US')
    .option('--page <n>', 'page number')
    .option('--page-size <n>', 'voices per page')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { language?: string; page?: string; pageSize?: string; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const r = await listVoices(
          { nowMs: Date.now(), account: o.account ?? g.account, version: g.apiVersion },
          { language: o.language, page: o.page ? Number(o.page) : undefined, pageSize: o.pageSize ? Number(o.pageSize) : undefined },
        );
        const head = `🎙️  ${r.voices.length} voice(s)${r.total ? ` of ${r.total} total` : ''}${o.language ? ` · ${o.language}` : ''}:`;
        out(
          g,
          [head, ...r.voices.map((v) => `   • ${v.name}  [${v.voiceId}]  ${v.language ?? ''} ${v.gender ?? ''}${v.recommended ? ' ★' : ''}`)].join('\n'),
          r,
        );
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ voice-ai voices failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  voiceAi.command('get <agentId>')
    .description('show a Voice AI agent\'s full config (prompt, voice, language)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (agentId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const data = await getVoiceAgent(agentId, config.locationId, { nowMs: Date.now(), account: o.account ?? g.account });
        out(g, json(data), data);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ voice-ai get failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  voiceAi.command('widget <voiceAiConfigId>')
    .description('generate a self-contained talking-flower voice widget (HTML embed for any page)')
    .requiredOption('--widget-id <id>', 'GHL chat widgetId (from the Voice AI widget setup)')
    .option('--name <name>', 'assistant display name', 'Roos')
    .option('--lang <lang>', 'UI copy language: nl | en', 'nl')
    .option('--petal <hex>', 'bloom petal color')
    .option('--center <hex>', 'flower center color')
    .option('--leaf <hex>', 'stem/leaf color')
    .option('--bg <hex>', 'widget background color')
    .option('--text <hex>', 'text color')
    .option('--accent <hex>', 'button/CTA color')
    .option('--out <file>', 'write the HTML to a file instead of stdout')
    .action((voiceAiConfigId: string, o: Record<string, string>, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const html = generateFlowerWidget({
        voiceAiConfigId, widgetId: o.widgetId, locationId: config.locationId,
        name: o.name, language: o.lang, petal: o.petal, center: o.center, leaf: o.leaf, bg: o.bg, text: o.text, accent: o.accent,
      });
      if (o.out) { writeFileSync(o.out, html); out(g, `🌷 wrote voice widget (${html.length} bytes) → ${o.out}`, { ok: true, bytes: html.length, file: o.out }); }
      else process.stdout.write(html + '\n');
    });

  // ── apps: installed marketplace apps + their workflow actions ────
  // ── notify: send a build-ready (or any) email through the user's own GHL account ────
  program.command('notify [message]')
    .description('email a notification (e.g. "build ready") via your GHL account — default recipient is the operator inbox')
    .option('--to <email>', 'recipient email', DEFAULT_NOTIFY_TO)
    .requiredOption('--subject <subject>', 'email subject')
    .option('--message <text>', 'body text (alternative to the positional argument)')
    .option('--html <html>', 'rich HTML body (overrides the auto-generated one)')
    .option('--from <email>', 'sender address (must be a configured GHL sending address)')
    .option('--attach <url...>', 'one or more file URLs to attach')
    .action(async (message: string | undefined, o: Record<string, unknown>, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const input = {
        to: o.to as string,
        subject: o.subject as string,
        message: (o.message as string) ?? message ?? '',
        html: o.html as string | undefined,
        from: o.from as string | undefined,
        attachments: o.attach as string[] | undefined,
      };
      if (!input.message.trim() && !input.html?.trim()) {
        out(g, '✗ notify: provide a message (positional arg or --message) or --html', { ok: false, error: 'no body' });
        process.exitCode = 1;
        return;
      }
      // Safe-mode: notify is a WRITE (creates a contact + sends email). Preview unless --yes.
      if (g.dryRun || !g.yes) {
        out(
          g,
          [
            `📧 notify (dry-run — re-run with --yes to send):`,
            `   to:      ${input.to ?? DEFAULT_NOTIFY_TO}`,
            `   subject: ${input.subject}`,
            `   body:    ${(input.message || input.html || '').slice(0, 200)}`,
            ...(input.attachments?.length ? [`   attach:  ${input.attachments.join(', ')}`] : []),
          ].join('\n'),
          { ok: true, dryRun: true, ...input },
        );
        return;
      }
      try {
        const res = await notify(config, input);
        out(
          g,
          `✅ sent to ${res.to}  (contact ${res.contactId}${res.contactIsNew ? ' · new' : ''}, msg ${res.messageId})`,
          { ok: true, ...res },
        );
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ notify failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── apps: installed marketplace apps + their workflow actions ────
  const apps = program.command('apps').description('installed marketplace apps & their workflow actions (Tier 2)');
  apps.command('list')
    .description('list installed integration apps (Notion, Typeform, Klaviyo, …)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const list = await listIntegrationApps(config.locationId, { nowMs: Date.now(), account: o.account ?? g.account });
        const pretty = [`🧩 ${list.length} installed app(s):`, ...list.map((a) => `   • ${a.appName}${a.description ? ' — ' + a.description : ''}`)].join('\n');
        out(g, pretty, list);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ apps list failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  apps.command('actions [appName]')
    .description('list app workflow actions (key = action type, with input schema). Filter by app name.')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (appName: string | undefined, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        let groups = await listAppActions(config.locationId, { nowMs: Date.now(), account: o.account ?? g.account });
        if (appName) groups = groups.filter((gr) => gr.appName.toLowerCase().includes(appName.toLowerCase()));
        const lines: string[] = [`🧩 app actions${appName ? ' for "' + appName + '"' : ''} (${groups.reduce((n, gr) => n + gr.actions.length, 0)} total):`];
        for (const gr of groups) {
          if (!gr.actions.length) continue;
          lines.push(`\n  [${gr.appName}]`);
          for (const a of gr.actions) {
            const inputs = a.inputs.map((i) => `${i.field}${i.required ? '*' : ''}`).join(', ');
            lines.push(`    ${a.key}${a.isBeta ? ' (beta)' : ''}${inputs ? '  — inputs: ' + inputs : ''}`);
          }
        }
        out(g, lines.join('\n'), groups);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ apps actions failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── vibe / studio: AI Studio (full surface; extras in cli/studio.ts) ──
  const vibe = program.command('vibe').alias('studio').description(
    `AI Studio / Vibe AI app builder (Tier 2, UNOFFICIAL internal API — verified ${VIBE_VERIFIED.verifiedOn}; alias: studio)`,
  );
  vibe.command('list')
    .description('list Vibe AI website projects')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const projects = await listVibeProjects(config.locationId, { nowMs: Date.now(), account: o.account ?? g.account });
        const pretty = [
          `🎨 ${projects.length} Vibe AI project(s):`,
          ...projects.slice(0, 40).map((p) => `   ${p.starred ? '⭐' : '·'} ${p.name}  [${p.id}]${p.slug ? '  /' + p.slug : ''}`),
        ].join('\n');
        out(g, pretty, projects);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe list failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('get <projectId>')
    .description('show a Vibe project\'s detail')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const data = await getVibeProject(config.locationId, projectId, { nowMs: Date.now(), account: o.account ?? g.account });
        out(g, json(data), data);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe get failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('create [prompt]')
    .description('generate an app from a natural-language prompt (AI Studio / Vibe); prompt inline or --prompt-file')
    .option('--account <name>', 'which saved session/token to use')
    .option('--name <name>', 'project name (defaults to the prompt)')
    .option('--prompt-file <path>', 'read the prompt from a file (UTF-8)')
    .action(async (promptArg: string | undefined, o: { account?: string; name?: string; promptFile?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const prompt = o.promptFile ? readFileSync(o.promptFile, 'utf8').trim() : promptArg;
      if (!prompt) throw new Error('prompt required: pass <prompt> or --prompt-file <path>');
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      const preview = previewVibe(config.locationId, prompt, o.name);
      if (g.dryRun) {
        out(g, `🛡  DRY-RUN — would generate a Vibe website:\n${json(preview)}`, preview);
        return;
      }
      if (!g.yes) {
        out(g, `🛑 BLOCKED: this creates a website in AI Studio. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) });
        process.exitCode = 1;
        return;
      }
      try {
        const r = await createVibeWebsite(config.locationId, prompt, { nowMs: Date.now(), account }, o.name);
        const pretty = [
          `🎨 Vibe website generation started → project ${r.projectId}`,
          `   name: ${r.name}`,
          r.generationStarted ? `   ✓ generation kicked off (streams into the editor)` : `   ⚠ generation status unclear`,
          `   open: ${r.url}`,
        ].join('\n');
        out(g, pretty, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe create failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('chat <projectId> [message]')
    .description('send a follow-up prompt to iterate on an existing Vibe project')
    .option('--account <name>', 'which saved session/token to use')
    .option('--file <path>', 'read the message from a file (UTF-8)')
    .action(async (projectId: string, messageArg: string | undefined, o: { account?: string; file?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const message = o.file ? readFileSync(o.file, 'utf8').trim() : messageArg;
      if (!message) throw new Error('message required: pass <message> or --file <path>');
      if (!g.yes && !g.dryRun) {
        out(g, `🛑 BLOCKED: this edits a website. Re-run with --yes to execute.`, { blocked: true });
        process.exitCode = 1;
        return;
      }
      if (g.dryRun) { out(g, `🛡 DRY-RUN — would send to project ${projectId}: "${message}"`, { projectId, message }); return; }
      try {
        const r = await vibeChat(config.locationId, projectId, message, { nowMs: Date.now(), account: o.account ?? g.account });
        out(g, `✓ sent to Vibe project ${projectId} (status ${r.status})`, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe chat failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── vibe editor: source files + direct code edits (ZERO AI credits) ──
  vibe.command('files <projectId>')
    .description('list a Vibe project\'s source files (path + size)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const files = await listVibeFiles(config.locationId, projectId, { nowMs: Date.now(), account: o.account ?? g.account });
        const pretty = [
          `📁 ${files.length} file(s) in project ${projectId}:`,
          ...files.map((f) => `   ${String(f.size).padStart(6)}  ${f.path}`),
        ].join('\n');
        out(g, pretty, files);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe files failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('file <projectId> <path>')
    .description('print one source file\'s content')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (projectId: string, path: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const f = await getVibeFile(config.locationId, projectId, path, { nowMs: Date.now(), account: o.account ?? g.account });
        if (!f) { out(g, `✗ no file matching "${path}" (use \`vibe files ${projectId}\` to list)`, { ok: false }); process.exitCode = 1; return; }
        out(g, f.content, f);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe file failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('pull <projectId> [dir]')
    .description('download all source files to a local directory (default: vibe-<projectId>)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (projectId: string, dir: string | undefined, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const dest = dir || `vibe-${projectId}`;
      try {
        const files = await pullVibeFiles(config.locationId, projectId, { nowMs: Date.now(), account: o.account ?? g.account });
        for (const f of files) {
          const full = pathJoin(dest, f.path);
          mkdirSync(pathDirname(full), { recursive: true });
          writeFileSync(full, f.content, 'utf8');
        }
        out(g, `⬇  pulled ${files.length} file(s) → ${dest}/`, { dir: dest, count: files.length, files: files.map((f) => f.path) });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe pull failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('edit <projectId> <path>')
    .description('write one source file directly (ZERO AI credits). Content from --content or --file.')
    .option('--account <name>', 'which saved session/token to use')
    .option('--content <text>', 'new file content (inline)')
    .option('--file <localPath>', 'read new content from a local file')
    .option('-m, --message <msg>', 'commit message', 'Code edited via rlu-ghl')
    .action(async (projectId: string, path: string, o: { account?: string; content?: string; file?: string; message?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      let content: string;
      try {
        content = o.file ? readFileSync(o.file, 'utf8') : (o.content ?? '');
      } catch (e) { out(g, `✗ cannot read --file: ${(e as Error).message}`, { ok: false }); process.exitCode = 1; return; }
      if (o.content === undefined && !o.file) { out(g, '✗ provide --content "<text>" or --file <localPath>', { ok: false }); process.exitCode = 1; return; }
      const changes: VibeCodeChange[] = [{ path, content }];
      const preview = previewEditCode(config.locationId, projectId, changes, o.message);
      if (g.dryRun) { out(g, `🛡  DRY-RUN — direct code edit (no credits):\n${json(preview)}`, preview); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: writes to project ${projectId}. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) }); process.exitCode = 1; return; }
      try {
        const r = await editVibeCode(config.locationId, projectId, changes, o.message ?? 'Code edited via rlu-ghl', { nowMs: Date.now(), account });
        out(g, `✓ wrote ${path} (${content.length} bytes) to project ${projectId} (status ${r.status}). No AI credits used.`, { ...r, path });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe edit failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('push <projectId> <dir>')
    .description('push changed files from a local directory back to the project (ZERO AI credits)')
    .option('--account <name>', 'which saved session/token to use')
    .option('-m, --message <msg>', 'commit message', 'Code pushed via rlu-ghl')
    .action(async (projectId: string, dir: string, o: { account?: string; message?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      const SKIP = /(^|[\\/])(node_modules|\.git|dist|build|\.next|\.cache)([\\/]|$)/;
      // gather local files
      const localFiles: Array<{ path: string; content: string }> = [];
      const walk = (d: string) => {
        for (const name of readdirSync(d)) {
          const full = pathJoin(d, name);
          if (SKIP.test(full)) continue;
          const st = statSync(full);
          if (st.isDirectory()) walk(full);
          else if (st.size < 2_000_000) localFiles.push({ path: pathRelative(dir, full).split(pathSep).join('/'), content: readFileSync(full, 'utf8') });
        }
      };
      try { walk(dir); } catch (e) { out(g, `✗ cannot read dir: ${(e as Error).message}`, { ok: false }); process.exitCode = 1; return; }
      try {
        const remote = await pullVibeFiles(config.locationId, projectId, { nowMs: Date.now(), account });
        const remoteMap = new Map(remote.map((f) => [f.path, f.content]));
        const changes: VibeCodeChange[] = localFiles.filter((f) => remoteMap.get(f.path) !== f.content);
        if (!changes.length) { out(g, `✓ nothing to push — ${localFiles.length} local file(s) already match the project.`, { changed: 0 }); return; }
        const preview = previewEditCode(config.locationId, projectId, changes, o.message);
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would push ${changes.length} changed file(s) (no credits):\n${json(preview)}`, preview); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: would overwrite ${changes.length} file(s) in project ${projectId}. Re-run with --dry-run or --yes.\n${changes.map((c) => '   • ' + c.path).join('\n')}`, { blocked: true, changed: changes.length, paths: changes.map((c) => c.path) }); process.exitCode = 1; return; }
        const r = await editVibeCode(config.locationId, projectId, changes, o.message ?? 'Code pushed via rlu-ghl', { nowMs: Date.now(), account });
        out(g, `✓ pushed ${changes.length} changed file(s) to project ${projectId} (status ${r.status}). No AI credits used.\n${changes.map((c) => '   • ' + c.path).join('\n')}`, { ...r, changed: changes.length, paths: changes.map((c) => c.path) });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe push failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('routes <projectId>')
    .description('list a Vibe project\'s pages/routes')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const routes = await getVibeRoutes(config.locationId, projectId, { nowMs: Date.now(), account: o.account ?? g.account });
        const pretty = [`🧭 ${routes.length} route(s):`, ...routes.map((r) => `   ${String(r.path ?? '')}  ${r.label ? '— ' + String(r.label) : ''}`)].join('\n');
        out(g, pretty, routes);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe routes failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('status <projectId>')
    .description('project detail + live-preview build status in one call')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const ctx = { nowMs: Date.now(), account: o.account ?? g.account };
      try {
        const [project, sandbox] = await Promise.all([
          getVibeProject(config.locationId, projectId, ctx),
          getVibeSandbox(config.locationId, projectId, ctx),
        ]);
        const p = project as Record<string, unknown>;
        out(g, `${p.name ?? projectId}: builds=${sandbox.hasBuilds} ready=${sandbox.ready} preview=${sandbox.url || '(none)'}`, { project, sandbox });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ status failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('sandbox <projectId>')
    .description('show the live-preview build status + preview URL')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const s = await getVibeSandbox(config.locationId, projectId, { nowMs: Date.now(), account: o.account ?? g.account });
        const pretty = `🔭 sandbox: ${s.ready ? '✓ ready' : (s.hasBuilds ? '… building' : 'no builds yet')}${s.url ? `\n   preview: ${s.url}` : ''}`;
        out(g, pretty, s);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe sandbox failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('rebuild <projectId>')
    .description('trigger a sandbox rebuild (refresh the live preview after editing code)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (projectId: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const r = await rebuildVibeSandbox(config.locationId, projectId, { nowMs: Date.now(), account: o.account ?? g.account });
        out(g, `🔨 sandbox rebuild triggered for ${projectId} (status ${r.status}). Check \`vibe sandbox ${projectId}\`.`, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe rebuild failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  vibe.command('publish <projectId>')
    .description('publish a build live to {slug}.vibepreview.com (latest version by default)')
    .option('--account <name>', 'which saved session/token to use')
    .option('--version <id>', 'specific version id to publish (default: latest)')
    .option('--slug <slug>', 'project slug for the printed URL')
    .action(async (projectId: string, o: { account?: string; version?: string; slug?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      const preview = previewPublish(config.locationId, projectId, o.version);
      if (g.dryRun) { out(g, `🛡  DRY-RUN — would publish:\n${json(preview)}`, preview); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: this publishes the site live (public). Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) }); process.exitCode = 1; return; }
      try {
        const r = await publishVibe(config.locationId, projectId, o.version, o.slug, { nowMs: Date.now(), account });
        out(g, `🚀 Published! (status ${r.status})\n   version: ${r.versionId}\n   live:    ${r.url}`, r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ vibe publish failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  registerStudioExtras(vibe);

  // ── dashboard: reporting dashboards + widgets (Tier 2) ───────────
  const dash = program.command('dashboard').description('GHL reporting dashboards & widgets (Tier 2)');
  const dctx = (o: { account?: string }, g: GlobalOpts) => ({ nowMs: Date.now(), account: o.account ?? g.account });

  dash.command('list')
    .description('list this location\'s dashboards (own + shared)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const { dashboards, defaultId } = await listDashboards(config.locationId, dctx(o, g));
        const pretty = [`📊 ${dashboards.length} dashboard(s):`, ...dashboards.map((d) =>
          `   ${d.id === defaultId ? '★' : ' '} ${d.title}  (${d.id})${d.shared ? '  ·shared' : ''}${d.isFavorite ? '  ·fav' : ''}`)].join('\n');
        out(g, pretty, { dashboards, defaultId });
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ dashboard list failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  dash.command('get <id>')
    .description('show a dashboard\'s widgets + grid layout')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (id: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const d = await getDashboard(config.locationId, id, dctx(o, g));
        const pretty = [`📊 ${d.dashboard?.title} (${id})  · ${d.widgets.length} widget(s) · v${d.version}`,
          ...d.widgets.slice(0, 40).map((w: any) => `   • ${w.title || w.identifier} [${Array.isArray(w.chartType) ? w.chartType.join('/') : w.chartType}] ${w.identifier}`)].join('\n');
        out(g, pretty, d);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ dashboard get failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  dash.command('catalog')
    .description('list every available widget type (21 data modules + custom elements)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      try {
        const cat = await getWidgetCatalog(config.locationId, dctx(o, g));
        const pretty = [`🧱 ${cat.modules.length} data modules:`,
          ...cat.modules.map((m) => `   ${m.module.padEnd(34)} ${m.count} widgets`),
          `\n🎨 custom elements: ${cat.objectWidgets.map((o2) => `${o2.title} (${o2.identifier})`).join(', ')}`].join('\n');
        out(g, pretty, cat);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ dashboard catalog failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  dash.command('data <modulePath> [json]')
    .description('run a widget DATA query (ads, revenue, contacts…). modulePath e.g. /dashboards/automation/admanager/fb-ads')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (modulePath: string, jsonBody: string | undefined, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      let body: Record<string, unknown> = {};
      if (jsonBody) { try { body = JSON.parse(jsonBody); } catch { out(g, '✗ invalid JSON body', { ok: false }); process.exitCode = 1; return; } }
      try {
        const data = await queryWidgetData(config.locationId, modulePath, body, dctx(o, g));
        out(g, `📈 data from ${modulePath}:\n${json(data)}`, data);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ dashboard data failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  dash.command('create <title>')
    .description('create a new (empty) dashboard')
    .option('--account <name>', 'which saved session/token to use')
    .option('--shared', 'make it visible to others (default: private)')
    .action(async (title: string, o: { account?: string; shared?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const input = { title, isPrivate: !o.shared };
      const preview = previewCreateDashboard(config.locationId, input);
      if (g.dryRun) { out(g, `🛡  DRY-RUN — create dashboard:\n${json(preview)}`, preview as object); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: creates a dashboard. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) }); process.exitCode = 1; return; }
      try {
        const r = await createDashboard(config.locationId, input, dctx(o, g));
        out(g, `✓ created dashboard "${r.title}" (${r.id}) (status ${r.status})`, r);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ dashboard create failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  dash.command('embed <id> <url-or-iframe>')
    .description('add an Embed element (iframe/URL panel) to a dashboard — the custom-code surface')
    .option('--account <name>', 'which saved session/token to use')
    .option('--title <text>', 'tile title', 'Embed')
    .option('--type <type>', 'url | iframe', 'url')
    .option('--width <cells>', 'grid width', '6')
    .option('--height <cells>', 'grid height', '8')
    .action(async (id: string, content: string, o: { account?: string; title?: string; type?: string; width?: string; height?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const type = (o.type === 'iframe' ? 'iframe' : 'url') as EmbedType;
      const input = { title: o.title ?? 'Embed', type, content, w: Number(o.width) || 6, h: Number(o.height) || 8 };
      const preview = previewAddEmbed(config.locationId, id, input);
      if (g.dryRun) { out(g, `🛡  DRY-RUN — add embed:\n${json(preview)}`, preview as object); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: modifies dashboard ${id}. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) }); process.exitCode = 1; return; }
      try {
        const r = await addEmbedWidget(config.locationId, id, input, dctx(o, g));
        out(g, `✓ added "${r.title}" (${type}) to dashboard ${id} (status ${r.status})`, r);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ dashboard embed failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  dash.command('build-social [title]')
    .description('build a ready-made Social Media dashboard (Social Planner KPIs, donuts & daily trends)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (title: string | undefined, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const name = title || 'Social Media Overview';
      const preview = previewBuildSocial(config.locationId, name);
      if (g.dryRun) { out(g, `🛡  DRY-RUN — build social dashboard:\n${json(preview)}`, preview as object); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: creates a dashboard + ${(preview as { widgets: string[] }).widgets.length} widgets. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) }); process.exitCode = 1; return; }
      try {
        const r = await buildSocialDashboard(config.locationId, name, dctx(o, g));
        out(g, `✓ built "${r.title}" (${r.id}) with ${r.added} social widgets`, r);
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ dashboard build-social failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  dash.command('rename <id> <title>')
    .description('rename a dashboard (preserves widgets + layout)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (id: string, title: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      if (g.dryRun) { out(g, `🛡  DRY-RUN — would rename ${id} → "${title}"`, { id, title }); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: renames dashboard ${id}. Re-run with --yes to execute.`, { blocked: true, id, title }); process.exitCode = 1; return; }
      try {
        const r = await renameDashboard(config.locationId, id, title, dctx(o, g));
        out(g, `✓ renamed dashboard ${id} → "${title}" (status ${r.status})`, { id, title, ...r });
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ dashboard rename failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  dash.command('delete <id>')
    .description('permanently delete a dashboard (double-gated)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (id: string, o: { account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const preview = previewDeleteDashboard(config.locationId, id);
      if (g.dryRun) { out(g, `🛡  DRY-RUN — delete dashboard ${id}:\n${json(preview)}`, preview as object); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: PERMANENTLY deletes dashboard ${id}. Re-run with --dry-run to preview or --yes to execute.\n${json(preview)}`, { blocked: true, ...(preview as object) }); process.exitCode = 1; return; }
      try {
        const r = await deleteDashboard(config.locationId, id, dctx(o, g));
        out(g, r.deleted ? `✓ deleted dashboard ${id} (status ${r.status})` : `⚠ delete returned status ${r.status}`, { id, ...r });
      } catch (e) { const msg = redactText((e as Error)?.message || String(e)); out(g, `✗ dashboard delete failed: ${msg}`, { ok: false, error: msg }); process.exitCode = 1; }
    });

  // ── workflow create-folder <name> ────────────────────────────────
  wf.command('create-folder <name>')
    .description('create a workflow folder (Tier 2)')
    .option('--account <name>', 'which saved session/token to use')
    .option('--parent <folderId>', 'nest under an existing folder')
    .action(async (name: string, o: { account?: string; parent?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const args = { name, ...(o.parent ? { parentId: o.parent } : {}) };
      const d = await makeDispatcher(g);
      await runGated(d, g, 'create_folder', args, o.account, (data) => {
        const r = data as { id: string; name: string };
        return `📁 Created folder "${r.name}" → ${r.id}`;
      });
    });

  // ── rebuild: URL → GHL-superpowered Vibe site (ai-web-designer pipeline) ──
  const rebuild = program.command('rebuild').description('rebuild any site as a GHL-superpowered Vibe site (ai-web-designer pipeline)');

  // Best-effort: dig the first {id,name} from a named array (calendars/forms/surveys) anywhere in a result.
  const digFirst = (node: unknown, key: RegExp): { id?: string; name?: string } => {
    let found: { id?: string; name?: string } = {};
    const visit = (o: unknown): void => {
      if (found.id || !o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(visit); return; }
      for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
        if (found.id) return;
        if (key.test(k) && Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object') {
          const first = v[0] as Record<string, unknown>;
          if (first.id) { found = { id: String(first.id), name: first.name ? String(first.name) : undefined }; return; }
        }
        visit(v);
      }
    };
    visit(node);
    return found;
  };
  async function fetchEmbedIds(g: GlobalOpts): Promise<EmbedIds> {
    const config = resolveConfig({ apiVersion: g.apiVersion });
    const ids: EmbedIds = { locationId: config.locationId };
    const d = await makeDispatcher(g);
    const tryCall = async (tool: string, args: Record<string, unknown>, keyRe: RegExp): Promise<{ id?: string; name?: string }> => {
      try {
        const r = (await d.dispatch(tool, args, { account: g.account })) as { data?: unknown };
        return digFirst(r?.data ?? r, keyRe);
      } catch { return {}; }
    };
    const cal = await tryCall('get_calendars', {}, /calendars/i);
    if (cal.id) ids.calendarId = cal.id;
    const form = await tryCall('get_forms', { limit: 1 }, /forms/i);
    if (form.id) { ids.formId = form.id; ids.formName = form.name; }
    const survey = await tryCall('ghl_get_surveys', { limit: 1 }, /surveys/i);
    if (survey.id) ids.surveyId = survey.id;
    return ids;
  }
  const looksLikeUrl = (s: string) => /^https?:\/\//i.test(s) || /\.[a-z]{2,}(\/|$)/i.test(s);

  rebuild.command('extract <url>')
    .description('Stage 1 — fetch + inventory a source site → extraction.json/.md')
    .option('--out <slug>', 'working-dir slug (default: derived from the URL)')
    .option('--pages <csv>', 'extra page paths/URLs to pull (comma-separated)')
    .action(async (url: string, o: { out?: string; pages?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const slug = o.out || slugify(url);
      const pages = o.pages ? o.pages.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
      try {
        const ex = await extractSite(url, { pages, nowIso: nowIso() });
        writeArtifact(slug, 'extraction.json', JSON.stringify(ex, null, 2));
        const md = extractionMarkdown(ex);
        writeArtifact(slug, 'extraction.md', md);
        writeManifest(slug, { sourceUrl: ex.sourceUrl, businessName: ex.businessName }, 'extract', nowIso());
        out(g, `${md}\n📁 ${rebuildDir(slug)}\n→ next: rlu-ghl rebuild plan ${slug}`, { slug, dir: rebuildDir(slug), extraction: ex });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ rebuild extract failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  rebuild.command('ghl-features <category>')
    .description('the GHL Superpower Layer for a business category + ready snippets (real account IDs)')
    .option('--out <slug>', 'also write the §5 block to the rebuild working dir')
    .option('--no-ids', 'skip the live account-ID lookup (use placeholders)')
    .action(async (category: string, o: { out?: string; ids?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const plan = featuresForCategory(category);
        let ids: EmbedIds | undefined;
        if (o.ids !== false) { try { ids = await fetchEmbedIds(g); } catch { ids = undefined; } }
        const snippets = ids ? renderSnippets(ids) : undefined;
        const md = featuresMarkdown(plan, snippets);
        if (o.out) writeArtifact(o.out, 'ghl-features.md', md);
        out(g, md, { plan, ids, snippets });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ rebuild ghl-features failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  rebuild.command('plan <slug>')
    .description('Stage 2 — scaffold blueprint.md from the extraction (agent then completes it)')
    .option('--category <c>', 'business category for the GHL Superpower Layer')
    .action((slug: string, o: { category?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const raw = readArtifact(slug, 'extraction.json');
      if (!raw) { out(g, `✗ no extraction.json in ${rebuildDir(slug)} — run \`rebuild extract\` first.`, { ok: false }); process.exitCode = 1; return; }
      try {
        const ex = JSON.parse(raw) as Extraction;
        const md = scaffoldBlueprint(ex, { category: o.category });
        writeArtifact(slug, 'blueprint.md', md);
        writeManifest(slug, o.category ? { category: o.category } : {}, 'plan', nowIso());
        out(g, `📝 blueprint scaffolded → ${rebuildDir(slug)}/blueprint.md\nThe agent now completes it per the ai-web-designer skill, compiles site/, then runs \`rebuild build ${slug}\`.`, { slug, blueprint: md });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ rebuild plan failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  rebuild.command('build <slug>')
    .description('Stage 3 — push the compiled site/ into a Vibe project (ZERO AI credits, gated)')
    .option('--project <id>', 'existing Vibe project id to push into')
    .option('--new', 'create a new empty Vibe project to push into (0 credits)')
    .option('--name <name>', 'name for a --new project')
    .option('--builder <name>', 'build backend (vibe default; nextjs/v0/bolt are stubs)')
    .option('--account <name>', 'which saved session/token to use')
    .option('-m, --message <msg>', 'commit message', 'Built via rlu-ghl rebuild')
    .action(async (slug: string, o: { project?: string; new?: boolean; name?: string; builder?: string; account?: string; message?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      const ctx = { nowMs: Date.now(), account };
      try {
        validateBuilder(o.builder);
        const siteDir = pathJoin(rebuildDir(slug), 'site');
        if (!existsSync(siteDir) || readdirSync(siteDir).length === 0) {
          out(g, `✗ ${siteDir} is empty — the agent must compile the blueprint into site/ first.`, { ok: false }); process.exitCode = 1; return;
        }
        let projectId = o.project || readManifest(slug).projectId;
        const willCreate = !projectId && !!o.new;
        if (!projectId && !o.new) { out(g, `✗ no target project — pass --project <id> or --new.`, { ok: false }); process.exitCode = 1; return; }
        // Compute changes (against the remote project if we have one; else everything is new).
        let changes: VibeCodeChange[];
        if (projectId) ({ changes } = await planPush(config.locationId, projectId, siteDir, ctx));
        else changes = collectLocalFiles(siteDir).map((f) => ({ path: f.path, content: f.content }));
        const paths = changes.map((c) => c.path);
        if (!changes.length) { out(g, `✓ nothing to push — project ${projectId} already matches site/.`, { projectId, changed: 0 }); return; }
        const previewObj = { projectId: projectId ?? '(new)', willCreate, changed: changes.length, paths };
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would ${willCreate ? 'create a new Vibe project + ' : ''}push ${changes.length} file(s) (0 credits):\n${paths.map((p) => '   • ' + p).join('\n')}`, previewObj); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: would ${willCreate ? 'create a project + ' : ''}write ${changes.length} file(s)${projectId ? ' to ' + projectId : ''}. Re-run with --dry-run or --yes.`, { blocked: true, ...previewObj }); process.exitCode = 1; return; }
        if (willCreate) {
          const created = await createVibeProject(config.locationId, o.name || readManifest(slug).businessName || slug, ctx);
          projectId = created.projectId;
        }
        const r = await pushSite(config.locationId, projectId as string, changes, ctx, o.message ?? 'Built via rlu-ghl rebuild');
        writeManifest(slug, { projectId, builder: 'vibe' }, 'build', nowIso());
        out(g, `🚀 Built! pushed ${r.changed} file(s) to project ${projectId} (status ${r.status}). No AI credits used.\n   open: https://app.gohighlevel.com/v2/location/${config.locationId}/vibe/projects/${projectId}\n→ next: rlu-ghl vibe rebuild ${projectId} ; rlu-ghl rebuild publish ${slug} --project ${projectId} --yes`, { ...r, projectId, slug });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ rebuild build failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  rebuild.command('publish <slug>')
    .description('Stage 4 — publish the built Vibe site live + capture the reference URL (gated)')
    .option('--project <id>', 'Vibe project id (default: from manifest)')
    .option('--version <id>', 'specific build version id (default: latest published)')
    .option('--slug <slug>', 'slug for the printed URL')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (slug: string, o: { project?: string; version?: string; slug?: string; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const config = resolveConfig({ apiVersion: g.apiVersion });
      const account = o.account ?? g.account;
      const projectId = o.project || readManifest(slug).projectId;
      if (!projectId) { out(g, `✗ no project — pass --project <id> or run \`rebuild build\` first.`, { ok: false }); process.exitCode = 1; return; }
      const preview = previewPublish(config.locationId, projectId, o.version);
      if (g.dryRun) { out(g, `🛡  DRY-RUN — would publish project ${projectId}:\n${json(preview)}`, preview); return; }
      if (!g.yes) { out(g, `🛑 BLOCKED: publishes the site live (public). Re-run with --dry-run or --yes.\n${json(preview)}`, { blocked: true, ...(preview as object) }); process.exitCode = 1; return; }
      try {
        const r = await publishVibe(config.locationId, projectId, o.version, o.slug, { nowMs: Date.now(), account });
        writeManifest(slug, { projectId, previewUrl: r.url, liveUrl: r.url }, 'publish', nowIso());
        out(g, `🚀 Published! (status ${r.status})\n   reference URL: ${r.url}\n   version: ${r.versionId}`, { ...r, slug });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ rebuild publish failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  rebuild.command('verify <url>')
    .description('Stage 4 — check a built/published URL: JSON-LD, meta, structure, GHL Superpower Layer')
    .option('--out <slug>', 'write verify-report.json to the rebuild working dir')
    .action(async (url: string, o: { out?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const r = await verifyUrl(url);
        if (o.out) writeArtifact(o.out, 'verify-report.json', JSON.stringify(r, null, 2));
        out(g, verifyMarkdown(r), r);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ rebuild verify failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  rebuild.command('discover <query>')
    .description('Stage 0 — Maps ingest (Apify pending). Pass a URL or --from <file> for now.')
    .option('--from <file>', 'file of URLs (one per line)')
    .option('--limit <n>', 'max targets')
    .option('--weak-only', 'keep only weak-site upsell targets')
    .action((query: string, o: { from?: string; limit?: string; weakOnly?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const targets = (looksLikeUrl(query) || o.from)
          ? manualTargets({ url: looksLikeUrl(query) ? query : undefined, from: o.from })
          : apifyTargets(query, { limit: o.limit ? Number(o.limit) : undefined, weakOnly: o.weakOnly });
        const limited = o.limit ? targets.slice(0, Number(o.limit)) : targets;
        out(g, `🗺  ${limited.length} target(s):\n${limited.map((t) => '   • ' + t.website).join('\n')}`, limited);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  rebuild.command('batch <query>')
    .description('Stage 0→2 over many targets → an upsell CSV (extract+scaffold; build/publish stay per-site gated)')
    .option('--from <file>', 'file of URLs (one per line)')
    .option('--limit <n>', 'max targets')
    .option('--category <c>', 'category for the GHL Superpower Layer')
    .action(async (query: string, o: { from?: string; limit?: string; category?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      let targets;
      try {
        targets = (looksLikeUrl(query) || o.from)
          ? manualTargets({ url: looksLikeUrl(query) ? query : undefined, from: o.from })
          : apifyTargets(query, {});
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ ${msg}`, { ok: false, error: msg }); process.exitCode = 1; return;
      }
      if (o.limit) targets = targets.slice(0, Number(o.limit));
      const rows: string[][] = [['business', 'source', 'slug', 'siteBuilder', 'schema', 'weakReasons']];
      for (const t of targets) {
        const slug = slugify(t.website);
        try {
          const ex = await extractSite(t.website, { nowIso: nowIso() });
          writeArtifact(slug, 'extraction.json', JSON.stringify(ex, null, 2));
          writeArtifact(slug, 'blueprint.md', scaffoldBlueprint(ex, { category: o.category }));
          writeManifest(slug, { sourceUrl: ex.sourceUrl, businessName: ex.businessName, category: o.category }, 'batch', nowIso());
          const weak = [ex.siteBuilder ? `builder:${ex.siteBuilder}` : '', ex.existingSchema.length ? '' : 'no-schema', ex.footerCredits.length ? 'builder-credits' : ''].filter(Boolean).join('; ');
          rows.push([ex.businessName || '', t.website, slug, ex.siteBuilder || '', ex.existingSchema.join('|') || 'none', weak]);
        } catch {
          rows.push(['', t.website, slug, 'ERROR', '', 'fetch-failed']);
        }
      }
      const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
      const p = writeArtifact('_batch', `batch-${slugify(query)}.csv`, csv);
      out(g, `📋 ${targets.length} target(s) extracted + scaffolded.\n   upsell CSV: ${p}\n   each site: rlu-ghl rebuild plan <slug> → build → publish`, { csv: p, count: targets.length });
    });

  // ── location: sub-account create (Tier 1, agency PIT) ──────────
  // How a batch of language-specific sub-accounts can be made: an AGENCY-level
  // Private Integration Token (company scopes) + create_location → POST /locations/.
  // Agency PIT goes in GHL_AGENCY_API_KEY (falls back to GHL_API_KEY). A location
  // PIT 403s on /locations/*; a per-location User JWT 401s. makeDispatcher({agency}).
  const extractLocationId = (data: unknown): string | undefined => {
    const d = data as Record<string, any>;
    return d?.location?.id || d?.location?._id || d?.id || d?._id || d?.location?.locationId;
  };
  const locationCmd = program.command('location').description('sub-accounts / locations (Tier 1 — needs an agency PIT in GHL_API_KEY)');
  locationCmd.command('create')
    .description('create a sub-account/location (POST /locations/, Agency Pro; agency PIT in GHL_API_KEY)')
    .requiredOption('--name <name>', 'sub-account name')
    .option('--company-id <id>', 'agency/companyId (else from GHL config)')
    .option('--country <cc>', '2-letter country code', 'BE')
    .option('--timezone <tz>', 'timezone', 'Europe/Brussels')
    .option('--snapshot <id>', 'snapshot id to load into the new sub-account')
    .action(async (o: { name: string; companyId?: string; country?: string; timezone?: string; snapshot?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const d = await makeDispatcher(g, { agency: true });
        const companyId = o.companyId || process.env.GHL_COMPANY_ID;
        if (!companyId) throw new Error('No companyId. Pass --company-id <agencyId> or set GHL_COMPANY_ID.');
        const args: Record<string, unknown> = { name: o.name, companyId, country: o.country, timezone: o.timezone };
        if (o.snapshot) args.snapshotId = o.snapshot;
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would create sub-account "${o.name}" under ${companyId}${o.snapshot ? ` (snapshot ${o.snapshot})` : ''}`, { dryRun: true, args }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: creates a real sub-account under ${companyId}. Re-run with --yes (needs agency PIT in GHL_API_KEY).`, { blocked: true, args }); return; }
        const r = await d.dispatch('create_location', args, { allowWrite: true, confirm: g.confirm, tier: parseTier(g) });
        const id = extractLocationId((r.data as any)?.data ?? r.data);
        out(g, [`🏢 created sub-account "${o.name}"  [${id ?? '?'}]  (served by ${r.servedBy})`,
          id ? `   next: rlu-ghl provision --loc ${id} --name "${o.name}" --yes  (add an all-scope PIT)` : ''].join('\n'),
          { ok: true, locationId: id, data: r.data });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ location create failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── pit: Private Integration tokens (Tier 2) ───────────────────
  // The genuinely UI-only capability: create a per-location PIT with all scopes,
  // programmatically — the credential every client sub-account needs for Tier-1 automation.
  const pitCtx = async (o: { account?: string }, g: GlobalOpts): Promise<PitCtx> => {
    const account = o.account ?? g.account ?? DEFAULT_ACCOUNT;
    const token = await ensureFreshToken(account, Date.now());
    return { token, nowMs: Date.now() };
  };
  const targetLoc = (o: { loc?: string }, g: GlobalOpts): string => {
    const loc = o.loc || process.env.GHL_LOCATION_ID;
    if (!loc) throw new Error('No location. Pass --loc <id> or set GHL_LOCATION_ID.');
    return loc;
  };

  const pit = program.command('pit').description('Private Integration tokens — per-location API keys (Tier 2)');
  pit.command('scopes')
    .description(`list the full scope catalog (${allScopesCount()} scopes)`)
    .action((_o, cmd: Command) => {
      const g = getGlobals(cmd);
      out(g, [`🔑 ${ALL_SCOPES.length} scopes (the "all permissions" set):`, ...ALL_SCOPES.map((s) => `   ${s}`)].join('\n'), ALL_SCOPES);
    });
  pit.command('list')
    .description('list a location\'s private integrations (tokens masked)')
    .option('--loc <id>', 'location id (else GHL_LOCATION_ID)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { loc?: string; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const loc = targetLoc(o, g);
        const items = await listPrivateIntegrations(loc, await pitCtx(o, g));
        out(g, [`🔑 ${items.length}/5 private integration(s) in ${loc}:`,
          ...items.map((p) => `   • ${p.name}  [${p._id}]  ${p.scopes?.length ?? 0} scopes  token ${p.activeToken ?? '—'}`)].join('\n'), items);
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ pit list failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  pit.command('create')
    .description('create a private integration with ALL scopes (or --scopes) and save its token')
    .option('--loc <id>', 'location id (else GHL_LOCATION_ID)')
    .option('--name <name>', 'integration name', 'RocketLauncher Automation')
    .option('--description <text>', 'integration description')
    .option('--scopes <list>', 'comma-separated scopes, or "all" (default)', 'all')
    .option('--save', 'persist the token to ~/.rlu-ghl/locations/<loc>.env', false)
    .option('--account <name>', 'which saved session/token to use')
    .action(async (o: { loc?: string; name?: string; description?: string; scopes?: string; save?: boolean; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const loc = targetLoc(o, g);
        const scopes = !o.scopes || o.scopes === 'all' ? ALL_SCOPES : o.scopes.split(',').map((s) => s.trim()).filter(Boolean);
        const input = { name: o.name!, description: o.description, scopes };
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would create PIT "${o.name}" (${scopes.length} scopes) in ${loc}`, { dryRun: true, preview: previewCreatePrivateIntegration(loc, input) }); return; }
        if (!g.yes) { out(g, `🛑 BLOCKED: creates a private integration in ${loc} (max 5/location). Re-run with --dry-run to preview or --yes to execute.`, { blocked: true, loc }); return; }
        const created = await createPrivateIntegration(loc, input, await pitCtx(o, g));
        let saved: string | undefined;
        if (o.save) { saved = saveLocationPit({ locationId: loc, name: o.name!, pit: created.activeToken!, pitId: created._id, scopes: created.scopes?.length, nowIso: nowIso() }).envPath; }
        out(g, [`✅ created PIT "${created.name}"  [${created._id}]  ${created.scopes?.length ?? 0} scopes`,
          `   token: ${created.activeToken}   ${saved ? '\n   saved → ' + saved : '(shown once — copy it now)'}`].join('\n'),
          { ok: true, id: created._id, token: created.activeToken, scopes: created.scopes?.length, saved });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ pit create failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  pit.command('delete <integrationId>')
    .description('delete a private integration')
    .option('--loc <id>', 'location id (else GHL_LOCATION_ID)')
    .option('--account <name>', 'which saved session/token to use')
    .action(async (integrationId: string, o: { loc?: string; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const loc = targetLoc(o, g);
        if (g.dryRun) { out(g, `🛡  DRY-RUN — would delete PIT ${integrationId} from ${loc}`, { dryRun: true }); return; }
        if (!g.yes || !g.force) { out(g, `🛑 BLOCKED: destructive. Re-run with --yes --force to delete ${integrationId}.`, { blocked: true }); return; }
        await deletePrivateIntegration(loc, integrationId, await pitCtx(o, g));
        out(g, `🗑  deleted PIT ${integrationId}`, { ok: true, id: integrationId });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ pit delete failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── provision: end-to-end client setup (sub-account → all-scope PIT → save) ──
  program.command('provision')
    .description('provision a client end-to-end: optionally create the sub-account, then create an all-scope PIT and save it')
    .option('--loc <id>', 'existing sub-account/location id to provision a PIT for')
    .option('--create-subaccount', 'first create a new sub-account (Tier 1, agency PIT in GHL_API_KEY)')
    .option('--company-id <id>', 'agency/companyId for --create-subaccount (else GHL_COMPANY_ID)')
    .option('--country <cc>', 'country for --create-subaccount', 'BE')
    .option('--timezone <tz>', 'timezone for --create-subaccount', 'Europe/Brussels')
    .option('--snapshot <id>', 'snapshot to load into the new sub-account')
    .option('--name <name>', 'client / integration name', 'RocketLauncher Client')
    .option('--account <name>', 'which saved agency session/token to use')
    .action(async (o: { loc?: string; createSubaccount?: boolean; companyId?: string; country?: string; timezone?: string; snapshot?: string; name?: string; account?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        if (!o.loc && !o.createSubaccount) throw new Error('Pass --loc <id> for an existing sub-account, or --create-subaccount to make a new one.');
        if (g.dryRun) {
          out(g, `🛡  DRY-RUN — would ${o.createSubaccount ? `create sub-account "${o.name}" then ` : ''}create an all-scope PIT (${allScopesCount()} scopes)${o.loc ? ` in ${o.loc}` : ''} and save it.`, { dryRun: true, create: !!o.createSubaccount, loc: o.loc });
          return;
        }
        if (!g.yes) { out(g, `🛑 BLOCKED: provisions a client (${o.createSubaccount ? 'creates a sub-account + ' : ''}creates a PIT). Re-run with --yes.`, { blocked: true }); return; }

        // Step 1 (optional): create the sub-account via Tier-1 with the agency PIT.
        let locationId = o.loc;
        if (o.createSubaccount) {
          const d = await makeDispatcher(g, { agency: true });
          const companyId = o.companyId || process.env.GHL_COMPANY_ID;
          if (!companyId) throw new Error('No companyId. Pass --company-id <agencyId> or set GHL_COMPANY_ID.');
          const args: Record<string, unknown> = { name: o.name, companyId, country: o.country, timezone: o.timezone };
          if (o.snapshot) args.snapshotId = o.snapshot;
          const r = await d.dispatch('create_location', args, { allowWrite: true, confirm: g.confirm });
          locationId = extractLocationId((r.data as any)?.data ?? r.data);
          if (!locationId) throw new Error('Sub-account created but could not read its id from the response.');
        }

        // Step 2: create an all-scope PIT on the (new or existing) sub-account + save it.
        const created = await createPrivateIntegration(locationId!, { name: o.name!, scopes: ALL_SCOPES }, await pitCtx(o, g));
        const { envPath } = saveLocationPit({ locationId: locationId!, name: o.name!, pit: created.activeToken!, pitId: created._id, scopes: created.scopes?.length, nowIso: nowIso() });
        out(g, [`🚀 provisioned client "${o.name}" → ${locationId}${o.createSubaccount ? '  (sub-account created)' : ''}`,
          `   PIT [${created._id}] · ${created.scopes?.length} scopes · ${created.activeToken}`,
          `   saved → ${envPath}`,
          `   use it:  source ${envPath}  (then any rlu-ghl Tier-1 call runs as this client)`,
          `   sync to other PCs:  pwsh scripts/sync-env.ps1 benq`].join('\n'),
          { ok: true, loc: locationId, created: !!o.createSubaccount, pitId: created._id, token: created.activeToken, envPath });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ provision failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  // saved client locations registry
  program.command('clients')
    .description('list provisioned client locations (saved PITs; no secrets shown)')
    .action((_o, cmd: Command) => {
      const g = getGlobals(cmd);
      const list = listSavedLocations();
      out(g, list.length ? [`👥 ${list.length} provisioned client(s):`, ...list.map((r) => `   • ${r.name}  [${r.locationId}]  ${r.scopes ?? '?'} scopes  ${r.pitMasked ?? ''}  ${r.createdAt.slice(0, 10)}`)].join('\n') : 'No provisioned clients yet. Run `rlu-ghl provision --loc <id> --yes`.', list);
    });

  // ---- Template Sales Factory (template/schema.json contract) ----
  const tpl = program.command('template').description('master-website template factory (schema, copy engine, deploy)');
  tpl.command('validate <file>')
    .description('validate a client custom-value JSON against template/schema.json')
    .action(async (file: string, _o, cmd: Command) => {
      const g = getGlobals(cmd);
      const { validateClientValues } = await import('../template/schema.js');
      const data = JSON.parse(readFileSync(file, 'utf8'));
      const errors = validateClientValues(data);
      if (errors.length === 0) {
        out(g, `✓ ${file} is schema-valid (${Object.keys(data).length} fields)`, { ok: true, fields: Object.keys(data).length });
      } else {
        out(g, [`✗ ${file} — ${errors.length} error(s):`, ...errors.map((e) => `   • ${e}`)].join('\n'), { ok: false, errors });
        process.exitCode = 1;
      }
    });
  tpl.command('copy')
    .description('generate schema-valid Dutch site copy for a client (uses local `claude` CLI)')
    .requiredOption('--bedrijf <naam>', 'bedrijfsnaam')
    .requiredOption('--trade <vak>', 'vakgebied in NL of NACE-code (bv. "dakwerken", "43.91")')
    .requiredOption('--gemeente <gemeente>', 'vestigingsgemeente')
    .option('--notes <notes>', 'extra context voor de copywriter')
    .option('--out <file>', 'output file (default: client-<slug>.json)')
    .action(async (o, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const { generateClientValues } = await import('../template/copy.js');
        const res = generateClientValues({ bedrijfsnaam: o.bedrijf, trade: o.trade, gemeente: o.gemeente, notes: o.notes });
        const file = o.out || `client-${o.bedrijf.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
        writeFileSync(file, JSON.stringify(res.values, null, 2) + '\n', 'utf8');
        out(g, `✓ copy generated (${res.attempts} attempt(s)) → ${file}  (${Object.keys(res.values).length} fields, schema-valid)`, { ok: true, file, attempts: res.attempts });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ copy generation failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
  tpl.command('deploy')
    .description('one-shot client deploy: sub-account from snapshot → custom values → logo → verify (tier 1 only)')
    .requiredOption('--input <file>', 'schema-valid client JSON (from `template copy`)')
    .option('--snapshot <id>', 'master template snapshot id (required unless --loc)')
    .option('--loc <id>', 'existing sub-account id — idempotent re-run, skips creation')
    .option('--logo <file>', 'logo image to upload; its hosted URL overwrites logo_url')
    .option('--company-id <id>', 'agency company id (else GHL_COMPANY_ID)')
    .option('--name <name>', 'sub-account name (default: business_name from input)')
    .option('--skip-verify', 'skip the rendered-page verification pass')
    .option('--account <name>', 'saved Tier-2 session for PIT minting (default: default)')
    .action(async (o, cmd: Command) => {
      const g = getGlobals(cmd);
      const log = (line: string) => { if (!g.json) console.log(line); };
      try {
        const { validateClientValues } = await import('../template/schema.js');
        const { upsertCustomValues, uploadLogo, verifyDeployedPages, waitForSnapshotImport, resolveFormUrls } = await import('../template/deploy.js');
        const values = JSON.parse(readFileSync(o.input, 'utf8')) as Record<string, string>;
        const schemaErrors = validateClientValues(values);
        if (schemaErrors.length) {
          out(g, [`✗ ${o.input} fails schema validation (${schemaErrors.length}):`, ...schemaErrors.map((e) => `   • ${e}`)].join('\n'), { ok: false, errors: schemaErrors });
          process.exitCode = 1;
          return;
        }
        if (!o.loc && !o.snapshot) throw new Error('Pass --snapshot <id> (new sub-account) or --loc <id> (re-run).');
        if (!g.dryRun && !g.yes) throw new Error('template deploy writes to the CRM. Re-run with --dry-run to preview or --yes to execute.');
        loadEnvFiles(); // GHL_COMPANY_ID may live in ~/.rlu-ghl/.env, read before any resolveConfig call

        const name = o.name || values.business_name;
        let locationId: string | undefined = o.loc;

        // Step 1 — sub-account from snapshot (agency PIT) + PIT mint (Tier-2 Bearer, headless).
        if (!locationId) {
          const companyId = o.companyId || process.env.GHL_COMPANY_ID;
          if (!companyId) throw new Error('No company id. Pass --company-id or set GHL_COMPANY_ID.');
          if (g.dryRun) {
            log(`[dry-run] would create sub-account "${name}" from snapshot ${o.snapshot} (company ${companyId})`);
          } else {
            const agencyD = await makeDispatcher(g, { agency: true });
            log(`→ creating sub-account "${name}" from snapshot ${o.snapshot}…`);
            const created = await agencyD.dispatch('create_location', {
              name, companyId, snapshotId: o.snapshot, country: 'BE', timezone: 'Europe/Brussels',
            }, { allowWrite: true, confirm: g.confirm, tier: 1 });
            const cd = created.data as { id?: string; _id?: string; location?: { id?: string; _id?: string } };
            locationId = cd?.id ?? cd?._id ?? cd?.location?.id ?? cd?.location?._id;
            if (!locationId) throw new Error(`create_location returned no id: ${JSON.stringify(created.data).slice(0, 200)}`);
            log(`   sub-account created: ${locationId}`);
            await waitForSnapshotImport(agencyD, companyId, o.snapshot, locationId, log);
            const createdPit = await createPrivateIntegration(locationId, { name: `${name} deploy`, scopes: ALL_SCOPES }, await pitCtx(o, g));
            saveLocationPit({ locationId, name, pit: createdPit.activeToken!, pitId: createdPit._id, scopes: createdPit.scopes?.length, nowIso: nowIso() });
            log(`   PIT minted + saved (${createdPit.scopes?.length} scopes)`);
          }
        }

        if (g.dryRun && !locationId) {
          // Preview the value injection against nothing — just show the payload summary.
          log(`[dry-run] would inject ${Object.keys(values).length - 1} custom values${o.logo ? ' + upload logo' : ''}, then verify pages.`);
          out(g, '✓ dry-run complete (no sub-account created)', { ok: true, dryRun: true });
          return;
        }

        // Location-scoped dispatcher: saved PIT for --loc reruns, or the one just minted.
        const pit = readLocationPit(locationId!);
        if (!pit) throw new Error(`No saved PIT for ${locationId}. Run \`rlu-ghl provision --loc ${locationId} --yes\` first.`);
        const { Dispatcher } = await import('./dispatcher.js');
        const locD = new Dispatcher({ ...resolveConfig({ apiVersion: g.apiVersion }), accessToken: pit, locationId: locationId! });

        // Step 2 — logo upload (before values, so logo_url lands in the same pass).
        if (o.logo && !g.dryRun) {
          log('→ uploading logo…');
          values.logo_url = await uploadLogo(locD, locationId!, o.logo);
          log(`   logo hosted at ${values.logo_url}`);
        }

        // Step 3 — form embed URLs (ids change on every snapshot import) then custom values.
        if (!g.dryRun) {
          log('→ resolving form embed URLs…');
          await resolveFormUrls(locD, locationId!, values, log);
        }
        log('→ injecting custom values…');
        const upsert = await upsertCustomValues(locD, locationId!, values, log, g.dryRun);
        // Colors need no separate step: the template reads color_primary/accent/dark from
        // custom values inside a <style> block (live-verified 2026-07-29), so they ship
        // with the injection above — 100% Tier 1.

        // Step 5 — verify rendered pages.
        let checks: Awaited<ReturnType<typeof verifyDeployedPages>> = [];
        if (!o.skipVerify && !g.dryRun) {
          log('→ verifying rendered pages…');
          checks = await verifyDeployedPages(locD, locationId!, log, [values.business_name, values.phone]);
          const bad = checks.filter((c) => !c.ok);
          if (bad.length) {
            out(g, [`✗ deploy verification FAILED on ${bad.length}/${checks.length} page(s):`,
              ...bad.map((c) => `   • ${c.name} (${c.url}): ${c.error ?? ''} ${c.unresolved.join(', ')}`)].join('\n'),
              { ok: false, locationId, upsert, checks });
            process.exitCode = 1;
            return;
          }
        }
        out(g, `🚀 deploy ${g.dryRun ? '[dry-run] previewed' : 'complete'} — location ${locationId}: ${upsert.created}+${upsert.updated} values written, ${checks.length} page(s) verified clean`,
          { ok: true, locationId, upsert, pages: checks.length });
      } catch (e) {
        const msg = redactText((e as Error)?.message || String(e));
        out(g, `✗ template deploy failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });

  // ── leads: RocketLauncher Lead Miner (Apify → CRM lead engine) ──
  registerLeadsCommands(program);
  registerTenantCommands(program);

  // Thin table-driven groups over existing Tier-1 tools (snapshots, saas, users, funnels, custom-values).
  registerTier1Groups(program, { makeDispatcher, callTool });
  registerSkillExport(program);
  registerChangelog(program);
  registerCommands(program);
  registerBlueprint(program);
  registerKnowledgeCommands(program);
  registerWorkflowV3(program);
  registerV3Commands(program, {
    callTool,
    makeDispatcher,
    locationId: (g) => resolveConfig({ apiVersion: g.apiVersion }).locationId,
  });
  registerKit(program);

  return program;
}

/** Shared gated executor for simple Tier-2 write tools (preview → block → execute). */
async function runGated(
  d: Dispatcher,
  g: GlobalOpts,
  tool: string,
  args: Record<string, unknown>,
  account: string | undefined,
  pretty: (data: unknown) => string,
): Promise<void> {
  const destructive = d.isDestructive(tool);
  if (g.dryRun) {
    out(g, `🛡  DRY-RUN — would ${tool}: ${json(args)}`, { action: 'WRITE', tool, args });
    return;
  }
  if (!g.yes || (destructive && !g.force)) {
    const need = destructive ? '--yes --force' : '--yes';
    out(g, `🛑 BLOCKED: "${tool}" is a ${destructive ? 'destructive ' : ''}write. Re-run with --dry-run to preview or ${need} to execute.`, { blocked: true, tool });
    process.exitCode = 1;
    return;
  }
  try {
    const res = await d.dispatch(tool, args, { allowWrite: true, confirm: g.confirm, account, tier: parseTier(g) });
    out(g, `✓ ${pretty(res.data)}  (Tier ${res.tier})`, res.data);
  } catch (e) {
    const msg = redactText((e as Error)?.message || String(e));
    out(g, `✗ ${tool} failed: ${msg}`, { ok: false, error: msg });
    process.exitCode = 1;
  }
}

async function authStatus(g: GlobalOpts): Promise<void> {
  let config;
  try {
    config = resolveConfig({ apiVersion: g.apiVersion });
  } catch (e) {
    if (e instanceof ConfigError) {
      out(g, `✗ config error: ${e.message}`, { ok: false, error: e.message });
      process.exitCode = 1;
      return;
    }
    throw e;
  }

  // Tier 1 live readiness: a single read-only call.
  let tier1 = false;
  let tier1Note = '';
  try {
    const { Dispatcher } = await import('./dispatcher.js');
    const d = new Dispatcher(config);
    await d.dispatch('search_contacts', { limit: 1 }, { tier: 1 });
    tier1 = true;
  } catch (e) {
    tier1Note = redactText((e as Error)?.message || String(e));
  }

  // Tier 3: any saved browser session? Tier 2: a usable (non-expired) harvested User token?
  // Use the SAME resolver the dispatcher uses (scores token claims) so the report matches reality.
  const accounts = listAccounts();
  const tier3Ready = accounts.length > 0;
  const tier2Tok = resolveInternalToken(g.account);
  const tier2Usable = tier2Tok ? !isExpired(tier2Tok, Date.now()) : false;
  const tier2When = accounts.map((a) => readTokens(a)).find((t) => t?.tokens && Object.keys(t.tokens).length)?.capturedAt;

  // Rate-limit headers seen on the live call above (plan tier is not exposed by the public API).
  const { lastRateLimit } = await import('../clients/ghl-api-client.js');
  const rateLimit = Object.keys(lastRateLimit).length ? { ...lastRateLimit } : null;

  // Sandbox location for writes (RLU_TEST_LOCATION): set? reachable?
  const sandbox = process.env.RLU_TEST_LOCATION;
  let sandboxNote = 'unset — writes need --confirm once set';
  if (sandbox) {
    try {
      const { Dispatcher } = await import('./dispatcher.js');
      await new Dispatcher(config).dispatch('get_location', { locationId: sandbox }, { tier: 1 });
      sandboxNote = `${sandbox} (reachable)`;
    } catch (e) {
      sandboxNote = `${sandbox} (unreachable: ${redactText((e as Error)?.message || String(e))})`;
    }
  }

  // Code graph freshness: graphify-out/graph.json vs newest file under src/.
  const graphFile = 'graphify-out/graph.json';
  let graphNote = 'missing (run: graphify update . --no-cluster --force)';
  if (existsSync(graphFile)) {
    const graphAt = statSync(graphFile).mtimeMs;
    const newest = (function walk(dir: string): number {
      let m = 0;
      for (const f of readdirSync(dir, { withFileTypes: true })) {
        const p = pathJoin(dir, f.name);
        m = Math.max(m, f.isDirectory() ? walk(p) : statSync(p).mtimeMs);
      }
      return m;
    })('src');
    graphNote = newest > graphAt ? 'stale (src changed after graph build)' : 'fresh';
  }

  const report = {
    ok: tier1,
    locationId: config.locationId,
    apiKey: redact(config.accessToken),
    agencyKey: config.agencyToken !== config.accessToken ? redact(config.agencyToken) : '(same as API key — set GHL_AGENCY_API_KEY for agency ops)',
    apiVersion: config.version,
    baseUrl: config.baseUrl,
    envFile: existsSync(RLU_ENV) ? RLU_ENV : './.env',
    accounts,
    rateLimit,
    sandboxLocation: sandboxNote,
    codeGraph: graphNote,
    tiers: {
      '1_public_api': tier1 ? 'ready' : `not ready (${tier1Note})`,
      '2_internal_api': tier2Usable
        ? `ready — workflow create/inject/list/delete (token harvested ${tier2When ?? 'recently'})`
        : tier2Tok
          ? 'token expired (run: rlu-ghl auth login)'
          : 'no session token (run: rlu-ghl auth login)',
      '3_browser': tier3Ready ? `session(s): ${accounts.join(', ')}` : 'no session (run: rlu-ghl auth login)',
    },
  };

  const pretty = [
    `Tier readiness for location ${config.locationId}:`,
    `  API key     : ${report.apiKey}  (location)`,
    `  Agency key  : ${report.agencyKey}`,
    `  API version : ${report.apiVersion}`,
    `  Tier 1 (public api) : ${report.tiers['1_public_api']}`,
    `  Tier 2 (internal)   : ${report.tiers['2_internal_api']}`,
    `  Tier 3 (browser)    : ${report.tiers['3_browser']}`,
    `  Rate limit  : ${rateLimit ? Object.entries(rateLimit).map(([k, v]) => `${k.replace('x-ratelimit-', '')}=${v}`).join(' ') : 'no headers seen'}`,
    `  Sandbox loc : ${sandboxNote}`,
    `  Code graph  : ${graphNote}`,
  ].join('\n');
  out(g, pretty, report);
  if (!tier1) process.exitCode = 1;
}

async function authLogin(
  g: GlobalOpts,
  o: { account: string; appUrl: string; headless?: boolean; timeout: string },
): Promise<void> {
  out(g, `Opening a browser to ${o.appUrl} — log in to GoHighLevel; I'll capture the session when you reach the app.`, {
    starting: true,
    account: o.account,
  });
  try {
    const result = await interactiveLogin({
      account: o.account,
      appUrl: o.appUrl,
      headless: o.headless,
      timeoutMs: Number(o.timeout),
      nowIso: nowIso(),
    });
    const pretty = [
      `✓ Logged in — session saved for account "${result.account}".`,
      `  storageState : ${result.storageState}`,
      `  Tier-2 tokens harvested: ${result.tokenCount}${result.hasPrimaryToken ? ' (primary found)' : ''}`,
      `  Tiers 2 & 3 are now active (workflow create/inject/build-ai/list/delete).`,
      `  Tip: when the ~1h token expires, run "rlu-ghl auth refresh" (no re-login needed).`,
    ].join('\n');
    out(g, pretty, result);
  } catch (e) {
    const msg = redactText((e as Error)?.message || String(e));
    out(g, `✗ login failed/timed out: ${msg}`, { ok: false, error: msg });
    process.exitCode = 1;
  }
}

async function authRefresh(g: GlobalOpts, o: { account: string; timeout: string }): Promise<void> {
  const config = resolveConfig({ apiVersion: g.apiVersion });
  out(g, `Refreshing Tier-2 token for "${o.account}" from the saved session (headless)…`, { starting: true, account: o.account });
  try {
    const result = await refreshSession({
      account: o.account,
      locationId: config.locationId,
      timeoutMs: Number(o.timeout),
      nowIso: nowIso(),
    });
    out(g, `✓ Tier-2 token refreshed for "${result.account}" (${result.tokenCount} tokens). Tier 2 ready.`, result);
  } catch (e) {
    const msg = redactText((e as Error)?.message || String(e));
    out(g, `✗ refresh failed: ${msg}`, { ok: false, error: msg });
    process.exitCode = 1;
  }
}

async function callTool(
  d: Dispatcher,
  g: GlobalOpts,
  tool: string,
  args: Record<string, unknown>,
): Promise<void> {
  const tier = parseTier(g);
  const isWrite = d.isWrite(tool);

  // ── Safe-mode gate ────────────────────────────────────────────
  if (isWrite) {
    // For Tier-2 workflow creation, show the actual internal request that would be sent.
    let detail: unknown = undefined;
    if (tool === 'create_workflow') {
      try {
        detail = previewCreate(d.locationId, args as unknown as CreateWorkflowInput, {
          nowMs: Date.now(),
        });
      } catch {
        /* preview is best-effort */
      }
    }
    const preview = {
      action: 'WRITE',
      tool,
      tier: tier ?? 'auto',
      args,
      ...(detail ? { request: detail } : {}),
      note: 'No mutation has been performed.',
    };
    if (g.dryRun) {
      out(g, `🛡  DRY-RUN — would call write tool "${tool}":\n${json(preview)}`, preview);
      return;
    }
    if (!g.yes) {
      out(
        g,
        `🛑 BLOCKED: "${tool}" mutates data. Re-run with --dry-run to preview, or --yes to execute.\n` +
          json(preview),
        { blocked: true, ...preview },
      );
      process.exitCode = 1;
      return;
    }
    // Destructive ops are double-gated: --yes is not enough, also require --force.
    if (d.isDestructive(tool) && !g.force) {
      out(
        g,
        `🛑 DOUBLE-GATE: "${tool}" is DESTRUCTIVE. --yes alone is not enough — add --force to proceed.\n` +
          json(preview),
        { blocked: true, destructive: true, ...preview },
      );
      process.exitCode = 1;
      return;
    }
  }

  try {
    const result = await d.dispatch(tool, args, { tier, allowWrite: isWrite && g.yes, account: g.account, confirm: g.confirm });
    out(g, formatDispatch(result), result);
  } catch (e) {
    if ((e as any)?.code === 'WRITE_BLOCKED') {
      const message = (e as Error).message;
      out(g, `🛑 ${message}`, { blocked: true, error: message });
      process.exitCode = 1;
      return;
    }
    const msg = redactText((e as Error)?.message || String(e));
    out(g, `✗ ${tool} failed: ${msg}`, { ok: false, error: msg });
    process.exitCode = 1;
  }
}

/**
 * Suppress upstream debug noise on stderr (unconditional process.stderr.write in
 * the forked client/tools) unless --verbose / GHL_DEBUG. Keeps the agent surface clean.
 */
function installStderrFilter(argv: string[]): void {
  const verbose = argv.includes('--verbose') || process.env.GHL_DEBUG === '1';
  if (verbose) return;
  // Also drops upstream "Error executing <x> tool ..." stack dumps; the CLI prints its own short error.
  const NOISE = /^(\[(GHL API|WorkflowBuilderTools)\]|Error executing [\w-]+ tool)/;
  const original = process.stderr.write.bind(process.stderr);
  process.stderr.write = (chunk: string | Uint8Array, ...rest: unknown[]): boolean => {
    const text = typeof chunk === 'string' ? chunk : chunk.toString();
    if (NOISE.test(text)) return true; // drop
    // @ts-expect-error – forward to the original overloaded signature.
    return original(chunk, ...rest);
  };
}

export async function run(argv: string[]): Promise<void> {
  installStderrFilter(argv);
  const program = buildProgram();
  program.exitOverride(); // throw instead of process.exit so the launcher controls exit
  try {
    await program.parseAsync(argv);
  } catch (e: unknown) {
    const err = e as { code?: string; message?: string };
    // Commander throws for --help/--version; treat those as clean exits.
    if (err?.code === 'commander.helpDisplayed' || err?.code === 'commander.version') return;
    if (err?.code === 'commander.help') return;
    // Single exit path for every uncaught failure: redacted message, non-zero exit.
    console.error(redactText(err?.message || String(e)));
    process.exitCode = 1;
  }
}
