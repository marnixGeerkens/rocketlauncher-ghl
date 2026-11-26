/**
 * STAGE 7 smoke tests — the workflow INJECTOR (offline; no network).
 * Covers template linking, catalog-default merging, trigger-body assembly, AI-plan normalization,
 * and dry-run redaction. The live persistence path (create → auto-save) is exercised separately.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import {
  buildTemplates,
  buildTriggerBody,
  templatesFromActions,
  previewInject,
  type InjectWorkflowInput,
} from '../src/tier2/inject.js';
import { buildFolderBody } from '../src/tier2/folders.js';

function jwt(claims: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.sig`;
}
const TOKEN = jwt({ authClass: 'User', authClassId: 'USER123', exp: 9999999999 });

describe('inject: buildTemplates', () => {
  it('assigns order and links steps as a linked list', () => {
    const t = buildTemplates([{ type: 'wait' }, { type: 'add_notes' }, { type: 'add_contact_tag' }]);
    expect(t).toHaveLength(3);
    expect(t.map((s) => s.order)).toEqual([0, 1, 2]);
    expect(t[0].next).toBe(t[1].id);
    expect(t[1].next).toBe(t[2].id);
    // the terminal step omits `next` entirely — publish rejects an explicit null
    expect(t[2].next).toBeUndefined();
    expect('next' in t[2]).toBe(false);
    // every step names its predecessor, which publish also requires
    expect(t[0].parentKey).toBeNull();
    expect(t[1].parentKey).toBe(t[0].id);
    expect(t[2].parentKey).toBe(t[1].id);
  });

  it('merges caller attributes over the catalog action defaults', () => {
    const [tag] = buildTemplates([{ type: 'add_contact_tag', attributes: { tags: ['hot-lead'] } }]);
    expect(tag.type).toBe('add_contact_tag');
    expect(tag.attributes.tags).toEqual(['hot-lead']);
  });

  it('falls back to the action type as name when none is given', () => {
    const [s] = buildTemplates([{ type: 'wait' }]);
    expect(s.name).toBeTruthy(); // catalog name ("Wait step") or the type
    expect(s.id).toMatch(/[0-9a-f-]{36}/);
  });
});

describe('inject: buildTriggerBody', () => {
  it('assembles the captured trigger shape', () => {
    const b = buildTriggerBody('wf1', 'loc_test', { type: 'contact_created', name: 'Contact Created' });
    expect(b.workflowId).toBe('wf1');
    expect(b.location_id).toBe('loc_test');
    expect(b.type).toBe('contact_created');
    expect(b.masterType).toBe('internal');
    expect(b.status).toBe('draft');
    expect(Array.isArray(b.conditions)).toBe(true);
  });
});

describe('inject: templatesFromActions (AI plan → templates)', () => {
  it('sorts by order and re-links next, preserving attributes', () => {
    const actions = [
      { id: 'b', type: 'add_contact_tag', order: 1, attributes: { tags: ['x'] }, next: 'zzz' },
      { id: 'a', type: 'wait', order: 0, attributes: { type: 'time' }, next: 'b' },
    ];
    const t = templatesFromActions(actions);
    expect(t.map((s) => s.type)).toEqual(['wait', 'add_contact_tag']); // re-ordered
    expect(t[0].next).toBe(t[1].id);
    expect(t[1].next).toBeUndefined();
    expect(t[1].parentKey).toBe(t[0].id);
    expect(t[1].attributes.tags).toEqual(['x']);
  });
});

describe('folders: buildFolderBody', () => {
  it('builds the captured directory body with updatedBy from the JWT', () => {
    const b = buildFolderBody('My Folder', TOKEN);
    expect(b.type).toBe('directory');
    expect(b.name).toBe('My Folder');
    expect(b.updatedBy).toBe('USER123');
    expect(b.parentId).toBeNull();
  });
  it('nests under a parent folder when given', () => {
    const b = buildFolderBody('Child', TOKEN, 'parent-id');
    expect(b.parentId).toBe('parent-id');
  });
});

describe('inject: previewInject redaction', () => {
  it('never exposes the raw token and lists the planned calls', () => {
    const input: InjectWorkflowInput = {
      name: 'Test',
      triggers: [{ type: 'contact_created' }],
      steps: [{ type: 'wait' }, { type: 'add_contact_tag', attributes: { tags: ['t'] } }],
    };
    const preview = JSON.stringify(previewInject('loc_test', input, { nowMs: Date.now(), token: TOKEN }));
    expect(preview).not.toContain(TOKEN);
    expect(preview).toContain('«redacted»');
    expect(preview).toContain('auto-save');
    expect(preview).toContain('contact_created');
  });
});
