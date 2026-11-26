import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import type { Command } from 'commander';
import { z } from 'zod';
import { sanitizeValue } from '../template/deploy.js';
import { getGlobals, out } from './globals.js';

const name = z.string().trim().min(1).max(256);
const value = z.string().max(100_000);
const desiredSchema = z.object({
  schemaVersion: z.literal(1), locationId: name,
  customValues: z.array(z.object({ name, value }).strict()).max(1000),
}).strict();
const snapshotSchema = z.object({
  schemaVersion: z.literal(1), locationId: name,
  capturedAt: z.string().datetime({ offset: true }),
  customValues: z.array(z.object({ id: name, name, value, fieldKey: z.string().optional() }).strict()).max(1000),
}).strict();

function unique(rows: Array<{name: string; id?: string}>, label: string) {
  const names = new Set<string>();
  const ids = new Set<string>();
  for (const row of rows) {
    if (names.has(row.name) || (row.id && ids.has(row.id))) throw new Error(`${label} has duplicate custom value names or IDs`);
    names.add(row.name);
    if (row.id) ids.add(row.id);
  }
}

/** A plan is an offline review artifact, never authority to execute a stale snapshot. */
export function planBlueprint(desiredInput: unknown, snapshotInput: unknown) {
  const parsedDesired = desiredSchema.safeParse(desiredInput);
  const parsedSnapshot = snapshotSchema.safeParse(snapshotInput);
  if (!parsedDesired.success || !parsedSnapshot.success) throw new Error('Invalid blueprint or snapshot schema; see docs/innovation-backlog.md for the required format');
  const desired = parsedDesired.data;
  const snapshot = parsedSnapshot.data;
  if (desired.locationId !== snapshot.locationId) throw new Error('Blueprint and snapshot locationId must match');
  unique(desired.customValues, 'Blueprint');
  unique(snapshot.customValues, 'Snapshot');
  const compare = (a: { name: string }, b: { name: string }) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  const sortedSnapshot = [...snapshot.customValues].sort(compare);
  const snapshotHash = createHash('sha256').update(JSON.stringify({ ...snapshot, customValues: sortedSnapshot })).digest('hex');
  const existing = new Map(snapshot.customValues.map(row => [row.name, row]));
  const changes = [...desired.customValues].sort(compare).map(row => {
    const prior = existing.get(row.name);
    const sanitized = sanitizeValue(row.value);
    const action = prior ? (prior.value === sanitized ? 'UNCHANGED' : 'UPDATE') : 'CREATE';
    return {
      name: row.name, action,
      tool: action === 'UNCHANGED' ? null : prior ? 'update_location_custom_value' : 'create_location_custom_value',
      args: action === 'UNCHANGED' ? null : {
        locationId: desired.locationId, ...(prior ? { customValueId: prior.id } : {}), name: row.name, value: sanitized,
      },
      precondition: prior ? { id: prior.id, value: prior.value } : { absentName: row.name },
    };
  });
  return {
    schemaVersion: 1, mode: 'PLAN_ONLY', locationId: desired.locationId,
    snapshot: { capturedAt: snapshot.capturedAt, sha256: snapshotHash },
    summary: { create: changes.filter(c => c.action === 'CREATE').length, update: changes.filter(c => c.action === 'UPDATE').length, unchanged: changes.filter(c => c.action === 'UNCHANGED').length },
    changes,
    preserved: sortedSnapshot.filter(row => !desired.customValues.some(wanted => wanted.name === row.name)).map(row => row.name),
    limitations: ['No remote reads or writes performed. Snapshot provenance and freshness are not verified.', 'Re-read the selected location and verify each precondition before any separately authorized execution.', 'Omitted values are preserved. No automatic apply, delete or rollback. Plan output contains configuration values; store privately.'],
  };
}

export function readBlueprintFile(path: string): unknown {
  try {
    if (statSync(path).size > 2_000_000) throw new Error('size');
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    // JSON parser messages can include private configuration contents.
    throw new Error('Cannot read blueprint input: expected a readable JSON file no larger than 2 MB');
  }
}

export function registerBlueprint(program: Command) {
  program.command('blueprint').description('offline desired-state configuration planning')
    .command('plan <desired-file> <snapshot-file>')
    .description('validate tenant-bound custom values and produce a deterministic create/update plan')
    .action((desired: string, snapshot: string, _options: unknown, command: Command) => {
      const result = planBlueprint(readBlueprintFile(desired), readBlueprintFile(snapshot));
      out(getGlobals(command), `PLAN ONLY: ${result.summary.create} create, ${result.summary.update} update, ${result.summary.unchanged} unchanged. Use --json for operation details.`, result);
    });
}
