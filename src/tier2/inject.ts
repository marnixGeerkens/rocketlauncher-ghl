/**
 * Tier-2 workflow INJECTOR — build a workflow WITH steps + triggers, programmatically.
 *
 * Mechanism (reverse-engineered from the user's own session; see references/internal-api.md):
 *   1. POST /workflow/{loc}                      → create draft, returns { id }
 *   2. GET  /workflow/{loc}/{id}                  → full object incl. current `version`
 *   3. POST /workflow/{loc}/trigger  (per trigger)→ persist triggers (NOT via auto-save)
 *   4. PUT  /workflow/{loc}/{id}/auto-save        → persist STEPS: workflowData.templates (a
 *                                                   linked list) + `version`. The backend writes
 *                                                   them to Firebase server-side (client writes 403).
 *
 * Steps are a linked list: each { id, order, type, name, next, attributes }. `type` is one of the
 * 64 catalog actions; `attributes` defaults come from the bundled action-configs and are merged
 * with caller overrides. Triggers use the captured trigger body shape.
 */
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  INTERNAL_BASE,
  buildHeaders,
  decodeJwt,
  internalRequest,
  isExpired,
  resolveInternalToken,
  Tier2AuthError,
} from './client.js';
import { validateTypes } from './catalog.js';
import { buildCondition, type ConditionSpec } from './builder.js';

// CommonJS output → __dirname available (matches ai-builder.ts).
let ACTION_CONFIGS: Record<string, { type?: string; name?: string; attributes?: Record<string, unknown> }> | undefined;
function actionConfigs(): Record<string, { type?: string; name?: string; attributes?: Record<string, unknown> }> {
  if (!ACTION_CONFIGS) {
    try {
      ACTION_CONFIGS = JSON.parse(readFileSync(join(__dirname, 'data', 'action-configs.json'), 'utf8'));
    } catch {
      ACTION_CONFIGS = {};
    }
  }
  return ACTION_CONFIGS!;
}

/** A step the caller wants to inject. `attributes` are merged over the catalog action defaults. */
export interface StepInput {
  type: string;
  name?: string;
  attributes?: Record<string, unknown>;
  /**
   * For an `if_else` step ONLY: the branches it routes into. Each branch carries its own ordered
   * sub-list of steps. The flattener wires each branch id to a native marker, which routes
   * to its action chain (captured from GHL's editor on 2026-09-05).
   * Branches are terminal (each sub-list ends at `an omitted next`); contacts that match no branch fall
   * through the auto "None" branch. Convergence (branches re-joining a shared downstream step) is
   * NOT yet verified — keep continuation steps inside each branch.
   */
  branches?: BranchStepSpec[];
}

/** One branch of an `if_else`: a name, an AND/OR condition group, and the steps it runs. */
export interface BranchStepSpec {
  name: string;
  /** how the conditions combine: 'and' (all) or 'or' (any). Default 'and'. */
  match?: 'and' | 'or';
  conditions: ConditionSpec[];
  /** Run when no conditional branch matches. */
  otherwise?: boolean;
  /** the ordered steps that run when this branch matches (terminal — each branch is its own path). */
  steps: StepInput[];
}

