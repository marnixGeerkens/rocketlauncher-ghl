import { Tool } from '@modelcontextprotocol/sdk/types.js';
import {
  createRun,
  createSchedule,
  deleteSchedule,
  getResults,
  getRun,
  getSettings,
  listRuns,
  listSchedules,
  provisionLocation,
  pushRun,
  resolveLeadsLocation,
  resolveLocationPit,
  resolveSession,
  runSchedule,
  syncRun,
  type LeadMinerCtx,
} from '../leadminer/client.js';
import {
  addLeadsToWorkflow,
  collectTargets,
  emailLeads,
  runAskAiTask,
  runSuperAgentOnLeads,
  tagLeads,
  type GhlAccess,
  type LeadSelector,
} from '../leadminer/activate.js';
import { buildScheduleInput, buildSearchInput, validateSearchInput, type SearchFlags } from '../leadminer/search.js';
import { DEFAULT_API_VERSION, DEFAULT_BASE_URL } from '../cli/config.js';

/**
 * Lead Miner tools — the MCP face of `rlu-ghl leads`.
 *
 * Same functions the CLI calls (src/leadminer/*), so there is exactly one implementation of the
 * lead engine. Lead Miner is the dashboard app installed in a location as an `object-embed`
 * widget; these tools drive its REST API: generate leads from Google Maps via Apify, search them,
 * push them into the CRM with tags and opportunities, email them, and activate them through
 * workflows / Super Agents / Ask AI tasks.
 *
 * Auth is automatic: the location's saved PIT reads its `lead_miner_embed_key` custom value and
 * exchanges it for an 8-hour session. Nothing here rotates that key.
 */

const loc: Tool['inputSchema']['properties'] = {
  locationId: {
    type: 'string',
    description: 'GHL location running Lead Miner. Defaults to $GHL_LEADMINER_LOCATION or $GHL_LOCATION_ID.',
  },
};

const SEARCH_PROPS: Tool['inputSchema']['properties'] = {
  terms: { type: 'array', items: { type: 'string' }, description: 'Search terms, e.g. ["dentist"].' },
  where: { type: 'string', description: 'Simple location, e.g. "Antwerp, Belgium".' },
  country: { type: 'string' },
  city: { type: 'string' },
  state: { type: 'string' },
  postal: { type: 'string' },
  max: { type: 'number', description: 'Max places per search term. Omit only when cap is set.' },
  cap: { type: 'number', description: 'Hard spend cap for the run, in USD.' },
  website: { type: 'string', enum: ['allPlaces', 'withWebsite', 'withoutWebsite'] },
  minStars: { type: 'string', description: '2, 2.5, 3, 3.5, 4 or 4.5.' },
  details: { type: 'boolean', description: 'Scrape the place detail page.' },
  social: { type: 'string', description: 'Comma-separated social profiles: fb,ig,yt,tt,x.' },
  builtwith: { type: 'boolean', description: 'Enrich each website with its technology stack.' },
  tags: { type: 'string', description: 'Comma-separated tags applied to every pushed contact.' },
  pipeline: { type: 'string', description: 'Opportunity pipeline id.' },
  stage: { type: 'string', description: 'Opportunity pipeline stage id.' },
  createOpportunity: { type: 'boolean', description: 'Needs pipeline and stage.' },
  dedupe: { type: 'string', enum: ['skip', 'update', 'create_anyway'] },
  push: { type: 'string', enum: ['review', 'auto'], description: 'auto pushes to the CRM as results land.' },
  name: { type: 'string', description: 'Run name.' },
};

