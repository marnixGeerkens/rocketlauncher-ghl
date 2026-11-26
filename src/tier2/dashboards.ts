/**
 * Tier-2 Dashboards & Widgets — the GHL reporting dashboard surface.
 *
 * Decoded live from the user's own session (DevTools capture + reversible CRUD on a throwaway
 * dashboard). Host: backend.leadconnectorhq.com/reporting/dashboards. Auth = the harvested User
 * JWT, but the reporting service needs its OWN header recipe (distinct from workflows/vibe):
 *   version: 2021-04-15   +   x-reporting-api-version: 3
 *
 * A dashboard = `widgets[]` (what each tile computes) + `dashboardWidgets[]` (grid placement),
 * joined by widgetId. Mutations go through a PUT carrying an `activityBuffer` of create/update/
 * delete ops plus the new `layout[]` and the optimistic-lock `version`.
 *
 * CONFIRMED endpoints (all live-verified):
 *   GET    /reporting/dashboards?locationId=                       list
 *   GET    /reporting/dashboards/{id}?locationId=                  detail (dashboard+widgets+layout)
 *   GET    /reporting/dashboards/widgets-definitions?locationId=   widget catalog
 *   POST   /reporting/dashboards                                   create {locationId,title,permissionAccess,isPrivate}
 *   PUT    /reporting/dashboards/{id}                              save {title,activityBuffer,layout,themeConfig,version}
 *   DELETE /reporting/dashboards/{id}                              delete (body {locationId,version})
 *   POST   /reporting/dashboards/{module-path}                    widget DATA query (ads, revenue, contacts…)
 */
import { randomBytes } from 'node:crypto';
import { isExpired, resolveInternalToken, Tier2AuthError } from './client.js';

const BASE = 'https://backend.leadconnectorhq.com';
const ORIGIN = 'https://app.gohighlevel.com';

export interface DashboardCtx {
  account?: string;
  token?: string;
  nowMs: number;
}

function requireToken(ctx: DashboardCtx): string {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth login`/`auth refresh`, or set GHL_INTERNAL_TOKEN.');
  if (isExpired(token, ctx.nowMs)) throw new Tier2AuthError('Tier-2 token expired — run `rlu-ghl auth refresh`.');
  return token;
}

/** The reporting service's required header recipe. */
function dashHeaders(token: string): Record<string, string> {
  return {
    accept: 'application/json, text/plain, */*',
    authorization: `Bearer ${token}`,
    channel: 'APP',
    source: 'WEB_USER',
    version: '2021-04-15',
    'x-reporting-api-version': '3',
    'content-type': 'application/json',
    origin: ORIGIN,
    referer: `${ORIGIN}/`,
  };
}

/** The reporting API requires a complete theme on save (empty color strings 422). Captured default. */
const DEFAULT_THEME = {
  dashboardTheme: { themeName: 'none', titleColor: '#101828', backgroundColor: '#FFFFFF', metricColor: '#334155', linkColor: '#2970ff' },
  widgetTheme: {},
};
function themeOf(dashboard: any): Record<string, unknown> {
  const t = dashboard?.themeConfig;
  if (t?.dashboardTheme?.titleColor) return t;
  return DEFAULT_THEME;
}

/** Mongo-style 24-hex id (8 byte timestamp + 8 random) — the client generates these for new widgets. */
function oid(nowMs: number): string {
  return Math.floor(nowMs / 1000).toString(16).padStart(8, '0') + randomBytes(8).toString('hex');
}

async function req(method: string, path: string, body: unknown, ctx: DashboardCtx): Promise<{ status: number; data: any }> {
  const token = requireToken(ctx);
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: dashHeaders(token),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError(`Dashboard auth rejected (HTTP ${res.status}). Re-run \`rlu-ghl auth refresh\`.`);
  if (!res.ok) throw new Error(`Dashboard ${method} ${path.split('?')[0]} → HTTP ${res.status}: ${text.slice(0, 200)}`);
  let data: any;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  return { status: res.status, data };
}

// ── Reads ─────────────────────────────────────────────────────────────────

export interface DashboardSummary {
  id: string;
  title: string;
  isDefault: boolean;
  isFavorite: boolean;
  shared: boolean;
}

