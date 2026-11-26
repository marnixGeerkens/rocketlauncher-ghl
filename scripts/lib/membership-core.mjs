/**
 * Memberships / Courses core — Tier-2 driver for GHL "Memberships → Courses".
 *
 * Reverse-engineered (recon + live-verified) endpoints, base
 *   https://services.leadconnectorhq.com/membership/locations/{locationId}
 * authed with the live admin JWT (harvested by rentals-core withSession) sent as
 *   Authorization: Bearer <jwt>   (headers channel:APP, source:WEB_USER, version 2021-07-28)
 *
 *   GET    /products                          list courses
 *   GET    /products/{id}[?includeCategories] one course (tree)
 *   POST   /products  {title,description}      create course
 *   PUT    /products/{id}                       update
 *   DELETE /products/{id}
 *   GET    /categories                          all modules (filter by productId)
 *   POST   /categories {title,productId,visibility}   create module
 *   DELETE /categories/{id}
 *   GET    /posts?category_id={id}              list lessons
 *   POST   /posts {title,categoryId,productId,visibility,description}   create lesson
 *   PUT/DELETE /posts/{id}
 *
 * A "course" is a product; "modules" are categories; "lessons" are posts. Nothing hardcoded —
 * the token is harvested from the user's own logged-in browser session.
 */
import { withSession } from './rentals-core.mjs';

const HOST = 'https://services.leadconnectorhq.com';

export { withSession };

/** In-page JSON fetch against /membership/locations/{loc}, using the harvested JWT as Bearer. */
export async function mApi({ page, tokenId, loc }, method, path, body) {
  const base = `${HOST}/membership/locations/${loc}`;
  const res = await page.evaluate(async ({ url, method, body, tokenId }) => {
    const headers = { authorization: 'Bearer ' + tokenId, channel: 'APP', source: 'WEB_USER', version: '2021-07-28' };
    if (body != null) headers['content-type'] = 'application/json';
    const r = await fetch(url, { method, headers, body: body != null ? JSON.stringify(body) : undefined });
    const text = await r.text();
    return { status: r.status, text };
  }, { url: base + path, method, body, tokenId });
  let json = null; try { json = JSON.parse(res.text); } catch {}
  if (res.status >= 400) throw new Error(`${method} ${path} -> ${res.status}: ${res.text.slice(0, 300)}`);
  return json ?? res.text;
}

// ---- Courses (products) ----
export const listProducts = (s) => mApi(s, 'GET', '/products').then((r) => (Array.isArray(r) ? r : r.products || []));
export const getProduct = (s, id, tree = false) => mApi(s, 'GET', `/products/${id}${tree ? '?includeCategories=true' : ''}`);
export const createProduct = (s, { title, description = '' }) => mApi(s, 'POST', '/products', { title, description });
export const updateProduct = (s, id, patch) => mApi(s, 'PUT', `/products/${id}`, patch);
export const deleteProduct = (s, id) => mApi(s, 'DELETE', `/products/${id}`);

// ---- Modules (categories) ----
export const listCategories = (s, productId) =>
  mApi(s, 'GET', '/categories').then((r) => {
    const all = Array.isArray(r) ? r : r.categories || [];
    return productId ? all.filter((c) => c.productId === productId) : all;
  });
export const createCategory = (s, { title, productId, visibility = 'published', parentCategory = null, sequenceNo, dripDays = 0, description = '' }) =>
  mApi(s, 'POST', '/categories', { title, productId, visibility, parentCategory, sequenceNo, dripDays, description });
export const updateCategory = (s, id, patch) => mApi(s, 'PUT', `/categories/${id}`, patch);
export const deleteCategory = (s, id) => mApi(s, 'DELETE', `/categories/${id}`);

// ---- Lessons (posts) ----
export const listPosts = (s, categoryId) =>
  mApi(s, 'GET', `/posts?category_id=${categoryId}`).then((r) => (Array.isArray(r) ? r : r.posts || []));
export const createPost = (s, { title, categoryId, productId, visibility = 'published', description = '', contentType, sequenceNo }) =>
  mApi(s, 'POST', '/posts', { title, categoryId, productId, visibility, description, contentType, sequenceNo });
export const updatePost = (s, id, patch) => mApi(s, 'PUT', `/posts/${id}`, patch);
export const deletePost = (s, id) => mApi(s, 'DELETE', `/posts/${id}`);

/**
 * Build a whole course in one call from a spec:
 *   { title, description, modules: [ { title, lessons: [ { title, description(HTML), contentType? } ] } ] }
 * Returns { productId, modules:[{id,title,lessons:[{id,title}]}] }. Sequence preserved.
 */
export async function buildCourse(s, spec) {
  const product = await createProduct(s, { title: spec.title, description: spec.description || '' });
  const productId = product.id;
  const modules = [];
  let mSeq = 0;
  for (const mod of spec.modules || []) {
    const cat = await createCategory(s, { title: mod.title, productId, sequenceNo: mSeq++, description: mod.description || '' });
    const lessons = [];
    let lSeq = 0;
    for (const les of mod.lessons || []) {
      const post = await createPost(s, {
        title: les.title, categoryId: cat.id, productId,
        description: les.description || '', contentType: les.contentType, sequenceNo: lSeq++,
      });
      lessons.push({ id: post.id, title: les.title });
    }
    modules.push({ id: cat.id, title: mod.title, lessons });
  }
  return { productId, title: spec.title, modules };
}
