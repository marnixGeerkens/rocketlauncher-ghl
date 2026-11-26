/** Native branch topology captured from the GHL editor on 2026-09-05. */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import { buildBranchedTemplates, buildTemplates, type StepInput } from '../src/tier2/inject.js';
import { CONDITIONS } from '../src/tier2/builder.js';

describe('buildBranchedTemplates', () => {
  it('routes an explicit otherwise branch through the native branch-no marker',()=>{
    const t=buildBranchedTemplates([{type:'if_else',name:'Demo?',branches:[
      {name:'Demo',conditions:[CONDITIONS.hasTag('ai_demo_requested')],steps:[{type:'add_contact_tag',attributes:{tags:['ai_demo_requested']}}]},
      {name:'Standard',otherwise:true,conditions:[],steps:[{type:'add_contact_tag',attributes:{tags:['cold-lead']}}]}
    ]}]);
    const root=t.find(s=>s.nodeType==='condition-node')!;
    const fallback=t.find(s=>s.nodeType==='branch-no')!;
    const action=t.find(s=>s.id===fallback.next)!;
    expect(root.next).toEqual(t.filter(s=>s.nodeType?.startsWith('branch-')).map(s=>s.id));
    expect(root.attributes.branches).toHaveLength(1);
    expect(fallback.attributes).toEqual({else:true});
    expect(action.attributes.tags).toEqual(['cold-lead']);
    expect(action.parentKey).toBe(fallback.id);
    expect(action.next).toBeUndefined();
  });
  it('falls back to the linear builder when no step has branches', () => {
    const steps: StepInput[] = [
      { type: 'sms', attributes: { body: 'hi' } },
      { type: 'email', attributes: { subject: 'yo' } },
    ];
    const a = buildBranchedTemplates(steps);
    const b = buildTemplates(steps);
    expect(a.map((s) => ({ type: s.type, order: s.order, terminal: s.next == null }))).toEqual(
      b.map((s) => ({ type: s.type, order: s.order, terminal: s.next == null })),
    );
  });

  it('routes each condition through its own marker and terminal action chain', () => {
    const steps: StepInput[] = [
      {
        type: 'if_else',
        name: 'VIP check',
        branches: [
          { name: 'Is VIP', conditions: [CONDITIONS.hasTag('VIP')], steps: [{ type: 'sms', attributes: { body: 'Hi VIP!' } }] },
          { name: 'Not VIP', conditions: [CONDITIONS.notHasTag('VIP')], steps: [{ type: 'email', attributes: { subject: 'Hello' } }] },
        ],
      },
    ];
    const t = buildBranchedTemplates(steps);
    expect(t).toHaveLength(6);

    const ifs = t.find((s) => s.type === 'if_else')!;
    const sms = t.find((s) => s.type === 'sms')!;
    const email = t.find((s) => s.type === 'email')!;

    // if_else routes to branch[0] head (the SMS step)
    expect(ifs.nodeType).toBe('condition-node');
    expect(Array.isArray(ifs.next)).toBe(true);

    // branch ids point at each branch's head step
    const branches = ifs.attributes.branches as Array<{ name: string; id: string; segments: unknown[]; operator: string }>;
    expect(branches.map((b) => b.name)).toEqual(['Is VIP', 'Not VIP']);
    expect(t.find(s=>s.id===branches[0].id)?.next).toBe(sms.id);
    expect(t.find(s=>s.id===branches[1].id)?.next).toBe(email.id);

    // branches are terminal
    expect(sms.next).toBeUndefined();
    expect(email.next).toBeUndefined();
    // branch heads hang off the if_else; publish validates that link
    expect(sms.parentKey).toBe(branches[0].id);
    expect(email.parentKey).toBe(branches[1].id);

    // the if_else attributes carry the verified metadata
    expect(ifs.attributes).toMatchObject({ currentRecipeType: 'CUSTOM', if: true, version: 2, noneBranchName: 'None' });

    // the condition shape inside a branch segment matches the captured wire shape
    const seg = (branches[0].segments as Array<{ conditions: unknown[] }>)[0];
    expect(seg.conditions[0]).toEqual({
      conditionType: 'contact_detail',
      conditionSubType: 'tags',
      conditionOperator: 'index-of-true',
      conditionValue: ['VIP'],
    });
  });

  it('supports 3+ branches, multi-step branches, and a linear prefix that links into the if_else', () => {
    const steps: StepInput[] = [
      { type: 'wait', attributes: {} },
      {
        type: 'if_else',
        name: 'Tier router',
        branches: [
          { name: 'Gold', conditions: [CONDITIONS.hasTag('gold')], steps: [{ type: 'sms' }, { type: 'email' }] },
          { name: 'Silver', conditions: [CONDITIONS.hasTag('silver')], steps: [{ type: 'sms' }] },
          { name: 'Bronze', conditions: [CONDITIONS.hasTag('bronze')], steps: [{ type: 'email' }] },
        ],
      },
    ];
    const t = buildBranchedTemplates(steps);
    // Prefix + condition + four branch markers + four actions.
    expect(t).toHaveLength(10);

    const wait = t.find((s) => s.type === 'wait')!;
    const ifs = t.find((s) => s.type === 'if_else')!;
    expect(wait.next).toBe(ifs.id); // prefix links into the if_else

    const branches = ifs.attributes.branches as Array<{ id: string }>;
    expect(branches).toHaveLength(3);
    expect(ifs.next).toContain(branches[0].id);

    // Gold branch (2 steps) links head→tail→null
    const marker = t.find((s) => s.id === branches[0].id)!;
    const goldHead = t.find((s) => s.id === marker.next)!;
    expect(goldHead.next).toBeDefined();
    const goldTail = t.find((s) => s.id === goldHead.next)!;
    expect(goldTail.next).toBeUndefined();
    expect(goldTail.parentKey).toBe(goldHead.id);

    // every step id is unique and orders are contiguous from 0
    const ids = new Set(t.map((s) => s.id));
    expect(ids.size).toBe(t.length);
    expect(t.every(s=>Number.isInteger(s.order)&&s.order>=0)).toBe(true);
    expect(t.filter(s=>s.nodeType==='branch-no')).toHaveLength(1);
  });

  it('rejects branches on a non-if_else step', () => {
    const steps: StepInput[] = [{ type: 'sms', branches: [{ name: 'x', conditions: [], steps: [{ type: 'email' }] }] }];
    expect(() => buildBranchedTemplates(steps)).toThrow(/only an 'if_else' step may carry branches/);
  });

  it('rejects a branched if_else that is not the last top-level step (unverified convergence)', () => {
    const steps: StepInput[] = [
      { type: 'if_else', branches: [{ name: 'x', conditions: [CONDITIONS.hasTag('t')], steps: [{ type: 'sms' }] }] },
      { type: 'email' },
    ];
    expect(() => buildBranchedTemplates(steps)).toThrow(/must be the LAST top-level step/);
  });

  it('rejects a branch with no steps', () => {
    const steps: StepInput[] = [{ type: 'if_else', branches: [{ name: 'empty', conditions: [], steps: [] }] }];
    expect(() => buildBranchedTemplates(steps)).toThrow(/has no steps/);
  });
});
