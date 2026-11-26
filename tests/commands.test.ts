import { Command } from 'commander';
import { commandInventory, isOfflineCommand, registerCommands } from '../src/cli/commands';

test('inventory preserves nested arguments, aliases and options without invoking actions', () => {
  const root = new Command('rlu-ghl').option('--json', 'JSON output');
  const action = jest.fn();
  root.command('workflow').command('inject <json>').alias('create').option('--folder <id>', 'folder').action(action);
  const rows = commandInventory(root);
  expect(rows[0].options[0].flags).toBe('--json');
  expect(rows[2]).toMatchObject({ path: 'rlu-ghl workflow inject', aliases: ['create'], arguments: [{ name: 'json', required: true, variadic: false }] });
  expect(rows[2].executionPolicy).toBe('INSPECT_HELP_AND_TOOL_METADATA');
  expect(action).not.toHaveBeenCalled();
});

test('offline classification traverses parents and does not whitelist live groups', () => {
  const root = new Command('rlu-ghl');
  expect(isOfflineCommand(root.command('knowledge').command('search [query]'))).toBe(true);
  expect(isOfflineCommand(root.command('workflow').command('inject <json>'))).toBe(false);
  expect(isOfflineCommand(root.command('auth').command('refresh'))).toBe(false);
});

test('commands emits filtered parseable JSON with no action execution', async () => {
  const root = new Command('rlu-ghl').option('--json');
  root.command('workflow').command('inject <json>');
  registerCommands(root);
  const output = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  try {
    await root.parseAsync(['--json', 'commands', '--search', 'inject'], { from: 'user' });
    const data = JSON.parse(String(output.mock.calls[0][0]));
    expect(data.commands.map((c: {path: string}) => c.path)).toEqual(['rlu-ghl workflow inject']);
  } finally { output.mockRestore(); }
});
