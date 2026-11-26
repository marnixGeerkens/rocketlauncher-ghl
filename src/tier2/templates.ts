/**
 * Workflow TEMPLATE library — proven, parameterized workflows ready to inject.
 *
 * Turns "build me a speed-to-lead workflow" into a verified build: pick a template, fill its
 * `{{params}}`, and pipe to `workflow inject`. Steps use real catalog keys + the verified
 * if_else/custom_webhook attribute shapes. Only the declared template params are substituted —
 * GHL merge fields like `{{contact.first_name}}` and `{{custom_values.*}}` are left intact.
 *
 * Data: src/tier2/data/workflow-templates.json. Pure + offline.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface TemplateParam { key: string; desc: string; default?: string }
export interface WorkflowTemplate {
  name: string;
  title: string;
  description: string;
  params: TemplateParam[];
  workflow: { name: string; triggers?: unknown[]; steps: unknown[] };
}

let _templates: WorkflowTemplate[] | undefined;
function load(): WorkflowTemplate[] {
  if (!_templates) {
    try {
      const data = JSON.parse(readFileSync(join(__dirname, 'data', 'workflow-templates.json'), 'utf8'));
      _templates = Array.isArray(data?.templates) ? data.templates : [];
    } catch {
      _templates = [];
    }
  }
  return _templates!;
}

export function listTemplates(): Array<{ name: string; title: string; description: string; params: TemplateParam[] }> {
  return load().map((t) => ({ name: t.name, title: t.title, description: t.description, params: t.params }));
}

export function getTemplate(name: string): WorkflowTemplate | undefined {
  return load().find((t) => t.name === name);
}

/**
 * Fill a template with params (declared keys only — merge fields untouched). Unsupplied params use
 * their default. Returns the inject-ready workflow object, plus which params were left at default.
 */
export function fillTemplate(
  name: string,
  params: Record<string, string> = {},
): { workflow: WorkflowTemplate['workflow']; usedDefaults: string[]; unknownParams: string[] } {
  const tpl = getTemplate(name);
  if (!tpl) throw new Error(`unknown template "${name}". Try: rlu-ghl workflow templates`);
  const values: Record<string, string> = {};
  const usedDefaults: string[] = [];
  for (const p of tpl.params) {
    if (params[p.key] !== undefined) values[p.key] = params[p.key];
    else { values[p.key] = p.default ?? ''; usedDefaults.push(p.key); }
  }
  const declared = new Set(tpl.params.map((p) => p.key));
  const unknownParams = Object.keys(params).filter((k) => !declared.has(k));

  // Deep-substitute ONLY declared `{{key}}` tokens; leave all other {{...}} (GHL merge fields) intact.
  const sub = (s: string): string =>
    s.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (full, key) => (declared.has(key) ? values[key] : full));
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return sub(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v)) o[k] = walk(val);
      return o;
    }
    return v;
  };
  return { workflow: walk(JSON.parse(JSON.stringify(tpl.workflow))) as WorkflowTemplate['workflow'], usedDefaults, unknownParams };
}
