/**
 * Shared CLI plumbing: the global option shape and the two helpers every command uses.
 *
 * Lives in its own module so command groups can be registered from separate files
 * (see cli/leads.ts) without importing cli/index.ts back into itself.
 */
import type { Command } from 'commander';
import { json } from './format.js';

export interface GlobalOpts {
  json?: boolean;
  dryRun?: boolean;
  yes?: boolean;
  confirm?: boolean;
  force?: boolean;
  tier?: string;
  apiVersion?: string;
  account?: string;
  verbose?: boolean;
}

/** Read the root program's global options regardless of how deeply the command is nested. */
export function getGlobals(cmd: Command): GlobalOpts {
  let root: Command = cmd;
  while (root.parent) root = root.parent;
  return root.opts<GlobalOpts>();
}

/** Print the short formatted line by default; raw JSON under --json. */
export function out(g: GlobalOpts, pretty: string, raw: unknown): void {
  process.stdout.write((g.json ? json(raw) : pretty) + '\n');
}