/** A trigger the caller wants to attach. Defaults match the captured trigger body. */
export interface TriggerInput {
  type: string;
  name?: string;
  conditions?: unknown[];
  filters?: unknown[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
}

export interface InjectWorkflowInput {
  name: string;
  status?: 'draft' | 'published';
  steps: StepInput[];
  triggers?: TriggerInput[];
  /** Optional folder (directory) id — places the workflow in that folder via `parentId`. */
  folderId?: string;
}

export interface InjectCtx {
  account?: string;
  token?: string;
  nowMs: number;
}

/** Internal template-step shape persisted to Firebase. */
export interface TemplateStep {
  id: string;
  order: number;
  type: string;
  name: string;
  /** Omitted entirely on the terminal step — the publish validator rejects an explicit null. */
  next?: string | string[] | null;
  nodeType?: string;
  cat?: string;
  sibling?: string[];
  comments?: unknown[];
  /** The node this step hangs off. The publish validator rejects any step reachable via `next`
   *  (or via a branch id) that does not name its predecessor here. */
  parentKey: string | null;
  parent?: string;
  attributes: Record<string, unknown>;
}

/**
 * Finish a template step: attach `parentKey` (publish 400s without it) and DROP a null `next`
 * (publish 400s on `"next": null` — the terminal step must simply omit the key).
 */
function withParent(step: Omit<TemplateStep, 'parentKey'>, parentId: string | null): TemplateStep {
  const out: TemplateStep = { ...step, parentKey: parentId };
  if (out.next === null || out.next === undefined) delete out.next;
  return out;
}

/** Build the ordered, linked template list from caller steps (assigns ids, order, next). */
export function buildTemplates(steps: StepInput[]): TemplateStep[] {
  const configs = actionConfigs();
  const ids = steps.map(() => randomUUID());
  return steps.map((s, i) => {
    const cfg = configs[s.type] || {};
    const base = cfg.attributes ? JSON.parse(JSON.stringify(cfg.attributes)) : { type: s.type };
    return withParent(
      {
        id: ids[i],
        order: i,
        type: s.type,
        name: s.name || cfg.name || s.type,
        next: i < steps.length - 1 ? ids[i + 1] : null,
        attributes: { ...base, ...(s.attributes ?? {}) },
      },
      i > 0 ? ids[i - 1] : null,
    );
  });
}

/** Native GHL branch graph, captured and visually verified on 2026-09-05.
 * Condition next[] points to marker nodes; each marker points to its action chain.
 * Branches terminate independently. Convergence and nested branches are not supported.
 */
export function buildBranchedTemplates(steps: StepInput[]): TemplateStep[] {
  const index = steps.findIndex(s => s.branches?.length);
  if (index < 0) return buildTemplates(steps);
  const condition = steps[index];
  if (condition.type !== 'if_else') throw new Error("only an 'if_else' step may carry branches");
  if (index !== steps.length - 1) throw new Error('a branched if_else must be the LAST top-level step');
  const explicit = condition.branches!.filter(b => !b.otherwise);
  const fallbacks = condition.branches!.filter(b => b.otherwise);
  if (!explicit.length || fallbacks.length > 1) throw new Error('Need a conditional branch and at most one otherwise branch');
  for (const branch of condition.branches!) {
    if (!branch.steps?.length) throw new Error('branch "' + branch.name + '" has no steps');
    if (branch.steps.some(s => s.branches?.length)) throw new Error('Nested branching is not yet verified');
  }
  const rootId = randomUUID();
  const prefix = buildTemplates(steps.slice(0,index));
  if(prefix.length) prefix[prefix.length-1].next=rootId;
  const fallback = fallbacks[0] || {name: String(condition.attributes?.noneBranchName || 'None'), conditions:[], steps:[]};
  const plans = [...explicit,fallback].map(branch=>({branch,id:randomUUID()}));
  const ids = plans.map(p=>p.id);
  const root: TemplateStep = {
    id:rootId,order:index,type:'if_else',name:'yes',cat:'conditions',nodeType:'condition-node',
    parentKey:prefix.at(-1)?.id || null,next:ids,comments:[],
    attributes:{...condition.attributes,currentRecipeType:'CUSTOM',if:true,operator:'and',version:2,
      conditionName:condition.name || 'Condition',noneBranchName:fallback.name,
      branches:plans.slice(0,-1).map(({branch,id})=>({id,name:branch.name,operator:branch.match || 'and',segments:[{operator:branch.match || 'and',conditions:branch.conditions.map(buildCondition)}]}))}
  };
  const out=[...prefix,root];
  plans.forEach(({branch,id},i)=>{
    const children=buildTemplates(branch.steps);
    children.forEach((child,n)=>{child.order=index+2+n;if(n===0)child.parentKey=id;});
    const otherwise=i===plans.length-1;
    out.push({id,parent:rootId,parentKey:rootId,order:index+1,type:'if_else',name:branch.name,cat:'conditions',
      nodeType:otherwise?'branch-no':'branch-yes',sibling:ids.filter(other=>other!==id),comments:[],
      attributes:otherwise?{else:true}:{if:false,conditionName:'Condition',operator:'and',branches:[]},
      ...(children.length?{next:children[0].id}:{})},...children);
  });
  return out;
}

/** Build the captured trigger body for POST /workflow/{loc}/trigger. */
export function buildTriggerBody(workflowId: string, locationId: string, t: TriggerInput): Record<string, unknown> {
  const { type, name, conditions, filters, ...rest } = t;
  return {
    status: 'draft',
    workflowId,
    schedule_config: {},
    conditions: conditions ?? [],
    ...(filters ? { filters } : {}),
    type,
    // UI-created triggers carry masterType 'internal' + workflowsTriggerType
    // 'INTERNAL' + belongs_to 'workflow'. 'highlevel'/'marketplace' make GHL
    // refuse to publish ("Master Type has an invalid value") and never fire.
    masterType: 'internal',
    workflowsTriggerType: 'INTERNAL',
    belongs_to: 'workflow',
    name: name || type,
    actions: [{ workflow_id: workflowId, type: 'add_to_workflow' }],
    active: false,
    id: randomUUID(),
    location_id: locationId,
    ...rest,
  };
}

function requireToken(ctx: InjectCtx): string {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) {
    throw new Error('No Tier-2 token available. Run `rlu-ghl auth login` to harvest one, or set GHL_INTERNAL_TOKEN.');
  }
  if (isExpired(token, ctx.nowMs)) {
    throw new Tier2AuthError('Tier-2 session token expired — re-run `rlu-ghl auth login` to refresh.');
  }
  return token;
}

