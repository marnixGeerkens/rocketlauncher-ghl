/**
 * `rlu-ghl leads` — the RocketLauncher Lead Miner surface.
 *
 * Lead Miner is the dashboard app installed in a GHL location as an `object-embed` widget. This
 * group drives the SAME REST API the iframe uses, so everything doable by hand is scriptable:
 * generate leads (Apify Google Maps + BuiltWith), search them, push them into the CRM with tags
 * and opportunities, email them, and activate them through workflows / Super Agents / Ask AI.
 *
 * Safe-mode: every command that spends money or writes to the CRM previews under --dry-run and
 * refuses to run without --yes (delete also needs --force), same as the rest of the CLI.
 */
import type { Command } from 'commander';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_API_VERSION, DEFAULT_BASE_URL, redactText } from './config.js';
import { json } from './format.js';
import { getGlobals, out, type GlobalOpts } from './globals.js';
import { addEmbedWidget, createDashboard } from '../tier2/dashboards.js';
import {
  EMBED_KEY_FIELD,
  TERMINAL_RUN_STATUSES,
  connectWithPit,
  createRun,
  createSchedule,
  deleteSchedule,
  exportRunCsv,
  getDestinations,
  getResults,
  getRun,
  getSettings,
  listRuns,
  listSchedules,
  provisionLocation,
  pushRun,
  resolveLeadsLocation,
  resolveLocationPit,
  resolveOrigin,
  resolveSession,
  runSchedule,
  syncRun,
  updateSchedule,
  type LeadMinerCtx,
} from '../leadminer/client.js';
import {
  addLeadsToWorkflow,
  collectTargets,
  emailLeads,
  render,
  runAskAiTask,
  runSuperAgentOnLeads,
  tagLeads,
  type GhlAccess,
  type LeadSelector,
} from '../leadminer/activate.js';
import { buildScheduleInput, buildSearchInput, validateSearchInput, type SearchFlags } from '../leadminer/search.js';

interface LeadsOpts {
  location?: string;
  appOrigin?: string;
  pit?: string;
}

const usd = (cents: number | null | undefined): string => (cents == null ? '—' : `$${(cents / 100).toFixed(2)}`);

const leadsSession = (o: LeadsOpts): Promise<LeadMinerCtx> =>
  resolveSession(resolveLeadsLocation(o.location), { origin: o.appOrigin, pit: o.pit });

/** Tier-1 access for the LEADS location — usually not the CLI's configured default location. */
function leadsAccess(locationId: string, o: LeadsOpts, g: GlobalOpts): GhlAccess {
  return {
    locationId,
    accessToken: resolveLocationPit(locationId, o.pit),
    baseUrl: process.env.GHL_BASE_URL || DEFAULT_BASE_URL,
    version: g.apiVersion || process.env.GHL_API_VERSION || DEFAULT_API_VERSION,
  };
}

function fail(g: GlobalOpts, what: string, e: unknown): void {
  const err = e as { message?: string; action?: string };
  const msg = redactText(err?.message || String(e));
  out(g, `✗ ${what}: ${msg}${err?.action ? `\n   → ${err.action}` : ''}`, {
    ok: false,
    error: msg,
    action: err?.action,
  });
  process.exitCode = 1;
}

/** Safe-mode gate. Returns true when the caller should stop (previewed or blocked). */
function gated(g: GlobalOpts, label: string, warning: string, preview: object, destructive = false): boolean {
  if (g.dryRun) {
    out(g, `🛡  DRY-RUN — ${label}:\n${json(preview)}`, preview);
    return true;
  }
  const confirmed = destructive ? g.yes && g.force : g.yes;
  if (!confirmed) {
    const how = destructive ? '--yes --force' : '--dry-run to preview or --yes to execute';
    out(g, `🛑 BLOCKED${destructive ? ' (destructive)' : ''}: ${warning} Re-run with ${how}.\n${json(preview)}`, {
      blocked: true,
      ...preview,
    });
    process.exitCode = 1;
    return true;
  }
  return false;
}

