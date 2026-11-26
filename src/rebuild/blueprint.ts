/**
 * rebuild Stage 2 — scaffold a blueprint.md skeleton, prefilled from the extraction.
 *
 * This is deterministic scaffolding only: it lays out the skill's Output Format with the
 * extracted facts dropped in and clear TODOs. The agent (running the ai-web-designer skill)
 * authors the reasoning-heavy sections — design direction, copy, IA, the actual JSON-LD.
 */
import type { Extraction } from './extract.js';
import { featuresForCategory, featuresMarkdown, type FeaturePlan } from './features.js';

export function scaffoldBlueprint(ex: Extraction, opts: { category?: string; plan?: FeaturePlan } = {}): string {
  const plan = opts.plan ?? featuresForCategory(opts.category ?? '');
  const name = ex.businessName ?? '(business name — fill from extraction)';
  const todo = (s: string) => `> TODO (agent): ${s}`;
  const list = (arr: string[], empty = '_(none found — fill by hand / content-gap)_') => (arr.length ? arr.map((x) => `- ${x}`).join('\n') : `- ${empty}`);

  return [
    `# ${name} Website Rebuild — <design direction tagline>`,
    ``,
    `**Source URL:** ${ex.sourceUrl}`,
    `**Business:** ${name}${ex.description ? ` — ${ex.description}` : ''}`,
    `**Language:** ${ex.language ?? '(detect)'}`,
    `**Design language:** ${todo('derived direction or named reference')}`,
    `**Objective:** ${todo('what the rebuild achieves, incl. ranking goal vs named competitors')}`,
    ``,
    `## 0. Design System (NON-NEGOTIABLE)`,
    `Source palette (brand DNA to preserve + restrain): ${ex.palette.length ? ex.palette.join(', ') : '_(infer)_'}`,
    `Source fonts: ${ex.fonts.length ? ex.fonts.join(', ') : '_(infer)_'}`,
    todo('exact hex (5–8), font stacks, type scale, radii, Tailwind drop-in, 4–6 component classes, motion, photography treatment — see references/design-system-patterns.md'),
    ``,
    `## 1. Target Search Landscape`,
    todo('primary keywords per location/service, zero-click + AI-Overview targets, competitive positioning — see references/seo-2026-playbook.md'),
    ``,
    `## 2. Extraction Protocol — What MUST Stay`,
    `**Identity (verbatim):** ${name}`,
    `**Phones:** ${ex.nap.phones.join(' · ') || '_(none found)_'}`,
    `**Emails:** ${ex.nap.emails.join(' · ') || '_(none found)_'}`,
    `**Social:**`,
    list(ex.social),
    `**Photography (real — preserve):** ${ex.images.length} image URL(s) captured; ${todo('mark which are soul vs stock; flag low-res')}`,
    `**Discards:** ${ex.siteBuilder ? `site builder (${ex.siteBuilder})` : 'site builder'}${ex.footerCredits.length ? `, footer credits (${ex.footerCredits.join('; ')})` : ''}`,
    ``,
    `## 3. Information Architecture`,
    `Existing pages found: ${ex.internalPages.length}`,
    todo('full URL tree, homepage section order, one unique page per location/service (no city-name string replacement)'),
    ``,
    `## 4. SEO & Local Ranking Engineering`,
    `Existing schema: ${ex.existingSchema.join(', ') || 'none (wedge!)'}`,
    todo('metas per page, JSON-LD (specific subtype, multi-location parent/branch), content rules, blog plan, GBP/Maps support, AEO — see references/schema-templates.md'),
    ``,
    featuresMarkdown(plan),
    ``,
    `## 6. Conversion & UX (mobile-first)`,
    todo('sticky CTA, click-to-call, embedded maps, live open/closed badges, no intrusive pop-ups'),
    ``,
    `## 7. Accessibility`,
    todo('WCAG AA contrast on brand colors used for body text; semantic HTML; focus states; prefers-reduced-motion'),
    ``,
    `## 8. Deliverables`,
    todo('live site + reference URL, schema-validation report, deviation log, content-gap list, off-site SEO plan, 90-day content calendar'),
    ``,
    `## 9. Hard Rules`,
    `- Never invent facts · preserve real photos · NAP verbatim · unique landing per location · specific schema subtype · one H1 · remove builder credits · flag AA failures · match source language · GHL Superpower Layer mandatory.`,
    ``,
    `## 10. Success Metrics (90 days)`,
    `- Top-3 Maps · Top-5 organic · CWV green / Lighthouse 95+ · review velocity up · AI-Overview inclusion · bounce down.`,
    ``,
    `## Content Gap List`,
    ...(ex.notes.length ? ex.notes.map((n) => `- ${n}`) : ['- _(populate from extraction gaps)_']),
    ``,
  ].join('\n');
}
