/**
 * Tier-2 workflow create/list against the internal backend.
 * Body shape is modeled on a real capture from the user's own session (see
 * skills/rlu-ghl/references/internal-api.md). Empty trigger/step arrays = an empty draft workflow.
 */
import {
  decodeJwt,
  internalRequest,
  previewRequest,
  resolveInternalToken,
  type InternalContext,
} from './client.js';

export interface CreateWorkflowInput {
  name: string;
  status?: 'draft' | 'published';
  /** GHL user id used as updatedBy. Defaults to the JWT's authClassId. */
  updatedBy?: string;
  /** Agency/company id (not in the JWT — pass it or set GHL_COMPANY_ID). */
  companyId?: string;
  companyAge?: number;
  /** Trigger objects to seed the workflow (goes into newTriggers[]). */
  triggers?: unknown[];
  /** Escape hatch: merge arbitrary extra fields into the body. */
  extra?: Record<string, unknown>;
}

export function workflowPath(locationId: string): string {
  return `/workflow/${encodeURIComponent(locationId)}`;
}

/** Build the create request body from the captured schema. */
export function buildCreateBody(input: CreateWorkflowInput, token: string): Record<string, unknown> {
  const claims = decodeJwt(token);
  const updatedBy = input.updatedBy || (claims?.authClassId as string) || '';
  const companyId = input.companyId || process.env.GHL_COMPANY_ID || undefined;
  const triggers = input.triggers ?? [];
  return {
    name: input.name,
    status: input.status ?? 'draft',
    parentId: null,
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
    timezone: 'account',
    workflowData: { templates: [] },
    triggersChanged: triggers.length > 0,
    oldTriggers: [],
    newTriggers: triggers,
    ...(companyId ? { company_id: companyId } : {}),
    ...(input.companyAge != null ? { company_age: input.companyAge } : {}),
    ...(input.extra ?? {}),
  };
}

export interface WorkflowCtx {
  account?: string;
  nowMs: number;
  /** Explicit token override (else resolved from env/harvested session). */
  token?: string;
}

function requireToken(ctx: WorkflowCtx): string {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) {
    throw new Error(
      'No Tier-2 token available. Run `rlu-ghl auth login` to harvest one, or set GHL_INTERNAL_TOKEN.',
    );
  }
  return token;
}

/** Dry-run preview of the create request (token redacted, nothing sent). */
export function previewCreate(locationId: string, input: CreateWorkflowInput, ctx: WorkflowCtx): unknown {
  const token = ctx.token || resolveInternalToken(ctx.account);
  const body = buildCreateBody(input, token ?? '');
  return previewRequest('POST', workflowPath(locationId), body, token);
}

export async function createWorkflow(
  locationId: string,
  input: CreateWorkflowInput,
  ctx: WorkflowCtx,
): Promise<unknown> {
  const token = requireToken(ctx);
  const internal: InternalContext = { token, nowMs: ctx.nowMs };
  const body = buildCreateBody(input, token);
  return internalRequest('POST', workflowPath(locationId), body, internal);
}

export async function listWorkflows(locationId: string, ctx: WorkflowCtx): Promise<unknown> {
  const token = requireToken(ctx);
  const internal: InternalContext = { token, nowMs: ctx.nowMs };
  return internalRequest('GET', workflowPath(locationId), undefined, internal);
}

/** Destructive: permanently delete a workflow. DELETE /workflow/{loc}/{workflowId}. */
export async function deleteWorkflow(
  locationId: string,
  workflowId: string,
  ctx: WorkflowCtx,
): Promise<unknown> {
  if (!workflowId) throw new Error('delete_workflow requires a workflowId.');
  const token = requireToken(ctx);
  const internal: InternalContext = { token, nowMs: ctx.nowMs };
  return internalRequest('DELETE', `${workflowPath(locationId)}/${encodeURIComponent(workflowId)}`, undefined, internal);
}
