/**
 * Version pin for the UNOFFICIAL AI Studio (Vibe) internal API in ./vibe.ts.
 * Bump `verifiedOn` after a live end-to-end run succeeds. Map: docs/ai-studio-api.md.
 */
export const VIBE_VERIFIED = {
  verifiedOn: '2026-09-11', // HAR capture + live CLI run on a tanstack_start_ts project (secrets, publish, restore, remix, delete)
  host: 'backend.leadconnectorhq.com',
  basePath: '/vibe-ai/projects',
  /** Chat progress + versions come from Firestore; this is the public web key from the editor bundle. */
  firestore: { project: 'highlevel-backend', database: 'vibe-platform', collection: 'vibe-messages' },
  verified: ['list', 'get', 'create (tanstack_start_ts)', 'chat', 'files', 'edit-code', 'routes', 'sandbox', 'publish',
    'secrets list/set/rm', 'versions (Firestore)', 'restore', 'download', 'remix', 'rename', 'slug', 'delete'],
  unverified: ['settings GET/PATCH', 'unpublish', 'domain add (needs DNS-verified domain)'],
} as const;
