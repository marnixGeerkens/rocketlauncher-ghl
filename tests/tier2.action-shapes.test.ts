/**
 * STAGE 19 — VERIFIED action attribute shapes, captured live from the user's own 147 workflows
 * (scripts/capture-action-shapes.mjs → sanitize → references/catalog/live-action-shapes.json) and
 * baked into action-configs.json (scripts/bake-action-skeletons.mjs). These tests lock the real
 * keys — and guard against regressing to the earlier *guessed* keys that the live capture corrected.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const shapes = JSON.parse(
  readFileSync(join(__dirname, '..', 'skills', 'rlu-ghl', 'references', 'catalog', 'live-action-shapes.json'), 'utf8'),
);
const configs = JSON.parse(readFileSync(join(__dirname, '..', 'src', 'tier2', 'data', 'action-configs.json'), 'utf8'));

describe('verified live action shapes', () => {
  it('captured a broad set of real action/trigger types from the account', () => {
    expect(Object.keys(shapes).length).toBeGreaterThanOrEqual(40);
  });

  it('contains no leaked account secrets (sanitized)', () => {
    const raw = JSON.stringify(shapes);
    expect(raw).not.toMatch(/hotmail|gmail|aluvenster|storage\.googleapis/i);
    expect(raw).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/); // no uuids
  });

  // The corrections — earlier docs GUESSED these keys; the live capture proved them wrong.
  it('goto uses targetNodeId (NOT the earlier guess targetStepId)', () => {
    expect(shapes.goto.shape).toMatchObject({ targetNodeId: '<id>', type: 'goto' });
    expect(configs.goto.attributes).toMatchObject({ targetNodeId: '', type: 'goto' });
    expect(configs.goto.attributes).not.toHaveProperty('targetStepId');
  });

  it('voicemail uses attachment{url,name,size} (NOT the earlier guess fileUrl)', () => {
    expect(shapes.voicemail.shape.attachment).toMatchObject({ url: '<url>' });
    expect(configs.voicemail.attributes).toHaveProperty('attachment.url');
    expect(configs.voicemail.attributes).not.toHaveProperty('fileUrl');
  });

  it('internal_notification is channel-nested {type,email:{…}} with userType custom_email (NOT flat fromName/subject)', () => {
    expect(shapes.internal_notification.shape).toMatchObject({ type: 'email', email: { userType: 'custom_email' } });
    expect(configs.internal_notification.attributes.email).toHaveProperty('from_name');
    expect(configs.internal_notification.attributes.email).toHaveProperty('subject');
    expect(configs.internal_notification.attributes).not.toHaveProperty('fromName');
  });

  it('add_to_affiliate_campaign uses snake_case campaign_id (NOT the earlier guess campaignId)', () => {
    expect(shapes.add_to_affiliate_campaign.shape).toMatchObject({ campaign_id: '<id>', type: 'add_to_affiliate_campaign' });
    expect(configs.add_to_affiliate_campaign.attributes).not.toHaveProperty('campaignId');
  });

  // Newly-decoded actions/structures that were UNVERIFIED before.
  it('agent_studio_execution (the Agent Studio "Invoke Agent" action) is {message,agent_id}', () => {
    expect(shapes.agent_studio_execution.shape).toMatchObject({ message: expect.any(String), agent_id: '' });
    expect(configs.agent_studio_execution.attributes).toMatchObject({ message: '', agent_id: '', type: 'agent_studio_execution' });
  });

  it('workflow_split is the multipath model: cat=multi-path with transitions[] (condition/conditionType/isPrimaryBranch)', () => {
    const s = shapes.workflow_split.shape as Record<string, unknown>;
    expect(s.cat).toBe('multi-path');
    expect(Array.isArray(s.transitions)).toBe(true);
    expect((s.transitions as Array<Record<string, unknown>>)[0]).toMatchObject({ conditionType: 'default' });
  });

  it('workflow_goal carries op + segments[].conditions[].goal_condition + action', () => {
    const s = shapes.workflow_goal.shape as Record<string, unknown>;
    expect(s).toMatchObject({ type: 'workflow_goal' });
    expect(s).toHaveProperty('segments');
    expect(s).toHaveProperty('action');
  });

  it('update_contact_field uses actionType=update_field_data + fields[]{field,value,title,type}', () => {
    const s = shapes.update_contact_field.shape as Record<string, unknown>;
    expect(s.actionType).toBe('update_field_data');
    expect(Array.isArray(s.fields)).toBe(true);
  });
});
