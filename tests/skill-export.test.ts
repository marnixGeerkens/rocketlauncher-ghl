/** skill export: every top-level group appears, output stays ≤150 lines, frontmatter preserved. */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';
import { Command } from 'commander';
import { renderSkill } from '../src/cli/skill-export.js';

describe('skill export', () => {
  it('renders one line per group within the cap and keeps frontmatter', () => {
    const p = new Command('rlu-ghl');
    const grp = p.command('users').alias('u').description('Users (Tier 1)');
    grp.command('list').description('list');
    grp.command('get <userId>').description('get');
    const fm = '---\nname: rlu-ghl\ndescription: custom\n---';
    const md = renderSkill(p, fm);
    expect(md.startsWith(fm)).toBe(true);
    expect(md).toContain('- **users** (alias: u) — Users (Tier 1): list, get <userId>');
    expect(md.split('\n').length - 1).toBeLessThanOrEqual(150);
  });
});
