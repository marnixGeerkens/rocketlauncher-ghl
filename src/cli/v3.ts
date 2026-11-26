/**
 * CLI sugar for the 2026-H2 public API additions (API v3, see docs/GHL-API-CHANGES-2026H2.md).
 *
 * Every command is a thin wrapper that dispatches a generated official-spec tool (official_*) through the same
 * gated path as `rlu-ghl call`, so --dry-run / --yes / --json / --tier behave identically. Help text lists the
 * required scopes; tests/live-api-2026h2.test.ts checks them against the generated endpoint catalogue.
 */
import { readFileSync } from 'node:fs';
import type { Command } from 'commander';
import type { Dispatcher } from './dispatcher.js';
import type { GlobalOpts } from './globals.js';
import { getGlobals } from './globals.js';

export interface V3Deps {
  callTool: (d: Dispatcher, g: GlobalOpts, tool: string, args: Record<string, unknown>) => Promise<void>;
  makeDispatcher: (g: GlobalOpts, opts?: { agency?: boolean }) => Promise<Dispatcher>;
  locationId: (g: GlobalOpts) => string;
}

/** Tool + scope pairs behind the commands below (exported for the catalogue test). */
export const V3_COMMAND_TOOLS: Record<string, { tool: string; scope: string }> = {
  'wallet balance': { tool: 'official_wallet_getwalletbalance', scope: 'wallet.readonly' },
  'wallet usage-summary': { tool: 'official_wallet_getcompanyusagesummary', scope: 'wallet.readonly' },
  'wallet billing-summary': { tool: 'official_wallet_getbillingsummary', scope: 'wallet.readonly' },
  'wallet top-products': { tool: 'official_wallet_gettopusageproducts', scope: 'wallet.readonly' },
  'contacts count': { tool: 'official_contacts_countcontacts', scope: 'contacts.readonly' },
  'workflow search': { tool: 'official_workflows_searchworkflows', scope: 'workflows.readonly' },
  'workflow step-types': { tool: 'official_workflows_getsteptypes', scope: 'workflows.readonly' },
  'workflow definition': { tool: 'official_workflows_getworkflowdefinition', scope: 'workflows.readonly' },
  'workflow api-validate': { tool: 'official_workflows_validateworkflowdefinition', scope: 'workflows.write' },
  'workflow logs': { tool: 'official_workflows_getworkflowlogs', scope: 'workflows.logs' },
  'location features': { tool: 'official_locations_getsubaccountfeatures', scope: 'locations.features.read' },
  'location features-set': { tool: 'official_locations_partiallyupdatesubaccountfeatures', scope: 'locations.features.write' },
};

const scopeNote = (key: string): string => `Required scope: ${V3_COMMAND_TOOLS[key].scope}.`;

function parseJson(arg: string): Record<string, unknown> {
  const raw = arg.startsWith('@') ? readFileSync(arg.slice(1), 'utf8') : arg;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error(`Invalid JSON (inline or @file.json): ${arg.slice(0, 60)}`);
  }
}

