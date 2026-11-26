/**
 * Tier-2 marketplace apps / integrations (workflow actions).
 *
 * Discovered from the user's own session. Installed marketplace apps (Notion, Typeform, Klaviyo,
 * Vapi.ai, …) expose **workflow actions** whose `key` is the action `type` used in a workflow
 * step (e.g. `notion_create_database_item`), and whose `inputs[]` define that action's attribute
 * schema. So once you know an app action's `key` + inputs, the injector can place it like any core
 * action.
 *
 * Host: backend.leadconnectorhq.com/workflows-marketplace. Auth = the harvested User JWT.
 */
import { isExpired, resolveInternalToken, Tier2AuthError } from './client.js';

const BASE = 'https://backend.leadconnectorhq.com';
const APP_ORIGIN = 'https://app.gohighlevel.com';

export interface AppsCtx {
  account?: string;
  token?: string;
  nowMs: number;
}

function requireToken(ctx: AppsCtx): string {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth login`/`auth refresh`.');
  if (isExpired(token, ctx.nowMs)) throw new Tier2AuthError('Tier-2 token expired — run `rlu-ghl auth refresh`.');
  return token;
}

function headers(token: string): Record<string, string> {
  return {
    accept: 'application/json, text/plain, */*',
    authorization: `Bearer ${token}`,
    channel: 'APP',
    source: 'WEB_USER',
    version: '2021-07-28',
    origin: APP_ORIGIN,
    referer: `${APP_ORIGIN}/`,
  };
}

async function get(path: string, ctx: AppsCtx): Promise<unknown> {
  const token = requireToken(ctx);
  const res = await fetch(`${BASE}${path}`, { headers: headers(token) });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError(`Marketplace auth rejected (HTTP ${res.status}).`);
  if (!res.ok) throw new Error(`Marketplace GET ${path} → HTTP ${res.status}: ${text.slice(0, 200)}`);
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

export interface IntegrationApp {
  appName: string;
  description?: string;
  isActive?: boolean;
}

/** List the location's installed marketplace integration apps. */
export async function listIntegrationApps(locationId: string, ctx: AppsCtx): Promise<IntegrationApp[]> {
  const data = (await get(`/workflows-marketplace/integration-apps?locationId=${encodeURIComponent(locationId)}`, ctx)) as Array<Record<string, unknown>>;
  return (Array.isArray(data) ? data : []).map((a) => ({
    appName: String(a.appName ?? ''),
    description: a.description ? String(a.description) : undefined,
    isActive: a.isActive !== false,
  }));
}

export interface AppActionInput {
  field: string;
  title?: string;
  fieldType?: string;
  required?: boolean;
}
export interface AppAction {
  key: string;
  name?: string;
  inputs: AppActionInput[];
  isBeta?: boolean;
}
export interface AppActionGroup {
  appName: string;
  actions: AppAction[];
}

/**
 * List every app/integration action available to workflows, grouped by app, with each action's
 * `key` (= the workflow action `type`) and its input-field schema (= the attributes to provide).
 */
export async function listAppActions(locationId: string, ctx: AppsCtx): Promise<AppActionGroup[]> {
  const data = (await get(`/workflows-marketplace/location/${encodeURIComponent(locationId)}/assets?workflowTypes=default,contacts`, ctx)) as { actions?: Array<Record<string, unknown>> };
  const groups = data.actions ?? [];
  return groups.map((g) => ({
    appName: String(g.appName ?? ''),
    actions: ((g.actions as Array<Record<string, unknown>>) ?? []).map((a) => ({
      key: String(a.key ?? a._id ?? ''),
      name: a.name ? String(a.name) : (a.info as Record<string, unknown>)?.name as string | undefined,
      isBeta: Boolean(a.isBeta),
      inputs: ((a.inputs as Array<Record<string, unknown>>) ?? []).map((i) => ({
        field: String(i.field ?? ''),
        title: i.title ? String(i.title) : undefined,
        fieldType: i.fieldType ? String(i.fieldType) : undefined,
        required: Boolean(i.required),
      })),
    })),
  }));
}
