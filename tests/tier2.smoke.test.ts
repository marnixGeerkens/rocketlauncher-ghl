/**
 * STAGE 4 smoke tests — Tier-2 internal API (offline; no network).
 * Covers JWT decode, expiry guard, token resolution, create-body assembly, and redacted preview.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import {
  decodeJwt,
  isExpired,
  resolveInternalToken,
  selectBestInternalToken,
  buildHeaders,
  previewRequest,
} from '../src/tier2/client.js';
import { buildCreateBody, workflowPath } from '../src/tier2/workflows.js';
import { parseSse } from '../src/tier2/ai-builder.js';

/** Build a synthetic JWT with the given claims (signature is a throwaway). */
function jwt(claims: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.sig`;
}

const TOKEN = jwt({ authClass: 'User', authClassId: 'USER123', channel: 'APP', source: 'WEB_USER', iat: 1000, exp: 2000 });

describe('tier2: JWT', () => {
  it('decodes claims', () => {
    expect(decodeJwt(TOKEN)?.authClassId).toBe('USER123');
    expect(decodeJwt('not.a.jwt-with-bad-b64')).toBeUndefined();
    expect(decodeJwt('garbage')).toBeUndefined();
  });
  it('detects expiry against an injected clock', () => {
    expect(isExpired(TOKEN, 1500 * 1000)).toBe(false); // before exp (2000s)
    expect(isExpired(TOKEN, 2001 * 1000)).toBe(true); // after exp
  });
});

describe('tier2: token resolution', () => {
  afterEach(() => {
    delete process.env.GHL_INTERNAL_TOKEN;
  });
  it('prefers GHL_INTERNAL_TOKEN', () => {
    process.env.GHL_INTERNAL_TOKEN = TOKEN;
    expect(resolveInternalToken()).toBe(TOKEN);
  });
  it('prefers an unexpired User access token over an expired token from another account', () => {
    const expired = jwt({ authClass: 'User', exp: 1_000 });
    const fresh = jwt({ authClass: 'User', exp: 3_000 });
    expect(
      selectBestInternalToken(
        [
          ['cookie:access-token-v2', expired],
          ['cookie:access-token-v2', fresh],
        ],
        2_000 * 1000,
      ),
    ).toBe(fresh);
  });
});

describe('tier2: headers', () => {
  it('assembles the discovered internal headers with Bearer auth', () => {
    const h = buildHeaders(TOKEN);
    expect(h.authorization).toBe(`Bearer ${TOKEN}`);
    expect(h.channel).toBe('APP');
    expect(h.source).toBe('WEB_USER');
    expect(h.origin).toContain('client-app-automation-workflows.leadconnectorhq.com');
  });
});

describe('tier2: workflow create body', () => {
  it('builds a draft workflow body with updatedBy from the JWT', () => {
    const body = buildCreateBody({ name: 'My WF' }, TOKEN) as Record<string, unknown>;
    expect(body.name).toBe('My WF');
    expect(body.status).toBe('draft');
    expect(body.updatedBy).toBe('USER123');
    expect(body.newTriggers).toEqual([]);
    expect(body.triggersChanged).toBe(false);
  });
  it('flags triggersChanged + includes company_id when provided', () => {
    const body = buildCreateBody(
      { name: 'WF', companyId: 'CO1', triggers: [{ type: 'facebook_comment_on_post' }] },
      TOKEN,
    ) as Record<string, unknown>;
    expect(body.company_id).toBe('CO1');
    expect(body.triggersChanged).toBe(true);
    expect((body.newTriggers as unknown[]).length).toBe(1);
  });
  it('encodes the location id in the path', () => {
    expect(workflowPath('abc/def')).toBe('/workflow/abc%2Fdef');
  });
});

describe('tier2: AI builder SSE parsing', () => {
  it('parses GHL workflow events from an event-stream', () => {
    const stream = [
      'data: {"type":"data-trace-init","data":"{\\"traceId\\":\\"abc\\"}"}',
      '',
      'data: {"type":"data-workflow-event","data":"{\\"type\\":\\"workflow:progress\\",\\"payload\\":{\\"message\\":\\"Analyzing...\\"}}"}',
      '',
      'data: {"type":"data-workflow-event","data":"{\\"type\\":\\"workflow:clarification\\",\\"payload\\":{\\"clarification\\":{\\"canonicalRequest\\":\\"Build X\\"}}}"}',
    ].join('\n');
    const events = parseSse(stream);
    expect(events.find((e) => e.type === 'workflow:progress')).toBeTruthy();
    expect(events.find((e) => e.type === 'workflow:clarification')).toBeTruthy();
  });
  it('ignores malformed lines', () => {
    expect(parseSse('data: not-json\n\nrandom line').length).toBe(0);
  });
});

describe('tier2: preview redaction', () => {
  it('never exposes the raw token in a dry-run preview', () => {
    const p = previewRequest('POST', '/workflow/loc', { name: 'x' }, TOKEN) as { headers: Record<string, string> };
    expect(p.headers.authorization).not.toContain('USER123');
    expect(p.headers.authorization).toMatch(/Bearer .*…/);
  });
});
