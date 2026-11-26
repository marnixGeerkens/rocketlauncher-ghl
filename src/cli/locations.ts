/**
 * Per-location PIT store.
 *
 * Each provisioned client sub-account gets its own credential file so its Private
 * Integration Token never mixes with another client's:
 *
 *   ~/.rlu-ghl/locations/<locationId>.env   — mode 600 secret: GHL_LOCATION_ID + GHL_API_KEY (pit-)
 *   ~/.rlu-ghl/locations/index.json         — non-secret registry (NO tokens), for listing
 *
 * To act as a client: `source ~/.rlu-ghl/locations/<loc>.env` (or pass --loc + the env),
 * and every Tier-1 call runs against that sub-account with its own token.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { RLU_HOME } from './config.js';

export const LOCATIONS_DIR = join(RLU_HOME, 'locations');
const INDEX_PATH = join(LOCATIONS_DIR, 'index.json');

export interface LocationRecord {
  locationId: string;
  name: string;
  /** Private Integration id (NOT the token). */
  pitId?: string;
  /** Token prefix/suffix only, for display — never the full secret. */
  pitMasked?: string;
  scopes?: number;
  createdAt: string;
}

export function ensureLocationsDir(): string {
  mkdirSync(LOCATIONS_DIR, { recursive: true, mode: 0o700 });
  return LOCATIONS_DIR;
}

export function locationEnvPath(locationId: string): string {
  return join(LOCATIONS_DIR, `${sanitize(locationId)}.env`);
}

function sanitize(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

export function readIndex(): LocationRecord[] {
  if (!existsSync(INDEX_PATH)) return [];
  try {
    return JSON.parse(readFileSync(INDEX_PATH, 'utf8')) as LocationRecord[];
  } catch {
    return [];
  }
}

function writeIndex(records: LocationRecord[]): void {
  ensureLocationsDir();
  writeFileSync(INDEX_PATH, JSON.stringify(records, null, 2) + '\n', 'utf8');
}

export interface SaveLocationInput {
  locationId: string;
  name: string;
  pit: string;
  pitId?: string;
  scopes?: number;
  nowIso: string;
}

/** Persist a sub-account's PIT to its own gitignored env file + update the registry. */
export function saveLocationPit(input: SaveLocationInput): { envPath: string; record: LocationRecord } {
  ensureLocationsDir();
  const envPath = locationEnvPath(input.locationId);
  const lines = [
    `# rlu-ghl client credentials — ${input.name}`,
    `# Created ${input.nowIso}. Private file; never commit. \`source\` this to act as the client.`,
    `GHL_LOCATION_ID=${input.locationId}`,
    `GHL_API_KEY=${input.pit}`,
    '',
  ].join('\n');
  writeFileSync(envPath, lines, { encoding: 'utf8', mode: 0o600 });

  const masked = input.pit.length > 12 ? `${input.pit.slice(0, 8)}…${input.pit.slice(-4)}` : '••••';
  const record: LocationRecord = {
    locationId: input.locationId,
    name: input.name,
    pitId: input.pitId,
    pitMasked: masked,
    scopes: input.scopes,
    createdAt: input.nowIso,
  };
  const index = readIndex().filter((r) => r.locationId !== input.locationId);
  index.push(record);
  writeIndex(index);
  return { envPath, record };
}

/** List saved client locations (no secrets). */
export function listSavedLocations(): LocationRecord[] {
  return readIndex();
}

/** Read a saved location's PIT (returns undefined if not provisioned here). */
export function readLocationPit(locationId: string): string | undefined {
  const p = locationEnvPath(locationId);
  if (!existsSync(p)) return undefined;
  const m = readFileSync(p, 'utf8').match(/^GHL_API_KEY=(.+)$/m);
  return m?.[1]?.trim();
}

export { sanitize as sanitizeLocationId };
