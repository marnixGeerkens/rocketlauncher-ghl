const jwt = (exp: number): string => `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.sig`;
const OLD = jwt(Math.floor(Date.now() / 1000) + 60); // expires inside the 5 min renewal window
const NEW = jwt(Math.floor(Date.now() / 1000) + 3600);

const ensureFreshToken = jest.fn();
jest.mock('../src/tier2/auth.js', () => ({ ensureFreshToken: (...a: unknown[]) => ensureFreshToken(...a) }));
jest.mock('../src/cli/locations.js', () => ({ readLocationPit: () => 'pit-test' }));

import { makeKitContext } from '../src/kit/context.js';

describe('kit context', () => {
  it('renews an expiring session JWT before a write, so long imports survive the ~1h expiry', async () => {
    ensureFreshToken.mockResolvedValueOnce(OLD).mockResolvedValue(NEW);
    const ctx = await makeKitContext({ loc: 'LOC00000000000000001', gate: { allow: true } });
    expect(ctx.t2.token).toBe(OLD);
    const seen = await ctx.write('probe', {}, async () => ctx.t2.token);
    expect(seen).toBe(NEW);
    expect(ensureFreshToken).toHaveBeenCalledTimes(2);
    await ctx.write('probe', {}, async () => 0); // fresh token: no further refresh
    expect(ensureFreshToken).toHaveBeenCalledTimes(2);
  });
});
