/**
 * STAGE 11 — Dashboards & Widgets (offline; no network).
 * Covers the create/delete/embed preview shapes that gate live writes.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import { previewCreateDashboard, previewDeleteDashboard, previewAddEmbed, previewBuildSocial } from '../src/tier2/dashboards.js';

describe('dashboards: previewCreateDashboard', () => {
  it('targets POST /reporting/dashboards with the captured body shape', () => {
    const p = previewCreateDashboard('loc_test', { title: 'KPI Command Center' }) as { plan: string; body: any };
    expect(p.plan).toContain('/reporting/dashboards');
    expect(p.body.locationId).toBe('loc_test');
    expect(p.body.title).toBe('KPI Command Center');
    expect(Array.isArray(p.body.permissionAccess)).toBe(true);
    expect(p.body.permissionAccess).toHaveLength(3);
    expect(p.body.isPrivate).toBe(true); // private by default (UI default)
  });
  it('honors the shared (isPrivate:false) override', () => {
    const p = previewCreateDashboard('loc_test', { title: 'X', isPrivate: false }) as { body: any };
    expect(p.body.isPrivate).toBe(false);
  });
});

describe('dashboards: previewDeleteDashboard', () => {
  it('targets DELETE with a locationId + version body (optimistic lock)', () => {
    const p = previewDeleteDashboard('loc_test', 'dash_1') as { plan: string; body: any };
    expect(p.plan).toContain('DELETE');
    expect(p.plan).toContain('/reporting/dashboards/dash_1');
    expect(p.body.locationId).toBe('loc_test');
    expect(p.body).toHaveProperty('version');
  });
});

describe('dashboards: previewAddEmbed (custom-code element)', () => {
  it('plans a PUT and describes an object-embed widget with textInput', () => {
    const p = previewAddEmbed('loc_test', 'dash_1', { title: 'Voice Panel', type: 'iframe', content: '<iframe src="https://x.io"></iframe>' }) as { plan: string; widget: any };
    expect(p.plan).toContain('PUT');
    expect(p.plan).toContain('/reporting/dashboards/dash_1');
    expect(p.widget.identifier).toBe('object-embed');
    expect(p.widget.type).toBe('iframe');
    expect(p.widget.textInput).toContain('iframe');
  });
  it('supports url-type embeds', () => {
    const p = previewAddEmbed('loc_test', 'd', { title: 'T', type: 'url', content: 'https://rocket-launcher-land.vibepreview.com' }) as { widget: any };
    expect(p.widget.type).toBe('url');
    expect(p.widget.textInput).toContain('vibepreview.com');
  });
});

describe('dashboards: previewBuildSocial (curated Social Planner board)', () => {
  it('plans a create + a multi-widget save with the full social board', () => {
    const p = previewBuildSocial('loc_test', '📱 Social Media Overview') as { plan: string; title: string; widgets: string[] };
    expect(p.plan).toContain('/reporting/dashboards');
    expect(p.plan).toContain('create');
    expect(p.title).toBe('📱 Social Media Overview');
    expect(p.widgets).toHaveLength(16);
  });
  it('covers the metric families and the three chart archetypes', () => {
    const { widgets } = previewBuildSocial('loc_test', 'X') as { widgets: string[] };
    // the user's explicit asks
    expect(widgets).toContain('Total posts [numeric]');
    expect(widgets).toContain('Posts by social [donut]');
    expect(widgets).toContain('Daily post count [line]');
    // all six families represented + all three chart types present
    for (const m of ['posts', 'impressions', 'followers', 'likes', 'comments', 'shares']) {
      expect(widgets.some((w) => w.toLowerCase().includes(m))).toBe(true);
    }
    expect(widgets.filter((w) => w.includes('[numeric]'))).toHaveLength(6);
    expect(widgets.some((w) => w.includes('[donut]'))).toBe(true);
    expect(widgets.some((w) => w.includes('[line]'))).toBe(true);
  });
});
