/** Shared kit types: file layout, manifest and the asset-type registry order. */
import type { SecretPlaceholder, StripReport } from './strip.js';

export const KIT_FORMAT = 'rlu-ghl-kit';
export const KIT_VERSION = 1;

/** Dependency order for import. Export writes in the same order. */
export const ASSET_ORDER = [
  'tags', 'custom-fields', 'custom-values',
  'pipelines', 'calendars', 'knowledge-bases',
  'forms', 'funnels',
  'workflow-folders', 'workflows',
  'super-agents', 'voice-agents', 'conversation-ai', 'agent-studio',
  'courses', 'rentals', 'dashboards', 'vibe-projects',
  'design-kit', 'review-settings', 'contact-views',
] as const;
export type AssetType = typeof ASSET_ORDER[number];

export interface AssetFile {
  type: AssetType;
  count: number;
  items: unknown[];
}

export interface ManifestEntry {
  type: AssetType;
  file?: string;
  count: number;
  tier?: 1 | 2;
  status: 'exported' | 'skipped' | 'failed';
  reason?: string;
  notes?: string[];
}

export interface Manifest {
  format: typeof KIT_FORMAT;
  version: number;
  name?: string;
  exportedAt: string;
  source: { locationId: string; companyId?: string; snapshot?: string };
  tool: string;
  assets: ManifestEntry[];
  secretPlaceholders: SecretPlaceholder[];
  stripped: StripReport;
  note: string;
}