/** List the location's dashboards (own + shared) and the default id. */
export async function listDashboards(locationId: string, ctx: DashboardCtx): Promise<{ dashboards: DashboardSummary[]; defaultId?: string }> {
  const { data } = await req('GET', `/reporting/dashboards?locationId=${encodeURIComponent(locationId)}`, undefined, ctx);
  const d = data?.data ?? {};
  const map = (arr: any[], shared: boolean): DashboardSummary[] => (arr ?? []).map((x) => ({
    id: String(x._id ?? x.id ?? ''),
    title: String(x.title ?? ''),
    isDefault: Boolean(x.isDefault),
    isFavorite: Boolean(x.isFavorite),
    shared,
  }));
  return {
    dashboards: [...map(d.dashboard, false), ...map(d.sharedDashboards, true)],
    defaultId: d.defaultDashboardId ? String(d.defaultDashboardId) : undefined,
  };
}

export interface DashboardDetail {
  dashboard: any;
  widgets: any[];
  dashboardWidgets: any[];
  /** optimistic-lock version (the `__v` the server expects back on save/delete). */
  version: number;
}

/** Get one dashboard with its widget configs + grid layout. */
export async function getDashboard(locationId: string, id: string, ctx: DashboardCtx): Promise<DashboardDetail> {
  const { data } = await req('GET', `/reporting/dashboards/${encodeURIComponent(id)}?locationId=${encodeURIComponent(locationId)}`, undefined, ctx);
  const d = data?.data ?? {};
  const dash = d.dashboard ?? d;
  const version = typeof dash.version === 'number' ? dash.version : (typeof dash.__v === 'number' ? dash.__v : 0);
  return { dashboard: dash, widgets: d.widgets ?? [], dashboardWidgets: d.dashboardWidgets ?? [], version };
}

/** The widget catalog: 21 data modules + the 4 object-widget (custom element) types. */
export async function getWidgetCatalog(locationId: string, ctx: DashboardCtx): Promise<{ modules: Array<{ module: string; count: number; widgets: Array<{ identifier: string; title: string; chartType: any; apiPath?: string }> }>; objectWidgets: Array<{ identifier: string; title: string }> }> {
  const { data } = await req('GET', `/reporting/dashboards/widgets-definitions?locationId=${encodeURIComponent(locationId)}`, undefined, ctx);
  const w = data?.data ?? {};
  const defs = w.definitions ?? {};
  const modules = Object.entries(defs).map(([module, arr]: [string, any]) => ({
    module,
    count: Array.isArray(arr) ? arr.length : 0,
    widgets: (Array.isArray(arr) ? arr : []).map((x: any) => ({
      identifier: String(x.identifier ?? ''),
      title: String(x.title ?? ''),
      chartType: x.chartType,
      apiPath: x?._settings?.apiConfig?.path,
    })),
  }));
  const objectWidgets = (w.objectWidgetDefinitions ?? []).map((o: any) => ({ identifier: String(o.identifier ?? ''), title: String(o.title ?? '') }));
  return { modules, objectWidgets };
}

/**
 * Run a widget's DATA query — e.g. pull live ad performance, revenue, contact counts, etc.
 * `modulePath` is the widget's apiConfig.path (e.g. "/dashboards/automation/admanager/fb-ads"),
 * `body` is the widget options (chartType/aggregations/filters/date range). Read-only.
 */
export async function queryWidgetData(locationId: string, modulePath: string, body: Record<string, unknown>, ctx: DashboardCtx): Promise<unknown> {
  const path = `/reporting${modulePath.startsWith('/') ? '' : '/'}${modulePath}?locationId=${encodeURIComponent(locationId)}`;
  const { data } = await req('POST', path, body, ctx);
  return data?.data ?? data;
}

// ── Writes (gated) ────────────────────────────────────────────────────────

export interface CreateDashboardInput {
  title: string;
  isPrivate?: boolean;
}

/** Body shape for create — captured live. Private by default (the UI default). */
function createBody(locationId: string, input: CreateDashboardInput): Record<string, unknown> {
  return {
    locationId,
    title: input.title,
    permissionAccess: [
      { role: 'agency_user', permission: 'no-access' },
      { role: 'account_admin', permission: 'no-access' },
      { role: 'account_user', permission: 'no-access' },
    ],
    isPrivate: input.isPrivate ?? true,
  };
}

export function previewCreateDashboard(locationId: string, input: CreateDashboardInput): unknown {
  return { plan: `POST ${BASE}/reporting/dashboards`, body: createBody(locationId, input), note: 'Creates a new dashboard (empty). Add widgets with `dashboard embed`/`dashboard add-widget`.' };
}

