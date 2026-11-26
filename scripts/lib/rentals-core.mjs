/**
 * Rentals / Services core — Tier-2 driver for GHL "Calendars → Services / Rentals".
 *
 * Reverse-engineered (read-only recon) endpoints, all on services.leadconnectorhq.com,
 * authed with the live in-session `token-id` (channel:APP, source:WEB_USER, version 2021-07-28):
 *
 *   GET    /calendars/services?locationId=..&industryType=rental|service   list
 *   GET    /calendars/services/{id}                                        get one
 *   POST   /calendars/services                                             create
 *   PUT    /calendars/services/{id}                                        update   (probed)
 *   DELETE /calendars/services/{id}                                        delete   (probed)
 *   GET    /calendars/service-categories?locationId=..&industryType=..     categories
 *   POST   /medias/upload-file  (multipart)                                host an image
 *
 * "Rentals" == services with industryType:"rental". "Services" == industryType:"service".
 * Auth headers are harvested from the user's OWN logged-in browser — nothing hardcoded.
 */
import { chromium } from 'playwright';
import { join } from 'node:path';
import os from 'node:os';
import { existsSync } from 'node:fs';

const SESS = join(os.homedir(), '.rlu-ghl', 'sessions', 'default');
const STATE = join(SESS, 'storageState.json');
const SERVICES = 'https://services.leadconnectorhq.com';

