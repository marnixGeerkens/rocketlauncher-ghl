/**
 * Template Sales Factory — schema contract loader + validator.
 *
 * Validates a client custom-value JSON against template/schema.json (v1).
 * The schema uses a small JSON-Schema subset (string props, required, pattern,
 * min/maxLength, const, format:email, additionalProperties:false) — validated
 * here without a dependency. // ponytail: subset validator, swap for ajv if the
 * schema ever grows beyond flat strings.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface SchemaProperty {
  type?: string;
  const?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  format?: string;
  description?: string;
}

export interface TemplateSchema {
  required: string[];
  properties: Record<string, SchemaProperty>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function schemaPath(): string {
  // dist/template/schema.js -> <repo>/template/schema.json (CJS build)
  return join(__dirname, '..', '..', 'template', 'schema.json');
}

export function loadSchema(): TemplateSchema {
  return JSON.parse(readFileSync(schemaPath(), 'utf8')) as TemplateSchema;
}

/** Validate data against the schema. Returns [] when valid. */
export function validateClientValues(data: unknown, schema: TemplateSchema = loadSchema()): string[] {
  const errors: string[] = [];
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return ['input is not a JSON object'];
  }
  const obj = data as Record<string, unknown>;
  for (const key of schema.required) {
    if (obj[key] === undefined) errors.push(`missing required field: ${key}`);
  }
  for (const [key, raw] of Object.entries(obj)) {
    const prop = schema.properties[key];
    if (!prop) {
      errors.push(`unknown field: ${key}`);
      continue;
    }
    if (typeof raw !== 'string') {
      errors.push(`${key}: must be a string`);
      continue;
    }
    if (prop.const !== undefined && raw !== prop.const) errors.push(`${key}: must be "${prop.const}"`);
    if (prop.minLength !== undefined && raw.length < prop.minLength)
      errors.push(`${key}: too short (${raw.length} < ${prop.minLength})`);
    if (prop.maxLength !== undefined && raw.length > prop.maxLength)
      errors.push(`${key}: too long (${raw.length} > ${prop.maxLength})`);
    if (prop.pattern !== undefined && !new RegExp(prop.pattern).test(raw))
      errors.push(`${key}: does not match ${prop.pattern}`);
    if (prop.format === 'email' && !EMAIL_RE.test(raw)) errors.push(`${key}: not a valid email`);
  }
  return errors;
}
