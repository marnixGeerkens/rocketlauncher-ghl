/**
 * Tier-2 AI Workflow Builder client.
 *
 * Drives GHL's built-in "Build with AI" via its API (discovered by capture):
 *   POST /workflow/{loc}/v3/ai/build-workflow?locationId={loc}   (SSE stream)
 *   POST /workflow/{loc}/v3/ai/message                            (answer clarifications)
 * Send a natural-language prompt; the builder streams back thinking / progress / clarification /
 * workflow events. This is the robust path to rich workflows — no reverse-engineering each step.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INTERNAL_BASE, buildHeaders, isExpired, Tier2AuthError, resolveInternalToken } from './client.js';

// Output is CommonJS (no "type":"module"), so __dirname is available — matches the rest of the repo.
let ACTION_CONFIGS: Record<string, unknown> | undefined;
function actionConfigs(): Record<string, unknown> {
  if (!ACTION_CONFIGS) {
    try {
      ACTION_CONFIGS = JSON.parse(readFileSync(join(__dirname, 'data', 'action-configs.json'), 'utf8'));
    } catch {
      ACTION_CONFIGS = {};
    }
  }
  return ACTION_CONFIGS!;
}

export interface WorkflowEvent {
  type: string;
  payload?: Record<string, unknown>;
}

/** A persistable action from the AI plan — already in template form (id/type/name/next/attributes). */
export interface AiPlanAction {
  id: string;
  type: string;
  name?: string;
  next?: string | null;
  order?: number;
  attributes?: Record<string, unknown>;
  [k: string]: unknown;
}
export interface AiPlanTrigger {
  type: string;
  name?: string;
  filters?: unknown[];
  conditions?: unknown[];
  [k: string]: unknown;
}
/** The structured plan the AI builder produced (from the `workflow:complete` event). */
export interface AiPlan {
  actions: AiPlanAction[];
  triggers: AiPlanTrigger[];
  name?: string;
  settings?: Record<string, unknown>;
}

export interface AiBuildResult {
  sessionId: string;
  events: WorkflowEvent[];
  clarifications: string[];
  progress: string[];
  /** The final workflow plan if the stream produced one (actions + triggers, ready to persist). */
  plan?: AiPlan;
  raw: string;
}

/** Parse a text/event-stream body into structured workflow events. */
export function parseSse(body: string): WorkflowEvent[] {
  const events: WorkflowEvent[] = [];
  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const json = trimmed.slice(5).trim();
    if (!json || json === '[DONE]') continue;
    try {
      const outer = JSON.parse(json);
      // GHL wraps the real event as a JSON string in outer.data
      if (outer.type === 'data-workflow-event' && typeof outer.data === 'string') {
        const inner = JSON.parse(outer.data);
        events.push({ type: inner.type, payload: inner.payload });
      } else {
        events.push({ type: outer.type, payload: outer.data });
      }
    } catch {
      /* skip malformed lines */
    }
  }
  return events;
}

export interface AiBuildCtx {
  account?: string;
  token?: string;
  nowMs: number;
  /** Existing workflow to build into — the AI session is keyed to it (v3-{workflowId}-{loc}). */
  workflowId: string;
}

export async function buildWorkflowAI(
  locationId: string,
  userRequest: string,
  ctx: AiBuildCtx,
): Promise<AiBuildResult> {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth login` or set GHL_INTERNAL_TOKEN.');
  if (isExpired(token, ctx.nowMs)) throw new Tier2AuthError('Tier-2 token expired — re-run `rlu-ghl auth login`.');

  // The backend extracts the target workflowId from the sessionId.
  const sessionId = `v3-${ctx.workflowId}-${locationId}`;
  const body = {
    sessionId,
    userRequest,
    state: {
      workflow: { actions: [], triggers: [] },
      availableActions: [],
      availableTriggers: [],
      actionConfigs: actionConfigs(),
      workflowName: '',
      isBuildWithAIEnabled: true,
      chatOnly: false,
    },
  };

  const url = `${INTERNAL_BASE}/workflow/${encodeURIComponent(locationId)}/v3/ai/build-workflow?locationId=${encodeURIComponent(locationId)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...buildHeaders(token),
      accept: 'text/event-stream',
      'x-workflow-id': ctx.workflowId, // the builder reads the target workflow from this header
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401 || res.status === 403) {
    throw new Tier2AuthError(`AI builder auth rejected (HTTP ${res.status}). Re-login.`);
  }
  const raw = await res.text();
  if (!res.ok) throw new Error(`AI builder HTTP ${res.status}: ${raw.slice(0, 300)}`);

  const events = parseSse(raw);
  const clarifications: string[] = [];
  const progress: string[] = [];
  let plan: AiPlan | undefined;
  for (const e of events) {
    const p = e.payload || {};
    if (e.type === 'workflow:clarification' && p.clarification) {
      const c = p.clarification as Record<string, unknown>;
      if (c.canonicalRequest) clarifications.push(String(c.canonicalRequest));
      const dims = (c.dimensions as Record<string, { reason?: string }>) || {};
      for (const [dim, v] of Object.entries(dims)) {
        if (v?.reason) clarifications.push(`${dim}: ${v.reason}`);
      }
    }
    if (e.type === 'workflow:progress' && p.message) progress.push(String(p.message));
    if (e.type === 'workflow:thinking' && p.displayText) progress.push(String(p.displayText));
    // The final plan lives at workflow:complete → payload.result.workflow { actions, triggers }.
    if (e.type === 'workflow:complete' || e.type === 'workflow:built') {
      const result = (p.result as Record<string, unknown>) ?? p;
      const wf = (result.workflow as Record<string, unknown>) ?? (p.workflow as Record<string, unknown>);
      if (wf && Array.isArray(wf.actions)) {
        plan = {
          actions: wf.actions as AiPlanAction[],
          triggers: (wf.triggers as AiPlanTrigger[]) ?? [],
          name: (result.name as string) || undefined,
          settings: (result.settings as Record<string, unknown>) || undefined,
        };
      }
    }
  }

  return { sessionId, events, clarifications, progress, plan, raw };
}

/**
 * Build a workflow and AUTO-RESOLVE clarifications. The GHL builder answers clarifications by
 * re-calling build-workflow with `userRequest: "Clarification answers:\n<q>: <a>"`. We reply with
 * sensible-default answers ("use your best judgment") and loop until a plan is produced or we hit
 * `maxRounds`. Returns the final result (with `.plan` set when the builder committed actions).
 */
export async function buildWorkflowAIResolved(
  locationId: string,
  userRequest: string,
  ctx: AiBuildCtx,
  maxRounds = 2,
): Promise<AiBuildResult & { rounds: number }> {
  let result = await buildWorkflowAI(locationId, userRequest, ctx);
  let rounds = 1;
  while (!result.plan?.actions?.length && result.clarifications.length && rounds <= maxRounds) {
    const answers = result.clarifications
      .map((c) => `${c}: Use your best judgment and proceed with sensible defaults.`)
      .join('\n');
    const followUp = `Clarification answers:\n${answers}\nProceed and build the complete workflow now.`;
    result = await buildWorkflowAI(locationId, followUp, ctx);
    rounds += 1;
  }
  return { ...result, rounds };
}
