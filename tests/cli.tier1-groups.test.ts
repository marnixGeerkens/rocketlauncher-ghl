/** Table-driven Tier-1 groups: every sub maps to a registered tool; arg building is deterministic. Offline. */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';
process.env.GHL_API_KEY = process.env.GHL_API_KEY || 'pit-test-0000-0000-0000-000000000000';

import { TIER1_GROUPS, buildArgs, coerce } from '../src/cli/tier1-groups.js';
import { Dispatcher } from '../src/cli/dispatcher.js';
import { resolveConfig } from '../src/cli/config.js';

describe('tier1 groups', () => {
  const d = new Dispatcher(resolveConfig());
  const known = new Set(d.inventory().map((t) => t.name));

  for (const [g, group] of Object.entries(TIER1_GROUPS)) {
    for (const [s, sub] of Object.entries(group.subs)) {
      it(`${g} ${s} → ${sub.tool} is a registered tool`, () => {
        expect(known.has(sub.tool)).toBe(true);
      });
    }
  }

  it('builds args from positionals, opts, --set and config fills', () => {
    const sub = TIER1_GROUPS.funnels.subs['redirect-update'];
    const args = buildArgs(sub, ['r1'], { target: '/x', set: ['limit=5', 'flag=true'] }, { locationId: 'loc_test' });
    expect(args).toEqual({ redirectId: 'r1', target: '/x', limit: 5, flag: true, locationId: 'loc_test' });
  });

  it('requires companyId for agency subs', () => {
    expect(() => buildArgs(TIER1_GROUPS.saas.subs.plans, [], {}, {})).toThrow(/companyId/);
    expect(buildArgs(TIER1_GROUPS.saas.subs.plans, [], {}, { companyId: 'c1' })).toEqual({ companyId: 'c1' });
  });

  it('coerces scalars and JSON', () => {
    expect([coerce('3'), coerce('false'), coerce('[1]'), coerce('abc')]).toEqual([3, false, [1], 'abc']);
  });
});
