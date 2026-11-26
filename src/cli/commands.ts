import type { Command } from 'commander';
import { getGlobals, out } from './globals.js';

/** Commander is the source of truth; no second command registry to keep in sync. */
export function commandInventory(program: Command) {
  const rows: Array<{
    path: string; description: string; aliases: string[];
    arguments: Array<{ name: string; required: boolean; variadic: boolean }>;
    options: Array<{ flags: string; description: string; required: boolean }>;
    hasSubcommands: boolean; executionPolicy: 'INSPECT_HELP_AND_TOOL_METADATA';
  }> = [];
  function walk(command: Command, path: string) {
    rows.push({
      path, description: command.description(), aliases: command.aliases(),
      arguments: command.registeredArguments.map(a => ({ name: a.name(), required: a.required, variadic: a.variadic })),
      options: command.options.map(o => ({ flags: o.flags, description: o.description, required: o.required })),
      hasSubcommands: command.commands.length > 0,
      // Command names cannot reliably identify mutations (e.g. build-ai persists a plan).
      executionPolicy: 'INSPECT_HELP_AND_TOOL_METADATA',
    });
    for (const child of command.commands) walk(child, `${path} ${child.name()}`);
  }
  walk(program, program.name());
  return rows;
}

export function registerCommands(program: Command): void {
  program.command('commands')
    .description('offline machine-readable command inventory; no credentials or network required')
    .option('-s, --search <text>', 'filter command path and description')
    .action((options: { search?: string }, cmd: Command) => {
      const query = options.search?.toLowerCase() ?? '';
      const commands = commandInventory(program).filter(row => `${row.path} ${row.description}`.toLowerCase().includes(query));
      out(getGlobals(cmd), commands.map(row => `${row.path} — ${row.description}`).join('\n'), {
        schemaVersion: 1, commands,
        limitations: ['Command inventory is not proof of API access or live verification.', 'Options listed on the root are inherited global options. Consult tools list for operation risk metadata.'],
      });
    });
}

/** Only explicitly offline groups bypass session refresh, including nested subcommands. */
export function isOfflineCommand(command: Command): boolean {
  let group = command;
  while (group.parent?.parent) group = group.parent;
  return ['commands', 'knowledge', 'skill', 'blueprint'].includes(group.name());
}