export interface InjectResult {
  workflowId: string;
  version: number;
  stepCount: number;
  triggerCount: number;
  steps: Array<{ order: number; type: string; name: string }>;
  url: string;
  /** True when the steps were read back from Firebase and matched. */
  verified: boolean;
}

/**
 * Build a draft workflow object, mirroring the captured create body. `companyId`/`companyAge`
 * come from the harvested JWT context when available (optional — the backend fills defaults).
 */
function createBody(name: string, status: string, updatedBy: string, parentId: string | null = null): Record<string, unknown> {
  return {
    name,
    status,
    parentId,
    updatedBy,
    modifiedSteps: [],
    deletedSteps: [],
    createdSteps: [],
    senderAddress: {},
    stopOnResponse: false,
    allowMultiple: true,
    allowMultipleOpportunity: true,
    autoMarkAsRead: false,
    eventStartDate: '',
    timezone: '',
    workflowData: { templates: [] },
    triggersChanged: false,
  };
}

/**
 * Persist a set of template steps (+ optional triggers) into an EXISTING workflow:
 * GET version → POST each trigger → PUT auto-save the templates. Returns the new version +
 * Firebase verification. Shared by injectWorkflow() and the AI-builder persistence path.
 */
export async function persistSteps(
  locationId: string,
  workflowId: string,
  name: string,
  templates: TemplateStep[],
  triggers: TriggerInput[],
  ctx: InjectCtx,
): Promise<{ version: number; verified: boolean; fileUrl: string }> {
  const token = requireToken(ctx);
  const internal = { token, nowMs: ctx.nowMs };

  const got = (await internalRequest(
    'GET',
    `/workflow/${encodeURIComponent(locationId)}/${workflowId}`,
    undefined,
    internal,
  )) as Record<string, unknown>;
  const full = ((got.workflow as Record<string, unknown>) ?? got) as Record<string, unknown>;
  const version = Number(full.version ?? 1);

  // Only add triggers whose `type` isn't already attached — persistSteps runs on every update,
  // so blindly POSTing would accumulate duplicate triggers. (Fresh injects have none, so all add.)
  if (triggers.length) {
    const existing = (await internalRequest(
      'GET',
      `/workflow/${encodeURIComponent(locationId)}/trigger?workflowId=${encodeURIComponent(workflowId)}`,
      undefined,
      internal,
    )) as Array<{ type?: string }>;
    // An unavailable/malformed list is not evidence that adding triggers is safe.
    if (!Array.isArray(existing) || existing.some(t => !t || typeof t.type !== 'string')) {
      throw new Error('Invalid trigger list; refusing to add potentially duplicate triggers');
    }
    const present = new Set(existing.map((t) => t.type));
    for (const t of triggers) {
      if (present.has(t.type)) continue;
      await internalRequest(
        'POST',
        `/workflow/${encodeURIComponent(locationId)}/trigger`,
        buildTriggerBody(workflowId, locationId, t),
        internal,
      );
      present.add(t.type);
    }
  }

  const autoSaveBody = {
    ...full,
    name,
    workflowData: { templates },
    createdSteps: templates.map((s) => s.id),
    modifiedSteps: [],
    deletedSteps: [],
    isAutoSave: true,
    autoSaveSession: randomUUID(),
    version,
  };
  const saved = (await internalRequest(
    'PUT',
    `/workflow/${encodeURIComponent(locationId)}/${workflowId}/auto-save`,
    autoSaveBody,
    internal,
  )) as Record<string, unknown>;
  const savedWf = ((saved.workflow as Record<string, unknown>) ?? saved) as Record<string, unknown>;
  const newVersion = Number(savedWf.version ?? version + 1);

  let verified = false;
  const fileUrl = String(savedWf.fileUrl ?? full.fileUrl ?? '');
  if (fileUrl) {
    const persisted = await readWorkflowSteps(fileUrl);
    // Compare the payload we actually sent, including links and attributes, not just its size.
    // shortcut: strict comparison may reject provider normalization; relax only with captured evidence.
    verified = isDeepStrictEqual(persisted, JSON.parse(JSON.stringify(templates)));
  }
  return { version: newVersion, verified, fileUrl };
}

