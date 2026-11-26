/**
 * rebuild — the GHL Superpower Layer.
 *
 * Maps a business category to the native, CRM-connected GHL features to embed in the rebuilt site
 * (the upsell), and renders ready-to-paste embed snippets wired to the account's real IDs.
 * Embed hosts/patterns are the verified ones in skills/rlu-ghl/references/ghl-native-embeds.md —
 * we never fabricate a per-account id (e.g. Voice AI's data-widget-id is captured from the UI).
 */

export interface FeaturePlan {
  category: string;
  matched: string; // the canonical category key we resolved to
  baseline: string[];
  extra: string[];
  offSite: string[]; // configured in the account, not embedded in the page
  pitch: string;
}

const BASELINE = ['Booking calendar', 'CRM lead form', 'Web-chat / Conversation-AI bubble'];
const BASE_OFFSITE = ['Missed-call-text-back', 'Form→Contact→Workflow follow-up', 'Review-velocity request'];

const CATEGORY_EXTRAS: Record<string, { extra: string[]; offSite?: string[] }> = {
  dental: { extra: ['Voice AI receptionist', 'New-patient intake form'], offSite: ['Appointment reminder workflow'] },
  medical: { extra: ['Voice AI receptionist', 'Intake form'], offSite: ['Appointment reminder workflow'] },
  beauty: { extra: ['Service-menu calendar', 'Deposit payments'], offSite: ['Rebooking reminder workflow'] },
  trades: { extra: ['Voice AI (after-hours)', 'Quote/estimate form', 'Click-to-call everywhere', 'Text-to-pay'] },
  restaurant: { extra: ['Reservation calendar', 'Menu', 'Payments (deposits/gift cards)', 'Waitlist form'] },
  legal: { extra: ['Consultation calendar', 'Qualifying quiz (Conditional Logic v2)', 'Voice AI intake'] },
  professional: { extra: ['Consultation calendar', 'Qualifying quiz'] },
  retail: { extra: ['Store + products', 'Order forms / payments', 'Affiliate'], offSite: ['Abandoned-cart workflow'] },
  realestate: { extra: ['Viewing-booking calendar', 'Valuation/lead form', 'Voice AI'], offSite: ['Listing-alerts workflow'] },
  coaching: { extra: ['Memberships / courses', 'Qualifying quiz', 'Payments', 'Voice AI'] },
  fitness: { extra: ['Class-booking calendar', 'Trial form', 'Payments (memberships)'] },
  florist: { extra: ['Order form / payments', 'Consultation calendar'] },
  default: { extra: ['Voice AI widget', 'Payments / order form'] },
};

// Free-text → canonical key. First keyword hit wins.
const CATEGORY_KEYWORDS: Array<[RegExp, string]> = [
  [/dent|ortho|tand/i, 'dental'],
  [/clinic|medical|doctor|physician|health|huisarts|fysio|physio/i, 'medical'],
  [/salon|hair|beauty|spa|nail|kap|schoonheid/i, 'beauty'],
  [/plumb|hvac|electric|roof|contractor|auto|garage|loodgieter|installateur|aannemer/i, 'trades'],
  [/restaurant|cafe|café|bakery|bar|bistro|eatery|food|brasserie|horeca/i, 'restaurant'],
  [/law|legal|attorney|notary|advoca|notaris|jurid/i, 'legal'],
  [/account|consult|agency|b2b|profession|boekhoud|adviseur/i, 'professional'],
  [/shop|store|retail|ecom|e-commerce|boutique|winkel/i, 'retail'],
  [/real ?estate|realtor|makelaar|vastgoed|property/i, 'realestate'],
  [/coach|course|info-?product|mentor|training|opleiding/i, 'coaching'],
  [/gym|fitness|yoga|pilates|crossfit|sport/i, 'fitness'],
  [/florist|flower|bloem|garden|tuin/i, 'florist'],
];

export function resolveCategory(input: string): string {
  const s = (input || '').trim();
  if (!s) return 'default';
  if (CATEGORY_EXTRAS[s.toLowerCase()]) return s.toLowerCase();
  for (const [re, key] of CATEGORY_KEYWORDS) if (re.test(s)) return key;
  return 'default';
}

