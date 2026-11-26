/**
 * Post-push activation — what happens to leads AFTER they land in the CRM.
 *
 * Everything here operates on the `contactId`s the Lead Miner results endpoint already returns for
 * pushed leads, so nothing re-derives or re-matches contacts. Each function is pure of process.env:
 * the CLI resolves the location + token once and hands them in.
 *
 * All three reuse proven paths rather than inventing endpoints:
 *   tag     → POST /contacts/{id}/tags            (GHLApiClient.addContactTags)
 *   email   → POST /conversations/messages Email  (GHLApiClient.sendEmail — the notify.ts path)
 *   trigger → POST /contacts/{id}/workflow/{wf}   (GHLApiClient.addContactToWorkflow)
 *             or the Tier-2 Super Agent / Ask AI task runners.
 */
import { GHLApiClient } from '../clients/ghl-api-client.js';
import { plainToHtml } from '../notify.js';
import { executeSuperAgent, type AgentsCtx } from '../tier2/super-agents.js';
import { runScheduledTask } from '../tier2/askai.js';
import { getResults, type LeadMinerCtx, type LeadRow } from './client.js';

/** Which leads an activation acts on. */
export type LeadSelector = 'pushed' | 'all' | 'with-email';

export interface ActivationTarget {
  leadId: string;
  contactId: string;
  title: string;
  email?: string;
}

export interface ActivationOutcome {
  attempted: number;
  succeeded: number;
  failed: Array<{ contactId: string; title: string; error: string }>;
  skipped: number;
}

/** Page through a run's results and keep the rows an activation can act on. */
export async function collectTargets(
  ctx: LeadMinerCtx,
  runId: string,
  opts: { only?: LeadSelector; limit?: number; query?: string } = {},
): Promise<{ targets: ActivationTarget[]; skipped: number; total: number }> {
  const only = opts.only ?? 'pushed';
  const limit = Math.max(1, opts.limit ?? 500);
  const targets: ActivationTarget[] = [];
  let skipped = 0;
  let offset = 0;
  let total = 0;

  while (targets.length < limit) {
    const page = await getResults(ctx, runId, { q: opts.query, limit: 200, offset });
    total = page.total;
    if (page.items.length === 0) break;
    for (const item of page.items) {
      const usable = isSelected(item, only);
      if (!usable || !item.contactId) {
        skipped += 1;
        continue;
      }
      targets.push({
        leadId: item.id,
        contactId: item.contactId,
        title: item.title,
        email: Array.isArray(item.emails) ? item.emails[0] : undefined,
      });
      if (targets.length >= limit) break;
    }
    offset += page.items.length;
    if (offset >= page.total) break;
  }
  return { targets, skipped, total };
}

function isSelected(item: LeadRow, only: LeadSelector): boolean {
  if (only === 'all') return true;
  const pushed = item.pushStatus === 'pushed' || item.pushStatus === 'partial';
  if (only === 'pushed') return pushed;
  return pushed && Array.isArray(item.emails) && item.emails.length > 0;
}

export interface GhlAccess {
  locationId: string;
  accessToken: string;
  baseUrl: string;
  version: string;
}

function clientFor(access: GhlAccess, injected?: GHLApiClient): GHLApiClient {
  return injected ?? new GHLApiClient(access);
}

/** Add tags to every selected contact. */
export async function tagLeads(
  access: GhlAccess,
  targets: ActivationTarget[],
  tags: string[],
  client?: GHLApiClient,
): Promise<ActivationOutcome> {
  const ghl = clientFor(access, client);
  const outcome: ActivationOutcome = { attempted: targets.length, succeeded: 0, failed: [], skipped: 0 };
  for (const target of targets) {
    try {
      const response = await ghl.addContactTags(target.contactId, tags);
      if (!response.success) throw new Error(response.error?.message ?? 'tag failed');
      outcome.succeeded += 1;
    } catch (error) {
      outcome.failed.push({ contactId: target.contactId, title: target.title, error: message(error) });
    }
  }
  return outcome;
}

export interface EmailInput {
  subject: string;
  body: string;
  html?: string;
  from?: string;
}

/**
 * Send one email per selected contact. Contacts without an email address are skipped rather than
 * failed — GHL would reject the send anyway and a hard failure would hide the real errors.
 */
export async function emailLeads(
  access: GhlAccess,
  targets: ActivationTarget[],
  input: EmailInput,
  client?: GHLApiClient,
): Promise<ActivationOutcome> {
  if (!input.subject?.trim()) throw new Error('email: --subject is required.');
  if (!input.body?.trim() && !input.html?.trim()) throw new Error('email: --body is required.');
  const ghl = clientFor(access, client);
  const outcome: ActivationOutcome = { attempted: 0, succeeded: 0, failed: [], skipped: 0 };
  for (const target of targets) {
    if (!target.email) {
      outcome.skipped += 1;
      continue;
    }
    outcome.attempted += 1;
    try {
      const subject = render(input.subject, target);
      const text = render(input.body, target);
      const html = input.html ? render(input.html, target) : plainToHtml(text);
      const response = await ghl.sendEmail(target.contactId, subject, text, html, { emailFrom: input.from });
      if (!response.success) throw new Error(response.error?.message ?? 'send failed');
      outcome.succeeded += 1;
    } catch (error) {
      outcome.failed.push({ contactId: target.contactId, title: target.title, error: message(error) });
    }
  }
  return outcome;
}

/** `{{business}}` / `{{email}}` substitution — the only templating the CLI does. */
export function render(template: string, target: ActivationTarget): string {
  return template
    .replaceAll('{{business}}', target.title)
    .replaceAll('{{email}}', target.email ?? '')
    .replaceAll('{{contactId}}', target.contactId);
}

/** Enrol every selected contact into a GHL workflow (Tier-1). */
export async function addLeadsToWorkflow(
  access: GhlAccess,
  targets: ActivationTarget[],
  workflowId: string,
  client?: GHLApiClient,
): Promise<ActivationOutcome> {
  const ghl = clientFor(access, client);
  const outcome: ActivationOutcome = { attempted: targets.length, succeeded: 0, failed: [], skipped: 0 };
  for (const target of targets) {
    try {
      const response = await ghl.addContactToWorkflow(target.contactId, workflowId);
      if (!response.success) throw new Error(response.error?.message ?? 'enrol failed');
      outcome.succeeded += 1;
    } catch (error) {
      outcome.failed.push({ contactId: target.contactId, title: target.title, error: message(error) });
    }
  }
  return outcome;
}

/**
 * Run a Super Agent once over the batch. The agent gets one message describing the new leads —
 * running it per contact would burn the agent's quota for no extra signal.
 */
export async function runSuperAgentOnLeads(
  locationId: string,
  agentId: string,
  targets: ActivationTarget[],
  ctx: AgentsCtx,
  note?: string,
): Promise<{ reply: string; eventCounts: Record<string, number> }> {
  const list = targets
    .slice(0, 50)
    .map((t) => `- ${t.title} (contactId ${t.contactId}${t.email ? `, ${t.email}` : ''})`)
    .join('\n');
  const more = targets.length > 50 ? `\n… and ${targets.length - 50} more.` : '';
  const message =
    `${note ?? 'New leads were just imported by Lead Miner. Work them.'}\n\n` +
    `${targets.length} contact(s):\n${list}${more}`;
  return executeSuperAgent(locationId, agentId, message, ctx);
}

/** Kick an Ask AI scheduled task immediately (it reads the CRM itself). */
export async function runAskAiTask(taskId: string, ctx: AgentsCtx): Promise<unknown> {
  return runScheduledTask(taskId, ctx);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
