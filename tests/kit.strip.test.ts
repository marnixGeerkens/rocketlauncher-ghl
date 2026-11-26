import {
  REDACTED, LOCATION_TOKEN, COMPANY_TOKEN, EXAMPLE_EMAIL, EXAMPLE_PHONE,
  emptyReport, sanitize, scrubString, stripCustomValues, tokenizeIds, isSecretKey, looksLikeSecret,
} from '../src/kit/strip.js';

// Fake, shape-only fixtures (none of these are real credentials).
const PIT = 'pit-0123abcd-4567-89ef-0123-456789abcdef';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.abcdefghijklmnopqrstuvwxyz0123456789';
const SK = 'sk-' + 'abcdefghijklmnopqrstuvwx';

describe('kit strip: secrets and personal data', () => {
  it('redacts credential-shaped strings anywhere in a string', () => {
    const r = emptyReport();
    const out = scrubString(`call with ${PIT} and ${JWT} and key ${SK} and Bearer abcdefghijklmnop1234`, r);
    expect(out).not.toMatch(/pit-0123|eyJhbGci|sk-abcdef|abcdefghijklmnop1234/);
    expect(r.secretStrings).toBe(4);
  });

  it('replaces emails and phone numbers with neutral examples, keeps example.com', () => {
    const r = emptyReport();
    const out = scrubString('mail jan@bedrijf.nl or ok@example.com, tel +31 6 12345678 / (415) 555-2671 / 415-555-2671', r);
    expect(out).not.toMatch(/jan@bedrijf|31 6 12345678|555-2671/);
    expect(out).toContain('ok@example.com');
    expect(out).toContain(EXAMPLE_EMAIL);
    expect(out).toContain(EXAMPLE_PHONE);
    expect(r.emails).toBe(1);
    expect(r.phones).toBe(3);
  });

  it('leaves merge tags and ordinary numbers alone', () => {
    const s = 'Hi {{contact.first_name}}, order 12345 at 2026-11-26 id 507f1f77bcf86cd799439011';
    expect(scrubString(s)).toBe(s);
  });

  it('redacts secret-named keys deeply, drops authorship keys, never mutates input', () => {
    const input = {
      name: 'wf',
      attributes: { apiKey: 'abc123', headers: [{ Authorization: 'Bearer zzzzzzzzzzzzzzzzzzzz' }], note: 'fine' },
      webhookSecret: 'shh',
      createdBy: 'USER1', nested: { updatedBy: 'USER2', userId: 'U3', keep: 1 },
      enabled: true,
    };
    const snapshot = JSON.stringify(input);
    const r = emptyReport();
    const out = sanitize(input, r) as typeof input;
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(out.attributes.apiKey).toBe(REDACTED);
    expect(out.attributes.headers[0]).toEqual({ Authorization: REDACTED });
    expect(out.webhookSecret).toBe(REDACTED);
    expect(out.attributes.note).toBe('fine');
    expect(out).not.toHaveProperty('createdBy');
    expect(out.nested).toEqual({ keep: 1 });
    expect(out.enabled).toBe(true);
    expect(r.droppedKeys).toBe(3);
    expect(r.secretKeys).toBe(3);
  });

  it('drops connected third-party account bindings (marketplace/MCP plugins)', () => {
    const out = sanitize({ plugins: [{ slug: 'mcp-app-x', accountId: 'manual_' + 'a'.repeat(64), accountDisplayName: 'Jan Peeters', allSkills: true }] });
    expect(out.plugins[0]).toEqual({ slug: 'mcp-app-x', allSkills: true });
  });

  it('isSecretKey does not flag ordinary keys', () => {
    for (const k of ['name', 'fieldKey', 'type', 'keywords', 'tokenCount']) expect(isSecretKey(k)).toBe(false);
    for (const k of ['token', 'apiKey', 'api_key', 'client_secret', 'password', 'Authorization']) expect(isSecretKey(k)).toBe(true);
  });

  it('looksLikeSecret ignores uuids and mongo ids', () => {
    expect(looksLikeSecret('3f2b8c1e-9a4d-4e6b-8f0a-1c2d3e4f5a6b')).toBe(false);
    expect(looksLikeSecret('507f1f77bcf86cd799439011')).toBe(false);
    expect(looksLikeSecret('Zm9vYmFyMTIzNDU2Nzg5MGFiY2RlZmdoaWprbG1ub3A')).toBe(true);
  });

  it('custom values: secret-looking values become <SET_ME:name> placeholders and are listed', () => {
    const r = emptyReport();
    const { values, placeholders } = stripCustomValues([
      { id: 'a', name: 'brand_color', fieldKey: '{{ custom_values.brand_color }}', value: '#ff6600' },
      { id: 'b', name: 'apify_api_key', value: 'xyz' },
      { id: 'c', name: 'webhook_url', value: 'https://hooks.example.com/abc' },
      { id: 'd', name: 'zapier', value: PIT },
      { id: 'e', name: 'owner_email', value: 'boss@firma.be' },
      { id: 'f', name: 'empty_token', value: '' },
    ], r);
    expect(values.map((v) => v.value)).toEqual([
      '#ff6600', '<SET_ME:apify_api_key>', '<SET_ME:webhook_url>', '<SET_ME:zapier>', EXAMPLE_EMAIL, '',
    ]);
    expect(placeholders.map((p) => p.name)).toEqual(['apify_api_key', 'webhook_url', 'zapier']);
    expect(placeholders[1].reason).toBe('secret-name');
    expect(placeholders[2].reason).toBe('secret-value');
    expect(JSON.stringify(placeholders)).not.toContain('hooks.example.com');
  });

  it('tokenizeIds swaps source location/company ids in values, substrings and keys', () => {
    const out = tokenizeIds(
      { url: 'https://x/v2/location/LOC123456789012345/wf', LOC123456789012345: 1, list: ['CMP123456789012345'] },
      { locationId: 'LOC123456789012345', companyId: 'CMP123456789012345' },
    );
    expect(out).toEqual({ url: `https://x/v2/location/${LOCATION_TOKEN}/wf`, [LOCATION_TOKEN]: 1, list: [COMPANY_TOKEN] });
  });
});