export function featuresForCategory(input: string): FeaturePlan {
  const matched = resolveCategory(input);
  const cfg = CATEGORY_EXTRAS[matched] ?? CATEGORY_EXTRAS.default;
  return {
    category: input || matched,
    matched,
    baseline: [...BASELINE],
    extra: [...cfg.extra],
    offSite: [...BASE_OFFSITE, ...(cfg.offSite ?? [])],
    pitch:
      'Your new site books appointments, answers the phone with AI, and adds every lead to a CRM ' +
      'that follows up automatically — the part Lovable/Bolt/Framer structurally can’t do.',
  };
}

export interface EmbedIds {
  locationId: string;
  calendarId?: string;
  formId?: string;
  formName?: string;
  surveyId?: string;
}

export interface RenderedSnippet {
  feature: string;
  where: 'component' | 'index.html';
  code: string;
}

/** Render ready-to-paste embed snippets for the baseline features, wired to real IDs. */
export function renderSnippets(ids: EmbedIds): RenderedSnippet[] {
  const out: RenderedSnippet[] = [];
  const formEmbed = '<script src="https://link.msgsndr.com/js/form_embed.js"></script>';

  if (ids.calendarId) {
    out.push({
      feature: 'Booking calendar',
      where: 'component',
      code:
        `<iframe src="https://api.leadconnectorhq.com/widget/booking/${ids.calendarId}"\n` +
        `  style="width:100%;border:none;overflow:hidden" scrolling="no" id="${ids.calendarId}_cal"></iframe>\n` +
        formEmbed,
    });
  }
  if (ids.formId) {
    out.push({
      feature: 'CRM lead form',
      where: 'component',
      code:
        `<iframe src="https://link.msgsndr.com/widget/form/${ids.formId}"\n` +
        `  style="width:100%;height:560px;border:none" id="inline-${ids.formId}"\n` +
        `  data-layout="{'id':'INLINE'}" data-form-id="${ids.formId}"` +
        (ids.formName ? ` data-form-name="${ids.formName}"` : '') +
        `></iframe>\n` +
        formEmbed,
    });
  }
  if (ids.surveyId) {
    out.push({
      feature: 'Quiz / survey',
      where: 'component',
      code:
        `<iframe src="https://link.msgsndr.com/widget/survey/${ids.surveyId}"\n` +
        `  style="width:100%;height:560px;border:none" id="inline-${ids.surveyId}"\n` +
        `  data-layout="{'id':'INLINE'}" data-form-id="${ids.surveyId}"></iframe>\n` +
        formEmbed,
    });
  }
  out.push({
    feature: 'Chat / Conversation-AI',
    where: 'index.html',
    code:
      `<chat-widget location-id="${ids.locationId}"></chat-widget>\n` +
      `<script src="https://widgets.leadconnectorhq.com/loader.js"\n` +
      `  data-resources-url="https://widgets.leadconnectorhq.com/chat-widget/loader.js"></script>`,
  });
  return out;
}

/** Human-readable §5 GHL Superpower Layer block for the blueprint. */
export function featuresMarkdown(plan: FeaturePlan, snippets?: RenderedSnippet[]): string {
  const lines = [
    `## 5. 🚀 GHL Superpower Layer (the upsell)`,
    ``,
    `_Resolved category: **${plan.matched}**_`,
    ``,
    `**Embed on the site (baseline — every rebuild):**`,
    ...plan.baseline.map((f) => `- ${f}`),
    ``,
    `**Add for this business:**`,
    ...plan.extra.map((f) => `- ${f}`),
    ``,
    `**Off-site GHL setup (account, not page code):**`,
    ...plan.offSite.map((f) => `- ${f}`),
    ``,
    `**Pitch:** ${plan.pitch}`,
  ];
  if (snippets?.length) {
    lines.push(``, `### Ready snippets (wired to real account IDs)`);
    for (const s of snippets) {
      lines.push(``, `**${s.feature}** _(${s.where === 'index.html' ? 'add to index.html' : 'place in a component'})_`, '```html', s.code, '```');
    }
    lines.push(
      ``,
      `> Voice AI uses a per-account \`<script>\` (its \`data-widget-id\` is generated in Sites → Chat Widget → Voice AI → Get Code). Capture the real one; never fabricate it.`,
    );
  }
  return lines.join('\n');
}
