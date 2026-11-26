/**
 * Super Workflows — the MASTER snapshot library must be structurally sound and use ONLY real
 * catalog keys (no fabricated action/trigger types). These are offline, pure checks.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import { SUPER_WORKFLOWS, listSuper, getSuper, collections } from '../src/tier2/super.js';
import { validateWorkflow } from '../src/tier2/catalog.js';
import actionCatalog from '../src/tier2/data/action-catalog.json';
import triggerCatalog from '../src/tier2/data/trigger-catalog.json';

const ACTION_KEYS = new Set((actionCatalog as { actions: Array<{ type: string }> }).actions.map((a) => a.type));
const TRIGGER_KEYS = new Set((triggerCatalog as { triggers: Array<{ type: string }> }).triggers.map((t) => t.type));

describe('super workflows: library shape', () => {
  it('ships at least 30 workflows with unique names', () => {
    expect(SUPER_WORKFLOWS.length).toBeGreaterThanOrEqual(30);
    const names = SUPER_WORKFLOWS.map((w) => w.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('every workflow has a trigger, ≥2 steps, a collection, a description and a doc note', () => {
    for (const w of SUPER_WORKFLOWS) {
      expect(w.triggers.length).toBeGreaterThanOrEqual(1);
      expect(w.steps.length).toBeGreaterThanOrEqual(2);
      expect(w.collection).toBeTruthy();
      expect(w.description.length).toBeGreaterThan(10);
      expect(w.doc).toContain('Rocket Launcher');
    }
  });

  it('spans multiple collections', () => {
    expect(collections().length).toBeGreaterThanOrEqual(6);
  });
});

describe('super workflows: NO fabricated keys (every type is a real catalog key)', () => {
  it('all step types exist in the action catalog', () => {
    const bad: string[] = [];
    for (const w of SUPER_WORKFLOWS) {
      for (const s of w.steps) if (!ACTION_KEYS.has(s.type)) bad.push(`${w.name}: ${s.type}`);
    }
    expect(bad).toEqual([]);
  });

  it('all trigger types exist in the trigger catalog', () => {
    const bad: string[] = [];
    for (const w of SUPER_WORKFLOWS) {
      for (const t of w.triggers) if (!TRIGGER_KEYS.has(t.type)) bad.push(`${w.name}: ${t.type}`);
    }
    expect(bad).toEqual([]);
  });

  it('passes `workflow validate` with zero ERROR-level issues', () => {
    for (const w of SUPER_WORKFLOWS) {
      const r = validateWorkflow({ name: w.title, steps: w.steps, triggers: w.triggers });
      const errors = r.issues.filter((i) => i.level === 'error');
      expect({ wf: w.name, errors }).toEqual({ wf: w.name, errors: [] });
    }
  });
});

describe('super workflows: showcases real combos', () => {
  const allSteps = SUPER_WORKFLOWS.flatMap((w) => w.steps.map((s) => s.type));
  it('uses if_else filter gates', () => {
    expect(SUPER_WORKFLOWS.filter((w) => w.steps.some((s) => s.type === 'if_else')).length).toBeGreaterThanOrEqual(8);
  });
  it('uses custom webhooks with the verified shape', () => {
    const webhooks = SUPER_WORKFLOWS.flatMap((w) => w.steps).filter((s) => s.type === 'custom_webhook');
    expect(webhooks.length).toBeGreaterThanOrEqual(4);
    for (const wh of webhooks) {
      expect(wh.attributes).toMatchObject({ event: 'CUSTOM', method: expect.any(String) });
    }
  });
  it('uses waits, multichannel sends, and internal alerts', () => {
    expect(allSteps).toContain('wait');
    expect(allSteps).toContain('sms');
    expect(allSteps).toContain('email');
    expect(allSteps).toContain('internal_notification');
  });
});

describe('super workflows: if_else gate is the proven single-condition shape', () => {
  it('each if_else has currentRecipeType CUSTOM, one branch, version 2, and real condition operators', () => {
    for (const w of SUPER_WORKFLOWS) {
      for (const s of w.steps.filter((x) => x.type === 'if_else')) {
        const a = s.attributes as Record<string, unknown>;
        expect(a.currentRecipeType).toBe('CUSTOM');
        expect(a.version).toBe(2);
        expect(Array.isArray(a.branches)).toBe(true);
        const branch = (a.branches as Array<Record<string, unknown>>)[0];
        const seg = (branch.segments as Array<Record<string, unknown>>)[0];
        const cond = (seg.conditions as Array<Record<string, unknown>>)[0];
        expect(cond).toHaveProperty('conditionType');
        expect(cond).toHaveProperty('conditionOperator');
      }
    }
  });
});

describe('super workflows: accessors', () => {
  it('listSuper + getSuper agree', () => {
    const items = listSuper();
    expect(items.length).toBe(SUPER_WORKFLOWS.length);
    expect(getSuper(items[0].name)?.title).toBe(items[0].title);
    expect(getSuper('does-not-exist')).toBeUndefined();
  });
});
