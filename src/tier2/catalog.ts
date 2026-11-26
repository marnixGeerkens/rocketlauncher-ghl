/**
 * Workflow builder CATALOG — the complete, machine-usable map of everything you can put in a GHL
 * workflow: every action, every trigger, and the If/Else + filter condition system.
 *
 * Source of truth: `scripts/extract-builder-catalog.mjs` parses the workflow builder's own public
 * front-end bundle (client-app-automation-workflows) and writes three data files next to this
 * module. That bundle is the authoritative catalog — far broader than the 64 actionConfigs the AI
 * builder ships — and the extractor is reproducible (no login/token needed). This module just
 * loads + queries those files; it never hits the network.
 *
 * Field schemas: the 64 AI-builder action configs (action-configs.json) are merged in by the
 * extractor, so actions that have a known attribute schema carry `attributes` defaults usable by
 * the injector. Actions without one are still fully listed (type + category) and injectable —
 * you just supply their `attributes` yourself (capture one configured instance, or see the
 * grounded reference docs under references/docs-research/).
 *
 * Premium / per-account actions: a handful of UI categories (Voice AI, Communities, Agent Studio,
 * AI Actions, WhatsApp, plus every installed marketplace app — Notion, Klaviyo, …) are loaded by
 * the app at RUNTIME per account, not baked into the static bundle. Enumerate those live with
 * `rlu-ghl apps actions` (their `key` = the injectable action `type`). `describe()` says so when a
 * type isn't in the static catalog.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// CommonJS output → __dirname is available (matches inject.ts / ai-builder.ts).
const DATA = join(__dirname, 'data');

export interface ActionEntry {
  type: string;
  category?: string;
  nameKey?: string;
  icon?: string;
  color?: string;
  beta?: boolean;
  needsConfig?: boolean;
  hasFieldSchema?: boolean;
  attributes?: Record<string, unknown>;
}
export interface TriggerEntry {
  type: string;
  titleKey?: string;
  descriptionKey?: string;
  icon?: string;
  beta?: boolean;
}
export interface OperatorCatalog {
  uiLabels: Record<string, string>;
  backendOperators: Record<string, string>;
  valueTypes: string[];
  stickyNoteApi?: unknown;
}

export interface AppActionEntry {
  type: string;
  appName: string;
  name: string;
  beta?: boolean;
  inputs: Array<{ field: string; title: string; fieldType: string; required: boolean }>;
}

interface ActionFile { count: number; withFieldSchema: number; actions: ActionEntry[]; extracted?: string }
interface TriggerFile { count: number; triggers: TriggerEntry[]; extracted?: string }
interface AppActionFile { count: number; apps: string[]; actions: AppActionEntry[]; extracted?: string }

let _actions: ActionFile | undefined;
let _triggers: TriggerFile | undefined;
let _operators: OperatorCatalog | undefined;
let _appActions: AppActionFile | undefined;

function load<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(join(DATA, file), 'utf8')) as T;
  } catch {
    return fallback;
  }
}

export function actionCatalog(): ActionFile {
  if (!_actions) _actions = load<ActionFile>('action-catalog.json', { count: 0, withFieldSchema: 0, actions: [] });
  return _actions;
}
export function triggerCatalog(): TriggerFile {
  if (!_triggers) _triggers = load<TriggerFile>('trigger-catalog.json', { count: 0, triggers: [] });
  return _triggers;
}
export function operatorCatalog(): OperatorCatalog {
  if (!_operators) _operators = load<OperatorCatalog>('condition-operators.json', { uiLabels: {}, backendOperators: {}, valueTypes: [] });
  return _operators;
}
/** GHL built-in premium + native action field schemas (Voice AI, Communities, AI Actions, …). */
export function appActionCatalog(): AppActionFile {
  if (!_appActions) _appActions = load<AppActionFile>('app-action-catalog.json', { count: 0, apps: [], actions: [] });
  return _appActions;
}
export function findAppAction(type: string): AppActionEntry | undefined {
  return appActionCatalog().actions.find((a) => a.type === type);
}

/** Humanize an action/trigger key into a readable label: create_update_contact → "Create Update Contact". */
export function humanize(type: string): string {
  return type
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bAi\b/g, 'AI')
    .replace(/\bSms\b/g, 'SMS')
    .replace(/\bDnd\b/g, 'DND')
    .replace(/\bIvr\b/g, 'IVR')
    .replace(/\bGmb\b/g, 'GMB')
    .trim();
}

function matches(entry: { type: string; category?: string }, label: string, q: string): boolean {
  const hay = `${entry.type} ${entry.category ?? ''} ${label}`.toLowerCase();
  return hay.includes(q.toLowerCase());
}

/** List actions, optionally filtered by a substring across type / category / display name. */
export function listActions(filter?: string): Array<ActionEntry & { label: string }> {
  const all = actionCatalog().actions.map((a) => ({ ...a, label: humanize(a.type) }));
  if (!filter) return all;
  return all.filter((a) => matches(a, a.label, filter));
}

/** List triggers, optionally filtered by a substring across type / display name. */
export function listTriggers(filter?: string): Array<TriggerEntry & { label: string }> {
  const all = triggerCatalog().triggers.map((t) => ({ ...t, label: humanize(t.type) }));
  if (!filter) return all;
  return all.filter((t) => matches({ type: t.type }, t.label, filter));
}

export function findAction(type: string): ActionEntry | undefined {
  return actionCatalog().actions.find((a) => a.type === type);
}
export function findTrigger(type: string): TriggerEntry | undefined {
  return triggerCatalog().triggers.find((t) => t.type === type);
}

