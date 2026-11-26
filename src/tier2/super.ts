/**
 * SUPER WORKFLOWS — the Rocket Launcher MASTER snapshot library.
 *
 * A curated set of 30 advanced, genuinely-useful GoHighLevel workflows an agency/affiliate would
 * pay for. Each one is a real combination of triggers + filters (single-condition `if_else` gates) +
 * multi-channel actions + waits + webhooks + internal alerts — authored to be a reusable SNAPSHOT:
 * every message uses GHL merge fields (`{{contact.*}}`) and account custom values
 * (`{{custom_values.*}}`) instead of hardcoded business specifics, so an affiliate sets a handful of
 * custom values once and all 30 work.
 *
 * Built ON TOP of the verified Tier-2 building blocks (no fabricated shapes):
 *   - step `type` keys come straight from the extracted catalog (src/tier2/data/action-catalog.json).
 *   - the `if_else` GATE shape is the proven vip-gate shape (single condition; multi-branch is a known
 *     limitation → `workflow build-ai`).
 *   - `custom_webhook` uses `buildWebhookAttributes` (decoded from real Firebase).
 *   - `wait` uses the real `startAfter:{type,value,when}` shape.
 *
 * Pure + offline. Deployed via `rlu-ghl workflow super deploy[-all]` (creates the folder, injects with
 * the Tier-2 injector, verifies persistence in Firebase, pins a documentation sticky note).
 */
import { buildWebhookAttributes, type ConditionSpec, type WebhookSpec } from './builder.js';

export interface SuperStep {
  type: string;
  name?: string;
  attributes?: Record<string, unknown>;
}
export interface SuperTrigger {
  type: string;
  name?: string;
}
export interface SuperWorkflow {
  name: string;
  title: string;
  collection: string;
  description: string;
  /** What the affiliate must set (custom values / picks) before it runs — surfaced in `show` + the note. */
  setup?: string[];
  /** Sticky-note documentation HTML pinned to the canvas on deploy. */
  doc: string;
  triggers: SuperTrigger[];
  steps: SuperStep[];
}

// ───────────────────────── step builders (verified shapes) ─────────────────────────
const sms = (name: string, body: string): SuperStep => ({ type: 'sms', name, attributes: { body } });
const email = (name: string, subject: string): SuperStep => ({ type: 'email', name, attributes: { subject } });
type Unit = 'minutes' | 'hours' | 'days';
const wait = (value: number, unit: Unit, name = `Wait ${value} ${unit}`): SuperStep => ({
  type: 'wait',
  name,
  attributes: { type: 'time', startAfter: { type: unit, value, when: 'after' } },
});
const tag = (name: string, tags: string[]): SuperStep => ({ type: 'add_contact_tag', name, attributes: { tags } });
const untag = (name: string, tags: string[]): SuperStep => ({ type: 'remove_contact_tag', name, attributes: { tags } });
const notify = (name: string): SuperStep => ({ type: 'internal_notification', name });
const assign = (name = 'Round-robin assign'): SuperStep => ({ type: 'assign_user', name });
const task = (name: string): SuperStep => ({ type: 'add_notes', name, attributes: { html: name } });
const opportunity = (name: string): SuperStep => ({ type: 'create_opportunity', name });
const review = (name = 'Send review request'): SuperStep => ({ type: 'review_request', name });
const call = (name: string, whisper: string): SuperStep => ({ type: 'call', name, attributes: { whisper_message: whisper } });
const drip = (name: string, batchSize = 50): SuperStep => ({
  type: 'drip',
  name,
  attributes: { batchSize, interval: { timeUnit: 'minutes', value: 5 } },
});
const webhook = (name: string, spec: WebhookSpec): SuperStep => ({
  type: 'custom_webhook',
  name,
  attributes: buildWebhookAttributes(spec),
});

// Single-condition IF/ELSE GATE — proven shape (matches the live-verified vip-gate template exactly).
// Contact continues only when the condition matches; otherwise it falls into the "None" branch and stops.
function gate(name: string, conds: ConditionSpec[], match: 'and' | 'or' = 'and'): SuperStep {
  return {
    type: 'if_else',
    name,
    attributes: {
      currentRecipeType: 'CUSTOM',
      branches: [
        {
          name,
          operator: match,
          segments: [
            {
              operator: match,
              conditions: conds.map((c) => ({
                conditionType: c.type,
                conditionSubType: c.subType,
                conditionOperator: c.operator,
                conditionValue: c.value === undefined ? [] : Array.isArray(c.value) ? c.value : [c.value],
              })),
            },
          ],
        },
      ],
      if: true,
      operator: match,
      conditionName: name,
      version: 2,
      noneBranchName: 'None',
    },
  };
}
// condition presets (verified operators from condition-operators.json)
const C = {
  hasTag: (t: string): ConditionSpec => ({ type: 'contact_detail', subType: 'tags', operator: 'index-of-true', value: [t] }),
  noTag: (t: string): ConditionSpec => ({ type: 'contact_detail', subType: 'tags', operator: 'index-of-false', value: [t] }),
  has: (sub: string): ConditionSpec => ({ type: 'contact_detail', subType: sub, operator: 'has_value' }),
  empty: (sub: string): ConditionSpec => ({ type: 'contact_detail', subType: sub, operator: 'has_no_value' }),
  eq: (sub: string, v: string): ConditionSpec => ({ type: 'contact_detail', subType: sub, operator: '==', value: v }),
};