/** Open a logged-in page, harvest the live token-id, hand (page, ctx) to fn, always clean up. */
export async function withSession(loc, fn) {
  if (!existsSync(STATE)) throw new Error(`no storageState at ${STATE} — run auth login first`);
  const b = await chromium.launch({ headless: true }).catch(() => chromium.launch({ headless: true, channel: 'chrome' }));
  const ctx = await b.newContext({ storageState: STATE, viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  let tokenId = null;
  page.on('request', (r) => { const h = r.headers(); if (h['token-id'] && !tokenId) tokenId = h['token-id']; });
  page.setDefaultTimeout(20000);
  await page.goto(`https://app.gohighlevel.com/v2/location/${loc}/settings/calendars`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  for (let i = 0; i < 16 && !tokenId; i++) await page.waitForTimeout(1500);
  if (/\/login|sign-in/i.test(page.url())) { await b.close(); throw new Error('session invalid — login redirect (run auth login)'); }
  if (!tokenId) { await b.close(); throw new Error('no token-id harvested — session likely expired'); }
  try { return await fn({ page, tokenId, loc }); } finally { await b.close(); }
}

/** In-page JSON fetch against the services host, using the harvested token-id. */
export async function api({ page, tokenId }, method, path, body) {
  const res = await page.evaluate(async ({ base, method, path, body, tokenId }) => {
    const headers = { 'token-id': tokenId, channel: 'APP', source: 'WEB_USER', version: '2021-07-28' };
    if (body != null) headers['content-type'] = 'application/json';
    const r = await fetch(base + path, { method, headers, body: body != null ? JSON.stringify(body) : undefined });
    const text = await r.text();
    return { status: r.status, text };
  }, { base: SERVICES, method, path, body, tokenId });
  let json = null; try { json = JSON.parse(res.text); } catch {}
  if (res.status >= 400) throw new Error(`${method} ${path} -> ${res.status}: ${res.text.slice(0, 300)}`);
  return json ?? res.text;
}

/** Download a remote image in-page and POST it to /medias/upload-file; returns the hosted URL. */
export async function uploadImageFromUrl({ page, tokenId, loc }, imageUrl, name) {
  const res = await page.evaluate(async ({ base, imageUrl, name, tokenId, loc }) => {
    const img = await fetch(imageUrl);
    if (!img.ok) return { status: img.status, text: `fetch image failed: ${img.status}` };
    const blob = await img.blob();
    const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    const fd = new FormData();
    fd.append('file', blob, `${name}.${ext}`);
    fd.append('locationId', loc);
    fd.append('altId', loc);
    fd.append('altType', 'location');
    fd.append('name', `${name}.${ext}`);
    const q = `?altId=${loc}&altType=location&locationId=${loc}`;
    const r = await fetch(base + '/medias/upload-file' + q, {
      method: 'POST',
      headers: { 'token-id': tokenId, channel: 'APP', source: 'WEB_USER', version: '2021-07-28' },
      body: fd,
    });
    return { status: r.status, text: await r.text() };
  }, { base: SERVICES, imageUrl, name, tokenId, loc });
  let json = null; try { json = JSON.parse(res.text); } catch {}
  if (res.status >= 400) throw new Error(`upload-file -> ${res.status}: ${res.text.slice(0, 300)}`);
  return json?.url || json?.fileUrl || json?.link || json;
}

const qs = (o) => Object.entries(o).filter(([, v]) => v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

export const listServices = (s, industryType = 'rental') =>
  api(s, 'GET', `/calendars/services?${qs({ locationId: s.loc, industryType })}`).then((r) => r.services || r || []);

export const getService = (s, id) =>
  api(s, 'GET', `/calendars/services/${id}`).then((r) => r.service || r);

export const listCategories = (s, industryType = 'rental') =>
  api(s, 'GET', `/calendars/service-categories?${qs({ locationId: s.loc, industryType })}`).then((r) => r.serviceCategories || r || []);

export const deleteService = (s, id) => api(s, 'DELETE', `/calendars/services/${id}`);

/** Create a service/rental category. Derived from the GET shape; returns the created category. */
export async function createCategory(s, name, industryType = 'rental', description = '') {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const body = { name, slug, description: description || name, locationId: s.loc, industryType, images: [] };
  const r = await api(s, 'POST', '/calendars/service-categories', body);
  return r.serviceCategory || r.category || r;
}

/**
 * Build the exact field set the UI PUTs (captured from a real edit). Echoing back server
 * fields (_id/createdAt/updatedAt) breaks the backend's serializer, so we emit a clean shape.
 * `cur` = current service (from getService), `patch` = fields to change.
 */
export function toUpdateBody(cur, patch, loc) {
  const m = { ...cur, ...patch };
  const unit = m.bookingUnit || m.serviceDurationUnit || 'day';
  return {
    industryType: m.industryType, name: m.name, slug: m.slug,
    description: m.description || '', hideDescription: !!m.hideDescription,
    coverImage: m.coverImage || (m.images?.[0]?.url ?? ''),
    isActive: m.isActive !== false, locationId: loc,
    isVariantsEnabled: !!m.isVariantsEnabled,
    payment: { amount: m.payment?.amount ?? 0, description: m.payment?.description || '' },
    bookingUnit: unit, useCustomForm: !!m.useCustomForm, formId: m.formId || '',
    quantity: m.quantity ?? 1, hasQuantityEnabled: m.hasQuantityEnabled ?? (m.quantity ?? 1) > 1,
    images: (m.images || []).map((im, i) => ({ url: im.url, name: im.name || `Image ${i + 1}`, position: im.position ?? i })),
    preBuffer: m.preBuffer ?? null, preBufferUnit: m.preBufferUnit || 'min',
    postBuffer: m.postBuffer ?? null, postBufferUnit: m.postBufferUnit || 'min',
    minDuration: m.minDuration ?? null, minDurationUnit: m.minDurationUnit || unit,
    maxDuration: m.maxDuration ?? null, maxDurationUnit: m.maxDurationUnit || unit,
    bookingPeriodType: m.bookingPeriodType || 'date-time-selection',
    hasTimeSelection: m.hasTimeSelection !== false,
    bookingStartTime: m.bookingStartTime ?? null, bookingEndTime: m.bookingEndTime ?? null,
    serviceDurations: m.serviceDurations || [],
    allowBookingAfter: m.allowBookingAfter ?? null, allowBookingAfterUnit: m.allowBookingAfterUnit || 'day',
    allowBookingFor: m.allowBookingFor ?? null, allowBookingForUnit: m.allowBookingForUnit || 'day',
    pricingRule: {
      name: `${m.name} Pricing`, locationId: loc, targetId: m._id || cur._id,
      appliesTo: 'service', priority: 1,
      basePrice: { value: m.payment?.amount ?? 0, strategy: `per_${unit}` },
      paymentTerms: { type: 'full' }, rules: [],
    },
    serviceCategoryId: m.serviceCategoryId, serviceDurationUnit: unit, teamMembers: m.teamMembers || [],
  };
}

/** Update: fetch current, merge patch, PUT the UI-shaped body. */
export async function updateService(s, id, patch) {
  const cur = await getService(s, id);
  const body = toUpdateBody(cur, patch, s.loc);
  return api(s, 'PUT', `/calendars/services/${id}`, body).then((r) => r.service || r);
}

/**
 * Create a rental/service listing. `opts`:
 *   name, description, price, unit ('hour'|'day'|..), industryType, categoryId,
 *   images (array of URLs), quantity, status, slug
 */
export async function createService(s, opts) {
  const {
    name, description = '', price = 0, unit = 'day', industryType = 'rental',
    categoryId, images = [], quantity = 1, status = true, slug,
  } = opts;
  const cover = images[0] || '';
  const strategy = `per_${unit}`;
  const body = {
    industryType, name,
    slug: slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40),
    description, coverImage: cover, eventColor: '#66C61C',
    isActive: !!status, isPrivate: false, locationId: s.loc,
    serviceDurationUnit: unit, bookingUnit: unit,
    quantity, maxQuantity: quantity, hasQuantityEnabled: quantity > 1,
    images: images.map((url, i) => ({ url, name: `Image ${i + 1}`, position: i })),
    bookingPeriodType: 'date-time-selection', hasTimeSelection: true,
    bookingStartTime: null, bookingEndTime: null,
    serviceCategoryId: categoryId,
    payment: { amount: price, description: '' },
    pricingRule: {
      name: `${name} Pricing`, locationId: s.loc, targetId: '',
      appliesTo: industryType, priority: 1,
      basePrice: { value: price, strategy },
      paymentTerms: { type: 'full' }, rules: [],
    },
    teamMembers: [],
  };
  return api(s, 'POST', '/calendars/services', body).then((r) => r.service || r);
}
