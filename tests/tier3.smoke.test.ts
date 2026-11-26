/**
 * STAGE 3 smoke + selector-drift canary for Tier 3 (Playwright).
 * Pure-logic tests run offline; the end-to-end canary runs only when a saved session exists
 * (and logs a skip otherwise — never silently passes).
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'test_location_123';

import { looksLikeJwt } from '../src/tier3/harvest.js';
import { isAuthenticatedUrl } from '../src/tier3/login.js';
import { SELECTORS, whoami } from '../src/tier3/capability.js';
import { sanitize, hasStorageState, listAccounts } from '../src/tier3/session.js';

const SAMPLE_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

describe('tier3: JWT discovery', () => {
  it('recognizes a JWT-shaped string', () => {
    expect(looksLikeJwt(SAMPLE_JWT)).toBe(true);
  });
  it('rejects non-JWT values', () => {
    expect(looksLikeJwt('pit-1234-5678')).toBe(false);
    expect(looksLikeJwt('hello world')).toBe(false);
    expect(looksLikeJwt('')).toBe(false);
  });
});

describe('tier3: authenticated URL heuristic', () => {
  it('treats app shell URLs as authenticated', () => {
    expect(isAuthenticatedUrl('https://app.gohighlevel.com/v2/location/abc/dashboard')).toBe(true);
    expect(isAuthenticatedUrl('https://app.leadconnectorhq.com/location/abc/contacts/')).toBe(true);
  });
  it('treats login/oauth screens as NOT authenticated', () => {
    expect(isAuthenticatedUrl('https://app.gohighlevel.com/login')).toBe(false);
    expect(isAuthenticatedUrl('https://app.gohighlevel.com/oauth/authorize')).toBe(false);
  });
  it('rejects non-GHL hosts', () => {
    expect(isAuthenticatedUrl('https://example.com/location/abc')).toBe(false);
  });
});

describe('tier3: selectors registry (drift anchors)', () => {
  it('defines non-empty CSS selectors for every named anchor', () => {
    const names = Object.keys(SELECTORS);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(typeof SELECTORS[name]).toBe('string');
      expect(SELECTORS[name].length).toBeGreaterThan(0);
    }
  });
});

describe('tier3: session paths', () => {
  it('sanitizes account labels to safe folder names', () => {
    expect(sanitize('My Agency!')).toBe('My_Agency');
    expect(sanitize('')).toBe('default');
  });
  it('reports no saved session for an unknown account', () => {
    expect(hasStorageState('definitely-not-a-real-account-xyz')).toBe(false);
  });
});

// End-to-end canary: needs a real logged-in session AND a live browser, so it's opt-in via
// RLU_LIVE_TESTS=1 (dynamic import('playwright') doesn't run under Jest's default VM anyway).
describe('tier3: selector-drift canary (live, opt-in)', () => {
  const account = listAccounts()[0];
  const live = process.env.RLU_LIVE_TESTS === '1' && Boolean(account);

  (live ? it : it.skip)(
    'loads the GHL app shell and finds the anchor selectors (no drift)',
    async () => {
      const r = await whoami(account);
      expect(r.url).toMatch(/gohighlevel|leadconnectorhq/);
      expect(r.selectorsMissing).toEqual([]); // fails loudly if GHL redesigned
    },
    120000,
  );

  if (!live) {
    it('NOTE: live canary skipped (set RLU_LIVE_TESTS=1 with a saved session to run it)', () => {
      expect(true).toBe(true);
    });
  }
});
