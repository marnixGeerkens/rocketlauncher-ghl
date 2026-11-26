/**
 * Tier-2 STICKY NOTES — documentation annotations on the workflow canvas.
 *
 * GHL's workflow builder lets you pin "sticky notes" to the canvas to explain a workflow to other
 * people: rich-text content (which can embed images via <img> tags / media URLs), a colour, and a
 * position/size. They are visual-only — they never affect automation logic — exactly the "add
 * custom notes + images inside the editor so we can explain workflows" capability.
 *
 * Endpoint (marketplace workflows backend; discovered from the builder's own bundle + live-verified):
 *   GET    /workflows/sticky-notes-all?workflowId={wf}&locationId={loc}        list
 *   POST   /workflows/sticky-note?locationId={loc}        body {content,color,positionX,positionY,width,height,workflowId,locationId}
 *   PATCH  /workflows/sticky-note?_id={id}&locationId={loc}                     partial update
 *   DELETE /workflows/sticky-note?_id={id}&locationId={loc}                     soft-delete
 * All require header `version: 2021-07-28` (the marketplace-backend API version).
 *
 * The note `content` is a string the builder renders as rich text — embed an image by putting an
 * <img src="…"> (e.g. a media-library URL) in it. `color` is a hex string.
 */
import {
  internalRequest,
  resolveInternalToken,
  isExpired,
  decodeJwt,
  Tier2AuthError,
  INTERNAL_BASE,
} from './client.js';
import { redact } from '../cli/config.js';

const STICKY_VERSION = '2021-07-28';
const stickyHeaders = { version: STICKY_VERSION };

export interface StickyCtx {
  account?: string;
  token?: string;
  nowMs: number;
}

export interface StickyNoteInput {
  /** Rich-text/HTML content. Embed an image with <img src="…">. */
  content: string;
  /** Hex colour, e.g. "#FFE066". */
  color?: string;
  positionX?: number;
  positionY?: number;
  width?: number;
  height?: number;
}

export interface StickyNote {
  _id: string;
  content: string;
  color?: string;
  positionX?: number;
  positionY?: number;
  width?: number;
  height?: number;
  workflowId?: string;
  locationId?: string;
  createdAt?: string;
  updatedAt?: string;
}

const DEFAULTS = { color: '#FFE066', positionX: 80, positionY: 80, width: 320, height: 200 };

function requireToken(ctx: StickyCtx): string {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) {
    throw new Error('No Tier-2 token available. Run `rlu-ghl auth login` to harvest one, or set GHL_INTERNAL_TOKEN.');
  }
  if (isExpired(token, ctx.nowMs)) {
    throw new Tier2AuthError('Tier-2 session token expired — re-run `rlu-ghl auth refresh`.');
  }
  return token;
}

/** Build the full note body the backend validates (content/color/positionX/positionY/width/height). */
export function buildStickyBody(workflowId: string, locationId: string, input: StickyNoteInput): Record<string, unknown> {
  return {
    content: input.content,
    color: input.color ?? DEFAULTS.color,
    positionX: input.positionX ?? DEFAULTS.positionX,
    positionY: input.positionY ?? DEFAULTS.positionY,
    width: input.width ?? DEFAULTS.width,
    height: input.height ?? DEFAULTS.height,
    workflowId,
    locationId,
  };
}

export async function listStickyNotes(locationId: string, workflowId: string, ctx: StickyCtx): Promise<StickyNote[]> {
  const token = requireToken(ctx);
  const res = (await internalRequest(
    'GET',
    `/workflows/sticky-notes-all?workflowId=${encodeURIComponent(workflowId)}&locationId=${encodeURIComponent(locationId)}`,
    undefined,
    { token, nowMs: ctx.nowMs },
    stickyHeaders,
  )) as { data?: StickyNote[] };
  return Array.isArray(res?.data) ? res.data : [];
}

export async function createStickyNote(
  locationId: string,
  workflowId: string,
  input: StickyNoteInput,
  ctx: StickyCtx,
): Promise<StickyNote> {
  if (!input?.content) throw new Error('sticky note requires `content`.');
  const token = requireToken(ctx);
  return (await internalRequest(
    'POST',
    `/workflows/sticky-note?locationId=${encodeURIComponent(locationId)}`,
    buildStickyBody(workflowId, locationId, input),
    { token, nowMs: ctx.nowMs },
    stickyHeaders,
  )) as StickyNote;
}

export async function updateStickyNote(
  locationId: string,
  noteId: string,
  patch: Partial<StickyNoteInput>,
  ctx: StickyCtx,
): Promise<StickyNote> {
  if (!noteId) throw new Error('update requires a note id.');
  const token = requireToken(ctx);
  return (await internalRequest(
    'PATCH',
    `/workflows/sticky-note?_id=${encodeURIComponent(noteId)}&locationId=${encodeURIComponent(locationId)}`,
    patch,
    { token, nowMs: ctx.nowMs },
    stickyHeaders,
  )) as StickyNote;
}

export async function deleteStickyNote(locationId: string, noteId: string, ctx: StickyCtx): Promise<{ ok: boolean }> {
  if (!noteId) throw new Error('delete requires a note id.');
  const token = requireToken(ctx);
  const res = (await internalRequest(
    'DELETE',
    `/workflows/sticky-note?_id=${encodeURIComponent(noteId)}&locationId=${encodeURIComponent(locationId)}`,
    undefined,
    { token, nowMs: ctx.nowMs },
    stickyHeaders,
  )) as { isDeleted?: boolean };
  return { ok: res?.isDeleted === true };
}

/** Dry-run preview for sticky-note create (token redacted, nothing sent). */
export function previewStickyNote(locationId: string, workflowId: string, input: StickyNoteInput, ctx: StickyCtx): unknown {
  const token = ctx.token || resolveInternalToken(ctx.account);
  const claims = token ? decodeJwt(token) : undefined;
  return {
    plan: `POST ${INTERNAL_BASE}/workflows/sticky-note?locationId=${locationId}  (version: ${STICKY_VERSION})`,
    body: buildStickyBody(workflowId, locationId, input),
    auth: { header: `authorization: Bearer ${redact(token)}`, user: claims?.authClassId ?? '(from harvested token)' },
  };
}