const csvList = (value: string | undefined): string[] =>
  (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** Common location/app options, applied to every `leads` subcommand. */
const withLeadsOpts = (c: Command): Command =>
  c
    .option('--location <id>', 'location to act on (else GHL_LEADMINER_LOCATION / GHL_LOCATION_ID)')
    .option('--app-origin <url>', 'Lead Miner app origin (else LEADMINER_ORIGIN)')
    .option('--pit <token>', 'location Private Integration Token (else the saved per-location PIT)');

/** The full search surface, shared by `leads search`, `leads pipeline` and `leads schedule create`. */
const withSearchOpts = (c: Command): Command =>
  withLeadsOpts(c)
    .option('--name <text>', 'run name (default: the search terms)')
    .option('--urls <list>', 'comma-separated Google Maps URLs to start from')
    .option('--categories <list>', 'comma-separated Maps category filter words')
    .option('--max <n>', 'max places per search term (omit only when --cap is set)')
    .option('--cap <usd>', 'hard spend cap for this run, in USD')
    .option('--where <text>', 'simple location, e.g. "Antwerp, Belgium"')
    .option('--country <code>', 'structured location: country code')
    .option('--city <name>', 'structured location: city')
    .option('--state <name>', 'structured location: state')
    .option('--county <name>', 'structured location: county')
    .option('--postal <code>', 'structured location: postal code (combine with --country only)')
    .option('--geojson <json>', 'custom area: GeoJSON Point/Polygon/MultiPolygon')
    .option('--language <code>', 'Maps language (default en)')
    .option('--matching <mode>', 'all | only_includes | only_exact')
    .option('--min-stars <n>', 'minimum rating: 2, 2.5, 3, 3.5, 4, 4.5')
    .option('--website <mode>', 'allPlaces | withWebsite | withoutWebsite')
    .option('--skip-closed', 'skip permanently closed places')
    .option('--details', 'scrape the place detail page (required by the four options below)')
    .option('--reservations', 'scrape the table-reservation provider (needs --details)')
    .option('--order-online', 'scrape order-online links (needs --details)')
    .option('--web-results', 'include web results (needs --details)')
    .option('--directories', 'scrape directories (needs --details)')
    .option('--questions <n>', 'max Q&A entries per place')
    .option('--social <list>', 'social profiles to scrape: fb,ig,yt,tt,x')
    .option('--enrich <n>', 'decision-maker records per place — collects PERSONAL data')
    .option('--departments <list>', 'enrichment departments: sales,marketing,c_suite,…')
    .option('--verify-emails', 'verify enriched emails (needs --enrich)')
    .option('--gdpr-consent', 'confirm a lawful basis for collecting personal data (needs --enrich)')
    .option('--builtwith', 'enrich each website with its technology stack')
    .option('--push-tags <list>', 'BuiltWith tag groups to push: cms,analytics,…')
    .option('--opportunity-rules <list>', 'opportunity flags: wix,squarespace,no_analytics,…')
    .option('--tags <list>', 'tags applied to every pushed contact (default "Google Maps lead")')
    .option('--source <text>', 'contact source label')
    .option('--assign <userId>', 'assign pushed contacts to a HighLevel user')
    .option('--pipeline <id>', 'opportunity pipeline id')
    .option('--stage <id>', 'opportunity pipeline stage id')
    .option('--create-opportunity', 'create an opportunity per contact (needs --pipeline and --stage)')
    .option('--dedupe <mode>', 'skip | update | create_anyway')
    .option('--push <mode>', 'review | auto — auto pushes to the CRM as soon as results land');

/** Poll the app's own sync endpoint (what the dashboard does) until the run settles. */
async function watchRun(
  ctx: LeadMinerCtx,
  runId: string,
  g: GlobalOpts,
  opts: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<string> {
  const deadline = Date.now() + (opts.timeoutMs ?? 20 * 60_000);
  const intervalMs = opts.intervalMs ?? 6_000;
  let status = 'QUEUED';
  while (Date.now() < deadline) {
    try {
      status = (await syncRun(ctx, runId)).status;
    } catch {
      status = (await getRun(ctx, runId)).status;
    }
    if (TERMINAL_RUN_STATUSES.includes(status)) return status;
    if (!g.json) process.stderr.write(`   … ${status}\n`);
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return status;
}

export function registerLeadsCommands(program: Command): void {
  const leads = program
    .command('leads')
    .description('Lead Miner: generate, search, push, tag, email & activate leads');

  // ── connect ──────────────────────────────────────────────────────
  withLeadsOpts(leads.command('connect'))
    .description('open (or repair) the Lead Miner session for a location')
    .option('--repair', 'authenticate with the PIT — ROTATES the dashboard embed key')
    .action(async (o: LeadsOpts & { repair?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const locationId = resolveLeadsLocation(o.location);
        if (o.repair) {
          const preview = {
            action: 'LEADMINER_CONNECT',
            endpoint: 'POST /api/session/connect',
            locationId,
            note: 'Re-provisions AND rotates {{ custom_values.lead_miner_embed_key }} in this location.',
          };
          if (gated(g, 'repair connect', `rotates the dashboard embed key for ${locationId}.`, preview)) return;
          const repaired = await connectWithPit(locationId, { origin: o.appOrigin, pit: o.pit });
          out(g, `✓ repaired — session for ${repaired.locationName ?? locationId} until ${repaired.expiresAt}`, {
            ...repaired,
            token: undefined,
          });
          return;
        }
        const ctx = await leadsSession(o);
        const settings = await getSettings(ctx);
        const creds = settings.credentials.map((c) => `${c.provider}:${c.verificationState}`).join('  ');
        out(
          g,
          `✓ connected ${ctx.locationId} (${ctx.via}) until ${ctx.expiresAt}\n   ${creds || 'no credentials stored'}`,
          { locationId: ctx.locationId, origin: ctx.origin, via: ctx.via, expiresAt: ctx.expiresAt, settings },
        );
      } catch (e) {
        fail(g, 'leads connect failed', e);
      }
    });

  // ── status ───────────────────────────────────────────────────────
  withLeadsOpts(leads.command('status'))
    .description('tenant health: credentials, spend cap, destination defaults, dashboard embed')
    .action(async (o: LeadsOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const ctx = await leadsSession(o);
        const [settings, runs] = await Promise.all([getSettings(ctx), listRuns(ctx)]);
        const monthStart = new Date();
        monthStart.setUTCDate(1);
        monthStart.setUTCHours(0, 0, 0, 0);
        const spent = runs
          .filter((r) => new Date(r.createdAt) >= monthStart)
          .reduce((sum, r) => sum + (r.actualCostCents ?? r.estimatedCostCents), 0);
        const pretty = [
          `🛠  Lead Miner — ${ctx.locationId}  (${ctx.origin})`,
          `   credentials : ${settings.credentials.map((c) => `${c.provider}=${c.verificationState}`).join(', ') || 'none'}`,
          `   spend       : ${usd(spent)} used of ${usd(settings.monthlySpendCapCents)} this month`,
          `   destination : tags [${settings.defaultTags.join(', ') || '—'}] · dedupe ${settings.dedupeMode} · pipeline ${settings.defaultPipelineId ?? '—'}`,
          `   dashboard   : ${settings.dashboardEmbed.active ? `active (key …${settings.dashboardEmbed.keyHint ?? '?'})` : 'INACTIVE — run `leads connect --repair`'}`,
          `   runs        : ${runs.length} (${runs.filter((r) => !TERMINAL_RUN_STATUSES.includes(r.status)).length} in flight)`,
        ].join('\n');
        out(g, pretty, { locationId: ctx.locationId, origin: ctx.origin, monthSpentCents: spent, settings });
      } catch (e) {
        fail(g, 'leads status failed', e);
      }
    });

  // ── destinations ─────────────────────────────────────────────────
  withLeadsOpts(leads.command('destinations'))
    .description("list the location's pipelines, stages and assignable users")
    .action(async (o: LeadsOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const d = await getDestinations(await leadsSession(o));
        const pretty = [
          `📋 ${d.pipelines.length} pipeline(s):`,
          ...d.pipelines.map(
            (p) => `   ${p.name} (${p.id})\n${p.stages.map((s) => `      · ${s.name} (${s.id})`).join('\n')}`,
          ),
          `\n👤 ${d.users.length} user(s): ${d.users.map((u) => `${u.name} (${u.id})`).join(', ') || '—'}`,
        ].join('\n');
        out(g, pretty, d);
      } catch (e) {
        fail(g, 'leads destinations failed', e);
      }
    });

  // ── search ───────────────────────────────────────────────────────
  withSearchOpts(leads.command('search <terms...>'))
    .description('dispatch a Google Maps lead search (SPENDS Apify credit — gated)')
    .option('--watch', 'poll until the run finishes')
    .action(async (terms: string[], o: LeadsOpts & SearchFlags & { watch?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const input = buildSearchInput(terms, o);
        const problems = validateSearchInput(input);
        if (problems.length) {
          out(g, `✗ invalid search:\n${problems.map((p) => `   • ${p}`).join('\n')}`, { ok: false, problems });
          process.exitCode = 1;
          return;
        }
        const ctx = await leadsSession(o);
        const preview = { action: 'LEADMINER_SEARCH', endpoint: 'POST /api/runs', locationId: ctx.locationId, search: input };
        if (gated(g, 'dispatch search', `starts a paid Apify run for ${ctx.locationId}.`, preview)) return;
        const run = await createRun(ctx, input);
        const status = o.watch ? await watchRun(ctx, run.id, g) : run.status;
        out(
          g,
          `✓ run ${run.id} — ${status} · est $${run.estimatedCost.total.toFixed(2)} · cap $${run.maxTotalChargeUsd.toFixed(2)}`,
          { ...run, status },
        );
      } catch (e) {
        fail(g, 'leads search failed', e);
      }
    });

  // ── runs ─────────────────────────────────────────────────────────
  withLeadsOpts(leads.command('runs'))
    .description('list recent runs with status, counts and cost')
    .option('--limit <n>', 'how many to show', '20')
    .action(async (o: LeadsOpts & { limit?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const all = await listRuns(await leadsSession(o));
        const rows = all.slice(0, Number(o.limit) || 20);
        const pretty = [
          `🏃 ${all.length} run(s):`,
          ...rows.map(
            (r) =>
              `   ${r.status.padEnd(15)} ${String(r.itemsCount).padStart(4)} leads · ${String(r.pushedCount).padStart(4)} pushed · est ${usd(r.estimatedCostCents)} act ${usd(r.actualCostCents)}  ${r.name}  (${r.id})`,
          ),
        ].join('\n');
        out(g, pretty, rows);
      } catch (e) {
        fail(g, 'leads runs failed', e);
      }
    });

  // ── run <id> ─────────────────────────────────────────────────────
  withLeadsOpts(leads.command('run <runId>'))
    .description('run detail; --watch polls the provider until it settles')
    .option('--watch', 'poll until the run finishes')
    .action(async (runId: string, o: LeadsOpts & { watch?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const ctx = await leadsSession(o);
        if (o.watch) await watchRun(ctx, runId, g);
        const r = await getRun(ctx, runId);
        const pretty = [
          `🏃 ${r.name} (${r.id})`,
          `   status : ${r.status}${r.errorMessage ? ` — ${r.errorMessage}` : ''}`,
          `   leads  : ${r.itemsCount} · ${r.websitesCount} with website · ${r.emailsCount} with email`,
          `   cost   : est ${usd(r.estimatedCostCents)} · actual ${usd(r.actualCostCents)}`,
        ].join('\n');
        out(g, pretty, r);
      } catch (e) {
        fail(g, 'leads run failed', e);
      }
    });

  // ── results ──────────────────────────────────────────────────────
  withLeadsOpts(leads.command('results <runId>'))
    .description("search a run's leads (server-side name match + local filters)")
    .option('-q, --query <text>', 'match business name')
    .option('--flag <text>', 'only leads whose opportunity flag contains this text')
    .option('--unpushed', 'only leads not yet in the CRM')
    .option('--has-email', 'only leads with an email address')
    .option('--without-website', 'only leads with no website')
    .option('--limit <n>', 'max rows', '50')
    .option('--offset <n>', 'skip rows', '0')
    .action(
      async (
        runId: string,
        o: LeadsOpts & { query?: string; flag?: string; unpushed?: boolean; hasEmail?: boolean; withoutWebsite?: boolean; limit?: string; offset?: string },
        cmd: Command,
      ) => {
        const g = getGlobals(cmd);
        try {
          const page = await getResults(await leadsSession(o), runId, {
            q: o.query,
            limit: Number(o.limit) || 50,
            offset: Number(o.offset) || 0,
          });
          const items = page.items.filter((i) => {
            if (o.unpushed && (i.pushStatus === 'pushed' || i.pushStatus === 'partial')) return false;
            if (o.hasEmail && !i.emails?.length) return false;
            if (o.withoutWebsite && i.website) return false;
            if (o.flag && !String(i.opportunityFlag ?? '').toLowerCase().includes(o.flag.toLowerCase())) return false;
            return true;
          });
          const pretty = [
            `🔎 ${items.length} of ${page.total} lead(s):`,
            ...items.map(
              (i) =>
                `   ${i.pushStatus.padEnd(8)} ${i.title}` +
                `${i.phone ? ` · ${i.phone}` : ''}` +
                `${i.emails?.[0] ? ` · ${i.emails[0]}` : ''}` +
                `${i.website ? ` · ${i.domain}` : ' · no website'}` +
                `${i.opportunityFlag ? ` · ${i.opportunityFlag}` : ''}` +
                `${i.contactId ? ` · contact ${i.contactId}` : ''}`,
            ),
          ].join('\n');
          out(g, pretty, { total: page.total, shown: items.length, items });
        } catch (e) {
          fail(g, 'leads results failed', e);
        }
      },
    );

  // ── export ───────────────────────────────────────────────────────
  withLeadsOpts(leads.command('export <runId> [file]'))
    .description("download a run's leads as CSV (stdout when no file is given)")
    .action(async (runId: string, file: string | undefined, o: LeadsOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const csvText = await exportRunCsv(await leadsSession(o), runId);
        if (!file) {
          process.stdout.write(csvText.endsWith('\n') ? csvText : `${csvText}\n`);
          return;
        }
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, csvText, 'utf8');
        const rows = csvText.split(/\r?\n/).filter(Boolean).length - 1;
        out(g, `✓ wrote ${rows} row(s) to ${file}`, { file, rows });
      } catch (e) {
        fail(g, 'leads export failed', e);
      }
    });

  // ── push ─────────────────────────────────────────────────────────
  withLeadsOpts(leads.command('push <runId>'))
    .description("push a run's leads into the CRM as contacts (+tags, +opportunities)")
    .option('--leads <ids>', 'comma-separated lead ids (default: everything not yet pushed)')
    .option('--wait', 'keep pushing until the batch is done')
    .action(async (runId: string, o: LeadsOpts & { leads?: string; wait?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const ctx = await leadsSession(o);
        const leadIds = o.leads ? csvList(o.leads) : undefined;
        const preview = {
          action: 'LEADMINER_PUSH',
          endpoint: `POST /api/runs/${runId}/push`,
          locationId: ctx.locationId,
          leadIds: leadIds ?? 'all pending',
        };
        if (gated(g, 'push', `writes contacts into ${ctx.locationId}.`, preview)) return;
        let result = await pushRun(ctx, runId, leadIds ? { leadIds } : {});
        while (o.wait && !result.done) {
          if (!g.json) process.stderr.write(`   … ${result.remaining} remaining\n`);
          await new Promise((r) => setTimeout(r, 4_000));
          result = await pushRun(ctx, runId, { jobId: result.jobId });
        }
        out(
          g,
          `✓ push ${result.done ? 'complete' : 'in progress'} — ${result.pushed} pushed, ${result.skipped} skipped, ${result.failed} failed, ${result.remaining} remaining`,
          result,
        );
      } catch (e) {
        fail(g, 'leads push failed', e);
      }
    });

  // ── tag ──────────────────────────────────────────────────────────
  withLeadsOpts(leads.command('tag <runId>'))
    .description('add tags to the CRM contacts created from a run')
    .requiredOption('--add <list>', 'comma-separated tags to add')
    .option('--only <selector>', 'pushed | all | with-email', 'pushed')
    .option('--limit <n>', 'max contacts to touch', '500')
    .option('-q, --query <text>', 'only leads whose name matches')
    .action(
      async (runId: string, o: LeadsOpts & { add: string; only?: string; limit?: string; query?: string }, cmd: Command) => {
        const g = getGlobals(cmd);
        try {
          const tags = csvList(o.add);
          if (!tags.length) throw new Error('--add needs at least one tag.');
          const ctx = await leadsSession(o);
          const { targets, skipped } = await collectTargets(ctx, runId, {
            only: (o.only as LeadSelector) ?? 'pushed',
            limit: Number(o.limit) || 500,
            query: o.query,
          });
          const preview = {
            action: 'LEADMINER_TAG',
            endpoint: 'POST /contacts/{id}/tags',
            locationId: ctx.locationId,
            tags,
            contacts: targets.length,
            skipped,
          };
          if (gated(g, `tag ${targets.length} contact(s) with [${tags.join(', ')}]`, `tags ${targets.length} contact(s) in ${ctx.locationId}.`, preview)) return;
          const result = await tagLeads(leadsAccess(ctx.locationId, o, g), targets, tags);
          out(g, `✓ tagged ${result.succeeded}/${result.attempted}${result.failed.length ? ` · ${result.failed.length} failed` : ''}`, result);
        } catch (e) {
          fail(g, 'leads tag failed', e);
        }
      },
    );

  // ── email ────────────────────────────────────────────────────────
  withLeadsOpts(leads.command('email <runId>'))
    .description('send one email per lead contact (Tier-1 conversations/messages)')
    .requiredOption('--subject <text>', 'subject — {{business}} is substituted')
    .requiredOption('--body <textOrFile>', 'plain-text body, or a path to a file')
    .option('--html <file>', 'optional HTML body file')
    .option('--from <email>', 'sender address (must be verified in HighLevel)')
    .option('--only <selector>', 'pushed | all | with-email', 'with-email')
    .option('--limit <n>', 'max emails to send', '25')
    .option('-q, --query <text>', 'only leads whose name matches')
    .action(
      async (
        runId: string,
        o: LeadsOpts & { subject: string; body: string; html?: string; from?: string; only?: string; limit?: string; query?: string },
        cmd: Command,
      ) => {
        const g = getGlobals(cmd);
        try {
          const ctx = await leadsSession(o);
          const body = existsSync(o.body) ? readFileSync(o.body, 'utf8') : o.body;
          const html = o.html && existsSync(o.html) ? readFileSync(o.html, 'utf8') : undefined;
          const { targets, skipped } = await collectTargets(ctx, runId, {
            only: (o.only as LeadSelector) ?? 'with-email',
            limit: Number(o.limit) || 25,
            query: o.query,
          });
          const sample = targets[0];
          const preview = {
            action: 'LEADMINER_EMAIL',
            endpoint: 'POST /conversations/messages {type:Email}',
            locationId: ctx.locationId,
            recipients: targets.length,
            skipped,
            sample: sample
              ? { to: sample.email, subject: render(o.subject, sample), body: render(body, sample).slice(0, 400) }
              : null,
          };
          if (gated(g, `email ${targets.length} contact(s)`, `sends ${targets.length} real email(s) from ${ctx.locationId}.`, preview)) return;
          const result = await emailLeads(leadsAccess(ctx.locationId, o, g), targets, {
            subject: o.subject,
            body,
            html,
            from: o.from,
          });
          out(
            g,
            `✓ sent ${result.succeeded}/${result.attempted}${result.skipped ? ` · ${result.skipped} without an email` : ''}${result.failed.length ? ` · ${result.failed.length} failed` : ''}`,
            result,
          );
        } catch (e) {
          fail(g, 'leads email failed', e);
        }
      },
    );

  // ── trigger ──────────────────────────────────────────────────────
  withLeadsOpts(leads.command('trigger <runId>'))
    .description('activate leads: enrol in a workflow, run a Super Agent, or fire an Ask AI task')
    .option('--workflow <id>', 'add every lead contact to this GHL workflow (Tier 1)')
    .option('--agent <id>', 'run this Super Agent once over the batch (Tier 2)')
    .option('--askai-task <id>', 'run this Ask AI scheduled task now (Tier 2)')
    .option('--note <text>', 'instruction passed to the Super Agent')
    .option('--only <selector>', 'pushed | all | with-email', 'pushed')
    .option('--limit <n>', 'max contacts', '500')
    .action(
      async (
        runId: string,
        o: LeadsOpts & { workflow?: string; agent?: string; askaiTask?: string; note?: string; only?: string; limit?: string },
        cmd: Command,
      ) => {
        const g = getGlobals(cmd);
        try {
          const chosen = [o.workflow && 'workflow', o.agent && 'agent', o.askaiTask && 'askai-task'].filter(Boolean);
          if (chosen.length !== 1) throw new Error('Pick exactly one of --workflow, --agent, --askai-task.');
          const ctx = await leadsSession(o);
          const { targets, skipped } = await collectTargets(ctx, runId, {
            only: (o.only as LeadSelector) ?? 'pushed',
            limit: Number(o.limit) || 500,
          });
          const preview = {
            action: 'LEADMINER_TRIGGER',
            via: chosen[0],
            target: o.workflow || o.agent || o.askaiTask,
            locationId: ctx.locationId,
            contacts: targets.length,
            skipped,
          };
          if (gated(g, 'trigger', `activates ${targets.length} contact(s) in ${ctx.locationId}.`, preview)) return;
          if (o.workflow) {
            const result = await addLeadsToWorkflow(leadsAccess(ctx.locationId, o, g), targets, o.workflow);
            out(g, `✓ enrolled ${result.succeeded}/${result.attempted} contact(s) in workflow ${o.workflow}`, result);
            return;
          }
          const actx = { nowMs: Date.now(), account: g.account };
          if (o.agent) {
            const result = await runSuperAgentOnLeads(ctx.locationId, o.agent, targets, actx, o.note);
            out(g, `✓ agent ${o.agent} ran over ${targets.length} lead(s)\n${result.reply.slice(0, 800)}`, result);
            return;
          }
          const result = await runAskAiTask(o.askaiTask!, actx);
          out(g, `✓ Ask AI task ${o.askaiTask} started`, result);
        } catch (e) {
          fail(g, 'leads trigger failed', e);
        }
      },
    );

  // ── provision ────────────────────────────────────────────────────
  withLeadsOpts(leads.command('provision'))
    .description('seed the location: lead custom fields, lead tags, the Lead Miner pipeline')
    .action(async (o: LeadsOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const ctx = await leadsSession(o);
        const preview = { action: 'LEADMINER_PROVISION', endpoint: 'POST /api/provision', locationId: ctx.locationId };
        if (gated(g, 'provision', `creates custom fields, tags and a pipeline in ${ctx.locationId}.`, preview)) return;
        const result = await provisionLocation(ctx);
        const pretty = [
          `✓ provisioned ${ctx.locationId} — ${result.fieldsReady} field(s) ready`,
          ...result.steps.map((s) => `   ${s.status.padEnd(20)} ${s.name}${s.detail ? ` — ${s.detail}` : ''}`),
        ].join('\n');
        out(g, pretty, result);
      } catch (e) {
        fail(g, 'leads provision failed', e);
      }
    });

  // ── schedule ─────────────────────────────────────────────────────
  const sched = leads.command('schedule').description('recurring searches (real Apify tasks + schedules)');

  withLeadsOpts(sched.command('list'))
    .description('list scheduled searches')
    .action(async (o: LeadsOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const rows = await listSchedules(await leadsSession(o));
        const pretty = [
          `⏰ ${rows.length} schedule(s):`,
          ...rows.map(
            (s) =>
              `   ${(s.enabled ? 'active' : 'paused').padEnd(7)} ${s.cronExpressions.join(' | ').padEnd(16)} ${s.timezone.padEnd(16)} next ${s.nextRunAt}  ${s.name}  (${s.id})` +
              `${s.lastError ? `\n      ⚠ ${s.lastError}` : ''}`,
          ),
        ].join('\n');
        out(g, pretty, rows);
      } catch (e) {
        fail(g, 'leads schedule list failed', e);
      }
    });

  withSearchOpts(sched.command('create <terms...>'))
    .description('create a recurring search')
    .option('--daily <times>', 'run daily at these HH:MM times')
    .option('--weekly <days>', 'run weekly on mon,wed,fri (with --at)')
    .option('--monthly <days>', 'run monthly on days 1,15 (with --at)')
    .option('--at <times>', 'HH:MM times for --daily/--weekly/--monthly')
    .option('--every <interval>', 'interval cadence, e.g. 30m or 6h')
    .option('--cron <expr>', 'advanced: five-field cron expression(s), newline separated')
    .option('--tz <zone>', 'IANA timezone (default Europe/Brussels)')
    .option('--exact', 'exact-match mode instead of broad discovery')
    .option('--paused', 'create it disabled')
    .action(async (terms: string[], o: LeadsOpts & SearchFlags & Record<string, string>, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const schedule = buildScheduleInput(terms, { ...o, enabled: !o.paused });
        const problems = validateSearchInput(schedule.input);
        if (problems.length) {
          out(g, `✗ invalid search:\n${problems.map((p) => `   • ${p}`).join('\n')}`, { ok: false, problems });
          process.exitCode = 1;
          return;
        }
        const ctx = await leadsSession(o);
        const preview = { action: 'LEADMINER_SCHEDULE_CREATE', endpoint: 'POST /api/schedules', locationId: ctx.locationId, schedule };
        if (gated(g, 'create schedule', 'creates a recurring PAID search plus its Apify task, schedules and webhook.', preview)) return;
        const created = await createSchedule(ctx, schedule);
        out(g, `✓ schedule ${created.id} — ${created.cronExpressions.join(' | ')} ${created.timezone} · next ${created.nextRunAt}`, created);
      } catch (e) {
        fail(g, 'leads schedule create failed', e);
      }
    });

  withLeadsOpts(sched.command('run <scheduleId>'))
    .description('dispatch a scheduled search right now')
    .action(async (scheduleId: string, o: LeadsOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const ctx = await leadsSession(o);
        const preview = { action: 'LEADMINER_SCHEDULE_RUN', endpoint: `POST /api/schedules/${scheduleId}/run`, locationId: ctx.locationId };
        if (gated(g, 'run schedule', 'starts a paid Apify run.', preview)) return;
        const run = await runSchedule(ctx, scheduleId);
        out(g, `✓ run ${run.id} — ${run.status}`, run);
      } catch (e) {
        fail(g, 'leads schedule run failed', e);
      }
    });

  for (const verb of ['pause', 'resume'] as const) {
    withLeadsOpts(sched.command(`${verb} <scheduleId>`))
      .description(`${verb} a scheduled search`)
      .action(async (scheduleId: string, o: LeadsOpts, cmd: Command) => {
        const g = getGlobals(cmd);
        try {
          const ctx = await leadsSession(o);
          const current = (await listSchedules(ctx)).find((s) => s.id === scheduleId);
          if (!current) throw new Error(`Schedule ${scheduleId} not found.`);
          const next = {
            name: current.name,
            enabled: verb === 'resume',
            searchMode: current.searchMode,
            timezone: current.timezone,
            recurrence: current.recurrence,
            input: current.input,
          };
          const preview = { action: `LEADMINER_SCHEDULE_${verb.toUpperCase()}`, endpoint: `PUT /api/schedules/${scheduleId}`, locationId: ctx.locationId, enabled: next.enabled };
          if (gated(g, verb, `${verb}s schedule "${current.name}".`, preview)) return;
          const updated = await updateSchedule(ctx, scheduleId, next);
          out(g, `✓ ${verb}d "${updated.name}" — ${updated.enabled ? `next ${updated.nextRunAt}` : 'paused'}`, updated);
        } catch (e) {
          fail(g, `leads schedule ${verb} failed`, e);
        }
      });
  }

  withLeadsOpts(sched.command('rm <scheduleId>'))
    .description('delete a scheduled search and its Apify task/schedule/webhook')
    .action(async (scheduleId: string, o: LeadsOpts, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const ctx = await leadsSession(o);
        const preview = { action: 'LEADMINER_SCHEDULE_DELETE', endpoint: `DELETE /api/schedules/${scheduleId}`, locationId: ctx.locationId };
        if (gated(g, 'delete schedule', `permanently deletes schedule ${scheduleId} and its Apify task, schedules and webhook.`, preview, true)) return;
        const result = await deleteSchedule(ctx, scheduleId);
        out(g, `✓ deleted schedule ${scheduleId}`, result);
      } catch (e) {
        fail(g, 'leads schedule rm failed', e);
      }
    });

  // ── pipeline ─────────────────────────────────────────────────────
  withSearchOpts(leads.command('pipeline <terms...>'))
    .description('one command: search → wait → push → tag → activate')
    .option('--then-tag <list>', 'extra tags applied after the push')
    .option('--then-workflow <id>', 'enrol the pushed contacts in this workflow')
    .option('--then-agent <id>', 'run this Super Agent over the pushed contacts')
    .option('--then-email-subject <text>', 'send this email to every pushed lead with an address')
    .option('--then-email-body <textOrFile>', 'body for --then-email-subject')
    .option('--email-limit <n>', 'cap the number of emails', '25')
    .action(async (terms: string[], o: LeadsOpts & SearchFlags & Record<string, string>, cmd: Command) => {
      const g = getGlobals(cmd);
      try {
        const input = buildSearchInput(terms, o);
        const problems = validateSearchInput(input);
        if (problems.length) {
          out(g, `✗ invalid search:\n${problems.map((p) => `   • ${p}`).join('\n')}`, { ok: false, problems });
          process.exitCode = 1;
          return;
        }
        const ctx = await leadsSession(o);
        const steps = ['search', 'watch', 'push',
          o.thenTag && `tag [${o.thenTag}]`,
          o.thenWorkflow && `workflow ${o.thenWorkflow}`,
          o.thenAgent && `agent ${o.thenAgent}`,
          o.thenEmailSubject && `email ≤${o.emailLimit ?? 25}`,
        ].filter(Boolean);
        const preview = { action: 'LEADMINER_PIPELINE', locationId: ctx.locationId, steps, search: input };
        if (gated(g, `pipeline (${steps.join(' → ')})`, `paid search plus CRM writes${o.thenEmailSubject ? ' and real emails' : ''} in ${ctx.locationId}.`, preview)) return;

        const run = await createRun(ctx, input);
        const status = await watchRun(ctx, run.id, g);
        const report: Record<string, unknown> = { runId: run.id, status, estimatedUsd: run.estimatedCost.total };
        if (!['READY', 'COMPLETED', 'PARTIAL'].includes(status)) {
          out(g, `✗ run ${run.id} ended ${status} — nothing pushed`, { ...report, ok: false });
          process.exitCode = 1;
          return;
        }
        let push = await pushRun(ctx, run.id, {});
        while (!push.done) {
          if (!g.json) process.stderr.write(`   … ${push.remaining} remaining\n`);
          await new Promise((r) => setTimeout(r, 4_000));
          push = await pushRun(ctx, run.id, { jobId: push.jobId });
        }
        report.push = push;
        const access = leadsAccess(ctx.locationId, o, g);
        const { targets } = await collectTargets(ctx, run.id, { only: 'pushed', limit: 1000 });
        if (o.thenTag) report.tagged = await tagLeads(access, targets, csvList(o.thenTag));
        if (o.thenWorkflow) report.workflow = await addLeadsToWorkflow(access, targets, o.thenWorkflow);
        if (o.thenAgent) {
          report.agent = await runSuperAgentOnLeads(ctx.locationId, o.thenAgent, targets, { nowMs: Date.now(), account: g.account });
        }
        if (o.thenEmailSubject) {
          const raw = o.thenEmailBody ?? '';
          const body = raw && existsSync(raw) ? readFileSync(raw, 'utf8') : raw;
          const recipients = targets.filter((t) => t.email).slice(0, Number(o.emailLimit) || 25);
          report.emailed = await emailLeads(access, recipients, { subject: o.thenEmailSubject, body });
        }
        const tagged = report.tagged as { succeeded: number } | undefined;
        const emailed = report.emailed as { succeeded: number } | undefined;
        out(
          g,
          `✓ pipeline done — run ${run.id} (${status}) · ${push.pushed} pushed, ${push.failed} failed` +
            `${tagged ? ` · tagged ${tagged.succeeded}` : ''}${emailed ? ` · emailed ${emailed.succeeded}` : ''}`,
          report,
        );
      } catch (e) {
        fail(g, 'leads pipeline failed', e);
      }
    });

  // ── install ──────────────────────────────────────────────────────
  leads
    .command('install')
    .description('install the Lead Miner dashboard (object-embed widget) into a location')
    .requiredOption('--location <id>', 'location to install into')
    .option('--app-origin <url>', 'Lead Miner app origin (else LEADMINER_ORIGIN)')
    .option('--title <text>', 'dashboard title', 'RocketLauncher Lead Miner')
    .action(async (o: { location: string; appOrigin?: string; title?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const title = o.title ?? 'RocketLauncher Lead Miner';
      const embedUrl = `${resolveOrigin(o.appOrigin)}/embed?locationId={{location.id}}&embedKey=${EMBED_KEY_FIELD}`;
      const preview = {
        action: 'LEADMINER_INSTALL',
        locationId: o.location,
        steps: ['POST /reporting/dashboards', 'PUT /reporting/dashboards/{id} — object-embed widget'],
        title,
        embedUrl,
        note: 'The location still connects once inside the dashboard to mint its own embed key.',
      };
      if (gated(g, 'install dashboard', `creates a dashboard in ${o.location}.`, preview)) return;
      try {
        const ctx = { nowMs: Date.now(), account: g.account };
        const created = await createDashboard(o.location, { title, isPrivate: false }, ctx);
        const widget = await addEmbedWidget(o.location, created.id, { title, type: 'url', content: embedUrl, w: 12, h: 25 }, ctx);
        out(
          g,
          `✓ installed "${title}" in ${o.location} — dashboard ${created.id} (widget status ${widget.status})\n   ${embedUrl}`,
          { dashboardId: created.id, embedUrl, widget },
        );
      } catch (e) {
        fail(g, 'leads install failed', e);
      }
    });
}
