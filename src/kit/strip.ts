/**
 * Kit export sanitiser: strips secrets and personal data from asset JSON before it is written.
 *
 * Rules (config only, never CRM data):
 *  - keys that name a credential (token, secret, apiKey, password, authorization, …) -> "<REDACTED>"
 *  - strings that look like a credential (pit-…, JWT, sk-…, Bearer …, cloud/API key shapes) -> placeholder
 *  - e-mail addresses and phone numbers anywhere in a string -> neutral example values
 *  - user ids / authorship keys are dropped (the importer acts as the importing user)
 *  - the source location/company ids are swapped for @@LOCATION_ID@@ / @@COMPANY_ID@@ so the
 *    bundle is portable and import substitutes the target ids
 *
 * Nothing here ever returns or logs a removed value; the report carries counts only.
 */

export const REDACTED = '<REDACTED>';
export const LOCATION_TOKEN = '@@LOCATION_ID@@';
export const COMPANY_TOKEN = '@@COMPANY_ID@@';
export const EXAMPLE_EMAIL = 'you@example.com';
export const EXAMPLE_PHONE = '+15550100100';

export interface StripReport {
  secretKeys: number;
  secretStrings: number;
  emails: number;
  phones: number;
  droppedKeys: number;
}

export const emptyReport = (): StripReport => ({ secretKeys: 0, secretStrings: 0, emails: 0, phones: 0, droppedKeys: 0 });

/** Normalised key names (lowercase, alnum only) that always hold a credential. */
const SECRET_KEY_PARTS = [
  'apikey', 'secret', 'password', 'passwd', 'authorization', 'accesstoken', 'refreshtoken', 'privatekey',
  'bearer', 'signingkey', 'webhooksecret', 'clientsecret', 'idtoken', 'sessiontoken', 'authtoken', 'pitkey',
];
const SECRET_KEY_EXACT = new Set(['token', 'tokens', 'jwt', 'cookie', 'cookies', 'tokenid', 'secretkey']);

/** Authorship / ownership keys: personal identifiers of the source account's users. */
const DROP_KEYS = new Set([
  'createdby', 'updatedby', 'lastupdatedby', 'deletedby', 'userid', 'ownerid', 'authclassid', 'assignedto', 'assigneduserid',
  'modifiedby', 'lastmodifiedby',
  // connected third-party accounts (marketplace/MCP plugins): account-bound, never portable
  'accountid', 'accountdisplayname', 'connectionid',
]);

export function isSecretKey(key: string): boolean {
  const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (SECRET_KEY_EXACT.has(k)) return true;
  return SECRET_KEY_PARTS.some((p) => k.includes(p));
}

