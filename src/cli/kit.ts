/**
 * `rlu-ghl kit export|import` — portable snapshot: dump a live location's config into JSON files
 * and rebuild it in any other GHL account. See kits/README.md.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Command } from 'commander';
import { redactText } from './config.js';
import { getGlobals, out } from './globals.js';
import { makeKitContext } from '../kit/context.js';
import { exportKit } from '../kit/export.js';
import { importKit, formatPlan } from '../kit/import.js';
import type { Manifest } from '../kit/types.js';

const csv = (s?: string): string[] | undefined => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined);

export function registerKit(program: Command): void {
  const kit = program.command('kit').description('portable snapshot: export a live location to JSON, import it into any account');

  kit
    .command('export')
    .description('read-only: write one JSON file per asset type + manifest.json (secrets/PII stripped, no CRM data)')
    .requiredOption('--loc <locationId>', 'source location id (needs its PIT saved or in env, plus a Tier-2 session)')
    .requiredOption('--out <dir>', 'output directory')
    .option('--company <id>', 'source company/agency id to tokenise (default GHL_COMPANY_ID)')
    .option('--only <types>', 'comma list of asset types to export')
    .option('--name <text>', 'kit name for the manifest')
    .option('--snapshot <text>', 'note which native snapshot this mirrors')
    .action(async (o: { loc: string; out: string; company?: string; only?: string; name?: string; snapshot?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const ctx = await makeKitContext({ loc: o.loc, account: g.account, gate: { allow: false } });
      const m = await exportKit(
        ctx,
        { out: resolve(o.out), companyId: o.company || process.env.GHL_COMPANY_ID, only: csv(o.only), name: o.name, snapshot: o.snapshot },
        (s) => { if (!g.json) process.stderr.write(s + '\n'); },
      );
      const lines = m.assets.map((a) => `${a.status === 'exported' ? '✓' : a.status === 'skipped' ? '-' : '✗'} ${a.type.padEnd(17)} ${String(a.count).padStart(4)}  ${a.status === 'exported' ? `tier ${a.tier}` : (a.reason ?? '')}`);
      out(g, `${lines.join('\n')}\nwrote ${resolve(o.out)} (read-only export; ${m.secretPlaceholders.length} secret placeholder(s))`, m);
    });

  kit
    .command('import')
    .description('rebuild a kit in a location. DRY-RUN by default; writes need --yes --confirm')
    .requiredOption('--loc <locationId>', 'target location id')
    .requiredOption('--from <dir>', 'kit directory (contains manifest.json)')
    .option('--company <id>', 'target company/agency id (default GHL_COMPANY_ID)')
    .option('--only <types>', 'comma list of asset types to import')
    .action(async (o: { loc: string; from: string; company?: string; only?: string }, cmd: Command) => {
      const g = getGlobals(cmd);
      const dir = resolve(o.from);
      const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest;
      const write = Boolean(g.yes && g.confirm && !g.dryRun);
      if ((g.yes || g.confirm) && !write && !g.dryRun) {
        out(g, '🛑 BLOCKED: real writes need BOTH --yes and --confirm. Running as dry-run instead.', { blocked: true });
      }
      const ctx = await makeKitContext({ loc: o.loc, account: g.account, gate: { allow: write } });
      try {
        const plan = await importKit(ctx, { dir, manifest, companyId: o.company || process.env.GHL_COMPANY_ID, only: csv(o.only), write }, (s) => { if (!g.json) process.stderr.write(s + '\n'); });
        out(g, formatPlan(plan, write), plan);
        if (plan.errors > 0) process.exitCode = 1;
      } catch (e) {
        const msg = redactText((e as Error).message);
        out(g, `✗ kit import failed: ${msg}`, { ok: false, error: msg });
        process.exitCode = 1;
      }
    });
}