/** Create a new (empty) dashboard. */
export async function createDashboard(locationId: string, input: CreateDashboardInput, ctx: DashboardCtx): Promise<{ id: string; title: string; status: number }> {
  const { status, data } = await req('POST', `/reporting/dashboards?locationId=${encodeURIComponent(locationId)}`, createBody(locationId, input), ctx);
  const d = data?.data ?? {};
  return { id: String(d._id ?? d.id ?? ''), title: String(d.title ?? input.title), status };
}

export function previewDeleteDashboard(locationId: string, id: string): unknown {
  return { plan: `DELETE ${BASE}/reporting/dashboards/${id}`, body: { locationId, version: '<current __v, read at runtime>' }, note: 'Permanently deletes this dashboard. Double-confirm before --yes.' };
}

/** Delete a dashboard (reads current version first for the optimistic lock). */
export async function deleteDashboard(locationId: string, id: string, ctx: DashboardCtx): Promise<{ status: number; deleted: boolean }> {
  const cur = await getDashboard(locationId, id, ctx);
  const { status, data } = await req('DELETE', `/reporting/dashboards/${encodeURIComponent(id)}?locationId=${encodeURIComponent(locationId)}`, { locationId, version: cur.version }, ctx);
  return { status, deleted: Boolean(data?.data?.deleted ?? data?.success) };
}

export type EmbedType = 'url' | 'iframe';

export interface EmbedInput {
  title: string;
  type: EmbedType;
  /** the URL (type=url) or the <iframe…> HTML (type=iframe). Stored as objectWidgetOptions.textInput. */
  content: string;
  /** grid size (cells). Defaults to a 6-wide × 8-tall panel. */
  w?: number;
  h?: number;
}

/** Build the object-embed widget + its placement, appended below existing widgets. */
function buildEmbedActivity(locationId: string, detail: DashboardDetail, input: EmbedInput, nowMs: number) {
  const widgetId = oid(nowMs);
  const placementId = oid(nowMs + 1);
  const w = input.w ?? 6;
  const h = input.h ?? 8;
  // place below the current lowest widget
  const bottom = (detail.dashboardWidgets ?? []).reduce((m, dw) => Math.max(m, (dw?.layout?.y ?? 0) + (dw?.layout?.h ?? 0)), 0);
  const widget = {
    chartType: 'objectWidget',
    group: 'object-widgets',
    identifier: 'object-embed',
    module: 'object-widget',
    moduleName: 'Object',
    locationId,
    title: input.title,
    objectWidgetOptions: { title: input.title, type: input.type, textInput: input.content, hideTitle: false },
    layout: { x: 0, y: 0, w, h: 4, minW: 4, minH: 4, noResize: false },
    hasTrimmedFilters: false,
    deleted: false,
    dashboardWidgetId: placementId,
  };
  const newLayoutEntry = { x: 0, y: bottom, w, h, minW: 4, minH: 8, noResize: false, cellHeight: '54px', id: placementId };
  const existingLayout = (detail.dashboardWidgets ?? []).map((dw) => ({ ...dw.layout, id: dw._id }));
  return {
    title: detail.dashboard?.title ?? '',
    activityBuffer: { create: [{ [widgetId]: widget }] },
    layout: [...existingLayout, newLayoutEntry],
    themeConfig: themeOf(detail.dashboard),
    version: detail.version,
  };
}

export function previewAddEmbed(locationId: string, id: string, input: EmbedInput): unknown {
  return {
    plan: `PUT ${BASE}/reporting/dashboards/${id}`,
    widget: { identifier: 'object-embed', title: input.title, type: input.type, textInput: input.content },
    note: `Adds an Embed (${input.type}) tile to dashboard ${id}. The content lives in objectWidgetOptions.textInput.`,
  };
}

/**
 * Add an Embed (iframe/URL) element to a dashboard — the custom-code surface. Reads the current
 * dashboard for layout+version, appends the widget via activityBuffer.create, and PUTs.
 */
export async function addEmbedWidget(locationId: string, id: string, input: EmbedInput, ctx: DashboardCtx): Promise<{ status: number; title: string }> {
  const detail = await getDashboard(locationId, id, ctx);
  const body = buildEmbedActivity(locationId, detail, input, ctx.nowMs);
  const { status } = await req('PUT', `/reporting/dashboards/${encodeURIComponent(id)}?locationId=${encodeURIComponent(locationId)}`, body, ctx);
  return { status, title: input.title };
}