const SECRET_STRING_RES: RegExp[] = [
  /pit-[A-Za-z0-9-]{12,}/g,
  /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?/g,
  /\b(?:sk|rk|pk)[-_](?:live|test|proj|ant|or)?[-_]?[A-Za-z0-9_-]{16,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /AIza[0-9A-Za-z_-]{30,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bapify_api_[A-Za-z0-9]{10,}/g,
  /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+/g,
  /\bwhsec_[A-Za-z0-9]{16,}/g,
  // private deployments carry the owner's account slug (xyz.<owner>.chatgpt.site)
  /https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.chatgpt\.site/gi,
];

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const PHONE_RES: RegExp[] = [
  // separators are space/dash only: dots are decimals in code (shaders, coordinates)
  /(?<![\w.])\+\d{1,3}[\s-]?\(?\d{1,4}\)?(?:[\s-]?\d{2,4}){2,4}(?![\d.])/g,
  /\(\d{3}\)\s?\d{3}[-\s]\d{4}/g,
  /\b\d{3}-\d{3}-\d{4}\b/g,
];
const SAFE_EMAIL_DOMAIN = /@(?:example\.(?:com|org|net)|localhost)$/i;

/** True when a value looks like a credential regardless of its name. */
export function looksLikeSecret(value: string): boolean {
  SECRET_STRING_RES.forEach((r) => (r.lastIndex = 0));
  if (SECRET_STRING_RES.some((r) => { r.lastIndex = 0; return r.test(value); })) return true;
  // long opaque token: >=32 chars, no spaces, mixed letters+digits
  return /^[A-Za-z0-9_\-=+/]{32,}$/.test(value) && /[A-Za-z]/.test(value) && /\d/.test(value) && !/^[0-9a-f]{24}$/i.test(value) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Scrub secrets, e-mails and phones inside one free-text string. */
export function scrubString(input: string, report: StripReport = emptyReport()): string {
  let s = input;
  for (const re of SECRET_STRING_RES) {
    s = s.replace(re, () => { report.secretStrings++; return REDACTED; });
  }
  s = s.replace(EMAIL_RE, (m) => {
    if (SAFE_EMAIL_DOMAIN.test(m)) return m;
    report.emails++;
    return EXAMPLE_EMAIL;
  });
  for (const re of PHONE_RES) {
    s = s.replace(re, (m) => {
      const digits = m.replace(/\D/g, '');
      if (digits.length < 9 || digits.length > 15 || m === EXAMPLE_PHONE) return m;
      report.phones++;
      return EXAMPLE_PHONE;
    });
  }
  return s;
}

/** Deep-sanitise any JSON value. Pure: returns a new value, never mutates the input. */
export function sanitize<T>(value: T, report: StripReport = emptyReport()): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return scrubString(v, report);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (DROP_KEYS.has(nk)) { report.droppedKeys++; continue; }
        if (isSecretKey(k) && val !== null && val !== '' && typeof val !== 'boolean' && typeof val !== 'number') {
          report.secretKeys++;
          out[k] = REDACTED;
          continue;
        }
        out[k] = walk(val);
      }
      return out;
    }
    return v;
  };
  return walk(value) as T;
}

/** Swap the source location/company ids for portable tokens (deep, also inside strings and keys). */
export function tokenizeIds<T>(value: T, ids: { locationId?: string; companyId?: string }): T {
  const pairs: Array<[string, string]> = [];
  if (ids.locationId) pairs.push([ids.locationId, LOCATION_TOKEN]);
  if (ids.companyId) pairs.push([ids.companyId, COMPANY_TOKEN]);
  if (!pairs.length) return value;
  const sub = (s: string): string => pairs.reduce((acc, [from, to]) => acc.split(from).join(to), s);
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return sub(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, val]) => [sub(k), walk(val)]));
    }
    return v;
  };
  return walk(value) as T;
}

export interface CustomValueIn { id?: string; name?: string; fieldKey?: string; value?: unknown; [k: string]: unknown }
export interface SecretPlaceholder { name: string; fieldKey?: string; reason: 'secret-name' | 'secret-value' }

export const secretPlaceholder = (name: string): string => `<SET_ME:${name}>`;

/**
 * Custom values are account config but frequently hold keys/webhooks. Any value whose name or
 * content looks like a credential is replaced by `<SET_ME:name>` and listed for the manifest.
 */
export function stripCustomValues(values: CustomValueIn[], report: StripReport = emptyReport()): { values: CustomValueIn[]; placeholders: SecretPlaceholder[] } {
  const placeholders: SecretPlaceholder[] = [];
  const out = values.map((cv) => {
    const name = String(cv.name ?? cv.fieldKey ?? '');
    const raw = cv.value;
    const str = typeof raw === 'string' ? raw : raw == null ? '' : JSON.stringify(raw);
    const byName = isSecretKey(name) || /webhook|secret|api[_ -]?key|token|password/i.test(name);
    const byValue = str !== '' && looksLikeSecret(str);
    if ((byName && str !== '') || byValue) {
      placeholders.push({ name, fieldKey: cv.fieldKey, reason: byName ? 'secret-name' : 'secret-value' });
      report.secretKeys++;
      return { ...cv, value: secretPlaceholder(name) };
    }
    return { ...cv, value: typeof raw === 'string' ? scrubString(raw, report) : raw };
  });
  return { values: out, placeholders };
}
