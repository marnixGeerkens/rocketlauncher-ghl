import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfirmGate, redactDeep, shapeError } from '../src/mcp-gate.js';
import { ToolRegistry } from '../src/tool-registry.js';

const mockClient = {
  getConfig: () => ({
    accessToken: 'test',
    baseUrl: 'https://test.leadconnectorhq.com',
    version: '2021-07-28',
    locationId: 'test_location_123',
  }),
  makeRequest: async () => ({ success: true, data: {} }),
  deleteContact: async () => ({ success: true, data: { succeded: true } }),
  createContact: async () => ({ success: true, data: { contact: { id: 'new' } } }),
};

describe('redactDeep', () => {
  it('masks PIT keys, JWTs and secret-named fields', () => {
    const out = redactDeep({
      apiKey: 'pit-abcdefgh-1234-5678',
      note: 'auth via pit-abcdefgh-1234-5678 works',
      jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdef123456',
      nested: { access_token: 'whatever', name: 'keep me' },
    }) as any;
    expect(out.apiKey).toBe('<redacted>');
    expect(out.note).not.toContain('pit-abcdefgh');
    expect(out.jwt).toBe('<redacted>');
    expect(out.nested.access_token).toBe('<redacted>');
    expect(out.nested.name).toBe('keep me');
  });
});

describe('shapeError', () => {
  it('maps 429 to retryable RATE_LIMITED', () => {
    const e = shapeError(new Error('Request failed with status 429'));
    expect(e.code).toBe('RATE_LIMITED');
    expect(e.retryable).toBe(true);
  });
  it('maps 401 to non-retryable AUTH', () => {
    const e = shapeError(new Error('401 Unauthorized'));
    expect(e.code).toBe('AUTH');
    expect(e.retryable).toBe(false);
  });
  it('maps 5xx to retryable GHL_SERVER', () => {
    expect(shapeError(new Error('502 Bad Gateway')).retryable).toBe(true);
  });
  it('redacts secrets in the message', () => {
    const e = shapeError(new Error('bad token pit-abcdefgh-1234-5678'));
    expect(e.error).not.toContain('pit-abcdefgh');
  });
});

describe('ConfirmGate', () => {
  it('issues a token that is valid once for the same tool+args', () => {
    const gate = new ConfirmGate();
    const { confirm_token } = gate.issue('delete_contact', { contactId: 'x' });
    expect(gate.consume(confirm_token, 'delete_contact', { contactId: 'x' })).toBe(true);
    // one-time use
    expect(gate.consume(confirm_token, 'delete_contact', { contactId: 'x' })).toBe(false);
  });
  it('rejects a token for different args or tool', () => {
    const gate = new ConfirmGate();
    const a = gate.issue('delete_contact', { contactId: 'x' });
    expect(gate.consume(a.confirm_token, 'delete_contact', { contactId: 'OTHER' })).toBe(false);
    const b = gate.issue('delete_contact', { contactId: 'x' });
    expect(gate.consume(b.confirm_token, 'delete_task', { contactId: 'x' })).toBe(false);
  });
});

describe('ToolRegistry confirm gate + audit', () => {
  let auditDir: string;

  beforeAll(() => {
    auditDir = mkdtempSync(join(tmpdir(), 'rlu-ghl-audit-'));
    process.env.RLU_GHL_AUDIT_DIR = auditDir;
  });

  afterAll(() => {
    delete process.env.RLU_GHL_AUDIT_DIR;
    rmSync(auditDir, { recursive: true, force: true });
  });

  it('gated registry previews a destructive tool instead of executing, then executes with the token', async () => {
    const registry = new ToolRegistry(mockClient as any, { confirmGate: true, surface: 'mcp' });
    const first = (await registry.callTool('delete_contact', { contactId: 'c1' })) as any;
    expect(first.confirmation_required).toBe(true);
    expect(first.confirm_token).toBeTruthy();
    expect(first.access).toBe('delete');

    const second = (await registry.callTool('delete_contact', {
      contactId: 'c1',
      confirm_token: first.confirm_token,
    })) as any;
    expect(second?.confirmation_required).toBeUndefined();
  });

  it('ungated registry (CLI surface) executes destructive tools directly', async () => {
    const registry = new ToolRegistry(mockClient as any);
    const result = (await registry.callTool('delete_contact', { contactId: 'c2' })) as any;
    expect(result?.confirmation_required).toBeUndefined();
  });

  it('writes audit JSONL lines for mutations with redacted params', async () => {
    const registry = new ToolRegistry(mockClient as any, { confirmGate: true, surface: 'mcp' });
    await registry.callTool('delete_contact', { contactId: 'c3', apiKey: 'pit-abcdefgh-1234-5678' });

    const auditFile = join(auditDir, 'audit.jsonl');
    expect(existsSync(auditFile)).toBe(true);
    const lines = readFileSync(auditFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const entry = lines.find((l) => l.params?.contactId === 'c3');
    expect(entry).toBeTruthy();
    expect(entry.outcome).toBe('confirmation_required');
    expect(entry.surface).toBe('mcp');
    expect(entry.access).toBe('delete');
    expect(JSON.stringify(entry.params)).not.toContain('pit-abcdefgh');
  });

  it('GHL_SAFE_MODE=strict extends the gate to plain writes', async () => {
    process.env.GHL_SAFE_MODE = 'strict';
    try {
      const registry = new ToolRegistry(mockClient as any, { confirmGate: true, surface: 'mcp' });
      const res = (await registry.callTool('create_contact', { firstName: 'A' })) as any;
      expect(res.confirmation_required).toBe(true);
      expect(res.access).toBe('write');
    } finally {
      delete process.env.GHL_SAFE_MODE;
    }
  });
});
