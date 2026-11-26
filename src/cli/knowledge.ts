import type { Command } from 'commander';
import { existsSync } from 'node:fs';
import { getGlobals, out } from './globals.js';
import { bundledKnowledgePath, defaultKnowledgeStore, ingestCatalog, knowledgeStatus, readCatalog, searchKnowledge } from '../knowledge/catalog.js';
import { endpointBoundary, endpointProvenance, lookupEndpoint, readEndpoints, searchEndpoints } from '../knowledge/endpoints.js';

export function registerKnowledgeCommands(program: Command): void {
  const knowledge = program.command('knowledge').description('Search reviewed local knowledge; no network calls or command execution')
    .option('--store <path>', 'local catalog snapshot', defaultKnowledgeStore());
  const path = () => knowledge.opts<{ store: string }>().store;
  const load = () => readCatalog(existsSync(path()) ? path() : bundledKnowledgePath());
  const run = (cmd: Command, action: () => unknown) => {
    const globals = getGlobals(cmd);
    try { const result = action(); out(globals, JSON.stringify(result, null, 2), result); }
    catch (error) {
      // Filesystem errors can include user-provided paths. Emit only known-safe errors or a code.
      const err = error as NodeJS.ErrnoException;
      const message = err.code ? `Knowledge file operation failed (${err.code}).` : err.message;
      out(globals, message, { ok: false, error: message }); process.exitCode = 1;
    }
  };
  knowledge.command('search [query]').option('--domain <domain>').option('--status <status>').option('--limit <count>', 'maximum results (1–100)', '20')
    .action((query: string | undefined, options, cmd: Command) => run(cmd, () => searchKnowledge(load(), query ?? '', { ...options, limit: Number(options.limit) })));
  knowledge.command('show <id>').action((id: string, _options, cmd: Command) => run(cmd, () => {
    const entry = load().entries.find(e => e.id === id);
    if (!entry) throw new Error('Knowledge entry not found.');
    return entry;
  }));
  knowledge.command('status').action((_options, cmd: Command) => run(cmd, () => ({
    source: existsSync(path()) ? 'local-store' : 'bundled', ...knowledgeStatus(load()),
  })));
  knowledge.command('ingest <file>').description('Preview full-snapshot reconciliation; --yes applies locally, --dry-run always previews')
    .action((file: string, _options, cmd: Command) => run(cmd, () => {
      const globals = getGlobals(cmd);
      return ingestCatalog(file, path(), !!globals.yes && !globals.dryRun);
    }));
  knowledge.command('endpoints [query]').description('Search the pinned supplemental operation snapshot (not all registry tools)')
    .option('--app <app>').option('--method <method>').option('--limit <count>', 'maximum results (1–100)', '20')
    .action((query: string | undefined, options, cmd: Command) => run(cmd, () => ({
      evidenceBoundary: endpointBoundary, provenance: endpointProvenance(),
      ...searchEndpoints(readEndpoints(), query ?? '', { ...options, limit: Number(options.limit) }),
    })));
  knowledge.command('endpoint <name>').description('Return the exact full stored supplemental operation definition')
    .action((name: string, _options, cmd: Command) => run(cmd, () => ({
      evidenceBoundary: endpointBoundary, provenance: endpointProvenance(), operation: lookupEndpoint(readEndpoints(), name),
    })));
}
