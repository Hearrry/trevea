/**
 * JavaScript-app catalog extractor (React / Vue / Svelte / Angular / Vite SPAs).
 *
 * Client-side rendered storefronts ship an empty `<div id="root">` and build the
 * catalog in the browser, so HTML, JSON-LD and sitemap strategies find nothing.
 * This module recovers the catalog WITHOUT executing any third-party code:
 *
 *   1. Collect the app's JavaScript bundles (entry scripts, modulepreloads and
 *      code-split chunks referenced from them).
 *   2. Parse each bundle into an AST with `acorn` and read only *literal* data:
 *      arrays of product-like objects and `JSON.parse('…')` payloads.
 *   3. Discover product/catalog API endpoints referenced by the bundle and read
 *      their JSON (for apps that fetch products at runtime).
 *   4. Detect the app's product route (e.g. `#product/${handle}`, `/products/${slug}`)
 *      so each product gets a real, deep-linkable URL for the 3D storefront SDK.
 */
import { parse } from 'acorn';

export interface SpaProduct {
  external_id: string;
  external_handle: string | null;
  sku: string | null;
  name: string;
  image_url: string;
  images?: string[];
  product_url: string | null;
  price: string | null;
}

export interface SpaDeps {
  fetchText: (url: string, timeoutMs?: number) => Promise<{ ok: boolean; status: number; text: string; contentType: string }>;
  rankImages: (urls: (string | null | undefined)[], base: URL, preferClean: boolean) => string[];
}

const MAX_SCRIPTS = 24;
const MAX_SCRIPT_BYTES = 6 * 1024 * 1024;
const MAX_TOTAL_BYTES = 18 * 1024 * 1024;
const MAX_ENDPOINTS = 6;

