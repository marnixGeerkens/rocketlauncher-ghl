/**
 * STAGE 13 — workflow builder CATALOG + sticky-note tests (offline; no network).
 * Covers: the complete action/trigger/operator catalog loader, describe()/validateTypes(),
 * the sticky-note body builder + redacted preview, and the inject unknown-type warning.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import {
  listActions,
  listTriggers,
  describe as describeBuilder,
  validateTypes,
  operatorCatalog,
  actionCategories,
  catalogSummary,
  humanize,
} from '../src/tier2/catalog.js';
import { buildStickyBody, previewStickyNote, type StickyNoteInput } from '../src/tier2/sticky.js';
import { previewInject, type InjectWorkflowInput } from '../src/tier2/inject.js';

function jwt(claims: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.sig`;
}
const TOKEN = jwt({ authClass: 'User', authClassId: 'USER123', exp: 9999999999 });

describe('catalog: actions', () => {
  it('lists far more than the 64 AI-builder actions, with control-flow steps included', () => {
    const all = listActions();
    expect(all.length).toBeGreaterThanOrEqual(70);
    const types = all.map((a) => a.type);
    // core comms/contact + the control-flow steps that a literal-only scan would miss
    for (const t of ['email', 'sms', 'add_contact_tag', 'wait', 'if_else', 'find_contact', 'workflow_goal', 'custom_webhook']) {
      expect(types).toContain(t);
    }
  });

  it('filters by substring across type/category/label', () => {
    const tagged = listActions('tag').map((a) => a.type);
    expect(tagged).toContain('add_contact_tag');
    expect(tagged).toContain('remove_contact_tag');
  });

  it('marks which actions carry a bundled field schema', () => {
    const email = listActions().find((a) => a.type === 'email');
    expect(email?.hasFieldSchema).toBe(true);
    expect(email?.attributes).toBeDefined();
  });

  it('exposes action categories with counts', () => {
    const cats = actionCategories();
    expect(cats.length).toBeGreaterThanOrEqual(10);
    expect(cats.every((c) => c.count > 0)).toBe(true);
  });
});

describe('catalog: triggers', () => {
  it('lists the full trigger surface (far more than the original 7)', () => {
    const all = listTriggers();
    expect(all.length).toBeGreaterThanOrEqual(50);
    const types = all.map((t) => t.type);
    for (const t of ['contact_created', 'form_submission', 'inbound_webhook', 'opportunity_status_changed']) {
      expect(types).toContain(t);
    }
  });
});

describe('catalog: describe + validate', () => {
  it('describes an action with its field schema', () => {
    const d = describeBuilder('email');
    expect(d.kind).toBe('action');
    expect(d.category).toBe('communication');
    expect(d.hasFieldSchema).toBe(true);
  });
  it('describes a trigger', () => {
    const d = describeBuilder('form_submission');
    expect(d.kind).toBe('trigger');
  });
  it('flags an unknown type without rejecting it (could be an app action)', () => {
    const d = describeBuilder('notion_create_database_item');
    expect(d.kind).toBe('unknown');
    expect(d.note).toMatch(/apps actions/);
  });
  it('partitions known vs unknown types', () => {
    const { known, unknown } = validateTypes(['add_contact_tag', 'email', 'made_up_xyz']);
    expect(known).toEqual(expect.arrayContaining(['add_contact_tag', 'email']));
    expect(unknown).toContain('made_up_xyz');
  });
});

describe('catalog: operators (filters) + summary', () => {
  it('exposes the condition operator system', () => {
    const op = operatorCatalog();
    expect(Object.keys(op.backendOperators).length).toBeGreaterThanOrEqual(20);
    expect(Object.values(op.backendOperators)).toContain('contains');
    expect(Object.keys(op.uiLabels)).toContain('is');
    expect(op.valueTypes.length).toBeGreaterThan(0);
  });
  it('summarizes the whole catalog', () => {
    const s = catalogSummary();
    expect(s.actions).toBeGreaterThanOrEqual(70);
    expect(s.triggers).toBeGreaterThanOrEqual(50);
    expect(s.operators).toBeGreaterThanOrEqual(20);
  });
});

describe('catalog: humanize', () => {
  it('makes readable labels and fixes acronyms', () => {
    expect(humanize('create_update_contact')).toBe('Create Update Contact');
    expect(humanize('send_sms')).toBe('Send SMS');
    expect(humanize('dnd_contact')).toBe('DND Contact');
  });
});

describe('sticky notes: body + preview', () => {
  it('builds the exact backend schema (content/positionX/positionY/width/height)', () => {
    const input: StickyNoteInput = { content: '<b>hi</b>' };
    const body = buildStickyBody('wf1', 'loc1', input) as Record<string, unknown>;
    expect(body.content).toBe('<b>hi</b>');
    expect(typeof body.positionX).toBe('number');
    expect(typeof body.positionY).toBe('number');
    expect(typeof body.width).toBe('number');
    expect(typeof body.height).toBe('number');
    expect(body.color).toMatch(/^#/);
    expect(body.workflowId).toBe('wf1');
    expect(body.locationId).toBe('loc1');
    // the bad keys the API explicitly rejects must NOT be present
    expect(body).not.toHaveProperty('text');
    expect(body).not.toHaveProperty('x');
  });

  it('honours overrides', () => {
    const body = buildStickyBody('wf1', 'loc1', { content: 'x', color: '#000000', positionX: 5, width: 99 }) as Record<string, unknown>;
    expect(body.color).toBe('#000000');
    expect(body.positionX).toBe(5);
    expect(body.width).toBe(99);
  });

  it('dry-run preview redacts the token', () => {
    const p = previewStickyNote('loc1', 'wf1', { content: 'x' }, { nowMs: Date.now(), token: TOKEN }) as { auth: { header: string } };
    expect(p.auth.header).not.toContain(TOKEN);
    expect(p.auth.header).toMatch(/Bearer/);
  });
});

describe('inject: catalog-aware validation', () => {
  it('warns on step types not in the static catalog (without blocking inject)', () => {
    const input: InjectWorkflowInput = {
      name: 'Mixed',
      steps: [{ type: 'add_contact_tag' }, { type: 'made_up_xyz' }],
    };
    const preview = previewInject('loc1', input, { nowMs: Date.now(), token: TOKEN }) as { warnings?: string[] };
    expect(preview.warnings).toBeDefined();
    expect(preview.warnings!.join(' ')).toContain('made_up_xyz');
  });

  it('does not warn when all step types are known', () => {
    const input: InjectWorkflowInput = { name: 'Clean', steps: [{ type: 'add_contact_tag' }, { type: 'wait' }] };
    const preview = previewInject('loc1', input, { nowMs: Date.now(), token: TOKEN }) as { warnings?: string[] };
    expect(preview.warnings).toBeUndefined();
  });
});
