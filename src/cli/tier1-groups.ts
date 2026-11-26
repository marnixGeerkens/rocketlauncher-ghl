/**
 * Thin, table-driven CLI groups over Tier-1 tools that already exist in the registry.
 * Each subcommand maps positionals → tool args, fills companyId/locationId from config,
 * and hands off to the shared safe-mode gated `callTool` (dry-run / --yes / --force / --confirm).
 *
 * ponytail: no per-group code; add a row to add a command. Extra args: --set key=value.
 */
import type { Command } from 'commander';
import type { Dispatcher } from './dispatcher.js';
import { getGlobals, type GlobalOpts } from './globals.js';
import { resolveConfig } from './config.js';

interface Sub {
  tool: string;
  desc: string;
  /** Positional arg names, in order; wrap in [] for optional. */
  pos?: string[];
  /** Named options: flag → tool arg (same name). */
  opts?: string[];
  /** Fill from config/env when omitted. */
  fill?: Array<'companyId' | 'locationId'>;
}

interface Group {
  desc: string;
  scopes: string;
  /** Use the agency PIT for every sub in this group. */
  agency?: boolean;
  subs: Record<string, Sub>;
}

const GROUPS: Record<string, Group> = {
  snapshots: {
    desc: 'Agency snapshots (Tier 1 — agency PIT, scope: Agency-Access)',
    scopes: 'Agency-Access',
    agency: true,
    subs: {
      list: { tool: 'get_snapshots', desc: 'list own + imported snapshots', opts: ['limit', 'skip'], fill: ['companyId'] },
      get: { tool: 'get_snapshot', desc: 'get one snapshot', pos: ['snapshotId'], fill: ['companyId'] },
      'share-link': { tool: 'create_snapshot_share_link', desc: 'create a share link (write)', pos: ['snapshotId'], opts: ['shareType', 'expiryTime'], fill: ['companyId'] },
      'push-status': { tool: 'get_snapshot_push_status', desc: 'sub-account push status', pos: ['snapshotId'], opts: ['pushId'], fill: ['companyId'] },
      'last-push': { tool: 'get_latest_snapshot_push', desc: 'latest push for one location', pos: ['snapshotId', 'locationId'], fill: ['companyId'] },
    },
  },
  saas: {
    desc: 'SaaS mode / agency config (Tier 1 — agency PIT, scope: saas/company.*)',
    scopes: 'saas/company.read, saas/company.write, saas/location.read, saas/location.write',
    agency: true,
    subs: {
      locations: { tool: 'list_saas_locations_by_company', desc: 'list SaaS-activated locations', opts: ['page'], fill: ['companyId'] },
      subscription: { tool: 'get_saas_subscription', desc: 'subscription for a location', pos: ['locationId'], fill: ['companyId'] },
      plans: { tool: 'get_saas_agency_plans', desc: 'agency plans', fill: ['companyId'] },
      plan: { tool: 'get_saas_plan', desc: 'one plan', pos: ['planId'], fill: ['companyId'] },
      enable: { tool: 'enable_saas_location', desc: 'enable SaaS on a location (write)', pos: ['locationId'], opts: ['saasPlanId', 'priceId', 'stripeAccountId', 'stripeCustomerId', 'name', 'email'], fill: ['companyId'] },
      pause: { tool: 'pause_saas_location', desc: 'pause/unpause a location (write)', pos: ['locationId'], opts: ['paused'], fill: ['companyId'] },
      'update-subscription': { tool: 'update_saas_subscription', desc: 'update subscription (write)', pos: ['locationId'], opts: ['subscriptionId', 'customerId'], fill: ['companyId'] },
      'bulk-enable': { tool: 'bulk_enable_saas', desc: 'bulk enable (write)', opts: ['locationIds', 'saasPlanId', 'priceId'], fill: ['companyId'] },
      'bulk-disable': { tool: 'bulk_disable_saas', desc: 'bulk disable (write)', opts: ['locationIds'], fill: ['companyId'] },
    },
  },
  users: {
    desc: 'Users (Tier 1 — scope: users.readonly / users.write; create/search need agency PIT)',
    scopes: 'users.readonly, users.write',
    subs: {
      list: { tool: 'get_users', desc: 'users of the location', opts: ['limit', 'skip', 'role', 'type'], fill: ['locationId'] },
      get: { tool: 'get_user', desc: 'one user', pos: ['userId'] },
      search: { tool: 'search_users', desc: 'search users across the agency', opts: ['query', 'limit', 'skip'], fill: ['companyId'] },
      create: { tool: 'create_user', desc: 'create a user (write; agency PIT)', opts: ['firstName', 'lastName', 'email', 'password', 'phone', 'type', 'role', 'locationIds'], fill: ['companyId'] },
      update: { tool: 'update_user', desc: 'update a user (write)', pos: ['userId'], opts: ['firstName', 'lastName', 'email', 'phone', 'role', 'type'] },
      delete: { tool: 'delete_user', desc: 'delete a user (destructive)', pos: ['userId'] },
    },
  },
  funnels: {
    desc: 'Funnels + pages + redirects (Tier 1 — scope: funnels/*.readonly, funnels/redirect.write; builder is Tier 2)',
    scopes: 'funnels/funnel.readonly, funnels/page.readonly, funnels/redirect.readonly, funnels/redirect.write',
    subs: {
      list: { tool: 'get_funnels', desc: 'list funnels/websites', opts: ['limit', 'skip', 'name', 'type', 'category'], fill: ['locationId'] },
      get: { tool: 'get_funnel', desc: 'one funnel (list + client-side filter; no single GET in V2)', pos: ['funnelId'], fill: ['locationId'] },
      pages: { tool: 'get_funnel_pages', desc: 'pages of a funnel', pos: ['funnelId'], opts: ['limit', 'skip'], fill: ['locationId'] },
      'page-count': { tool: 'count_funnel_pages', desc: 'page count', pos: ['funnelId'], fill: ['locationId'] },
      redirects: { tool: 'get_funnel_redirects', desc: 'list redirects of the location', opts: ['limit', 'skip', 'search'], fill: ['locationId'] },
      'redirect-create': { tool: 'create_funnel_redirect', desc: 'create redirect (write)', opts: ['domain', 'path', 'target', 'action'], fill: ['locationId'] },
      'redirect-update': { tool: 'update_funnel_redirect', desc: 'update redirect (write)', pos: ['redirectId'], opts: ['target', 'action'], fill: ['locationId'] },
      'redirect-delete': { tool: 'delete_funnel_redirect', desc: 'delete redirect (destructive)', pos: ['redirectId'], fill: ['locationId'] },
    },
  },
  'custom-values': {
    desc: 'Location custom values (Tier 1 — scope: locations/customValues.readonly / .write)',
    scopes: 'locations/customValues.readonly, locations/customValues.write',
    subs: {
      list: { tool: 'get_location_custom_values', desc: 'list custom values', fill: ['locationId'] },
      get: { tool: 'get_location_custom_value', desc: 'one custom value', pos: ['customValueId'], fill: ['locationId'] },
      create: { tool: 'create_location_custom_value', desc: 'create (write)', opts: ['name', 'value'], fill: ['locationId'] },
      update: { tool: 'update_location_custom_value', desc: 'update (write)', pos: ['customValueId'], opts: ['name', 'value'], fill: ['locationId'] },
      delete: { tool: 'delete_location_custom_value', desc: 'delete (destructive)', pos: ['customValueId'], fill: ['locationId'] },
    },
  },
};

