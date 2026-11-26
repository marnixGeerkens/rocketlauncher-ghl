import type { Command } from 'commander';
import { readFileSync } from 'node:fs';
import { resolveConfig, redactText } from './config.js';
import { getGlobals, out } from './globals.js';
import { previewInject } from '../tier2/inject.js';
import { injectWorkflowBatch, validateWorkflowBatch } from '../tier2/workflow-batch.js';

export function registerWorkflowBatch(workflow: Command): void {
  workflow.command('batch <json>')
    .description('create 1–100 draft workflows from a JSON array (inline or @file), with bounded parallelism')
    .option('--concurrency <n>', 'simultaneous workflows (1–4)', '2')
    .option('--folder <id>', 'place all workflows in an existing folder')
    .action(async (arg: string, options: { concurrency: string; folder?: string }, cmd: Command) => {
      const globals = getGlobals(cmd);
      try {
        const config = resolveConfig({ apiVersion: globals.apiVersion });
        const concurrency = Number(options.concurrency);
        const inputs = validateWorkflowBatch(JSON.parse(arg.startsWith('@') ? readFileSync(arg.slice(1), 'utf8') : arg), concurrency)
          .map(input => ({ ...input, ...(options.folder ? { folderId: options.folder } : {}) }));
        const ctx = { nowMs: Date.now(), account: globals.account };
        if (globals.dryRun || !globals.yes) {
          const plan = { dryRun: !!globals.dryRun, blocked: !globals.dryRun, concurrency,
            workflows: inputs.map(input => previewInject(config.locationId, input, ctx)) };
          out(globals, `${globals.dryRun ? 'DRY-RUN' : 'BLOCKED: use --yes to create drafts'} — ${inputs.length} workflows\n${JSON.stringify(plan, null, 2)}`, plan);
          if (!globals.dryRun) process.exitCode = 1;
          return;
        }
        const result = await injectWorkflowBatch(config.locationId, inputs, ctx, concurrency);
        out(globals, `${result.completed}/${result.total} workflows completed, ${result.verified} persistence checks passed (${result.elapsedMs} ms)\n${JSON.stringify(result.results, null, 2)}`, result);
        if (result.completed !== result.total || result.verified !== result.total) process.exitCode = 1;
      } catch (error) {
        const message = redactText((error as Error)?.message || String(error));
        out(globals, `Batch failed: ${message}`, { ok: false, error: message });
        process.exitCode = 1;
      }
    });
}