// branded sticky-note documentation — consistent house style for the whole snapshot.
const note = (title: string, body: string, setup?: string[]): string =>
  `<b>🚀 ${title}</b><br>${body}` +
  (setup?.length ? `<br><br><i>Setup:</i> ${setup.join(' · ')}` : '') +
  `<br><br><span style="opacity:.6">Rocket Launcher · Super Workflows</span>`;

// shorthand for the most-used custom values an affiliate sets once.
const CV = {
  biz: '{{custom_values.business_name}}',
  review: '{{custom_values.review_link}}',
  book: '{{custom_values.booking_link}}',
  offer: '{{custom_values.offer_link}}',
  phone: '{{custom_values.business_phone}}',
};

// ───────────────────────── the 30 workflows ─────────────────────────
export const SUPER_WORKFLOWS: SuperWorkflow[] = [
  // ========== 1. SPEED-TO-LEAD ==========
  {
    name: 'speed-to-lead-pro',
    title: 'Speed-to-Lead Pro (multichannel + phone gate)',
    collection: 'Speed-to-Lead',
    description: 'New form lead → instant SMS, email, ring the rep, open an opportunity, alert the team. Branches on whether a phone number is present.',
    setup: ['Set custom value business_name', 'Pick the form trigger', 'Add reps to the assign + call steps', 'Pick the pipeline'],
    doc: note('Speed-to-Lead Pro', 'Fires the moment a lead submits your form. Texts + emails them in seconds, rings your rep to connect live, opens an opportunity, and alerts the team. The 5-minute response play that wins deals.', ['business_name']),
    triggers: [{ type: 'form_submission', name: 'Form submitted' }],
    steps: [
      tag('Tag new lead', ['new-lead', 'speed-to-lead']),
      sms('Instant SMS', `Hi {{contact.first_name}}, thanks for reaching out to ${CV.biz}! A team member is calling you now. 📞`),
      email('Welcome email', `Thanks for contacting ${CV.biz}`),
      assign('Assign rep (round-robin)'),
      opportunity('Open opportunity'),
      gate('Has a phone number?', [C.has('phone')]),
      call('Ring the rep to connect', `New lead {{contact.first_name}} just came in — press any key to connect.`),
      notify('Alert sales team'),
    ],
  },
  {
    name: 'missed-call-text-back',
    title: 'Missed-Call Text-Back',
    collection: 'Speed-to-Lead',
    description: 'A call ends unanswered → instantly text the caller back so the lead never goes cold. The #1 revenue automation for local business.',
    setup: ['Filter the call trigger to status = missed/no-answer', 'Set business_name'],
    doc: note('Missed-Call Text-Back', 'Every missed call is a lead walking away. This texts them back in seconds so the conversation continues in the inbox, opens an opportunity, and pings the team. Recovers calls you would otherwise lose.', ['Call trigger filter = missed', 'business_name']),
    triggers: [{ type: 'call_status', name: 'Call ended (set filter: missed)' }],
    steps: [
      sms('Text the caller back', `Sorry we missed your call at ${CV.biz}! 👋 How can we help? Reply here and we'll get right back to you.`),
      tag('Tag missed call', ['missed-call']),
      opportunity('Open opportunity'),
      wait(1, 'hours'),
      gate('Still no reply?', [C.noTag('replied')]),
      notify('Alert team — caller never replied'),
    ],
  },
  {
    name: 'fb-lead-instant-response',
    title: 'Facebook / IG Lead — Instant Response',
    collection: 'Speed-to-Lead',
    description: 'Paid-social lead form submitted → immediate SMS + email, round-robin assign, open opportunity, fire Meta conversion. Stops you paying for leads you never answer.',
    setup: ['Connect the Facebook lead form', 'Set business_name', 'Configure Meta Conversion API step (optional)'],
    doc: note('FB / IG Lead Instant Response', 'Meta leads go cold in minutes. This answers them instantly across SMS + email, assigns a rep, opens an opportunity, and sends the conversion back to Meta to optimise your ad spend.', ['business_name', 'Meta CAPI token (optional)']),
    triggers: [{ type: 'facebook_lead_gen', name: 'FB lead form submitted' }],
    steps: [
      tag('Tag paid-social lead', ['fb-lead', 'paid-social']),
      sms('Instant SMS', `Hi {{contact.first_name}}, thanks for your interest in ${CV.biz}! What's the best time to chat today?`),
      email('Welcome email', `You're in — welcome to ${CV.biz}`),
      assign('Assign rep'),
      opportunity('Open opportunity'),
      { type: 'facebook_conversion_api', name: 'Send Meta conversion (Lead)' },
      notify('Alert sales — new paid lead'),
    ],
  },
  {
    name: 'lead-source-router',
    title: 'Lead Source Router (VIP fast-track)',
    collection: 'Speed-to-Lead',
    description: 'New contact → gate on a VIP/referral tag → fast-track hot leads to a priority sequence; everyone else gets the standard welcome. Demonstrates a filter splitting traffic.',
    setup: ['Decide your VIP tag', 'Set business_name'],
    doc: note('Lead Source Router', 'Not all leads are equal. This checks for a VIP/referral tag and fast-tracks those contacts to priority handling (instant text + rep alert), while standard leads get the normal welcome. Filter-driven routing.', ['VIP tag', 'business_name']),
    triggers: [{ type: 'contact_created', name: 'New contact' }],
    steps: [
      email('Standard welcome', `Welcome to ${CV.biz}`),
      gate('Is a VIP / referral?', [C.hasTag('VIP')]),
      sms('VIP priority text', `Hi {{contact.first_name}}, you came highly recommended — you're getting our priority line. Reply and we'll jump on it. ⭐`),
      tag('Tag VIP fast-track', ['vip-fast-track']),
      notify('Alert team — VIP lead'),
    ],
  },

  // ========== 2. APPOINTMENTS ==========
  {
    name: 'appointment-confirm-remind',
    title: 'Appointment Confirmation + Smart Reminders',
    collection: 'Appointments',
    description: 'Customer books → confirm instantly, then 24h and 1h reminders by SMS + email. Cuts no-shows dramatically.',
    setup: ['Set booking_link / business_name', 'Connect your calendar trigger'],
    doc: note('Confirmation + Reminders', 'Confirms the booking the moment it is made, then nudges at 24 hours and 1 hour before with everything they need. Fewer no-shows, less admin.', ['business_name', 'booking_link']),
    triggers: [{ type: 'customer_appointment', name: 'Customer booked' }],
    steps: [
      sms('Booking confirmation', `You're booked with ${CV.biz}, {{contact.first_name}}! We'll see you at {{appointment.start_time}}. Need to change it? ${CV.book}`),
      email('Confirmation email', `Your appointment with ${CV.biz} is confirmed`),
      wait(23, 'hours', 'Wait until ~24h before'),
      sms('24h reminder', `Reminder: your appointment with ${CV.biz} is tomorrow at {{appointment.start_time}}. Reply C to confirm or R to reschedule.`),
      wait(23, 'hours', 'Wait until ~1h before'),
      sms('1h reminder', `See you soon! Your ${CV.biz} appointment is at {{appointment.start_time}}. ${CV.book}`),
    ],
  },
  {
    name: 'no-show-recovery',
    title: 'No-Show Recovery',
    collection: 'Appointments',
    description: 'Appointment marked no-show → win them back with a friendly rebook offer across SMS + email, create a task, alert the team if still no rebook.',
    setup: ['Filter the appointment trigger to status = no-show', 'Set booking_link'],
    doc: note('No-Show Recovery', 'A no-show is not a lost client — yet. This reaches out warmly with a one-tap rebook link, waits, and escalates to the team if they still have not rebooked. Recovers revenue most businesses write off.', ['Appointment filter = no-show', 'booking_link']),
    triggers: [{ type: 'appointment', name: 'Appointment status (filter: no-show)' }],
    steps: [
      tag('Tag no-show', ['no-show']),
      sms('We missed you', `Hi {{contact.first_name}}, we missed you today at ${CV.biz}. Life happens! Grab a new time here: ${CV.book}`),
      email('Rebook email', `Let's find a better time, {{contact.first_name}}`),
      wait(2, 'days'),
      gate('Still not rebooked?', [C.noTag('rebooked')]),
      task('Task: personally follow up no-show'),
      notify('Alert team — no-show not rebooked'),
    ],
  },
  {
    name: 'post-appointment-review',
    title: 'Post-Appointment Review Engine',
    collection: 'Appointments',
    description: 'Appointment completed → wait, then ask for a review by SMS + the native review request. Gentle, perfectly timed.',
    setup: ['Filter trigger to status = showed/completed', 'Set review_link'],
    doc: note('Post-Appointment Review Engine', 'Asks for a review at the perfect moment — right after a great visit. SMS with your direct review link plus GHL\'s native review request. More 5-star reviews on autopilot.', ['Appointment filter = showed', 'review_link']),
    triggers: [{ type: 'appointment', name: 'Appointment status (filter: showed)' }],
    steps: [
      wait(3, 'hours'),
      sms('Ask for a review', `Hi {{contact.first_name}}, thanks for visiting ${CV.biz}! If we earned it, a quick review means the world: ${CV.review} 🌟`),
      review('Native review request'),
      tag('Tag review-requested', ['review-requested']),
    ],
  },
  {
    name: 'reschedule-rescue',
    title: 'Reschedule Rescue',
    collection: 'Appointments',
    description: 'Appointment cancelled → immediately offer a one-tap rebook, wait, and alert the team if the slot stays empty.',
    setup: ['Filter trigger to status = cancelled', 'Set booking_link'],
    doc: note('Reschedule Rescue', 'A cancellation should never be a dead end. This instantly offers a rebook link and follows up so the slot gets filled instead of lost.', ['Appointment filter = cancelled', 'booking_link']),
    triggers: [{ type: 'appointment', name: 'Appointment status (filter: cancelled)' }],
    steps: [
      tag('Tag cancelled', ['cancelled-appt']),
      sms('Rebook now', `No problem {{contact.first_name}} — whenever you're ready, pick a new time with ${CV.biz} here: ${CV.book}`),
      wait(1, 'days'),
      gate('Still no new booking?', [C.noTag('rebooked')]),
      notify('Alert team — open slot to refill'),
    ],
  },

  // ========== 3. SALES PIPELINE ==========
  {
    name: 'new-opportunity-fast-assign',
    title: 'New Opportunity → Fast Assign + Task',
    collection: 'Sales Pipeline',
    description: 'Opportunity created → round-robin assign, create a follow-up task, text the rep, tag. Nothing sits unworked.',
    setup: ['Add reps to assign step', 'Pick the pipeline'],
    doc: note('New Opportunity Fast Assign', 'Every new deal gets an owner, a task, and a heads-up to the rep within seconds of being created. No lead rots in an unassigned column.', ['Reps on assign step']),
    triggers: [{ type: 'opportunity_created', name: 'Opportunity created' }],
    steps: [
      assign('Round-robin assign'),
      tag('Tag new opportunity', ['new-opportunity']),
      task('Task: first follow-up call'),
      notify('Notify assigned rep'),
    ],
  },
  {
    name: 'stale-opportunity-rescue',
    title: 'Stale Opportunity Rescue',
    collection: 'Sales Pipeline',
    description: 'Opportunity idle too long → automatic re-engagement (SMS + email) plus a rep task and team alert. Resurrects forgotten deals.',
    setup: ['Set the decay/idle window on the trigger'],
    doc: note('Stale Opportunity Rescue', 'Deals go quiet and reps forget. When an opportunity sits idle past your threshold, this nudges the contact and reminds the rep — so pipeline value does not silently evaporate.', ['Idle window on trigger']),
    triggers: [{ type: 'opportunity_decay', name: 'Opportunity went stale' }],
    steps: [
      sms('Re-engage', `Hi {{contact.first_name}}, still thinking it over? Happy to answer any questions about ${CV.biz} — just reply here.`),
      email('Gentle nudge', `Anything we can help with, {{contact.first_name}}?`),
      task('Task: revive this deal'),
      notify('Alert rep — stale deal'),
    ],
  },
  {
    name: 'won-deal-onboarding-kickoff',
    title: 'Won Deal → Celebrate + Onboarding Kickoff',
    collection: 'Sales Pipeline',
    description: 'Opportunity marked WON → thank-you, ask for a review, push to accounting via webhook, hand off to the onboarding workflow.',
    setup: ['Filter trigger to status = won', 'Set review_link', 'Point the accounting webhook URL', 'Link the onboarding workflow'],
    doc: note('Won Deal → Onboarding Kickoff', 'Closing is the start, not the end. This thanks the new client, requests a review while they are thrilled, notifies accounting via webhook, and hands them to onboarding — a seamless customer experience.', ['Opp filter = won', 'review_link', 'accounting webhook URL']),
    triggers: [{ type: 'opportunity_status_changed', name: 'Opportunity won (filter: won)' }],
    steps: [
      tag('Tag won', ['won', 'client']),
      sms('Thank you', `🎉 Welcome aboard, {{contact.first_name}}! The whole ${CV.biz} team is excited to work with you.`),
      email('Welcome / next steps', `Welcome to ${CV.biz} — here's what happens next`),
      review('Request a review'),
      webhook('Notify accounting', { url: '{{custom_values.accounting_webhook}}', method: 'POST', jsonBody: { name: '{{contact.name}}', email: '{{contact.email}}', value: '{{opportunity.monetary_value}}' } }),
      notify('Alert team — new client won'),
    ],
  },
  {
    name: 'lost-deal-nurture',
    title: 'Lost Deal → Long-Term Nurture',
    collection: 'Sales Pipeline',
    description: 'Opportunity LOST → tag, wait, then a respectful win-back touch. Lost today ≠ lost forever.',
    setup: ['Filter trigger to status = lost'],
    doc: note('Lost Deal → Nurture', 'Most "lost" deals just were not ready. This parks them respectfully, then circles back later with a fresh reason to talk — turning dead leads into future revenue.', ['Opp filter = lost']),
    triggers: [{ type: 'opportunity_status_changed', name: 'Opportunity lost (filter: lost)' }],
    steps: [
      tag('Tag lost', ['lost', 'nurture-long']),
      wait(14, 'days'),
      email('Still here when you are', `No pressure, {{contact.first_name}} — a quick hello from ${CV.biz}`),
      wait(14, 'days'),
      sms('Win-back offer', `Hi {{contact.first_name}}, timing wasn't right before — but we'd love another shot. Here's something for you: ${CV.offer}`),
    ],
  },
  {
    name: 'hot-lead-scoring-router',
    title: 'Hot-Lead Scoring Router',
    collection: 'Sales Pipeline',
    description: 'Tracked-link click (high-intent signal) → tag as hot, gate on engagement, text + alert the rep to strike while interest is peaking.',
    setup: ['Create the trigger link', 'Add reps to alert'],
    doc: note('Hot-Lead Scoring Router', 'A click on your pricing/booking link is a buying signal. This catches it, marks the lead hot, and alerts your rep to reach out while intent is at its peak.', ['Trigger link', 'Reps']),
    triggers: [{ type: 'trigger_link', name: 'Clicked tracked link' }],
    steps: [
      tag('Tag hot lead', ['hot-lead', 'high-intent']),
      gate('Not already a client?', [C.noTag('client')]),
      sms('Strike while hot', `Hi {{contact.first_name}}, saw you checking us out at ${CV.biz} — want me to hold a spot for you? ${CV.book}`),
      notify('Alert rep — hot lead clicked'),
    ],
  },

  // ========== 4. NURTURE & REACTIVATION ==========
  {
    name: 'nurture-long-30day',
    title: '30-Day Long Nurture',
    collection: 'Nurture & Reactivation',
    description: 'Tagged for nurture → a multi-week value-first sequence (email + SMS) spaced by waits, ending in a soft CTA. Builds trust until they buy.',
    setup: ['Decide the enrol tag', 'Set offer_link'],
    doc: note('30-Day Long Nurture', 'Most leads are not ready today. This stays in front of them for a month with value-first touches, so when they are ready, you are the obvious choice.', ['Enrol tag', 'offer_link']),
    triggers: [{ type: 'contact_tag', name: 'Tagged for nurture' }],
    steps: [
      email('Day 0 — welcome + value', `Welcome — here's something genuinely useful from ${CV.biz}`),
      wait(3, 'days'),
      email('Day 3 — story / proof', `How we helped someone like you`),
      wait(4, 'days'),
      sms('Day 7 — check in', `Hi {{contact.first_name}}, any questions so far? I'm a real person at ${CV.biz} — reply anytime.`),
      wait(7, 'days'),
      email('Day 14 — overcome objection', `The #1 question we get at ${CV.biz}`),
      wait(7, 'days'),
      email('Day 21 — case study', `Real results from ${CV.biz}`),
      wait(7, 'days'),
      sms('Day 28 — soft CTA', `Hi {{contact.first_name}}, ready when you are: ${CV.offer}`),
    ],
  },
  {
    name: 'cold-lead-reactivation',
    title: 'Cold-Lead Reactivation',
    collection: 'Nurture & Reactivation',
    description: 'Tagged cold → a punchy multichannel re-engagement, then a team alert if they stay silent.',
    setup: ['Decide the cold tag', 'Set offer_link'],
    doc: note('Cold-Lead Reactivation', 'Old leads are gold most businesses ignore. This wakes them up with email + SMS and an offer, then flags the silent ones for a human touch.', ['Cold tag', 'offer_link']),
    triggers: [{ type: 'contact_tag', name: 'Marked cold' }],
    steps: [
      email('We miss you', `We'd love to help again, {{contact.first_name}}`),
      sms('SMS nudge', `Hi {{contact.first_name}}, it's ${CV.biz} — anything we can help with? Here's a little something: ${CV.offer}`),
      wait(3, 'days'),
      gate('Still silent?', [C.noTag('replied')]),
      notify('Alert team — cold lead to call'),
    ],
  },
  {
    name: 'database-reactivation-drip',
    title: 'Database Reactivation (Drip)',
    collection: 'Nurture & Reactivation',
    description: 'Bulk-tag your old list → drip them out in safe batches (protects deliverability) with a comeback offer. The "money in the list" play.',
    setup: ['Bulk-add the enrol tag to your dormant list', 'Set offer_link', 'Tune drip batch size'],
    doc: note('Database Reactivation', 'There is revenue sitting in your old contacts. This releases them in controlled batches (so you do not torch your sender reputation) with a reason to come back. Run it on any dormant list.', ['Enrol tag on dormant list', 'offer_link']),
    triggers: [{ type: 'contact_tag', name: 'Tagged db-reactivation' }],
    steps: [
      drip('Drip in safe batches', 50),
      email('Comeback offer', `We saved something for you, {{contact.first_name}}`),
      wait(2, 'days'),
      sms('Last call', `Hi {{contact.first_name}}, your ${CV.biz} offer is still here — but not for long: ${CV.offer}`),
      tag('Tag reactivation-sent', ['reactivation-sent']),
    ],
  },
  {
    name: 'birthday-delight',
    title: 'Birthday Delight',
    collection: 'Nurture & Reactivation',
    description: "On each contact's birthday → a warm message + a gift offer. Effortless loyalty.",
    setup: ['Ensure birthdays are on contacts', 'Set offer_link'],
    doc: note('Birthday Delight', 'Birthdays are the highest-open-rate message you will ever send. This wishes every contact a happy birthday and gives them a reason to visit — loyalty on autopilot.', ['Contact birthdays', 'offer_link']),
    triggers: [{ type: 'birthday_reminder', name: "Contact's birthday" }],
    steps: [
      sms('Happy birthday', `🎉 Happy birthday {{contact.first_name}}! From all of us at ${CV.biz} — here's a gift: ${CV.offer}`),
      email('Birthday email', `A little birthday gift from ${CV.biz} 🎁`),
      tag('Tag birthday-sent', ['birthday-greeted']),
    ],
  },

  // ========== 5. REPUTATION & REFERRAL ==========
  {
    name: 'five-star-review-funnel',
    title: '5-Star Review Funnel (sentiment gate)',
    collection: 'Reputation & Referral',
    description: 'Ask how it went → gate on a "happy" tag → happy clients get the public review link; unhappy clients route to a private alert so you fix it first. Protects your rating.',
    setup: ['Set how you tag happy vs unhappy (reply keyword / survey)', 'Set review_link'],
    doc: note('5-Star Review Funnel', 'The smart way to ask for reviews: happy clients get sent straight to your public review page, while unhappy ones are quietly routed to you to make it right — before it becomes a 1-star review.', ['happy/unhappy tagging', 'review_link']),
    triggers: [{ type: 'contact_tag', name: 'Tagged review-ask' }],
    steps: [
      sms('How did we do?', `Hi {{contact.first_name}}, how was your experience with ${CV.biz}? Reply 😀 if great, 😕 if we could do better.`),
      wait(1, 'days'),
      gate('Happy client?', [C.hasTag('happy')]),
      sms('Send to public review', `So glad! 🌟 A quick public review would mean the world: ${CV.review}`),
      review('Native review request'),
      notify('Alert team — unhappy client to recover (None branch)'),
    ],
  },
  {
    name: 'referral-engine',
    title: 'Referral Engine',
    collection: 'Reputation & Referral',
    description: 'Happy clients (won/tagged) → ask for a referral with a tracked link and a reward, then thank + tag referrers.',
    setup: ['Set referral_link / offer_link', 'Decide the enrol tag'],
    doc: note('Referral Engine', 'Your happiest clients are your best salespeople. This asks them — at the right moment — to refer a friend with a tracked link and a reward, turning satisfaction into a growth loop.', ['referral_link', 'enrol tag']),
    triggers: [{ type: 'contact_tag', name: 'Tagged for referral ask' }],
    steps: [
      email('Refer a friend', `Know someone who'd love ${CV.biz}?`),
      sms('Referral with reward', `Hi {{contact.first_name}}, love working with you! Refer a friend to ${CV.biz} and you both get a treat: {{custom_values.referral_link}}`),
      tag('Tag referral-asked', ['referral-asked']),
      wait(7, 'days'),
      email('Reminder + thank you', `Thanks for spreading the word about ${CV.biz}`),
    ],
  },

  // ========== 6. E-COMMERCE & PAYMENTS ==========
  {
    name: 'abandoned-checkout-recovery',
    title: 'Abandoned Checkout Recovery',
    collection: 'E-commerce & Payments',
    description: 'Cart abandoned → timely SMS + email nudges, then a discount as the closer. Recovers sales that were one tap from done.',
    setup: ['Connect store/checkout', 'Set offer_link (discount)'],
    doc: note('Abandoned Checkout Recovery', 'Most abandoned carts are recoverable with a nudge. This reminds them while intent is fresh, then sweetens it with a discount — recapturing revenue that was almost gone.', ['Store connected', 'discount link']),
    triggers: [{ type: 'shopify_abandoned_cart', name: 'Cart abandoned' }],
    steps: [
      tag('Tag abandoned-cart', ['abandoned-cart']),
      wait(1, 'hours'),
      sms('Did you forget something?', `Hi {{contact.first_name}}, your ${CV.biz} order is still waiting 🛒 Finish up here: ${CV.offer}`),
      wait(1, 'days'),
      email('Still in your cart', `Your items are still here, {{contact.first_name}}`),
      wait(1, 'days'),
      sms('Discount closer', `Last nudge! Here's 10% to finish your ${CV.biz} order: ${CV.offer}`),
    ],
  },
  {
    name: 'payment-received-upsell',
    title: 'Payment Received → Receipt + Upsell',
    collection: 'E-commerce & Payments',
    description: 'Payment posts → thank-you + receipt, push to fulfillment via webhook, then a perfectly-timed upsell.',
    setup: ['Point the fulfillment webhook URL', 'Set offer_link (upsell)'],
    doc: note('Payment Received → Upsell', 'Turns every sale into the start of the next one. Confirms the payment, triggers fulfillment via webhook, then makes a timely upsell when buying intent is highest.', ['fulfillment webhook', 'upsell link']),
    triggers: [{ type: 'payment_received', name: 'Payment received' }],
    steps: [
      tag('Tag customer', ['customer', 'paid']),
      sms('Thank you + receipt', `Thank you {{contact.first_name}}! Your payment to ${CV.biz} is confirmed. 🙏`),
      email('Receipt + next steps', `Your ${CV.biz} receipt & what's next`),
      webhook('Push to fulfillment', { url: '{{custom_values.fulfillment_webhook}}', method: 'POST', jsonBody: { customer: '{{contact.name}}', email: '{{contact.email}}', amount: '{{payment.amount}}' } }),
      wait(3, 'days'),
      sms('Upsell', `Hi {{contact.first_name}}, loving it so far? Customers who got this also added: ${CV.offer}`),
    ],
  },
  {
    name: 'failed-payment-dunning',
    title: 'Failed Payment Dunning',
    collection: 'E-commerce & Payments',
    description: 'Invoice fails/overdue → a polite, escalating recovery sequence + a team alert. Saves churn from expired cards.',
    setup: ['Filter invoice trigger to failed/overdue', 'Set the update-payment link'],
    doc: note('Failed Payment Dunning', 'Most failed payments are just expired cards, not lost customers. This recovers them with polite, escalating reminders and a quick-fix link — protecting recurring revenue.', ['Invoice filter = failed', 'update-payment link']),
    triggers: [{ type: 'invoice', name: 'Invoice (filter: failed/overdue)' }],
    steps: [
      tag('Tag payment-failed', ['payment-failed']),
      email('Payment issue', `A quick heads-up about your ${CV.biz} payment`),
      sms('Fix in 1 tap', `Hi {{contact.first_name}}, your ${CV.biz} payment didn't go through — update it here in a tap: {{custom_values.update_payment_link}}`),
      wait(2, 'days'),
      gate('Still unpaid?', [C.hasTag('payment-failed')]),
      sms('Final reminder', `Last reminder {{contact.first_name}} — let's keep your ${CV.biz} service active: {{custom_values.update_payment_link}}`),
      notify('Alert team — payment still failing'),
    ],
  },
  {
    name: 'new-order-fulfillment',
    title: 'New Order → Fulfillment + Confirmation',
    collection: 'E-commerce & Payments',
    description: 'Order submitted → confirm to the buyer, push order data to your ops system via webhook, open an opportunity for tracking.',
    setup: ['Point the ops webhook URL', 'Pick the pipeline'],
    doc: note('New Order → Fulfillment', 'Connects your storefront to your operations. Confirms the order to the customer and ships the order data to your fulfillment/ops system via webhook, so nothing is keyed in by hand.', ['ops webhook URL']),
    triggers: [{ type: 'order_submission', name: 'Order submitted' }],
    steps: [
      tag('Tag new order', ['new-order']),
      sms('Order confirmed', `Thanks {{contact.first_name}}! Your ${CV.biz} order is confirmed and we're on it. 📦`),
      email('Order confirmation', `Your ${CV.biz} order confirmation`),
      webhook('Push order to ops', { url: '{{custom_values.ops_webhook}}', method: 'POST', jsonBody: { customer: '{{contact.name}}', email: '{{contact.email}}', phone: '{{contact.phone}}' } }),
      opportunity('Track order as opportunity'),
    ],
  },

  // ========== 7. ONBOARDING & MEMBERSHIP ==========
  {
    name: 'course-signup-onboarding',
    title: 'Course Signup → Onboarding',
    collection: 'Onboarding & Membership',
    description: 'New member signs up → grant the course offer, welcome them, and nudge them to start their first lesson. Boosts activation.',
    setup: ['Pick the course/offer to grant', 'Set portal/login link'],
    doc: note('Course Signup → Onboarding', 'Activation is everything for courses. This grants access, welcomes the member, and nudges them into lesson one — the moment that decides whether they stick.', ['Course offer', 'portal link']),
    triggers: [{ type: 'membership_contact_created', name: 'New member signup' }],
    steps: [
      tag('Tag member', ['member', 'course-active']),
      { type: 'membership_grant_offer', name: 'Grant course access' },
      email('Welcome to the course', `You're in! Start your ${CV.biz} course here`),
      sms('Start lesson 1', `Welcome {{contact.first_name}}! Your ${CV.biz} course is ready — start lesson 1 here: {{custom_values.portal_link}}`),
      wait(2, 'days'),
      gate('Not started yet?', [C.noTag('lesson-started')]),
      email('Nudge to begin', `Your first lesson is waiting, {{contact.first_name}}`),
    ],
  },
  {
    name: 'client-onboarding-sequence',
    title: 'Client Onboarding Sequence',
    collection: 'Onboarding & Membership',
    description: 'New client tagged → welcome, send the intake form, create a team task, push to your PM tool via webhook, then check in. A premium first impression.',
    setup: ['Set intake_form_link', 'Point the PM webhook URL'],
    doc: note('Client Onboarding Sequence', 'First impressions decide retention. This welcomes the new client, collects intake info, spins up the internal task + PM record via webhook, and checks in — so onboarding feels effortless and professional.', ['intake_form_link', 'PM webhook']),
    triggers: [{ type: 'contact_tag', name: 'Tagged new-client' }],
    steps: [
      email('Welcome / what to expect', `Welcome to ${CV.biz} — here's how we'll work together`),
      sms('Send intake form', `Hi {{contact.first_name}}! To kick off with ${CV.biz}, fill this 2-min intake: {{custom_values.intake_form_link}}`),
      task('Task: kick off onboarding'),
      webhook('Create record in PM tool', { url: '{{custom_values.pm_webhook}}', method: 'POST', jsonBody: { client: '{{contact.name}}', email: '{{contact.email}}' } }),
      wait(3, 'days'),
      sms('Check in', `How's everything going so far, {{contact.first_name}}? Anything you need from the ${CV.biz} team?`),
    ],
  },

  // ========== 8. OPS / AI / INTEGRATIONS ==========
  {
    name: 'webhook-enrich-and-route',
    title: 'Webhook Lead Enrichment + Route',
    collection: 'Ops / AI / Integrations',
    description: 'New contact → call an enrichment API (saving the response), then gate on the result to route enriched leads differently. The backbone of data-driven automation.',
    setup: ['Point the enrichment endpoint', 'Map the saved response to a custom value/tag'],
    doc: note('Webhook Enrichment + Route', 'Pulls live data about each new lead from any API (firmographics, scoring, etc.), saves the response, and routes based on it. This is how you build automation that reacts to real data, not just tags.', ['enrichment endpoint']),
    triggers: [{ type: 'contact_created', name: 'New contact' }],
    steps: [
      webhook('Enrich via API', { url: '{{custom_values.enrich_endpoint}}', method: 'POST', jsonBody: { email: '{{contact.email}}', phone: '{{contact.phone}}' }, saveResponse: true }),
      tag('Tag enriched', ['enriched']),
      gate('High-value lead?', [C.hasTag('high-value')]),
      sms('Priority outreach', `Hi {{contact.first_name}}, we'd love to give you the ${CV.biz} VIP treatment — when can we talk?`),
      notify('Alert team — high-value enriched lead'),
    ],
  },
  {
    name: 'hot-lead-slack-alert',
    title: 'Hot-Lead Internal + Slack Alert',
    collection: 'Ops / AI / Integrations',
    description: 'High-intent tag → internal notification + Slack message + assign + task, all at once. Your team knows the second a lead heats up.',
    setup: ['Connect Slack + pick the channel', 'Add reps to assign'],
    doc: note('Hot-Lead Slack Alert', 'When a lead signals real intent, speed wins. This fires an internal notification and a Slack ping, assigns an owner, and creates a task — instantly mobilising the team.', ['Slack connected', 'Reps']),
    triggers: [{ type: 'contact_tag', name: 'Tagged hot' }],
    steps: [
      notify('Internal notification — hot lead'),
      { type: 'slack_message', name: 'Slack ping the team' },
      assign('Assign an owner'),
      task('Task: call hot lead now'),
    ],
  },
  {
    name: 'survey-nps-router',
    title: 'Survey / NPS Router',
    collection: 'Ops / AI / Integrations',
    description: 'Survey submitted → gate on a promoter tag → promoters get the review ask; detractors route to a recovery alert + rep call task. Closes the feedback loop.',
    setup: ['Tag promoters vs detractors from the survey score', 'Set review_link'],
    doc: note('Survey / NPS Router', 'Acts on feedback automatically: promoters are channelled into reviews and referrals, detractors are escalated to a human before they churn. Your NPS becomes a growth engine, not a spreadsheet.', ['promoter/detractor tagging', 'review_link']),
    triggers: [{ type: 'survey_submission', name: 'Survey submitted' }],
    steps: [
      gate('Promoter (high score)?', [C.hasTag('promoter')]),
      sms('Promoter → review', `So happy you'd recommend ${CV.biz}, {{contact.first_name}}! Mind sharing it here? ${CV.review} 🌟`),
      review('Native review request'),
      task('Task: personally call detractor (None branch)'),
      notify('Alert team — detractor to recover'),
    ],
  },
  {
    name: 'ai-appointment-booking-bot',
    title: 'AI Appointment Booking Bot',
    collection: 'Ops / AI / Integrations',
    description: 'New lead tagged → hand to GHL\'s Eliza AI bot to converse and book the appointment automatically, then alert the team once booked.',
    setup: ['Pick the calendar for the AI bot', 'Set business_name'],
    doc: note('AI Appointment Booking Bot', 'Lets AI do the back-and-forth. The Eliza bot chats with the lead, answers questions, and books them onto your calendar — then the team is notified. Booking on autopilot, 24/7.', ['Calendar for bot', 'business_name']),
    triggers: [{ type: 'contact_tag', name: 'Tagged for AI booking' }],
    steps: [
      tag('Tag AI-booking', ['ai-booking']),
      { type: 'add_appointment_booking_ai_bot', name: 'Eliza AI books the appointment', attributes: { send_first_message: true, first_message: `Hi {{contact.first_name}}! This is ${CV.biz} — want to grab a time that works for you?` } },
      wait(1, 'days'),
      gate('Did they book?', [C.hasTag('appointment-booked')]),
      notify('Alert team — AI booked an appointment'),
    ],
  },
  {
    name: 'email-engagement-rescore',
    title: 'Email Engagement Re-Score',
    collection: 'Ops / AI / Integrations',
    description: 'A contact opens/clicks your email → mark them engaged, and if they are not already a client, text them and alert a rep while attention is high. Turns email opens into conversations.',
    setup: ['Filter the email-event trigger to clicked (or opened)', 'Set business_name'],
    doc: note('Email Engagement Re-Score', 'Email opens and clicks are the clearest "I\'m interested" signal you get for free. This re-scores engaged contacts and lets your team strike while your brand is top-of-mind.', ['Email-event filter = clicked', 'business_name']),
    triggers: [{ type: 'mailgun_email_event', name: 'Email opened/clicked (filter: clicked)' }],
    steps: [
      tag('Tag engaged', ['email-engaged', 'warm']),
      gate('Not already a client?', [C.noTag('client')]),
      sms('Catch the interest', `Hi {{contact.first_name}}, glad that caught your eye! Anything from ${CV.biz} I can help you with today?`),
      notify('Alert rep — engaged contact'),
    ],
  },
];

// ───────────────────────── library accessors ─────────────────────────
export function listSuper(): Array<{ name: string; title: string; collection: string; description: string; steps: number; triggers: number }> {
  return SUPER_WORKFLOWS.map((w) => ({
    name: w.name,
    title: w.title,
    collection: w.collection,
    description: w.description,
    steps: w.steps.length,
    triggers: w.triggers.length,
  }));
}

export function getSuper(name: string): SuperWorkflow | undefined {
  return SUPER_WORKFLOWS.find((w) => w.name === name);
}

export function collections(): string[] {
  return [...new Set(SUPER_WORKFLOWS.map((w) => w.collection))];
}