/** Distinct action categories with counts (the "everything you can do" overview). */
export function actionCategories(): Array<{ category: string; count: number }> {
  const counts = new Map<string, number>();
  for (const a of actionCatalog().actions) counts.set(a.category ?? '?', (counts.get(a.category ?? '?') ?? 0) + 1);
  return [...counts.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count);
}

export interface DescribeResult {
  type: string;
  label: string;
  kind: 'action' | 'trigger' | 'unknown';
  category?: string;
  beta?: boolean;
  hasFieldSchema?: boolean;
  attributes?: Record<string, unknown>;
  note?: string;
}

/** Describe any action OR trigger type: kind, category, and (for actions) the known field schema. */
export function describe(type: string): DescribeResult {
  const a = findAction(type);
  if (a) {
    return {
      type,
      label: humanize(type),
      kind: 'action',
      category: a.category,
      beta: a.beta,
      hasFieldSchema: a.hasFieldSchema,
      attributes: a.attributes,
      note: a.hasFieldSchema
        ? 'Known field schema (defaults shown). Override any attribute in your inject step.'
        : 'No bundled field schema — supply `attributes` yourself (see references/docs-research/ or capture one configured instance).',
    };
  }
  const t = findTrigger(type);
  if (t) {
    return { type, label: humanize(type), kind: 'trigger', beta: t.beta, note: 'Trigger. Attach via inject `triggers:[{type}]`; narrow with `filters`/`conditions`.' };
  }
  // GHL built-in premium / app action (Voice AI, Communities, AI Actions, Conversation AI, …)
  const app = findAppAction(type);
  if (app) {
    const fields = app.inputs.reduce<Record<string, unknown>>((acc, i) => {
      acc[i.field] = `${i.title}${i.required ? ' (required)' : ''} [${i.fieldType}]`;
      return acc;
    }, {});
    return {
      type,
      label: app.name || humanize(type),
      kind: 'action',
      category: app.appName,
      beta: app.beta,
      hasFieldSchema: app.inputs.length > 0,
      attributes: fields,
      note: `Built-in ${app.appName} action. Fields above are its inputs (title [type]); fill matching attributes on the inject step.`,
    };
  }
  return {
    type,
    label: humanize(type),
    kind: 'unknown',
    note: 'Not in the static or built-in catalog. It may be a per-account third-party app action (Notion, Klaviyo, ClickUp, …) — list those live with `rlu-ghl apps actions` (each action `key` = the injectable type). inject still accepts any type, so this can be injected if the key is valid.',
  };
}

/** Validate step types against the static + built-in catalogs. Unknown ≠ invalid (could be a 3rd-party app action). */
export function validateTypes(types: string[]): { known: string[]; unknown: string[] } {
  const known: string[] = [];
  const unknown: string[] = [];
  for (const ty of types) {
    if (findAction(ty) || findAppAction(ty)) known.push(ty);
    else unknown.push(ty);
  }
  return { known, unknown };
}

/** A compact summary used by `workflow catalog` and tests. */
export function catalogSummary(): { actions: number; actionsWithSchema: number; appActions: number; triggers: number; operators: number; categories: number } {
  const a = actionCatalog();
  return {
    actions: a.actions.length,
    actionsWithSchema: a.actions.filter((x) => x.hasFieldSchema).length,
    appActions: appActionCatalog().actions.length,
    triggers: triggerCatalog().triggers.length,
    operators: Object.keys(operatorCatalog().backendOperators).length,
    categories: actionCategories().length,
  };
}

export interface ValidationIssue { level: 'error' | 'warn'; where: string; message: string }

/**
 * Pre-flight a workflow definition before injecting it: structural checks + type recognition.
 * Errors block a sane build; warnings (e.g. unknown type that might be a 3rd-party app action) don't.
 */
export function validateWorkflow(input: {
  name?: unknown;
  steps?: unknown;
  triggers?: unknown;
}): { ok: boolean; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  if (!input?.name || typeof input.name !== 'string') issues.push({ level: 'error', where: 'name', message: 'workflow needs a non-empty "name".' });
  const steps = Array.isArray(input?.steps) ? (input!.steps as Array<Record<string, unknown>>) : null;
  if (!steps || steps.length === 0) {
    issues.push({ level: 'error', where: 'steps', message: 'workflow needs at least one step.' });
  } else {
    steps.forEach((s, i) => {
      if (!s || typeof s.type !== 'string' || !s.type) {
        issues.push({ level: 'error', where: `steps[${i}]`, message: 'each step needs a string "type".' });
        return;
      }
      const ty = s.type as string;
      if (!findAction(ty) && !findAppAction(ty)) {
        issues.push({ level: 'warn', where: `steps[${i}] (${ty})`, message: 'type not in static/built-in catalog — verify it is a valid app-action key (rlu-ghl apps actions). inject will still attempt it.' });
      }
      if (ty === 'custom_webhook' || ty === 'webhook') {
        const url = (s.attributes as Record<string, unknown> | undefined)?.url;
        if (!url) issues.push({ level: 'warn', where: `steps[${i}] (${ty})`, message: 'webhook step has no attributes.url — set the endpoint.' });
      }
    });
  }
  if (input?.triggers !== undefined && !Array.isArray(input.triggers)) {
    issues.push({ level: 'error', where: 'triggers', message: '"triggers" must be an array when provided.' });
  } else if (Array.isArray(input?.triggers)) {
    (input!.triggers as Array<Record<string, unknown>>).forEach((t, i) => {
      if (!t || typeof t.type !== 'string') issues.push({ level: 'error', where: `triggers[${i}]`, message: 'each trigger needs a string "type".' });
      else if (!findTrigger(t.type as string)) issues.push({ level: 'warn', where: `triggers[${i}] (${t.type})`, message: 'trigger type not in catalog — verify with `rlu-ghl workflow triggers`.' });
    });
  }
  return { ok: !issues.some((x) => x.level === 'error'), issues };
}
