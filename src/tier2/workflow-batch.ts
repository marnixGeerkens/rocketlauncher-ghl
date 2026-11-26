import { validateWorkflow } from './catalog.js';
import { buildBranchedTemplates, injectWorkflow, type InjectWorkflowInput, type InjectCtx, type InjectResult } from './inject.js';
import { resolveInternalToken } from './client.js';
import { redactText } from '../cli/config.js';

/** Validate the entire batch before any writes, including branch compilation. */
export function validateWorkflowBatch(value: unknown, concurrency: number): InjectWorkflowInput[] {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) throw new Error('concurrency must be an integer from 1 to 4');
  if (!Array.isArray(value) || !value.length || value.length > 100) throw new Error('batch must contain 1–100 workflow definitions');
  function checkSteps(name: string, steps: InjectWorkflowInput['steps']): void {
    const validation = validateWorkflow({ name, steps });
    if (!validation.ok) throw new Error(`${name}: invalid branch steps`);
    for (const step of steps) {
      if (step.branches !== undefined) {
        if (!Array.isArray(step.branches)) throw new Error(`${name}: branches must be an array`);
        for (const branch of step.branches) checkSteps(name, branch?.steps);
      }
    }
  }
  for (const [index, input] of value.entries()) {
    const validation = validateWorkflow(input);
    if (!validation.ok) throw new Error(`workflow[${index}]: ${validation.issues.filter(i => i.level === 'error').map(i => `${i.where}: ${i.message}`).join('; ')}`);
    if (input.status !== undefined && input.status !== 'draft') throw new Error(`workflow[${index}]: batch creates drafts only; publish separately`);
    if (input.folderId !== undefined && (typeof input.folderId !== 'string' || !input.folderId.trim())) throw new Error(`workflow[${index}]: folderId must be a non-empty string`);
    checkSteps(input.name, input.steps);
    buildBranchedTemplates(input.steps);
  }
  return value;
}

export type WorkflowBatchResult = { name: string; ok: true; result: InjectResult } |
  { name: string; ok: false; workflowId?: string; outcome: 'created_setup_failed' | 'unknown'; error: string };

/** Independent workflows overlap; each workflow's versioned writes stay sequential. */
export async function injectWorkflowBatch(locationId: string, value: unknown, ctx: InjectCtx, concurrency = 2) {
  const inputs = validateWorkflowBatch(value, concurrency);
  const token = ctx.token || resolveInternalToken(ctx.account);
  const started = performance.now();
  const results: WorkflowBatchResult[] = new Array(inputs.length);
  let next = 0;
  async function worker() {
    while (next < inputs.length) {
      const index = next++;
      const input = inputs[index];
      try {
        const result = await injectWorkflow(locationId, input, { ...ctx, token, nowMs: Date.now() });
        results[index] = { name: input.name, ok: true, result };
      } catch (error) {
        const workflowId = (error as { workflowId?: string })?.workflowId;
        // Never retry a create: a lost response can still mean a draft was created.
        results[index] = { name: input.name, ok: false, workflowId,
          outcome: workflowId ? 'created_setup_failed' : 'unknown',
          error: redactText((error as Error)?.message || String(error)) };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, inputs.length) }, () => worker()));
  const completed = results.filter(r => r.ok).length;
  const verified = results.filter(r => r.ok && r.result.verified).length;
  return { total: inputs.length, completed, verified, concurrency,
    elapsedMs: Math.round(performance.now() - started), results };
}