/** Heuristic: the landing page is an empty client-rendered shell. */
export function looksLikeJsApp(html: string): boolean {
  if (!html) return false;
  const mountPoint =
    /<div[^>]+id=["'](?:root|app|__nuxt|svelte|main|application)["'][^>]*>\s*<\/div>/i.test(html) ||
    /<(?:app-root|my-app)[^>]*>\s*<\/(?:app-root|my-app)>/i.test(html);
  const hasBundle = /<script[^>]+(?:type=["']module["']|src=["'][^"']+\.js)/i.test(html);
  const bodyText = (html.split(/<body[^>]*>/i)[1] || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return hasBundle && (mountPoint || bodyText.length < 400);
}

/* --------------------------- Bundle discovery --------------------------- */

export function collectEntryScripts(html: string, base: URL): string[] {
  const out: string[] = [];
  const add = (raw?: string | null) => {
    if (!raw) return;
    try {
      const u = new URL(raw.trim(), base);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      if (!/\.m?js(?:$|\?)/i.test(u.pathname + u.search) && u.origin !== base.origin) return;
      if (/(googletagmanager|google-analytics|gtag|facebook|hotjar|clarity|segment|intercom|stripe|recaptcha|cloudflareinsights|vercel-insights|_vercel\/insights)/i.test(u.href)) return;
      if (!out.includes(u.href)) out.push(u.href);
    } catch {
      /* ignore */
    }
  };
  const scriptRe = /<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = scriptRe.exec(html))) add(m[1]);
  const preloadRe = /<link\b[^>]*rel=["'](?:modulepreload|preload)["'][^>]*>/gi;
  while ((m = preloadRe.exec(html))) {
    const tag = m[0];
    if (/as=["'](?:style|font|image)["']/i.test(tag)) continue;
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    if (href && /\.m?js(?:$|\?)/i.test(href)) add(href);
  }
  return out;
}

function discoverChunkRefs(code: string, scriptUrl: string, origin: string): string[] {
  const refs = new Set<string>();
  const re = /["'`]((?:\.{1,2}\/|\/)?(?:assets|static\/js|_next\/static\/chunks|js|chunks|build|dist)\/[\w./-]+?\.m?js)["'`]|["'`](\.\/[\w.-]+\.m?js)["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    const raw = m[1] || m[2];
    try {
      const resolved = raw.startsWith('.') ? new URL(raw, scriptUrl) : new URL(raw.replace(/^\/?/, '/'), origin);
      if (resolved.origin === origin) refs.add(resolved.href);
    } catch {
      /* ignore */
    }
  }
  return Array.from(refs);
}

/* ------------------------- Literal AST evaluation ------------------------ */

const UNKNOWN = Symbol('unknown');

function literalValue(node: any, depth = 0): any {
  if (!node || depth > 14) return UNKNOWN;
  switch (node.type) {
    case 'Literal':
      return node.regex ? UNKNOWN : node.value;
    case 'TemplateLiteral':
      return node.expressions.length === 0 ? node.quasis.map((q: any) => q.value.cooked ?? '').join('') : UNKNOWN;
    case 'UnaryExpression': {
      const v = literalValue(node.argument, depth + 1);
      if (v === UNKNOWN) return UNKNOWN;
      if (node.operator === '!') return !v; // minified booleans: !0 / !1
      if (node.operator === '-' && typeof v === 'number') return -v;
      if (node.operator === '+' && typeof v === 'number') return v;
      if (node.operator === 'void') return undefined;
      return UNKNOWN;
    }
    case 'ArrayExpression': {
      const arr: any[] = [];
      for (const el of node.elements) {
        if (!el || el.type === 'SpreadElement') continue;
        const v = literalValue(el, depth + 1);
        if (v !== UNKNOWN) arr.push(v);
      }
      return arr;
    }
    case 'ObjectExpression': {
      const obj: Record<string, any> = {};
      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed || prop.kind !== 'init') continue;
        const key = prop.key.type === 'Identifier' ? prop.key.name : prop.key.type === 'Literal' ? String(prop.key.value) : null;
        if (!key) continue;
        const v = literalValue(prop.value, depth + 1);
        if (v !== UNKNOWN) obj[key] = v;
      }
      return obj;
    }
    default:
      return UNKNOWN;
  }
}

function parseProgram(code: string): any | null {
  for (const sourceType of ['module', 'script'] as const) {
    try {
      return parse(code, {
        ecmaVersion: 'latest',
        sourceType,
        allowHashBang: true,
        allowReturnOutsideFunction: true,
        allowAwaitOutsideFunction: true,
        allowImportExportEverywhere: true,
      });
    } catch {
      /* try next */
    }
  }
  return null;
}

/** Iteratively walk the AST and collect literal arrays of objects. */
function collectLiteralObjectArrays(ast: any, sink: (arr: any[]) => void) {
  const stack: any[] = [ast];
  let visited = 0;
  while (stack.length && visited < 3_000_000) {
    const node = stack.pop();
    visited++;
    if (!node || typeof node.type !== 'string') continue;

    if (node.type === 'ArrayExpression' && node.elements.length >= 1) {
      const objs = node.elements.filter((e: any) => e && e.type === 'ObjectExpression').length;
      if (objs >= 1 && objs >= node.elements.length * 0.6) {
        const v = literalValue(node);
        if (Array.isArray(v)) sink(v);
      }
    }
    // JSON.parse('[{…}]') payloads emitted by bundlers for large data
    if (
      node.type === 'CallExpression' &&
      node.callee?.type === 'MemberExpression' &&
      node.callee.object?.name === 'JSON' &&
      node.callee.property?.name === 'parse' &&
      node.arguments?.[0]?.type === 'Literal' &&
      typeof node.arguments[0].value === 'string' &&
      node.arguments[0].value.length > 20
    ) {
      try {
        collectJsonObjectArrays(JSON.parse(node.arguments[0].value), sink);
      } catch {
        /* ignore */
      }
    }

    for (const key in node) {
      if (key === 'type' || key === 'start' || key === 'end' || key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        for (let i = child.length - 1; i >= 0; i--) if (child[i] && typeof child[i].type === 'string') stack.push(child[i]);
      } else if (child && typeof child.type === 'string') {
        stack.push(child);
      }
    }
  }
}

function collectJsonObjectArrays(value: any, sink: (arr: any[]) => void, depth = 0) {
  if (depth > 8 || value == null) return;
  if (Array.isArray(value)) {
    if (value.some((v) => v && typeof v === 'object' && !Array.isArray(v))) sink(value);
    for (const v of value) if (v && typeof v === 'object') collectJsonObjectArrays(v, sink, depth + 1);
  } else if (typeof value === 'object') {
    // GraphQL style edges: [{ node: {…} }]
    for (const k of Object.keys(value)) collectJsonObjectArrays(value[k], sink, depth + 1);
  }
}

/* ---------------------------- Product mapping ---------------------------- */

const IMAGE_RE = /\.(?:jpe?g|png|webp|avif|gif)(?:$|[?#])|\/(?:images?|img|media|uploads|products?|cdn|photos?)\/|cloudinary|imgix|cdn\.shopify|unsplash|images\.(?:ctfassets|prismic)/i;

function str(v: any): string | null {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return null;
}

function imageFrom(v: any): string | null {
  if (!v) return null;
  if (typeof v === 'string') return IMAGE_RE.test(v) || v.startsWith('/') ? v : null;
  if (typeof v === 'object') {
    return imageFrom(v.src) || imageFrom(v.url) || imageFrom(v.originalSrc) || imageFrom(v.transformedSrc) || imageFrom(v.href) || imageFrom(v.large) || imageFrom(v.full) || imageFrom(v.image) || imageFrom(v.node);
  }
  return null;
}

function imagesFrom(obj: any): string[] {
  const out: string[] = [];
  const push = (v: any) => {
    const s = imageFrom(v);
    if (s && IMAGE_RE.test(s) && !out.includes(s)) out.push(s);
  };
  for (const k of ['featuredImage', 'featured_image', 'image', 'imageUrl', 'image_url', 'img', 'mainImage', 'main_image', 'thumbnail', 'thumb', 'coverImage', 'cover', 'picture', 'photo', 'primaryImage']) push(obj[k]);
  for (const k of ['images', 'gallery', 'media', 'photos', 'pictures', 'imageUrls', 'image_urls', 'assets']) {
    const v = obj[k];
    const list = Array.isArray(v) ? v : Array.isArray(v?.edges) ? v.edges : Array.isArray(v?.nodes) ? v.nodes : null;
    if (list) for (const it of list.slice(0, 12)) push(it);
  }
  if (Array.isArray(obj.variants)) for (const vr of obj.variants.slice(0, 6)) push(vr?.image || vr?.featured_image);
  return out;
}

function priceFrom(obj: any): string | null {
  const cand = [
    obj.price, obj.salePrice, obj.sale_price, obj.currentPrice, obj.amount, obj.regularPrice, obj.regular_price,
    obj.price?.amount, obj.price?.value, obj.priceRange?.minVariantPrice?.amount, obj.prices?.price,
    Array.isArray(obj.variants) ? obj.variants[0]?.price : undefined,
    Array.isArray(obj.variants) ? obj.variants[0]?.price?.amount : undefined,
  ];
  for (const c of cand) {
    const s = typeof c === 'object' ? null : str(c);
    if (s && /\d/.test(s)) {
      const currency = str(obj.currency) || str(obj.currencyCode) || str(obj.price?.currencyCode) || str(obj.priceRange?.minVariantPrice?.currencyCode);
      return currency && !/[^\d.,\s]/.test(s) ? `${s} ${currency}` : s;
    }
  }
  return null;
}

function slugify(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
}

interface RouteTemplate {
  prefix: string; // e.g. "#product/" or "/products/"
  key: 'handle' | 'slug' | 'id';
}

function detectRouteTemplate(code: string): RouteTemplate | null {
  const re = /[`'"]((?:\/?#\/?|\/)(?:shop\/)?(?:products?|items?|p|shop)\/)\$\{[\w$.]*?\.?(handle|slug|id)\}/g;
  const m = re.exec(code);
  if (!m) return null;
  return { prefix: m[1], key: m[2] as RouteTemplate['key'] };
}

function buildProductUrl(origin: string, tpl: RouteTemplate | null, obj: any, handle: string | null, id: string): string | null {
  const direct = str(obj.url) || str(obj.link) || str(obj.permalink) || str(obj.productUrl) || str(obj.product_url) || str(obj.onlineStoreUrl);
  if (direct && !IMAGE_RE.test(direct)) {
    try {
      return new URL(direct, origin + '/').toString();
    } catch {
      /* ignore */
    }
  }
  if (!tpl) return null;
  const value = tpl.key === 'id' ? id : handle || id;
  if (!value) return null;
  const prefix = tpl.prefix.startsWith('#') ? `/${tpl.prefix}` : tpl.prefix.startsWith('/') ? tpl.prefix : `/${tpl.prefix}`;
  return `${origin}${prefix}${encodeURIComponent(value)}`;
}

function mapProduct(obj: any, base: URL, tpl: RouteTemplate | null, preferClean: boolean, deps: SpaDeps): SpaProduct | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const name = str(obj.title) || str(obj.name) || str(obj.productName) || str(obj.product_name) || str(obj.label);
  if (!name || name.length < 2 || name.length > 200) return null;

  const hasCommerceSignal =
    obj.price !== undefined || obj.salePrice !== undefined || obj.priceRange !== undefined || obj.prices !== undefined ||
    obj.sku !== undefined || Array.isArray(obj.variants) || obj.compareAtPrice !== undefined || obj.inStock !== undefined ||
    obj.availableForSale !== undefined || obj.regular_price !== undefined;
  if (!hasCommerceSignal) return null;

  const rawImages = imagesFrom(obj);
  if (rawImages.length === 0) return null;
  const images = deps.rankImages(rawImages, base, preferClean);
  if (images.length === 0) return null;

  const handle = str(obj.handle) || str(obj.slug) || str(obj.permalink_slug) || slugify(name) || null;
  const sku = str(obj.sku) || (Array.isArray(obj.variants) ? str(obj.variants[0]?.sku) : null);
  const id = str(obj.id) || str(obj.productId) || str(obj.product_id) || str(obj._id) || str(obj.uuid) || sku || handle || slugify(name);

  return {
    external_id: id,
    external_handle: handle,
    sku,
    name,
    image_url: images[0],
    images,
    product_url: buildProductUrl(base.origin, tpl, obj, handle, id),
    price: priceFrom(obj),
  };
}

/* ---------------------------- API endpoints ----------------------------- */

function discoverEndpoints(code: string, origin: string): string[] {
  const out = new Set<string>();
  const re = /["'`]((?:https?:\/\/[^"'`\s]+)?\/[^"'`\s${}]*(?:products?|catalog|items|inventory|collections?)[^"'`\s${}]*)["'`]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) && out.size < 40) {
    const raw = m[1];
    if (/\.(?:js|css|png|jpe?g|webp|svg|gif|avif|woff2?)(?:$|\?)/i.test(raw)) continue;
    if (!/(?:^\/api\/|\/api\/|\.json(?:$|\?)|\/v\d\/|graphql|\/wp-json\/)/i.test(raw)) continue;
    try {
      const u = new URL(raw, origin + '/');
      if (u.protocol === 'https:' || u.origin === origin) out.add(u.href);
    } catch {
      /* ignore */
    }
  }
  return Array.from(out).slice(0, MAX_ENDPOINTS);
}

/* --------------------------------- Main --------------------------------- */

export interface SpaExtractionResult {
  products: SpaProduct[];
  scriptsScanned: number;
  endpointsTried: number;
  routeTemplate: string | null;
}

export async function extractSpaCatalog(
  targetUrl: URL,
  landingHtml: string,
  maxItems: number,
  preferClean: boolean,
  deps: SpaDeps
): Promise<SpaExtractionResult> {
  const origin = targetUrl.origin;
  const queue = collectEntryScripts(landingHtml, targetUrl);
  const seen = new Set<string>();
  const codes: string[] = [];
  let totalBytes = 0;

  while (queue.length && seen.size < MAX_SCRIPTS && totalBytes < MAX_TOTAL_BYTES) {
    const batch = queue.splice(0, 6).filter((u) => !seen.has(u));
    batch.forEach((u) => seen.add(u));
    const results = await Promise.allSettled(batch.map((u) => deps.fetchText(u, 12000)));
    results.forEach((r, i) => {
      if (r.status !== 'fulfilled' || !r.value.ok) return;
      const code = r.value.text;
      if (!code || code.length > MAX_SCRIPT_BYTES || /^\s*</.test(code)) return; // skip HTML fallbacks
      totalBytes += code.length;
      codes.push(code);
      for (const ref of discoverChunkRefs(code, batch[i], origin)) {
        if (!seen.has(ref) && !queue.includes(ref)) queue.push(ref);
      }
    });
  }

  let tpl: RouteTemplate | null = null;
  for (const code of codes) {
    tpl = detectRouteTemplate(code);
    if (tpl) break;
  }

  const byKey = new Map<string, SpaProduct>();
  const sink = (arr: any[]) => {
    if (byKey.size >= maxItems) return;
    const mapped = arr.map((o) => mapProduct(o, targetUrl, tpl, preferClean, deps)).filter(Boolean) as SpaProduct[];
    // Ignore arrays that are mostly non-products (navigation, reviews, collections…)
    const objectCount = arr.filter((o) => o && typeof o === 'object' && !Array.isArray(o)).length;
    if (mapped.length === 0 || mapped.length < objectCount * 0.5) return;
    for (const p of mapped) {
      const key = (p.external_handle || p.external_id).toLowerCase();
      if (!byKey.has(key) && byKey.size < maxItems) byKey.set(key, p);
    }
  };

  for (const code of codes) {
    if (byKey.size >= maxItems) break;
    const ast = parseProgram(code);
    if (ast) collectLiteralObjectArrays(ast, sink);
  }

  // Apps that load their catalog at runtime: read referenced JSON endpoints
  let endpointsTried = 0;
  if (byKey.size === 0) {
    const endpoints = Array.from(new Set(codes.flatMap((c) => discoverEndpoints(c, origin)))).slice(0, MAX_ENDPOINTS);
    for (const ep of endpoints) {
      if (byKey.size >= maxItems) break;
      endpointsTried++;
      try {
        const r = await deps.fetchText(ep, 8000);
        if (!r.ok || !/json/i.test(r.contentType) && !/^\s*[[{]/.test(r.text)) continue;
        collectJsonObjectArrays(JSON.parse(r.text), sink);
      } catch {
        /* ignore */
      }
    }
  }

  return {
    products: Array.from(byKey.values()),
    scriptsScanned: codes.length,
    endpointsTried,
    routeTemplate: tpl ? tpl.prefix + '${' + tpl.key + '}' : null,
  };
}
