/**
 * notify — send a "build-ready" (or any) email through the user's own GoHighLevel account.
 *
 * Reuses the VERIFIED Tier-1 path only (no fabricated endpoints):
 *   1. POST /contacts/upsert   — upsert the recipient as a contact (tagged `rlu-notify`).
 *   2. POST /conversations/messages {type:'Email'} — send the email to that contact.
 * Both wrap the existing GHLApiClient methods (`upsertContact`, `sendEmail`).
 *
 * Why a contact upsert: LeadConnector email send is contact-scoped — to email an arbitrary
 * address (e.g. the operator's own inbox) GHL needs a contact for it. The contact is tagged
 * `rlu-notify` so notification recipients are easy to find/suppress and never pollute real
 * marketing segments.
 *
 * The default recipient is the operator's inbox so `notifyOnReady()` can be dropped into the
 * rebuild / video-build success paths with zero config.
 */
import { GHLApiClient } from './clients/ghl-api-client.js';
import type { GHLConfig } from './types/ghl-types.js';

/** Default recipient: set RLU_NOTIFY_TO (or pass --to). Empty means a recipient is required. */
export const DEFAULT_NOTIFY_TO = process.env.RLU_NOTIFY_TO ?? '';

export interface NotifyInput {
  /** Recipient email. Defaults to DEFAULT_NOTIFY_TO. */
  to?: string;
  subject: string;
  /** Plain-text body. If `html` is omitted, this is also used to build a minimal HTML body. */
  message: string;
  /** Optional rich HTML body (overrides the auto-generated one). */
  html?: string;
  /** Optional sender address — must be a verified/configured sending address in GHL. */
  from?: string;
  /** Optional file URLs to attach (e.g. the rendered video / a screenshot). */
  attachments?: string[];
}

export interface NotifyResult {
  to: string;
  contactId: string;
  contactIsNew: boolean;
  conversationId: string;
  messageId: string;
  emailMessageId?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Minimal, safe HTML escape for the auto-generated body. */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Build a minimal HTML body from a plain-text message (paragraph per line). */
export function plainToHtml(message: string): string {
  const body = message
    .split('\n')
    .map((line) => `<p style="margin:0 0 12px">${escapeHtml(line)}</p>`)
    .join('\n');
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#111">${body}</div>`;
}

/**
 * Send a notification email via the user's GHL account. Pure of process.env — pass a resolved
 * GHLConfig (the CLI resolves it once and hands it in), so this is unit-testable with a fake client.
 */
export async function notify(
  config: GHLConfig,
  input: NotifyInput,
  client?: GHLApiClient,
): Promise<NotifyResult> {
  const to = (input.to ?? DEFAULT_NOTIFY_TO).trim();
  if (!EMAIL_RE.test(to)) throw new Error(`notify: invalid recipient email "${to}".`);
  if (!input.subject?.trim()) throw new Error('notify: subject is required.');
  if (!input.message?.trim() && !input.html?.trim()) throw new Error('notify: message or html is required.');

  const ghl = client ?? new GHLApiClient(config);

  // 1) Upsert the recipient as a contact (tagged for easy identification / suppression).
  const upsert = await ghl.upsertContact({
    email: to,
    locationId: config.locationId,
    tags: ['rlu-notify'],
    source: 'rlu-ghl notify',
  });
  const contactId = upsert.data?.contact?.id;
  if (!upsert.success || !contactId) {
    throw new Error(`notify: contact upsert failed — ${upsert.error?.message ?? 'unknown error'}`);
  }

  // 2) Send the email to that contact.
  const html = input.html?.trim() ? input.html : plainToHtml(input.message);
  const send = await ghl.sendEmail(contactId, input.subject, input.message, html, {
    emailFrom: input.from,
    attachments: input.attachments,
  });
  if (!send.success || !send.data) {
    throw new Error(`notify: email send failed — ${send.error?.message ?? 'unknown error'}`);
  }

  return {
    to,
    contactId,
    contactIsNew: upsert.data!.new,
    conversationId: send.data.conversationId,
    messageId: send.data.messageId,
    emailMessageId: send.data.emailMessageId,
  };
}

export interface ReadyArtifact {
  /** What was built, e.g. "Website rebuild" or "Vertical demo video". */
  kind: string;
  /** Human label of the thing, e.g. the business name or project slug. */
  name: string;
  /** A link to view/download the result (published URL, file URL, …). */
  url?: string;
  /** Optional file URLs to attach to the email (e.g. the .mp4). */
  attachments?: string[];
  /** Optional extra lines (one per array item) added to the body. */
  details?: string[];
}

/**
 * Convenience wrapper for the "X is ready" case — formats a build-ready email and sends it to the
 * operator inbox (or `to`). Drop this into a build pipeline's success path.
 */
export async function notifyOnReady(
  config: GHLConfig,
  artifact: ReadyArtifact,
  opts?: { to?: string; client?: GHLApiClient },
): Promise<NotifyResult> {
  const subject = `✅ ${artifact.kind} ready: ${artifact.name}`;
  const lines = [
    `${artifact.kind} for "${artifact.name}" is ready.`,
    ...(artifact.url ? ['', `View: ${artifact.url}`] : []),
    ...(artifact.details?.length ? ['', ...artifact.details] : []),
  ];
  return notify(
    config,
    { to: opts?.to, subject, message: lines.join('\n'), attachments: artifact.attachments },
    opts?.client,
  );
}