// ── Data widgets (real reporting tiles, not just embeds) ────────────────────
//
// Persisted shapes captured live (reversible capture on throwaways). A data widget renders by
// POSTing its `options` to apiConfig.path. The three chart archetypes differ only in `options`:
//   numeric (total)   → base options
//   donut  (by-X)     → + groupBy {fields:[<dim>], limit, orderBy:'desc'}
//   line   (daily)    → + groupBy {fields:['date'], groupFieldType:'time_series'} + breakdownBy

/** A placed data widget: catalog identity + grid position. */
export interface PlacedDataWidget {
  identifier: string;
  group: string;
  module: string;
  moduleName: string;
  chartType: string;
  title: string;
  apiPath: string;
  options: Record<string, unknown>;
  x: number; y: number; w: number; h: number;
  minW?: number; minH?: number;
}

/** Build one activityBuffer.create entry + its layout placement (live-captured envelope). */
function buildDataWidget(locationId: string, dashboardId: string, p: PlacedDataWidget, nowMs: number, seq: number) {
  const widgetId = oid(nowMs + seq * 2);
  const placementId = oid(nowMs + seq * 2 + 1);
  const widget = {
    chartType: p.chartType,
    group: p.group,
    identifier: p.identifier,
    module: p.module,
    moduleName: p.moduleName,
    locationId,
    title: p.title,
    apiConfig: { path: p.apiPath, method: 'POST' },
    options: p.options,
    externalDataConfig: null,
    version: 0,
    dashboardId,
    dashboardWidgetId: placementId,
    hasTrimmedFilters: false,
    deleted: false,
  };
  const layout = { x: p.x, y: p.y, w: p.w, h: p.h, minW: p.minW ?? 2, minH: p.minH ?? 2, noResize: false, cellHeight: '54px', id: placementId };
  return { create: { [widgetId]: widget }, layout };
}

/** Add N data widgets to an existing dashboard in one save (appends to current layout). */
export async function addDataWidgets(locationId: string, id: string, placed: PlacedDataWidget[], ctx: DashboardCtx): Promise<{ status: number; added: number }> {
  const detail = await getDashboard(locationId, id, ctx);
  const built = placed.map((p, i) => buildDataWidget(locationId, id, p, ctx.nowMs, i));
  const existingLayout = (detail.dashboardWidgets ?? []).map((dw) => ({ ...dw.layout, id: dw._id }));
  const body = {
    title: detail.dashboard?.title ?? '',
    activityBuffer: { create: built.map((b) => b.create) },
    layout: [...existingLayout, ...built.map((b) => b.layout)],
    themeConfig: themeOf(detail.dashboard),
    version: detail.version,
  };
  const { status } = await req('PUT', `/reporting/dashboards/${encodeURIComponent(id)}?locationId=${encodeURIComponent(locationId)}`, body, ctx);
  return { status, added: built.length };
}

// ── Social Planner dashboard (curated, well-visualized) ─────────────────────
//
// All 18 social-planner widgets exist as 6 metric families (posts/impressions/followers/likes/
// comments/shares) × 3 views (total/by-social/daily). Identifiers, groups, fields and the option
// envelope are all live-captured (NOT fabricated). This curates a clean 12-col board.

type SocialVariant = 'total' | 'by-social' | 'daily';

const SOCIAL_API = '/dashboards/leadgen/social-planner';

function socialOptions(field: string, variant: SocialVariant): Record<string, unknown> {
  const base: Record<string, unknown> = {
    aggregations: [{ operator: 'sum', field }],
    dateProperty: 'date',
    comparisonDateProperty: 'dashboard_comparison_date_range',
    dateRangeOverride: { operator: 'dashboard_date_range' },
    filters: [{ group: 'OR', filters: [] }],
  };
  if (variant === 'by-social') base.groupBy = { fields: ['socialAccountId'], limit: 10, orderBy: 'desc' };
  if (variant === 'daily') { base.groupBy = { fields: ['date'], limit: null, orderBy: null, groupFieldType: 'time_series' }; base.breakdownBy = 'daily'; }
  return base;
}

function socialWidget(identifier: string, group: string, chartType: string, title: string, field: string, variant: SocialVariant, x: number, y: number, w: number, h: number, minW: number, minH: number): PlacedDataWidget {
  return { identifier, group, module: 'leadgen-social-planner', moduleName: 'Social Planner', chartType, title, apiPath: SOCIAL_API, options: socialOptions(field, variant), x, y, w, h, minW, minH };
}

