#!/usr/bin/env node
// Pulls the LIVE HighLevel docs (https://marketplace.gohighlevel.com/docs) and records every endpoint that
// is not yet in the committed GitHub OpenAPI snapshot (docs/ghl-api-coverage.json -> official, non live-docs).
//
// Source: <docs>/llms/v3/llms.txt lists every v3 endpoint with a link to its Markdown page; each page embeds the
// full OpenAPI operation as a ```json block under "## OpenAPI Specification". No auth needed.
//
// Output: docs/live-docs-openapi.json (consumed by scan-ghl-api-coverage.mjs + generate-official-spec-tools.mjs).
// Usage: node scripts/fetch-live-docs-openapi.mjs [--version v3] [--all]   (--all also records endpoints already in GitHub)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const docsBase = 'https://marketplace.gohighlevel.com/docs';
const args = process.argv.slice(2);
const version = args.includes('--version') ? args[args.indexOf('--version') + 1] : 'v3';
const all = args.includes('--all');
const outPath = join(root, 'docs', 'live-docs-openapi.json');
const methods = ['get', 'post', 'put', 'patch', 'delete'];

const norm = (p) => p.replace(/\{[^}]+\}/g, '{}').replace(/\/+$/, '');
const key = (m, p) => `${m.toUpperCase()} ${norm(p)}`;

export function parseIndex(text) {
  const re = /^- \[([^\]]+)\]\((https:\/\/[^)]+\/docs\/ghl\/([^/]+)\/([^)]+)\.md)\): (GET|POST|PUT|PATCH|DELETE) (\S+)/gm;
  const out = [];
  let m;
  while ((m = re.exec(text))) out.push({ title: m[1], url: m[2], service: m[3], slug: m[4], method: m[5], path: m[6] });
  return out;
}

export function extractOpenApi(md) {
  const at = md.indexOf('## OpenAPI Specification');
  if (at < 0) return undefined;
  const start = md.indexOf('```json', at);
  const end = md.indexOf('\n```', start + 7);
  if (start < 0 || end < 0) return undefined;
  return JSON.parse(md.slice(start + 7, end));
}

function resolve(node, components, seen = [], depth = 0) {
  if (Array.isArray(node)) return node.map((n) => resolve(n, components, seen, depth));
  if (!node || typeof node !== 'object') return node;
  if (node.$ref) {
    const name = String(node.$ref).split('/').pop();
    if (seen.includes(name) || depth > 8) return { type: 'object' }; // ponytail: cycles/deep nests flatten to a free-form object
    return resolve(components[name] ?? { type: 'object' }, components, [...seen, name], depth + 1);
  }
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === 'example' || k === 'examples') continue;
    out[k] = k === 'description' && typeof v === 'string' && v.length > 300 ? `${v.slice(0, 297)}...` : resolve(v, components, seen, depth);
  }
  return out;
}

async function get(url, tries = 3) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.text();
      if (res.status === 404) return undefined;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  throw new Error(`fetch failed: ${url}`);
}

function toRecord(entry, spec) {
  const opPath = Object.keys(spec.paths ?? {})[0];
  const pathItem = spec.paths?.[opPath] ?? {};
  const method = methods.find((m) => pathItem[m]);
  const op = pathItem[method];
  if (!op) throw new Error(`no operation in ${entry.url}`);
  const components = spec.components?.schemas ?? {};
  const params = (op.parameters ?? []).map((p) => resolve(p, components));
  const security = [...new Set((op.security ?? []).flatMap((s) => Object.values(s).flat()))].sort();
  const body = op.requestBody?.content?.['application/json']?.schema;
  const schema = (p) => p.schema ? resolve(p.schema, components) : undefined;
  return {
    key: key(entry.method, entry.path),
    method: entry.method,
    path: entry.path,
    app: entry.service,
    operationId: op.operationId || entry.slug,
    summary: op.summary || entry.title,
    deprecated: Boolean(op.deprecated),
    versions: [version],
    scopes: security,
    sourceFile: `live-docs:${version}/${entry.service}/${entry.slug}`,
    pathParams: params.filter((p) => p.in === 'path').map((p) => p.name),
    queryParams: params
      .filter((p) => p.in === 'query')
      .map((p) => ({ name: p.name, required: Boolean(p.required), schema: schema(p), description: p.description })),
    requestBodySchema: body ? resolve(body, components) : undefined,
  };
}

async function main() {
  const index = parseIndex(await get(`${docsBase}/llms/${version}/llms.txt`));
  if (index.length < 100) throw new Error(`index looks wrong (${index.length} endpoints)`);
  const coverage = JSON.parse(readFileSync(join(root, 'docs', 'ghl-api-coverage.json'), 'utf8'));
  // Endpoints we already take from the GitHub snapshot (not from a previous live-docs run).
  const known = new Set(
    coverage.official.endpoints.filter((e) => !String(e.sourceFile).startsWith('live-docs:v')).map((e) => key(e.method, e.path)),
  );
  const todo = index.filter((e) => all || !known.has(key(e.method, e.path)));
  console.log(`${version}: ${index.length} endpoints in live index, ${todo.length} to fetch`);

  const records = [];
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const entry = todo[next++];
      const md = await get(entry.url);
      const spec = md && extractOpenApi(md);
      if (!spec) { console.warn(`skip (no OpenAPI): ${entry.method} ${entry.path}`); continue; }
      records.push(toRecord(entry, spec));
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));

  records.sort((a, b) => a.key.localeCompare(b.key));
  const previous = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : {};
  writeFileSync(outPath, `${JSON.stringify({
    source: `${docsBase}/llms/${version}/llms.txt`,
    version,
    fetchedDate: previous.fetchedDate && JSON.stringify(previous.endpoints) === JSON.stringify(records)
      ? previous.fetchedDate : new Date().toISOString().slice(0, 10),
    liveIndexEndpoints: index.length,
    endpoints: records,
  }, null, 1)}\n`);
  console.log(`Wrote docs/live-docs-openapi.json (${records.length} endpoints)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
