/**
 * STAGE 1 smoke tests for the rlu-ghl CLI layer (offline — no network).
 * Covers: secret redaction, required-config errors, tier dispatch write-gating
 * against the REAL registry, and compact output formatting.
 */

// Force test creds BEFORE importing config (dotenv uses override:false, so these win).
process.env.GHL_API_KEY = 'pit-test-0000-1111-2222-333344445555';
process.env.GHL_LOCATION_ID = 'test_location_123';
process.env.GHL_BASE_URL = 'https://test.leadconnectorhq.com';
process.env.NODE_ENV = 'test';

import { redact, redactText, resolveConfig, ConfigError, DEFAULT_API_VERSION } from '../src/cli/config.js';
import { Dispatcher, WriteBlocked } from '../src/cli/dispatcher.js';
import { formatToolList, summarize } from '../src/cli/format.js';

describe('config: redaction', () => {
  it('masks a pit token to prefix + last4', () => {
    expect(redact('pit-0123abcd-4567-89ef-0123-456789abcdef')).toBe('pit-…cdef');
  });
  it('handles empty/short secrets', () => {
    expect(redact('')).toBe('(none)');
    expect(redact('abc')).toBe('••••');
  });
  it('scrubs token-like substrings from free text', () => {
    const dirty = 'Authorization: Bearer pit-0123abcd-4567-89ef-0123-456789abcdef failed';
    const clean = redactText(dirty);
    expect(clean).not.toContain('bbde8c6c9962');
    expect(clean).toContain('…');
  });
});

describe('config: resolution', () => {
  it('resolves with defaults and required location', () => {
    const c = resolveConfig();
    expect(c.locationId).toBe('test_location_123');
    expect(c.baseUrl).toBe('https://test.leadconnectorhq.com');
    expect(c.version).toBeTruthy();
  });
  it('honors a per-call api-version override', () => {
    expect(resolveConfig({ apiVersion: '2021-04-15' }).version).toBe('2021-04-15');
  });
  it('uses the spec default version when none set', () => {
    const prev = process.env.GHL_API_VERSION;
    delete process.env.GHL_API_VERSION;
    expect(resolveConfig().version).toBe(DEFAULT_API_VERSION);
    if (prev) process.env.GHL_API_VERSION = prev;
  });
  it('throws ConfigError when GHL_LOCATION_ID is missing (no default)', () => {
    const prev = process.env.GHL_LOCATION_ID;
    delete process.env.GHL_LOCATION_ID;
    expect(() => resolveConfig()).toThrow(ConfigError);
    process.env.GHL_LOCATION_ID = prev;
  });
});

describe('dispatcher: write classification & gating (real registry, offline)', () => {
  const d = new Dispatcher(resolveConfig());

  it('classifies reads vs writes vs destructive from the live inventory', () => {
    expect(d.isWrite('search_contacts')).toBe(false);
    expect(d.isWrite('get_contact')).toBe(false);
    expect(d.isWrite('create_contact')).toBe(true);
    expect(d.isWrite('delete_contact')).toBe(true);
  });

  it('blocks a write when allowWrite is not set (no network reached)', async () => {
    await expect(d.dispatch('create_contact', { firstName: 'x' })).rejects.toBeInstanceOf(WriteBlocked);
  });

  it('reports Tier 2/3 as unsupported when forced (skeleton)', async () => {
    await expect(d.dispatch('search_contacts', {}, { tier: 2 })).rejects.toThrow(/Tier 2/);
    await expect(d.dispatch('search_contacts', {}, { tier: 3 })).rejects.toThrow(/Tier 3/);
  });

  it('exposes a non-trivial Tier-1 inventory', () => {
    expect(d.inventory().length).toBeGreaterThan(100);
  });
});

describe('format: compact output', () => {
  it('summarizes an array payload with a count + rows', () => {
    const out = summarize({ contacts: [{ id: '1', firstName: 'Ann' }, { id: '2', email: 'b@x.io' }] });
    expect(out).toContain('2 contacts');
    expect(out).toContain('Ann');
  });
  it('renders a tool list with flags and a truncation footer', () => {
    const items = [
      { name: 'create_contact', module: 'contact', description: '', category: 'contacts', access: 'write', destructive: false, readOnly: false, idempotent: false, required: [], scopes: [], source: 's', stability: 'official' as const },
      { name: 'delete_contact', module: 'contact', description: '', category: 'contacts', access: 'delete', destructive: true, readOnly: false, idempotent: false, required: [], scopes: [], source: 's', stability: 'official' as const },
    ];
    const out = formatToolList(items, 1);
    expect(out).toContain('2 tool(s)');
    expect(out).toContain('create_contact');
    expect(out).toContain('1 more');
  });
});
