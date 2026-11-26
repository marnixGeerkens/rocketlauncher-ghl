/**
 * Workflow BUILDER helpers — turn high-level intent into the exact attribute shapes GHL persists.
 *
 * These let an agent (or a person) author advanced workflows precisely: real If/Else conditions
 * (filters), branching, and custom webhooks — without memorising GHL's internal JSON. Every shape
 * here was decoded from a REAL workflow's Firebase persistence (see references/internal-api.md),
 * not guessed.
 */
import { randomUUID } from 'node:crypto';

// ───────────────────────── Conditions / filters (If-Else) ─────────────────────────
// Captured shape of one condition inside if_else.attributes.branches[].segments[].conditions[]:
//   { conditionType, conditionSubType, conditionOperator, conditionValue }
export interface ConditionSpec {
  /** conditionType — the data domain, e.g. 'contact_detail', 'custom_field', 'opportunity'. */
  type: string;
  /** conditionSubType — the specific field, e.g. 'tags', 'email', 'phone', 'first_name'. */
  subType: string;
  /** conditionOperator — a backend operator value (see condition-operators.json), e.g.
   *  'index-of-true' (has tag), 'contains', '==', 'has_value', 'is-any-of'. */
  operator: string;
  /** conditionValue — scalar or array; always stored as an array. */
  value?: unknown;
}

export function buildCondition(c: ConditionSpec): Record<string, unknown> {
  return {
    conditionType: c.type,
    conditionSubType: c.subType,
    conditionOperator: c.operator,
    conditionValue: c.value === undefined ? [] : Array.isArray(c.value) ? c.value : [c.value],
  };
}

/** A branch = a name, an AND/OR match across one or more conditions, and the steps it routes to. */
export interface BranchSpec {
  name: string;
  /** how the conditions combine: 'and' (all) or 'or' (any). Default 'and'. */
  match?: 'and' | 'or';
  conditions: ConditionSpec[];
  /** the ordered steps that run when this branch matches (the flattener wires routing). */
  steps?: unknown[];
}

/**
 * Build the `attributes` object for an `if_else` step from one or more branches. The branch `id`s
 * are placeholders here; the injector's branch-flattener overwrites each with the id of that
 * branch's first step (GHL routes a branch by pointing its `id` at the branch-head step).
 */
export function buildIfElseAttributes(
  branches: BranchSpec[],
  opts?: { conditionName?: string; noneBranchName?: string },
): { attributes: Record<string, unknown>; branchIds: string[] } {
  const branchIds = branches.map(() => randomUUID());
  const attributes = {
    currentRecipeType: 'CUSTOM',
    branches: branches.map((b, i) => ({
      name: b.name,
      operator: b.match ?? 'and',
      segments: [{ operator: b.match ?? 'and', conditions: b.conditions.map(buildCondition) }],
      id: branchIds[i],
    })),
    if: true,
    operator: 'and',
    conditionName: opts?.conditionName ?? 'Condition',
    version: 2,
    noneBranchName: opts?.noneBranchName ?? 'None',
  };
  return { attributes, branchIds };
}

// ───────────────────────── Custom webhook ─────────────────────────
// Captured shape of custom_webhook.attributes (POST/GET to any URL, optional response mapping).
export interface WebhookSpec {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON body: a raw string or an object (stringified). Supports {{merge fields}}. */
  jsonBody?: string | Record<string, unknown>;
  /** key/value body rows (alternative to jsonBody). */
  keyValueBody?: Array<{ key: string; value: string }>;
  headers?: Array<{ key: string; value: string }>;
  /** query parameters. */
  params?: Array<{ key: string; value: string }>;
  /** authorization: NONE (default), BASIC, BEARER, API_KEY, … with provider-specific `data`. */
  auth?: { type: string; data?: unknown };
  /** save the webhook response back into custom values for later steps. */
  saveResponse?: boolean;
}

export function buildWebhookAttributes(w: WebhookSpec): Record<string, unknown> {
  const rawData =
    w.jsonBody === undefined ? '' : typeof w.jsonBody === 'string' ? w.jsonBody : JSON.stringify(w.jsonBody, null, 2);
  return {
    event: 'CUSTOM',
    method: w.method ?? 'POST',
    url: w.url,
    body: {
      contentType: 'application/json',
      rawData,
      keyValueData: w.keyValueBody ?? [],
    },
    headers: w.headers ?? [],
    parameters: w.params ?? [],
    authorization: w.auth ?? { type: 'NONE', data: null },
    saveResponse: w.saveResponse ?? false,
    webhookResponse: { selectedContact: '' },
  };
}

// Convenience condition presets for the most common filters (verified operators).
export const CONDITIONS = {
  hasTag: (tag: string): ConditionSpec => ({ type: 'contact_detail', subType: 'tags', operator: 'index-of-true', value: [tag] }),
  notHasTag: (tag: string): ConditionSpec => ({ type: 'contact_detail', subType: 'tags', operator: 'index-of-false', value: [tag] }),
  fieldEquals: (subType: string, value: string): ConditionSpec => ({ type: 'contact_detail', subType, operator: '==', value }),
  fieldContains: (subType: string, value: string): ConditionSpec => ({ type: 'contact_detail', subType, operator: 'contains', value }),
  fieldHasValue: (subType: string): ConditionSpec => ({ type: 'contact_detail', subType, operator: 'has_value' }),
  fieldEmpty: (subType: string): ConditionSpec => ({ type: 'contact_detail', subType, operator: 'has_no_value' }),
};
