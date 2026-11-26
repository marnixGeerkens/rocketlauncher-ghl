/**
 * Template Sales Factory — Dutch copy engine.
 *
 * Input: bedrijfsnaam + trade + gemeente (+ optional notes) → schema-valid
 * custom-value JSON (Dutch, SEO-sane for Belgian local trades).
 *
 * Uses the locally installed `claude` CLI (`claude -p`, already authenticated)
 * instead of a raw API key — none exists in the repo config.
 * // ponytail: shell-out to claude CLI; switch to the API when a key lands in ~/.rlu-ghl/.env.
 */
import { spawnSync } from 'node:child_process';
import { loadSchema, validateClientValues, type TemplateSchema } from './schema.js';

export interface CopyInput {
  bedrijfsnaam: string;
  /** Trade in Dutch (e.g. "dakwerken") or a NACE code the model may interpret. */
  trade: string;
  gemeente: string;
  notes?: string;
}

/** Fields the model must NOT invent — deploy pipeline or operator fills them. */
const OPERATOR_FIELDS: Record<string, string> = {
  logo_url: 'https://placeholder.invalid/logo.png',
  gmb_link: 'https://placeholder.invalid/gmb',
  review_link: 'https://placeholder.invalid/review',
};

function fieldSpec(schema: TemplateSchema): string {
  const lines: string[] = [];
  for (const [key, p] of Object.entries(schema.properties)) {
    if (key === 'schema_version' || key in OPERATOR_FIELDS) continue;
    const req = schema.required.includes(key) ? 'VERPLICHT' : 'optioneel (laat weg indien onbekend)';
    const len = [
      p.minLength !== undefined ? `min ${p.minLength}` : '',
      p.maxLength !== undefined ? `max ${p.maxLength}` : '',
    ].filter(Boolean).join(', ');
    const pat = p.pattern ? ` patroon ${p.pattern}` : '';
    lines.push(`- ${key} (${req}${len ? '; ' + len + ' tekens' : ''}${pat}): ${p.description ?? ''}`);
  }
  return lines.join('\n');
}

export function buildPrompt(input: CopyInput, schema: TemplateSchema, priorErrors?: string[]): string {
  return `Je bent een Nederlandstalige SEO-copywriter voor Belgische lokale vakmannen.
Schrijf de volledige website-inhoud voor dit bedrijf als ÉÉN JSON-object.

Bedrijf: ${input.bedrijfsnaam}
Vakgebied/NACE: ${input.trade}
Gemeente (vestiging): ${input.gemeente}
${input.notes ? `Extra notities: ${input.notes}` : ''}

Regels:
- Alle tekst in natuurlijk Vlaams-Nederlands, professioneel maar warm. Geen superlatievenspam.
- SEO-gezond: verwerk vakgebied + gemeente in intro's, niet geforceerd.
- service_1..8: kies de 8 meest gezochte deeldiensten van dit vakgebied.
- location_1..10: kies 10 echte gemeenten rond ${input.gemeente} (inclusief ${input.gemeente} zelf als location_1).
- Onbekende feiten (telefoon, e-mail, adres, BTW-nummer): verzin PLAUSIBELE placeholders in het juiste formaat (de operator vervangt ze).
- opening_hours: standaard vakman-uren.
- color_*: kies 3 passende hexkleuren voor dit vakgebied.
- schema_version: "1".
- Respecteer ALLE min/max-lengtes en patronen hieronder exact.
- GEEN letterlijke regeleindes in waarden: schrijf lange teksten als één doorlopende
  alinea per veld (de deploy zet alineabreuken zelf om).

Velden:
${fieldSpec(schema)}

${priorErrors?.length ? `Je vorige poging had deze fouten — corrigeer ze allemaal:\n${priorErrors.map((e) => `- ${e}`).join('\n')}\n` : ''}
Antwoord met UITSLUITEND het JSON-object. Geen markdown, geen uitleg.`;
}

function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object in model output');
  return JSON.parse(text.slice(start, end + 1));
}

function runClaude(prompt: string): string {
  const res = spawnSync('claude', ['-p'], {
    input: prompt,
    encoding: 'utf8',
    shell: process.platform === 'win32', // npm shim is claude.cmd on Windows
    maxBuffer: 10 * 1024 * 1024,
    timeout: 300_000,
  });
  if (res.error) throw new Error(`claude CLI failed: ${res.error.message}`);
  if (res.status !== 0) throw new Error(`claude CLI exit ${res.status}: ${(res.stderr || '').slice(0, 400)}`);
  return res.stdout;
}

export interface CopyResult {
  values: Record<string, string>;
  attempts: number;
}

/** Generate schema-valid client values; retries once with validation errors fed back. */
export function generateClientValues(input: CopyInput, maxAttempts = 3): CopyResult {
  const schema = loadSchema();
  let errors: string[] = [];
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const raw = runClaude(buildPrompt(input, schema, attempt > 1 ? errors : undefined));
    let data: Record<string, string>;
    try {
      data = extractJson(raw) as Record<string, string>;
    } catch (e) {
      errors = [`output was not parseable JSON: ${(e as Error).message}`];
      continue;
    }
    data.schema_version = '1';
    for (const [k, v] of Object.entries(OPERATOR_FIELDS)) data[k] = data[k] || v;
    errors = validateClientValues(data, schema);
    if (errors.length === 0) return { values: data, attempts: attempt };
  }
  throw new Error(`copy generation failed after ${maxAttempts} attempts:\n${errors.join('\n')}`);
}
