/**
 * Tier-2 workflow TRIGGER management + publish/unpublish.
 *
 * Discovered + live-verified from the user's own session (a master-snapshot location):
 *   GET    /workflow/{loc}/trigger?workflowId={id}   → [ {id, type, name, active, …} ]
 *   DELETE /workflow/{loc}/trigger/{id}              → removes one trigger
 *   POST   /workflow/{loc}/trigger                   → create (see buildTriggerBody in inject.ts)
 *   PUT    /workflow/{loc}/{id}  (full object, status flipped) → publish / unpublish
 *
 * WHY: `persistSteps` (inject.ts) re-POSTs triggers on every update, so repeated
 * `workflow update` calls accumulate DUPLICATE triggers. These helpers let callers list,
 * dedupe, and delete triggers, and flip publish state (the internal API has no dedicated
 * /publish or /status endpoint — a full-object PUT with a changed `status` is the only way,
 * and it also unpublishes, which the workflow-builder PUT path does NOT).
 */
import { internalRequest, resolveInternalToken, isExpired, Tier2AuthError } from './client.js';

export interface WfCtx {
  account?: string;
  token?: string;
  nowMs: number;
}

export interface WorkflowTrigger {
  id: string;
  type: string;
  name?: string;
  active?: boolean;
  [k: string]: unknown;
}

function requireToken(ctx: WfCtx): string {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth login`/`auth refresh`, or set GHL_INTERNAL_TOKEN.');
  if (isExpired(token, ctx.nowMs)) throw new Tier2AuthError('Tier-2 token expired — run `rlu-ghl auth refresh`.');
  return token;
}

/** List a workflow's triggers (separate collection from the step templates). */
export async function listWorkflowTriggers(locationId: string, workflowId: string, ctx: WfCtx): Promise<WorkflowTrigger[]> {
  const token = requireToken(ctx);
  const data = (await internalRequest(
    'GET',
    `/workflow/${encodeURIComponent(locationId)}/trigger?workflowId=${encodeURIComponent(workflowId)}`,
    undefined,
    { token, nowMs: ctx.nowMs },
  )) as WorkflowTrigger[] | { triggers?: WorkflowTrigger[] };
  return Array.isArray(data) ? data : (data.triggers ?? []);
}

/** Delete one trigger by id. */
export async function deleteWorkflowTrigger(locationId: string, triggerId: string, ctx: WfCtx): Promise<void> {
  const token = requireToken(ctx);
  await internalRequest('DELETE', `/workflow/${encodeURIComponent(locationId)}/trigger/${encodeURIComponent(triggerId)}`, undefined, {
    token,
    nowMs: ctx.nowMs,
  });
}

/**
 * Collapse duplicate triggers to one per `type` (keeps the last = newest). Returns the number
 * removed. Fixes the accumulation caused by repeated `workflow update` calls.
 */
export async function dedupeWorkflowTriggers(locationId: string, workflowId: string, ctx: WfCtx): Promise<{ removed: number; kept: WorkflowTrigger[] }> {
  const triggers = await listWorkflowTriggers(locationId, workflowId, ctx);
  const byType = new Map<string, WorkflowTrigger[]>();
  for (const t of triggers) {
    const arr = byType.get(t.type) ?? [];
    arr.push(t);
    byType.set(t.type, arr);
  }
  let removed = 0;
  const kept: WorkflowTrigger[] = [];
  for (const arr of byType.values()) {
    kept.push(arr[arr.length - 1]);
    for (const dupe of arr.slice(0, -1)) {
      await deleteWorkflowTrigger(locationId, dupe.id, ctx);
      removed++;
    }
  }
  return { removed, kept };
}

/**
 * Flip a workflow's published state via a full-object PUT (the only mechanism — there is no
 * /publish or /status endpoint, and the builder's PUT does not unpublish). Preserves steps.
 */
export async function setWorkflowStatus(
  locationId: string,
  workflowId: string,
  status: 'draft' | 'published',
  ctx: WfCtx,
): Promise<{ status: string }> {
  const token = requireToken(ctx);
  const got = (await internalRequest('GET', `/workflow/${encodeURIComponent(locationId)}/${workflowId}`, undefined, {
    token,
    nowMs: ctx.nowMs,
  })) as Record<string, unknown>;
  const wf = ((got.workflow as Record<string, unknown>) ?? got) as Record<string, unknown>;
  if (wf.status === status) return { status };
  wf.status = status;
  const saved = (await internalRequest('PUT', `/workflow/${encodeURIComponent(locationId)}/${workflowId}`, wf, {
    token,
    nowMs: ctx.nowMs,
  })) as Record<string, unknown>;
  const savedWf = ((saved.workflow as Record<string, unknown>) ?? saved) as Record<string, unknown>;
  return { status: String(savedWf.status ?? status) };
}
