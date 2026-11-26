/**
 * Tier-2 workflow FOLDERS (directories).
 *
 * Discovered from the user's own session (capture-and-replay):
 *   POST   /workflow/{loc}/directory   { type:'directory', name, updatedBy, parentId, … } → { id }
 *   DELETE /workflow/{loc}/{id}        → { success: true }  (directories share the workflow
 *                                        collection — the generic delete path removes folders too;
 *                                        `/directory/{id}` 404s).
 * Workflows reference a folder via their `parentId` field (the directory id).
 */
import { decodeJwt, internalRequest, isExpired, resolveInternalToken, Tier2AuthError } from './client.js';

export interface FolderCtx {
  account?: string;
  token?: string;
  nowMs: number;
}

function requireToken(ctx: FolderCtx): string {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token available. Run `rlu-ghl auth login`/`auth refresh`, or set GHL_INTERNAL_TOKEN.');
  if (isExpired(token, ctx.nowMs)) throw new Tier2AuthError('Tier-2 token expired — run `rlu-ghl auth refresh`.');
  return token;
}

export function buildFolderBody(name: string, token: string, parentId: string | null = null): Record<string, unknown> {
  const claims = decodeJwt(token);
  return {
    type: 'directory',
    name,
    updatedBy: (claims?.authClassId as string) || '',
    parentId,
    ...(process.env.GHL_COMPANY_ID ? { company_id: process.env.GHL_COMPANY_ID } : {}),
  };
}

/** Create a workflow folder. Returns { id, name, url }. */
export async function createFolder(
  locationId: string,
  name: string,
  ctx: FolderCtx,
  parentId: string | null = null,
): Promise<{ id: string; name: string; url: string }> {
  if (!name?.trim()) throw new Error('create_folder requires a name.');
  const token = requireToken(ctx);
  const body = buildFolderBody(name, token, parentId);
  const res = (await internalRequest(
    'POST',
    `/workflow/${encodeURIComponent(locationId)}/directory`,
    body,
    { token, nowMs: ctx.nowMs },
  )) as Record<string, unknown>;
  const id = String(res.id ?? res._id ?? '');
  if (!id) throw new Error(`Folder create returned no id (${JSON.stringify(res).slice(0, 160)}).`);
  return { id, name, url: `https://app.gohighlevel.com/v2/location/${locationId}/automation/workflows` };
}

/** Delete a workflow folder by id (generic workflow-delete path — directories share it). */
export async function deleteFolder(locationId: string, folderId: string, ctx: FolderCtx): Promise<unknown> {
  if (!folderId) throw new Error('delete_folder requires a folderId.');
  const token = requireToken(ctx);
  return internalRequest(
    'DELETE',
    `/workflow/${encodeURIComponent(locationId)}/${encodeURIComponent(folderId)}`,
    undefined,
    { token, nowMs: ctx.nowMs },
  );
}
