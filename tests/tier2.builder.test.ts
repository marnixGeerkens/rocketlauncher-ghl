/**
 * STAGE 14 — workflow builder helpers + app-action catalog + validator (offline; no network).
 * The condition/webhook attribute shapes here were decoded from a REAL workflow's Firebase
 * persistence, so these tests lock in the exact structure GHL expects.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import {
  buildCondition,
  buildIfElseAttributes,
  buildWebhookAttributes,
  CONDITIONS,
} from '../src/tier2/builder.js';
import { describe as describeBuilder, findAppAction, validateWorkflow, catalogSummary } from '../src/tier2/catalog.js';

describe('builder: conditions (if_else filters)', () => {
  it('builds a condition in the exact captured shape', () => {
    const c = buildCondition({ type: 'contact_detail', subType: 'tags', operator: 'index-of-true', value: 'VIP' });
    expect(c).toEqual({
      conditionType: 'contact_detail',
      conditionSubType: 'tags',
      conditionOperator: 'index-of-true',
      conditionValue: ['VIP'], // scalars are always arrayified
    });
  });

  it('preset helpers produce valid conditions', () => {
    expect(CONDITIONS.hasTag('VIP').operator).toBe('index-of-true');
    expect(CONDITIONS.fieldEmpty('email')).toEqual({ type: 'contact_detail', subType: 'email', operator: 'has_no_value' });
  });

  it('builds if_else attributes with branches/segments/conditions and metadata', () => {
    const { attributes, branchIds } = buildIfElseAttributes(
      [{ name: 'Is VIP', conditions: [CONDITIONS.hasTag('VIP')] }],
      { conditionName: 'VIP check' },
    );
    const a = attributes as Record<string, unknown>;
    expect(a.currentRecipeType).toBe('CUSTOM');
    expect(a.version).toBe(2);
    expect(a.noneBranchName).toBe('None');
    expect(a.conditionName).toBe('VIP check');
    const branches = a.branches as Array<Record<string, unknown>>;
    expect(branches).toHaveLength(1);
    expect(branches[0].id).toBe(branchIds[0]);
    const seg = (branches[0].segments as Array<Record<string, unknown>>)[0];
    expect((seg.conditions as unknown[])[0]).toMatchObject({ conditionSubType: 'tags', conditionOperator: 'index-of-true' });
  });
});

describe('builder: custom webhook', () => {
  it('builds the exact captured webhook shape with defaults', () => {
    const w = buildWebhookAttributes({ url: 'https://x.io/hook' }) as Record<string, unknown>;
    expect(w.event).toBe('CUSTOM');
    expect(w.method).toBe('POST');
    expect(w.url).toBe('https://x.io/hook');
    expect((w.body as Record<string, unknown>).contentType).toBe('application/json');
    expect(w.authorization).toEqual({ type: 'NONE', data: null });
    expect(w.saveResponse).toBe(false);
    expect(w.webhookResponse).toEqual({ selectedContact: '' });
  });

  it('serialises an object body and honours method/auth/saveResponse', () => {
    const w = buildWebhookAttributes({
      url: 'https://x.io',
      method: 'GET',
      jsonBody: { email: '{{contact.email}}' },
      auth: { type: 'BEARER', data: { token: 'x' } },
      saveResponse: true,
    }) as Record<string, unknown>;
    expect(w.method).toBe('GET');
    expect((w.body as Record<string, unknown>).rawData).toContain('{{contact.email}}');
    expect((w.authorization as Record<string, unknown>).type).toBe('BEARER');
    expect(w.saveResponse).toBe(true);
  });
});

describe('catalog: built-in premium/app actions', () => {
  it('loads premium app actions with field schemas', () => {
    const s = catalogSummary();
    expect(s.appActions).toBeGreaterThanOrEqual(40);
  });

  it('describes a premium action (Voice AI / AI Actions) via its inputs', () => {
    // these are GHL built-ins present for every account
    const ai = findAppAction('workflow_ai_summarize_text');
    expect(ai).toBeDefined();
    const d = describeBuilder('workflow_ai_summarize_text');
    expect(d.kind).toBe('action');
    expect(d.category).toBe('AI Actions');
    expect(d.hasFieldSchema).toBe(true);
  });
});

describe('catalog: validateWorkflow', () => {
  it('passes a clean linear workflow', () => {
    const r = validateWorkflow({ name: 'ok', steps: [{ type: 'add_contact_tag' }, { type: 'wait' }] });
    expect(r.ok).toBe(true);
    expect(r.issues.filter((i) => i.level === 'error')).toHaveLength(0);
  });

  it('errors on missing name + bad step', () => {
    const r = validateWorkflow({ steps: [{ foo: 1 }] });
    expect(r.ok).toBe(false);
    expect(r.issues.some((i) => i.where === 'name')).toBe(true);
  });

  it('warns (not errors) on an unknown type that might be a 3rd-party app action', () => {
    const r = validateWorkflow({ name: 'x', steps: [{ type: 'totally_made_up' }] });
    expect(r.ok).toBe(true); // unknown is a warning, not a hard error
    expect(r.issues.some((i) => i.level === 'warn')).toBe(true);
  });

  it('warns when a webhook step has no url', () => {
    const r = validateWorkflow({ name: 'x', steps: [{ type: 'custom_webhook' }] });
    expect(r.issues.some((i) => i.message.includes('url'))).toBe(true);
  });
});
