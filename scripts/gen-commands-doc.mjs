#!/usr/bin/env node
// Generates docs/COMMANDS.md from the CLI itself (`rlu-ghl commands --json`), so it cannot go stale.
// Usage: npm run build && npm run docs:commands
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = execFileSync(process.execPath, [join(root, 'bin', 'rlu-ghl.mjs'), 'commands', '--json'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, GHL_API_KEY: '', GHL_LOCATION_ID: '' },
});
const commands = JSON.parse(raw).commands.filter((c) => c.path !== 'rlu-ghl');

// One real, copy-pasteable example per group. Anything that writes is previewed with --dry-run.
const examples = {
  auth: 'rlu-ghl auth status',
  tools: 'rlu-ghl tools list -s contact',
  call: `rlu-ghl call search_contacts '{"limit":5}'`,
  contacts: 'rlu-ghl contacts count',
  kit: 'rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master',
  workflow: 'rlu-ghl workflow --help',
  'workflow-v3': 'rlu-ghl workflow-v3 --help',
  'super-agent': 'rlu-ghl super-agent --help',
  'voice-ai': 'rlu-ghl voice-ai --help',
  leads: 'rlu-ghl leads status --location <locationId>',
  rebuild: 'rlu-ghl rebuild extract https://example.com',
  funnels: 'rlu-ghl funnels --help',
  pit: 'rlu-ghl pit --help',
  knowledge: 'rlu-ghl knowledge --help',
  changelog: 'rlu-ghl changelog',
  commands: 'rlu-ghl commands -s workflow',
};

const groups = new Map();
for (const c of commands) {
  const g = c.path.split(' ')[1];
  if (!groups.has(g)) groups.set(g, []);
  groups.get(g).push(c);
}

const esc = (s) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const tierOf = (d) => {
  const t = [...new Set([...d.matchAll(/Tier[ -]?([123])/gi)].map((m) => m[1]))];
  return t.length ? t.join('+') : '';
};

let out = `# Command reference

Generated from the CLI by \`npm run docs:commands\` (source: \`rlu-ghl commands --json\`). Do not edit by hand.
Run \`rlu-ghl <group> <command> --help\` for every flag.

**Global flags** (work on every command): \`--json\` raw JSON, \`--dry-run\` preview writes, \`--yes\` execute a write,
\`--confirm\` write outside the sandbox location, \`--force\` second gate for deletes, \`--tier <1|2|3>\` force a tier,
\`--account <name>\` pick a saved login, \`--verbose\`.

**Tier column:** 1 = official API with your Private Integration Token, 2 = internal API with your logged-in session
(\`rlu-ghl auth login\`), 3 = browser. A blank tier means the description does not say; the command picks the best
available tier itself. Required token scopes are named in each command's \`--help\` text where they apply.

`;

out += '| Group | What it does |\n|---|---|\n';
for (const [g, list] of groups) {
  const head = list.find((c) => c.path === `rlu-ghl ${g}`) ?? list[0];
  out += `| [\`${g}\`](#${g.replace(/[^a-z0-9-]/g, '')}) | ${esc(head.description).slice(0, 110)} |\n`;
}

for (const [g, list] of groups) {
  const head = list.find((c) => c.path === `rlu-ghl ${g}`) ?? list[0];
  out += `\n## ${g}\n\n${esc(head.description)}\n\n`;
  if (examples[g]) out += '```bash\n' + examples[g] + '\n```\n\n';
  const subs = list.filter((c) => c !== head);
  if (subs.length) {
    out += '| Command | What it does | Tier |\n|---|---|---|\n';
    for (const c of subs) {
      const args = c.arguments?.map((a) => (a.required ? `<${a.name}>` : `[${a.name}]`)).join(' ') ?? '';
      const name = c.path.replace('rlu-ghl ', '') + (args ? ` ${args}` : '');
      out += `| \`${name}\` | ${esc(c.description)} | ${tierOf(c.description)} |\n`;
    }
  }
}

writeFileSync(join(root, 'docs', 'COMMANDS.md'), out.replace(/\r?\n/g, '\n'));
console.log(`docs/COMMANDS.md: ${groups.size} groups, ${commands.length} commands`);
