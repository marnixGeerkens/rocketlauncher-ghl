import { planBlueprint, readBlueprintFile } from '../src/cli/blueprint';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const desired = { schemaVersion: 1, locationId: 'fixture-location', customValues: [{ name: 'title', value: 'New' }, { name: 'intro', value: 'Hello\nWorld' }] };
const snapshot = { schemaVersion: 1, locationId: 'fixture-location', capturedAt: '2026-10-29T12:00:00Z', customValues: [{ id: 'a', name: 'title', value: 'Old' }, { id: 'b', name: 'preserve', value: 'Keep' }] };

test('plans exact existing tools, normalizes renderer newlines and preserves unmanaged values', () => {
  const result = planBlueprint(desired, snapshot);
  expect(result.summary).toEqual({ create: 1, update: 1, unchanged: 0 });
  expect(result.changes[0]).toMatchObject({ tool: 'create_location_custom_value', args: { locationId: 'fixture-location', name: 'intro', value: 'Hello<br>World' } });
  expect(result.changes[1]).toMatchObject({ tool: 'update_location_custom_value', args: { customValueId: 'a' }, precondition: { id: 'a', value: 'Old' } });
  expect(result.preserved).toEqual(['preserve']);
});
test('rejects cross-tenant, duplicate, missing and unsupported resource input', () => {
  expect(() => planBlueprint(desired, { ...snapshot, locationId: 'other' })).toThrow('locationId must match');
  expect(() => planBlueprint({ ...desired, customValues: [desired.customValues[0], desired.customValues[0]] }, snapshot)).toThrow('duplicate');
  expect(() => planBlueprint(desired, { ...snapshot, customValues: [snapshot.customValues[0], snapshot.customValues[0]] })).toThrow('duplicate');
  expect(() => planBlueprint(desired, {})).toThrow();
  expect(() => planBlueprint({ ...desired, workflows: [] }, snapshot)).toThrow();
});
test('input ordering does not affect output or snapshot hash; matching values do not write', () => {
  expect(planBlueprint(desired, snapshot)).toEqual(planBlueprint({ ...desired, customValues: [...desired.customValues].reverse() }, { ...snapshot, customValues: [...snapshot.customValues].reverse() }));
  const result = planBlueprint({ ...desired, customValues: [{name: 'title', value: 'Old'}] }, snapshot);
  expect(result.changes[0].tool).toBeNull();
  expect(result.summary.unchanged).toBe(1);
});

test('malformed and oversized private inputs fail without echoing contents', () => {
  const dir = mkdtempSync(join(tmpdir(), 'blueprint-test-'));
  try {
    const path = join(dir, 'input.json');
    writeFileSync(path, 'PRIVATE_CONFIGURATION not JSON');
    expect(() => readBlueprintFile(path)).toThrow('Cannot read blueprint input');
    try { readBlueprintFile(path); } catch (error) { expect(String(error)).not.toContain('PRIVATE_CONFIGURATION'); }
    writeFileSync(path, ' '.repeat(2_000_001));
    expect(() => readBlueprintFile(path)).toThrow('no larger than 2 MB');
    expect(() => planBlueprint({ ...desired, schemaVersion: 'PRIVATE_CONFIGURATION' }, snapshot)).toThrow('Invalid blueprint or snapshot schema');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
