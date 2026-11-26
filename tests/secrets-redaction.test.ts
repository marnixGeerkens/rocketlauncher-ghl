/** Phase 1 guardrail: nothing from ~/.rlu-ghl/.env may reach logs, --json output or error messages. */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import { redactText } from '../src/cli/config.js';
import { GHLApiClient } from '../src/clients/ghl-api-client.js';
import { Dispatcher } from '../src/cli/dispatcher.js';

const PIT = 'pit-0123abcd-4567-89ef-0123-456789abcdef';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.abcdefghijklmnopqrstuvwxyz0123456789';

describe('secrets never leak', () => {
  it('redactText masks PIT, JWT and Bearer tokens inside text and JSON', () => {
    const json = JSON.stringify({ headers: { Authorization: `Bearer ${PIT}` }, token: JWT, note: `key ${PIT}` });
    const r = redactText(json);
    expect(r).not.toContain(PIT);
    expect(r).not.toContain(JWT);
    expect(r).toContain('…cdef');
  });

  it('API client errors carry method + path + status and never the token', async () => {
    const client = new GHLApiClient({ accessToken: PIT, baseUrl: 'http://127.0.0.1:1', version: '2021-07-28', locationId: 'loc_test' } as any);
    let msg = '';
    try {
      await (client as any).axiosInstance.get(`/contacts/?q=${PIT}`);
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/^GHL API Error \(\w+\) GET \/contacts\//);
    expect(msg).not.toContain(PIT);
  });
});

describe('RLU_TEST_LOCATION sandbox guard', () => {
  it('blocks writes to a non-sandbox location unless --confirm', async () => {
    const d = new Dispatcher({ accessToken: PIT, baseUrl: 'http://127.0.0.1:1', version: '2021-07-28', locationId: 'loc_test', agencyToken: PIT } as any);
    process.env.RLU_TEST_LOCATION = 'loc_sandbox';
    try {
      await expect(d.dispatch('create_contact', { firstName: 'x' }, { allowWrite: true, tier: 1 })).rejects.toThrow(/RLU_TEST_LOCATION/);
      // --confirm passes the guard (then fails on the network, which proves the guard was cleared)
      await expect(d.dispatch('create_contact', { firstName: 'x' }, { allowWrite: true, confirm: true, tier: 1 })).rejects.not.toThrow(/RLU_TEST_LOCATION/);
    } finally {
      delete process.env.RLU_TEST_LOCATION;
    }
  });
});
