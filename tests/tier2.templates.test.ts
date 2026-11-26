/**
 * STAGE 15 — workflow template library (offline; no network).
 * Verifies templates load, fill only declared params (leaving GHL merge fields intact), and produce
 * valid, inject-ready workflows.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import { listTemplates, getTemplate, fillTemplate } from '../src/tier2/templates.js';
import { validateWorkflow } from '../src/tier2/catalog.js';

describe('templates: library', () => {
  it('ships a set of named templates with params', () => {
    const items = listTemplates();
    expect(items.length).toBeGreaterThanOrEqual(5);
    const names = items.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['speed-to-lead', 'nurture-5touch', 'webhook-enrich', 'vip-gate']));
    expect(getTemplate('speed-to-lead')?.params.some((p) => p.key === 'tag')).toBe(true);
  });

  it('every template is a valid, inject-ready workflow', () => {
    for (const t of listTemplates()) {
      const { workflow } = fillTemplate(t.name);
      const r = validateWorkflow(workflow);
      const errors = r.issues.filter((i) => i.level === 'error');
      expect(errors).toEqual([]); // no structural errors in any shipped template
    }
  });
});

describe('templates: fill', () => {
  it('substitutes a declared param but leaves GHL merge fields intact', () => {
    const { workflow, usedDefaults } = fillTemplate('speed-to-lead', { tag: 'hot' });
    const steps = workflow.steps as Array<Record<string, any>>;
    const tagStep = steps.find((s) => s.type === 'add_contact_tag');
    expect(tagStep!.attributes.tags).toEqual(['hot']);
    const smsStep = steps.find((s) => s.type === 'sms');
    expect(smsStep!.attributes.body).toContain('{{contact.first_name}}'); // merge field preserved
    expect(usedDefaults).toContain('sms'); // unsupplied param fell back to default
  });

  it('applies defaults when no params are supplied', () => {
    const { workflow } = fillTemplate('speed-to-lead');
    const tagStep = (workflow.steps as Array<Record<string, any>>).find((s) => s.type === 'add_contact_tag');
    expect(tagStep!.attributes.tags).toEqual(['new-lead']); // the default
  });

  it('reports unknown params and throws on unknown template', () => {
    const { unknownParams } = fillTemplate('speed-to-lead', { nope: 'x' });
    expect(unknownParams).toContain('nope');
    expect(() => fillTemplate('does-not-exist')).toThrow(/unknown template/);
  });

  it('vip-gate fills the if_else condition value (verified branch shape)', () => {
    const { workflow } = fillTemplate('vip-gate', { vipTag: 'GOLD' });
    const ifStep = (workflow.steps as Array<Record<string, any>>).find((s) => s.type === 'if_else');
    const cond = ifStep!.attributes.branches[0].segments[0].conditions[0];
    expect(cond.conditionValue).toEqual(['GOLD']);
    expect(cond.conditionOperator).toBe('index-of-true');
  });

  it('webhook-enrich keeps the verified custom_webhook shape after fill', () => {
    const { workflow } = fillTemplate('webhook-enrich', { url: 'https://api.me/x' });
    const wh = (workflow.steps as Array<Record<string, any>>).find((s) => s.type === 'custom_webhook');
    expect(wh!.attributes.url).toBe('https://api.me/x');
    expect(wh!.attributes.saveResponse).toBe(true);
    expect(wh!.attributes.body.contentType).toBe('application/json');
  });
});