const drop = (o: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export function registerV3Commands(program: Command, deps: V3Deps): void {
  const find = (name: string, desc: string): Command =>
    program.commands.find((c) => c.name() === name) ?? program.command(name).description(desc);
  const run = (key: string, args: (cmd: Command, g: GlobalOpts) => Record<string, unknown>, agency = false) =>
    async (...action: unknown[]): Promise<void> => {
      const cmd = action[action.length - 1] as Command;
      const g = getGlobals(cmd);
      const d = await deps.makeDispatcher(g, { agency });
      await deps.callTool(d, g, V3_COMMAND_TOOLS[key].tool, args(cmd, g));
    };

  // ── wallet (API v3, replaces the deprecated /saas wallet endpoints) ─────────
  const wallet = find('wallet', 'HighLevel wallet: balance and usage (API v3)');
  wallet.command('balance')
    .description(`wallet balance; an agency PIT reads the agency wallet unless --location is given. ${scopeNote('wallet balance')}`)
    .option('--location <id>', 'narrow an agency token to one sub-account')
    .action(run('wallet balance', (cmd) => drop({ locationId: cmd.opts().location })));
  wallet.command('usage-summary')
    .description(`agency usage summary. ${scopeNote('wallet usage-summary')}`)
    .option('--month <yyyy-mm>', 'month to summarise')
    .action(run('wallet usage-summary', (cmd) => drop({ month: cmd.opts().month })));
  wallet.command('billing-summary')
    .description(`billing summary. ${scopeNote('wallet billing-summary')}`)
    .option('--month <yyyy-mm>', 'month to summarise')
    .action(run('wallet billing-summary', (cmd) => drop({ month: cmd.opts().month })));
  wallet.command('top-products')
    .description(`top usage products. ${scopeNote('wallet top-products')}`)
    .action(run('wallet top-products', () => ({})));

  // ── contacts count ───────────────────────────────────────────────
  find('contacts', 'contacts (API v3)').command('count')
    .description(`count contacts matching a query/filters without paging (POST /contacts/search/count). ${scopeNote('contacts count')}`)
    .option('--query <text>', 'free-text search')
    .option('--filters <json>', 'filters array as JSON (same shape as contacts search)')
    .action(run('contacts count', (cmd, g) => {
      const o = cmd.opts();
      return { body: drop({ locationId: deps.locationId(g), query: o.query, filters: o.filters ? JSON.parse(o.filters) : undefined }) };
    }));

  // ── workflow: public API (private beta; 403 WORKFLOW_API_NOT_ENABLED_FOR_LOCATION when not enrolled) ──
  const wf = find('workflow', 'workflow building (Tier 2 + AI)');
  const beta = 'Public workflow API is in private beta; locations that are not enrolled get 403 (use the Tier-2 commands instead).';
  wf.command('search [name]')
    .description(`search workflows via the public API. ${beta} ${scopeNote('workflow search')}`)
    .option('--status <status>', 'filter by status (draft|published)')
    .option('--limit <n>', 'page size', '20')
    .action(run('workflow search', (cmd) => {
      const [name] = cmd.args as string[];
      const o = cmd.opts();
      const filters = [
        ...(name ? [{ field: 'name', operator: 'contains', value: name }] : []),
        ...(o.status ? [{ field: 'status', operator: 'eq', value: o.status }] : []),
      ];
      return { body: { ...(filters.length ? { filters } : {}), limit: Number(o.limit) || 20 } };
    }));
  wf.command('step-types')
    .description(`list step types the public workflow API accepts. ${beta} ${scopeNote('workflow step-types')}`)
    .option('--query <text>', 'filter by text')
    .option('--limit <n>', 'page size')
    .action(run('workflow step-types', (cmd) => drop({ query: cmd.opts().query, limit: cmd.opts().limit ? Number(cmd.opts().limit) : undefined })));
  wf.command('definition <workflowId>')
    .description(`fetch a workflow definition via the public API. ${beta} ${scopeNote('workflow definition')}`)
    .action(run('workflow definition', (cmd) => ({ workflowId: cmd.args[0] })));
  wf.command('api-validate <json>')
    .description(`validate a workflow definition (inline JSON or @file.json) without saving. ${beta} ${scopeNote('workflow api-validate')}`)
    .action(run('workflow api-validate', (cmd) => ({ body: parseJson(cmd.args[0] as string) })));
  wf.command('logs <workflowId>')
    .description(`execution logs of a workflow. ${beta} ${scopeNote('workflow logs')}`)
    .option('--limit <n>', 'rows')
    .action(run('workflow logs', (cmd) => drop({ workflowId: cmd.args[0], limit: cmd.opts().limit ? Number(cmd.opts().limit) : undefined })));

  // ── location features (v3 only; replaces /locations/{id}/permissions) ──────
  const location = find('location', 'sub-accounts / locations');
  location.command('features')
    .description(`feature toggles of the current location (API v3). ${scopeNote('location features')}`)
    .action(run('location features', (_cmd, g) => ({ locationId: deps.locationId(g) }), true));
  location.command('features-set <json>')
    .description(`enable/disable features: {"enable":["id"],"disable":["id"]} (PATCH, gated write). ${scopeNote('location features-set')}`)
    .action(run('location features-set', (cmd, g) => ({ locationId: deps.locationId(g), body: parseJson(cmd.args[0] as string) }), true));
}
