/**
 * STAGE 2 smoke tests — Claude Code skill + plugin packaging integrity.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('plugin manifest', () => {
  const plugin = JSON.parse(read('.claude-plugin/plugin.json'));

  it('declares name, version and the bundled skill', () => {
    expect(plugin.name).toBe('rlu-ghl');
    expect(plugin.version).toBeTruthy();
    // The plugin ships the skill only; the MCP server is registered by the installer (claude mcp add).
    expect(plugin.skills).toContain('./skills/rlu-ghl');
    expect(plugin.mcpServers).toBeUndefined();
  });
});

describe('rlu-ghl skill', () => {
  const skill = read('skills/rlu-ghl/SKILL.md');
  const frontmatter = (skill.match(/^---\n([\s\S]*?)\n---/) || [, ''])[1];

  it('has YAML frontmatter with name and a substantial trigger description', () => {
    expect(frontmatter).toMatch(/\bname:\s*rlu-ghl/);
    const desc = (frontmatter.match(/description:\s*([\s\S]*)/) || [, ''])[1].trim();
    expect(desc.length).toBeGreaterThan(200); // pushy, keyword-rich
  });

  it('mentions the key trigger keywords', () => {
    for (const kw of ['GoHighLevel', 'GHL', 'contacts', 'opportunities', 'pipelines', 'workflow']) {
      expect(skill).toContain(kw);
    }
  });

  it('teaches the safe-mode write workflow (dry-run before --yes)', () => {
    expect(skill).toContain('--dry-run');
    expect(skill).toContain('--yes');
    expect(skill.toLowerCase()).toContain('blocked by default');
  });

  it('ships the reference docs', () => {
    for (const ref of ['cli.md', 'tiers.md', 'recipes.md']) {
      expect(existsSync(join(root, 'skills/rlu-ghl/references', ref))).toBe(true);
    }
  });
});