/** The curated 16-widget Social Media board: KPI row + per-metric detail (donuts + daily trends). */
function socialBoard(): PlacedDataWidget[] {
  const G = (m: string) => `leadgen-social-planner-${m}`;
  const num = (id: string, g: string, t: string, f: string, x: number) => socialWidget(id, g, 'numeric', t, f, 'total', x, 0, 2, 4, 2, 2);
  const donut = (id: string, g: string, t: string, f: string, x: number, y: number) => socialWidget(id, g, 'donut', t, f, 'by-social', x, y, 6, 7, 5, 3);
  const line = (id: string, g: string, t: string, f: string, x: number, y: number) => socialWidget(id, g, 'line', t, f, 'daily', x, y, 6, 7, 5, 4);
  return [
    // KPI row (y0): one numeric per metric family
    num('leadgen-social-planner-total-posts', G('posts'), 'Total posts', 'posts', 0),
    num('leadgen-social-planner-total-impressions', G('impressions'), 'Total impressions', 'impressions', 2),
    num('leadgen-social-planner-total-followers', G('followers'), 'Followers', 'followers', 4),
    num('leadgen-social-planner-total-likes', G('likes'), 'Total likes', 'likes', 6),
    num('leadgen-social-planner-total-comments', G('comments'), 'Total comments', 'comments', 8),
    num('leadgen-social-planner-total-shares', G('shares'), 'Total shares', 'shares', 10),
    // Posts (y4): by-social donut + daily trend line
    donut('leadgen-social-planner-posts-by-social', G('posts'), 'Posts by social', 'posts', 0, 4),
    line('leadgen-social-planner-daily-post-count', G('posts'), 'Daily post count', 'posts', 6, 4),
    // Impressions (y11)
    donut('leadgen-social-planner-impressions-by-social', G('impressions'), 'Impressions by social', 'impressions', 0, 11),
    line('leadgen-social-planner-daily-impressions', G('impressions'), 'Daily impressions', 'impressions', 6, 11),
    // Followers (y18)
    donut('leadgen-social-planner-followers-by-social', G('followers'), 'Followers by social', 'followers', 0, 18),
    line('leadgen-social-planner-daily-followers', G('followers'), 'Daily followers', 'followers', 6, 18),
    // Engagement (y25): likes + comments donuts
    donut('leadgen-social-planner-likes-by-social', G('likes'), 'Likes by social', 'likes', 0, 25),
    donut('leadgen-social-planner-comments-by-social', G('comments'), 'Comments by social', 'comments', 6, 25),
    // Shares (y32): donut + daily
    donut('leadgen-social-planner-shares-by-social', G('shares'), 'Shares by social', 'shares', 0, 32),
    line('leadgen-social-planner-daily-shares', G('shares'), 'Daily shares', 'shares', 6, 32),
  ];
}

export function previewBuildSocial(locationId: string, title: string): unknown {
  const board = socialBoard();
  return {
    plan: `POST ${BASE}/reporting/dashboards (create "${title}")  →  PUT …/{id} (add ${board.length} widgets)`,
    title,
    widgets: board.map((w) => `${w.title} [${w.chartType}]`),
    note: `Builds a ${board.length}-widget Social Media dashboard (Social Planner data) — KPI row + per-metric donuts & daily trends.`,
  };
}

/** Create a new dashboard and populate it with the curated Social Media board (one create + one save). */
export async function buildSocialDashboard(locationId: string, title: string, ctx: DashboardCtx): Promise<{ id: string; title: string; added: number }> {
  const created = await createDashboard(locationId, { title, isPrivate: true }, ctx);
  const board = socialBoard();
  const { added } = await addDataWidgets(locationId, created.id, board, ctx);
  return { id: created.id, title: created.title, added };
}

/**
 * Rename a dashboard (title-only save; preserves layout + widgets).
 */
export async function renameDashboard(locationId: string, id: string, title: string, ctx: DashboardCtx): Promise<{ status: number }> {
  const detail = await getDashboard(locationId, id, ctx);
  const layout = (detail.dashboardWidgets ?? []).map((dw) => ({ ...dw.layout, id: dw._id }));
  const body = {
    title,
    activityBuffer: {},
    layout,
    themeConfig: themeOf(detail.dashboard),
    version: detail.version,
  };
  const { status } = await req('PUT', `/reporting/dashboards/${encodeURIComponent(id)}?locationId=${encodeURIComponent(locationId)}`, body, ctx);
  return { status };
}