/**
 * Normalize AI-plan actions (from the AI builder's `workflow:complete`) into clean TemplateSteps.
 * The AI already provides id/type/name/next/attributes/order; we keep those and re-link `next`
 * by order to be safe (the AI sometimes points `next` at ids we re-key).
 */
export function templatesFromActions(
  actions: Array<{ id?: string; type: string; name?: string; next?: string | null; order?: number; attributes?: Record<string, unknown> }>,
): TemplateStep[] {
  const sorted = [...actions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const ids = sorted.map((a) => a.id || randomUUID());
  return sorted.map((a, i) =>
    withParent(
      {
        id: ids[i],
        order: i,
        type: a.type,
        name: a.name || a.type,
        next: i < sorted.length - 1 ? ids[i + 1] : null,
        attributes: a.attributes ?? {},
      },
      i > 0 ? ids[i - 1] : null,
    ),
  );
}

/** Read the persisted steps straight from the workflow's Firebase fileUrl (no auth needed). */
export async function readWorkflowSteps(fileUrl: string): Promise<TemplateStep[]> {
  const res = await fetch(fileUrl);
  if (!res.ok) return [];
  try {
    const data = JSON.parse(await res.text());
    return Array.isArray(data?.templates) ? (data.templates as TemplateStep[]) : [];
  } catch {
    return [];
  }
}

/**
 * Inject a full workflow (steps + triggers) and verify the steps persisted to Firebase.
 * This is the capability the public API cannot do.
 */
export async function injectWorkflow(
  locationId: string,
  input: InjectWorkflowInput,
  ctx: InjectCtx,
): Promise<InjectResult> {
  if (!input.steps?.length) throw new Error('inject requires at least one step.');
  // Compile before creating anything: invalid branches must not leave an empty workflow.
  const templates = buildBranchedTemplates(input.steps);
  const token = requireToken(ctx);
  const claims = decodeJwt(token);
  const updatedBy = (claims?.authClassId as string) || '';
  const internal = { token, nowMs: ctx.nowMs };

  // 1) create draft (optionally inside a folder via parentId)
  const created = (await internalRequest(
    'POST',
    `/workflow/${encodeURIComponent(locationId)}`,
    createBody(input.name, input.status ?? 'draft', updatedBy, input.folderId ?? null),
    internal,
  )) as Record<string, unknown>;
  const workflowId = String(
    created.id ?? (created.workflow as Record<string, unknown>)?.id ?? created._id ?? '',
  );
  if (!workflowId) throw new Error(`Could not determine new workflow id (got ${JSON.stringify(created).slice(0, 200)}).`);

  // 2-4) triggers + auto-save the steps (persists workflowData.templates to Firebase server-side)
  const triggers = input.triggers ?? [];
  const { version: newVersion, verified } = await persistSteps(
    locationId,
    workflowId,
    input.name,
    templates,
    triggers,
    { ...ctx, token },
  ).catch((cause: unknown) => {
    throw Object.assign(new Error(`Workflow ${workflowId} was created but setup failed: ${(cause as Error)?.message || String(cause)}. Inspect it before retrying.`), { workflowId });
  });

  return {
    workflowId,
    version: newVersion,
    stepCount: templates.length,
    triggerCount: triggers.length,
    steps: templates.map((s) => ({ order: s.order, type: s.type, name: s.name })),
    url: `https://app.gohighlevel.com/v2/location/${locationId}/automation/workflow/${workflowId}`,
    verified,
  };
}

export interface UpdateWorkflowInput {
  /** New step list — REPLACES the workflow's existing steps. */
  steps: StepInput[];
  /** Optional new name. */
  name?: string;
  /** Optional triggers to ADD (existing triggers are kept; these are appended). */
  triggers?: TriggerInput[];
}

/**
 * Replace an existing workflow's steps (and optionally rename / add triggers). Reuses the same
 * auto-save persistence path — the backend swaps `workflowData.templates` wholesale. Verified by
 * reading the Firebase fileUrl back. This is the "edit the workflow" capability.
 */
export async function updateWorkflow(
  locationId: string,
  workflowId: string,
  input: UpdateWorkflowInput,
  ctx: InjectCtx,
): Promise<InjectResult> {
  if (!workflowId) throw new Error('update requires a workflowId.');
  if (!input.steps?.length) throw new Error('update requires at least one step.');
  const token = requireToken(ctx);
  const templates = buildBranchedTemplates(input.steps);
  const triggers = input.triggers ?? [];
  // Use the current name if none supplied (persistSteps writes `name`, so read it first).
  const got = (await internalRequest(
    'GET',
    `/workflow/${encodeURIComponent(locationId)}/${workflowId}`,
    undefined,
    { token, nowMs: ctx.nowMs },
  )) as Record<string, unknown>;
  const full = ((got.workflow as Record<string, unknown>) ?? got) as Record<string, unknown>;
  const name = input.name || String(full.name ?? 'Workflow');

  const { version, verified } = await persistSteps(locationId, workflowId, name, templates, triggers, {
    ...ctx,
    token,
  });
  return {
    workflowId,
    version,
    stepCount: templates.length,
    triggerCount: triggers.length,
    steps: templates.map((s) => ({ order: s.order, type: s.type, name: s.name })),
    url: `https://app.gohighlevel.com/v2/location/${locationId}/automation/workflow/${workflowId}`,
    verified,
  };
}

/** Dry-run preview: the create body + planned steps/triggers, token redacted, nothing sent. */
export function previewInject(locationId: string, input: InjectWorkflowInput, ctx: InjectCtx): unknown {
  const token = ctx.token || resolveInternalToken(ctx.account);
  const claims = token ? decodeJwt(token) : undefined;
  const templates = buildBranchedTemplates(input.steps);
  // Validate step types against the builder catalog (unknown ≠ invalid — could be an app/ISV action).
  const { unknown } = validateTypes(input.steps.map((s) => s.type));
  return {
    plan: {
      create: `POST ${INTERNAL_BASE}/workflow/${locationId}`,
      triggers: (input.triggers ?? []).map((t) => `POST /workflow/${locationId}/trigger (${t.type})`),
      autoSave: `PUT /workflow/${locationId}/{id}/auto-save  (${templates.length} steps)`,
    },
    name: input.name,
    steps: templates.map((s) => ({ order: s.order, type: s.type, name: s.name, next: s.next ? '→' : 'end' })),
    triggers: (input.triggers ?? []).map((t) => ({ type: t.type, name: t.name ?? t.type })),
    ...(unknown.length
      ? { warnings: [`${unknown.length} step type(s) not in the static catalog: ${unknown.join(', ')} — verify the key (try \`rlu-ghl workflow describe <type>\` or \`rlu-ghl apps actions\`). inject will still attempt them.`] }
      : {}),
    auth: { header: 'authorization: Bearer «redacted»', user: claims?.authClassId ?? '(from harvested token)' },
  };
}