/** "a,b" → ["a","b"]; "true"/"3" → boolean/number; else string. */
export function coerce(v: string): unknown {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v.startsWith('[') || v.startsWith('{')) { try { return JSON.parse(v); } catch { /* string */ } }
  return v;
}

/** Build tool args from positionals, named opts, --set k=v and config fills. Exported for tests. */
export function buildArgs(sub: Sub, positionals: string[], o: Record<string, unknown>, cfg: { locationId?: string; companyId?: string }): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  (sub.pos ?? []).forEach((name, i) => { if (positionals[i] !== undefined) args[name.replace(/[[\]]/g, '')] = positionals[i]; });
  for (const k of sub.opts ?? []) if (o[k] !== undefined) args[k] = k === 'locationIds' ? String(o[k]).split(',') : coerce(String(o[k]));
  for (const kv of (o.set as string[] | undefined) ?? []) {
    const i = kv.indexOf('=');
    if (i < 1) throw new Error(`--set expects key=value, got "${kv}"`);
    args[kv.slice(0, i)] = coerce(kv.slice(i + 1));
  }
  for (const f of sub.fill ?? []) if (args[f] === undefined && cfg[f]) args[f] = cfg[f];
  if ((sub.fill ?? []).includes('companyId') && !args.companyId) {
    throw new Error('companyId required: set GHL_COMPANY_ID in ~/.rlu-ghl/.env or pass --set companyId=…');
  }
  return args;
}

export function registerTier1Groups(
  program: Command,
  deps: {
    makeDispatcher: (g: GlobalOpts, opts?: { agency?: boolean }) => Promise<Dispatcher>;
    callTool: (d: Dispatcher, g: GlobalOpts, tool: string, args: Record<string, unknown>) => Promise<void>;
  },
): void {
  for (const [gname, group] of Object.entries(GROUPS)) {
    const gc = program.command(gname).description(group.desc);
    for (const [sname, sub] of Object.entries(group.subs)) {
      const sig = [sname, ...(sub.pos ?? []).map((p) => (p.startsWith('[') ? p : `<${p}>`))].join(' ');
      const c = gc.command(sig).description(`${sub.desc} → ${sub.tool}. Scopes: ${group.scopes}`);
      for (const k of sub.opts ?? []) c.option(`--${k} <value>`, `${k}${k === 'locationIds' ? ' (comma-separated)' : ''}`);
      c.option('--set <key=value>', 'any extra tool arg (repeatable)', (v: string, acc: string[]) => [...acc, v], [] as string[]);
      c.action(async (...all: unknown[]) => {
        const cmd = all[all.length - 1] as Command;
        const o = all[all.length - 2] as Record<string, unknown>;
        const positionals = all.slice(0, -2) as string[];
        const g = getGlobals(cmd);
        const cfg = resolveConfig({ apiVersion: g.apiVersion });
        const args = buildArgs(sub, positionals, o, { locationId: cfg.locationId, companyId: process.env.GHL_COMPANY_ID });
        const d = await deps.makeDispatcher(g, { agency: group.agency || (sub.fill ?? []).includes('companyId') });
        await deps.callTool(d, g, sub.tool, args);
      });
    }
  }
}

export const TIER1_GROUPS = GROUPS;
