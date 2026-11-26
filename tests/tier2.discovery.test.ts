/**
 * STAGE 8 smoke tests — Agent Studio + Vibe AI clients (offline; no network).
 * Covers header assembly, the alt-id query convention, and dry-run preview shape.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import { agentHeaders, SERVICES_BASE } from '../src/tier2/agents.js';
import { previewVibe, previewEditCode, previewPublish, type VibeCodeChange } from '../src/tier2/vibe.js';

describe('agents: headers', () => {
  it('assembles Agent Studio auth headers with the version header', () => {
    const h = agentHeaders('TOK', '2021-07-28');
    expect(h.authorization).toBe('Bearer TOK');
    expect(h.channel).toBe('APP');
    expect(h.source).toBe('WEB_USER');
    expect(h.version).toBe('2021-07-28');
    expect(h.origin).toContain('app.gohighlevel.com');
  });
  it('points at the services host (not the workflow backend)', () => {
    expect(SERVICES_BASE).toContain('services.leadconnectorhq.com');
  });
});

describe('vibe: previewVibe', () => {
  it('describes the create + generate plan without sending anything', () => {
    const preview = JSON.stringify(previewVibe('loc_test', 'Build me a coffee shop site', 'My Site'));
    expect(preview).toContain('/vibe-ai/projects');
    expect(preview).toContain('alt_id=loc_test');
    expect(preview).toContain('alt_type=location');
    expect(preview).toContain('chat');
    expect(preview).toContain('My Site'); // name override respected
  });
  it('defaults the project name to the prompt when no name is given', () => {
    const preview = previewVibe('loc_test', 'A taco truck page') as { name: string };
    expect(preview.name).toBe('A taco truck page');
  });
});

describe('vibe: previewEditCode (direct code write, zero credits)', () => {
  const changes: VibeCodeChange[] = [{ path: 'src/App.tsx', content: 'export const X = 1;\n' }];
  it('targets the edit-code endpoint with alt params and flags no-credits', () => {
    const p = previewEditCode('loc_test', 'proj_1', changes, 'tweak') as { plan: string; note: string; commit_message: string };
    expect(p.plan).toContain('/vibe-ai/projects/proj_1/edit-code');
    expect(p.plan).toContain('alt_id=loc_test');
    expect(p.note).toMatch(/does NOT use AI credits/i);
    expect(p.commit_message).toBe('tweak');
  });
  it('summarizes each change as path + byte count + short preview (no full dump)', () => {
    const p = previewEditCode('loc_test', 'proj_1', changes) as { changes: Array<{ path: string; bytes: number; preview: string }> };
    expect(p.changes[0].path).toBe('src/App.tsx');
    expect(p.changes[0].bytes).toBe(changes[0].content.length);
    expect(p.changes[0].preview.length).toBeLessThanOrEqual(120);
  });
  it('defaults the commit message when none is given', () => {
    const p = previewEditCode('loc_test', 'proj_1', changes) as { commit_message: string };
    expect(p.commit_message).toBe('Code edited via rlu-ghl');
  });
});

describe('vibe: previewPublish', () => {
  it('targets the publish endpoint with a version_id body', () => {
    const p = previewPublish('loc_test', 'proj_1', 'ver_abc') as { plan: string; body: { version_id: string } };
    expect(p.plan).toContain('/vibe-ai/projects/proj_1/publish');
    expect(p.plan).toContain('alt_id=loc_test');
    expect(p.body.version_id).toBe('ver_abc');
  });
  it('marks the version as latest when none is given', () => {
    const p = previewPublish('loc_test', 'proj_1') as { body: { version_id: string } };
    expect(p.body.version_id).toMatch(/latest/i);
  });
});