const LEADMINER_TOOLS: Tool[] = [
  {
    name: 'leadminer_status',
    description:
      'Lead Miner tenant health for a location: stored credentials, monthly spend vs cap, destination defaults and whether the dashboard embed is active.',
    inputSchema: { type: 'object', properties: { ...loc } },
    _meta: { labels: { category: 'leadminer', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'leadminer_search',
    description:
      'Dispatch a Google Maps lead search through Apify. SPENDS Apify credit. Either max or cap is required. Returns the run id and the cost estimate; poll with leadminer_run.',
    inputSchema: { type: 'object', properties: { ...SEARCH_PROPS, ...loc }, required: ['terms'] },
    _meta: { labels: { category: 'leadminer', access: 'write', complexity: 'moderate' } },
  },
  {
    name: 'leadminer_runs',
    description: 'List recent Lead Miner runs with status, lead counts and estimated vs actual cost.',
    inputSchema: { type: 'object', properties: { limit: { type: 'number' }, ...loc } },
    _meta: { labels: { category: 'leadminer', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'leadminer_run',
    description: 'One run in detail. Pass sync=true to poll the provider and ingest anything that finished.',
    inputSchema: {
      type: 'object',
      properties: { runId: { type: 'string' }, sync: { type: 'boolean' }, ...loc },
      required: ['runId'],
    },
    _meta: { labels: { category: 'leadminer', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'leadminer_results',
    description:
      "Search a run's leads. Returns business, phone, email, website, technology opportunity flag, CRM push status and contactId.",
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string' },
        query: { type: 'string', description: 'Match the business name.' },
        limit: { type: 'number' },
        offset: { type: 'number' },
        ...loc,
      },
      required: ['runId'],
    },
    _meta: { labels: { category: 'leadminer', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'leadminer_push',
    description:
      "Push a run's leads into the CRM as contacts, with the run's tags and (optionally) opportunities. Repeats until done.",
    inputSchema: {
      type: 'object',
      properties: { runId: { type: 'string' }, leadIds: { type: 'array', items: { type: 'string' } }, ...loc },
      required: ['runId'],
    },
    _meta: { labels: { category: 'leadminer', access: 'write', complexity: 'moderate' } },
  },
  {
    name: 'leadminer_tag',
    description: 'Add tags to the CRM contacts created from a run.',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        only: { type: 'string', enum: ['pushed', 'all', 'with-email'] },
        limit: { type: 'number' },
        ...loc,
      },
      required: ['runId', 'tags'],
    },
    _meta: { labels: { category: 'leadminer', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'leadminer_email',
    description:
      'Send one email per lead contact. {{business}} is substituted in subject and body. Sends REAL email — keep limit small.',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string' },
        subject: { type: 'string' },
        body: { type: 'string' },
        html: { type: 'string' },
        from: { type: 'string' },
        limit: { type: 'number', description: 'Max emails (default 25).' },
        only: { type: 'string', enum: ['pushed', 'all', 'with-email'] },
        ...loc,
      },
      required: ['runId', 'subject', 'body'],
    },
    _meta: { labels: { category: 'leadminer', access: 'write', complexity: 'moderate' } },
  },
  {
    name: 'leadminer_trigger',
    description:
      "Activate a run's contacts: enrol them in a GHL workflow, run a Super Agent once over the batch, or fire an Ask AI scheduled task. Pass exactly one of workflowId / agentId / askAiTaskId.",
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string' },
        workflowId: { type: 'string' },
        agentId: { type: 'string' },
        askAiTaskId: { type: 'string' },
        note: { type: 'string', description: 'Instruction passed to the Super Agent.' },
        limit: { type: 'number' },
        ...loc,
      },
      required: ['runId'],
    },
    _meta: { labels: { category: 'leadminer', access: 'write', complexity: 'moderate' } },
  },
  {
    name: 'leadminer_provision',
    description: 'Seed the location for Lead Miner: lead custom fields, lead tags and the Lead Miner pipeline.',
    inputSchema: { type: 'object', properties: { ...loc } },
    _meta: { labels: { category: 'leadminer', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'leadminer_schedules',
    description: 'List recurring lead searches with their cron expressions, timezone, next run and last error.',
    inputSchema: { type: 'object', properties: { ...loc } },
    _meta: { labels: { category: 'leadminer', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'leadminer_schedule_create',
    description:
      'Create a recurring lead search. Cadence: daily/at, weekly+at, monthly+at, every ("6h"), or cron. Creates a real Apify task, schedule and webhook.',
    inputSchema: {
      type: 'object',
      properties: {
        ...SEARCH_PROPS,
        daily: { type: 'string', description: 'HH:MM times, comma-separated.' },
        weekly: { type: 'string', description: 'mon,wed,fri (use with at).' },
        monthly: { type: 'string', description: 'Days of month, e.g. "1,15" (use with at).' },
        at: { type: 'string', description: 'HH:MM times for daily/weekly/monthly.' },
        every: { type: 'string', description: 'Interval cadence, e.g. "30m" or "6h".' },
        cron: { type: 'string', description: 'Five-field cron expression(s), newline separated.' },
        tz: { type: 'string', description: 'IANA timezone (default Europe/Brussels).' },
        exact: { type: 'boolean', description: 'Exact-match mode instead of broad discovery.' },
        paused: { type: 'boolean' },
        ...loc,
      },
      required: ['terms'],
    },
    _meta: { labels: { category: 'leadminer', access: 'write', complexity: 'moderate' } },
  },
  {
    name: 'leadminer_schedule_run',
    description: 'Dispatch a scheduled search immediately. SPENDS Apify credit.',
    inputSchema: { type: 'object', properties: { scheduleId: { type: 'string' }, ...loc }, required: ['scheduleId'] },
    _meta: { labels: { category: 'leadminer', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'leadminer_schedule_delete',
    description: 'Delete a scheduled search and its Apify task, schedules and webhook. Irreversible.',
    inputSchema: { type: 'object', properties: { scheduleId: { type: 'string' }, ...loc }, required: ['scheduleId'] },
    _meta: { labels: { category: 'leadminer', access: 'delete', complexity: 'simple' } },
  },
];

export class LeadMinerTools {
  getToolDefinitions(): Tool[] {
    return LEADMINER_TOOLS;
  }

  async handleToolCall(toolName: string, args: Record<string, unknown>): Promise<unknown> {
    const ctx = await this.session(args);

    switch (toolName) {
      case 'leadminer_status': {
        const [settings, runs] = await Promise.all([getSettings(ctx), listRuns(ctx)]);
        const monthStart = new Date();
        monthStart.setUTCDate(1);
        monthStart.setUTCHours(0, 0, 0, 0);
        const monthSpentCents = runs
          .filter((r) => new Date(r.createdAt) >= monthStart)
          .reduce((sum, r) => sum + (r.actualCostCents ?? r.estimatedCostCents), 0);
        return { locationId: ctx.locationId, origin: ctx.origin, monthSpentCents, settings, runs: runs.length };
      }

      case 'leadminer_search': {
        const input = this.search(args);
        return createRun(ctx, input);
      }

      case 'leadminer_runs': {
        const runs = await listRuns(ctx);
        return runs.slice(0, Number(args.limit) || 20);
      }

      case 'leadminer_run': {
        const runId = this.str(args.runId, 'runId');
        if (args.sync) await syncRun(ctx, runId);
        return getRun(ctx, runId);
      }

      case 'leadminer_results':
        return getResults(ctx, this.str(args.runId, 'runId'), {
          q: args.query ? String(args.query) : undefined,
          limit: Number(args.limit) || 100,
          offset: Number(args.offset) || 0,
        });

      case 'leadminer_push': {
        const runId = this.str(args.runId, 'runId');
        const leadIds = Array.isArray(args.leadIds) ? (args.leadIds as string[]) : undefined;
        let result = await pushRun(ctx, runId, leadIds ? { leadIds } : {});
        // The endpoint pushes 20 leads per call and self-continues; loop so one tool call finishes it.
        while (!result.done && !result.active) {
          result = await pushRun(ctx, runId, { jobId: result.jobId });
        }
        return result;
      }

      case 'leadminer_tag': {
        const tags = (args.tags as string[]) ?? [];
        if (!tags.length) throw new Error('tags must contain at least one tag');
        const { targets } = await collectTargets(ctx, this.str(args.runId, 'runId'), {
          only: (args.only as LeadSelector) ?? 'pushed',
          limit: Number(args.limit) || 500,
        });
        return tagLeads(this.access(ctx, args), targets, tags);
      }

      case 'leadminer_email': {
        const { targets } = await collectTargets(ctx, this.str(args.runId, 'runId'), {
          only: (args.only as LeadSelector) ?? 'with-email',
          limit: Number(args.limit) || 25,
        });
        return emailLeads(this.access(ctx, args), targets, {
          subject: this.str(args.subject, 'subject'),
          body: this.str(args.body, 'body'),
          html: args.html ? String(args.html) : undefined,
          from: args.from ? String(args.from) : undefined,
        });
      }

      case 'leadminer_trigger': {
        const chosen = ['workflowId', 'agentId', 'askAiTaskId'].filter((k) => args[k]);
        if (chosen.length !== 1) throw new Error('Pass exactly one of workflowId, agentId, askAiTaskId');
        const { targets } = await collectTargets(ctx, this.str(args.runId, 'runId'), {
          only: 'pushed',
          limit: Number(args.limit) || 500,
        });
        if (args.workflowId) return addLeadsToWorkflow(this.access(ctx, args), targets, String(args.workflowId));
        const agentCtx = { nowMs: Date.now() };
        if (args.agentId) {
          return runSuperAgentOnLeads(
            ctx.locationId,
            String(args.agentId),
            targets,
            agentCtx,
            args.note ? String(args.note) : undefined,
          );
        }
        return runAskAiTask(String(args.askAiTaskId), agentCtx);
      }

      case 'leadminer_provision':
        return provisionLocation(ctx);

      case 'leadminer_schedules':
        return listSchedules(ctx);

      case 'leadminer_schedule_create': {
        const schedule = buildScheduleInput(this.terms(args), {
          ...(args as SearchFlags),
          enabled: !args.paused,
          exact: Boolean(args.exact),
        });
        const problems = validateSearchInput(schedule.input);
        if (problems.length) throw new Error(`Invalid search: ${problems.join(' ')}`);
        return createSchedule(ctx, schedule);
      }

      case 'leadminer_schedule_run':
        return runSchedule(ctx, this.str(args.scheduleId, 'scheduleId'));

      case 'leadminer_schedule_delete':
        return deleteSchedule(ctx, this.str(args.scheduleId, 'scheduleId'));

      default:
        throw new Error(`Unknown Lead Miner tool: ${toolName}`);
    }
  }

  private session(args: Record<string, unknown>): Promise<LeadMinerCtx> {
    return resolveSession(resolveLeadsLocation(args.locationId ? String(args.locationId) : undefined));
  }

  /** Tier-1 access for the leads location — usually not the server's default location. */
  private access(ctx: LeadMinerCtx, _args: Record<string, unknown>): GhlAccess {
    return {
      locationId: ctx.locationId,
      accessToken: resolveLocationPit(ctx.locationId),
      baseUrl: process.env.GHL_BASE_URL || DEFAULT_BASE_URL,
      version: process.env.GHL_API_VERSION || DEFAULT_API_VERSION,
    };
  }

  private search(args: Record<string, unknown>) {
    const input = buildSearchInput(this.terms(args), args as SearchFlags);
    const problems = validateSearchInput(input);
    if (problems.length) throw new Error(`Invalid search: ${problems.join(' ')}`);
    return input;
  }

  private terms(args: Record<string, unknown>): string[] {
    const terms = args.terms;
    if (Array.isArray(terms) && terms.length) return terms.map(String);
    if (typeof terms === 'string' && terms.trim()) return [terms.trim()];
    throw new Error('terms is required (array of search strings)');
  }

  private str(v: unknown, field: string): string {
    if (v == null || v === '') throw new Error(`${field} is required`);
    return String(v);
  }
}
