import dns from 'node:dns/promises';
import net from 'node:net';
import type { StoreCredentials, StorePlatform } from '../types';
import { http1Fetch } from '../supabase/http1-fetch';
import { extractSpaCatalog, looksLikeJsApp, type SpaDeps } from './spa';

export interface ExtractedProduct {
  external_id: string;
  external_handle: string | null;
  sku: string | null;
  name: string;
  image_url: string;
  images?: string[];
  product_url: string | null;
  price: string | null;
}

export interface StoreProbeResult {
  normalizedUrl: string;
  suggestedName: string;
  detectedPlatform: StorePlatform;
  strategyLabel: string;
  hasExistingTreveaScript: boolean;
  sampleProducts: ExtractedProduct[];
}

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 (TreveaCatalogSync/2.0)';

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateIp(lower.slice(7));
    }
  }
  return false;
}

/**
 * Normalizes a store URL and blocks SSRF attempts against private/loopback IPs.
 */
export async function normalizeAndValidatePublicUrl(raw: string): Promise<URL> {
  let trimmed = raw.trim();
  if (!trimmed) throw new Error('Store URL is required.');
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Local/internal addresses cannot be synced.');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Private IP addresses cannot be synced.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length) {
      throw new Error(`Could not resolve domain "${host}".`);
    }
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        throw new Error('Domain resolves to a private network address.');
      }
    }
  } catch (err: any) {
    if (err?.message?.includes('private') || err?.message?.includes('resolve')) {
      throw err;
    }
    throw new Error(`Could not reach domain "${host}".`);
  }

  return parsed;
}

export async function safeFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12000
): Promise<Response> {
  await normalizeAndValidatePublicUrl(url);
  return await Promise.race([
    http1Fetch(url, {
      ...init,
      headers: {
        'User-Agent': USER_AGENT,
        Accept:
          'application/json, text/html, application/xml, text/xml;q=0.9, */*;q=0.8',
        ...(init.headers || {}),
      },
    }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Timeout fetching ${url}`)), timeoutMs)
    ),
  ]);
}

// ============================================================================
// Smart Asset Normalization, High-Res Upscaling & Clean Studio Photo Ranking
// ============================================================================
const JUNK_IMAGE_PATTERNS =
  /(?:logo|icon|favicon|sprite|avatar|badge|payment|klarna|afterpay|paypal|visa|mastercard|amex|placeholder|blank|pixel|1x1|spinner|loader|\.svg(?:\?|$))/i;

function upscaleEcommerceImageUrl(url: string): string {
  let out = url;
  // Shopify CDN size tokens: product_300x300.jpg or product_compact.jpg -> product.jpg
  if (/cdn\.shopify\.com|\/cdn\/shop\//i.test(out)) {
    out = out.replace(
      /_(?:pico|icon|thumb|small|compact|medium|large|grande|\d+x\d*|\d*x\d+)(?:_crop_[a-z]+)?(?=\.(?:jpg|jpeg|png|webp))/i,
      ''
    );
    try {
      const u = new URL(out);
      if (u.searchParams.has('width')) {
        const w = Number(u.searchParams.get('width'));
        if (w > 0 && w < 1200) u.searchParams.set('width', '1600');
        out = u.toString();
      }
    } catch {
      /* ignore */
    }
  }
  // WordPress / WooCommerce resized suffixes: shoe-300x300.jpg -> shoe.jpg
  if (/\/wp-content\/uploads\//i.test(out)) {
    out = out.replace(/-\d{2,4}x\d{2,4}(?=\.(?:jpg|jpeg|png|webp))/i, '');
  }
  return out;
}

function normalizeAssetUrl(
  rawUrl: string | undefined | null,
  base: URL
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const s = rawUrl.trim();
  if (!s || s.startsWith('data:')) return null;
  try {
    const resolved = s.startsWith('//')
      ? `https:${s}`
      : new URL(s, base.origin).toString();
    if (JUNK_IMAGE_PATTERNS.test(resolved)) return null;
    return upscaleEcommerceImageUrl(resolved);
  } catch {
    return null;
  }
}

function studioPhotoScore(url: string, idx: number): number {
  let score = idx === 0 ? 15 : Math.max(0, 10 - idx);
  const lower = url.toLowerCase();
  if (/(?:packshot|studio|isolated|cutout|white|front|main|primary|hero|_01\b|-1\.)/.test(lower)) {
    score += 20;
  }
  if (/(?:lifestyle|model|worn|on-body|lookbook|editorial|size-?chart|dimension|diagram|packaging|box|swatch)/.test(lower)) {
    score -= 25;
  }
  return score;
}

export function cleanAndRankProductImages(
  rawUrls: (string | null | undefined)[],
  base: URL,
  preferCleanStudio = true
): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawUrls) {
    const norm = normalizeAssetUrl(raw, base);
    if (!norm) continue;
    const key = norm.split('?')[0].toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(norm);
    if (unique.length >= 10) break;
  }
  if (!preferCleanStudio || unique.length <= 1) return unique;

  return [...unique].sort(
    (a, b) =>
      studioPhotoScore(b, unique.indexOf(b)) -
      studioPhotoScore(a, unique.indexOf(a))
  );
}

function slugFromUrl(u: string): string | null {
  try {
    const pathname = new URL(u).pathname.replace(/\/+$/, '');
    const seg = pathname.split('/').filter(Boolean).pop();
    return seg ? decodeURIComponent(seg) : null;
  } catch {
    return null;
  }
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function stripHtmlTags(str: string): string {
  return decodeHtmlEntities(str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

// ============================================================================
// 1. Shopify All-Scenario Extractor
//    (Admin API w/ Cursor Pagination | Storefront GraphQL | Public JSON | Sitemap+.js)
// ============================================================================
export async function extractShopifyProducts(
  targetUrl: URL,
  credentials?: StoreCredentials,
  maxItems = 250,
  preferCleanStudio = true
): Promise<ExtractedProduct[]> {
  const origin = targetUrl.origin;
  const results: ExtractedProduct[] = [];
  const seen = new Set<string>();

  // Mode A: Shopify Admin REST API (shpat_...) with Link rel="next" cursor pagination
  if (credentials?.shopifyAccessToken?.trim()) {
    const token = credentials.shopifyAccessToken.trim();
    let nextUrl: string | null =
      `${origin}/admin/api/2024-10/products.json?limit=${Math.min(maxItems, 250)}`;

    while (nextUrl && results.length < maxItems) {
      const res = await safeFetch(nextUrl, {
        headers: { 'X-Shopify-Access-Token': token },
      });
      if (!res.ok) {
        throw new Error(
          `Shopify Admin API returned ${res.status}. Verify your myshopify.com / custom domain and shpat_ Admin API token.`
        );
      }
      const json = await res.json();
      for (const p of json.products ?? []) {
        const imgs = cleanAndRankProductImages(
          [
            ...(p.images ?? []).map((im: any) => im?.src),
            p.image?.src,
          ],
          targetUrl,
          preferCleanStudio
        );
        if (!imgs.length) continue;
        const extId = String(p.id);
        if (seen.has(extId)) continue;
        seen.add(extId);
        const firstVariant = p.variants?.[0];
        results.push({
          external_id: extId,
          external_handle: p.handle || null,
          sku: p.variants?.find((v: any) => v.sku)?.sku || null,
          name: p.title || 'Untitled Shopify Product',
          image_url: imgs[0],
          images: imgs,
          product_url: p.handle ? `${origin}/products/${p.handle}` : origin,
          price: firstVariant?.price ? `$${firstVariant.price}` : null,
        });
        if (results.length >= maxItems) break;
      }

      const linkHeader = res.headers.get('link') || '';
      const nextMatch = linkHeader.match(/<([^>]+)>;\s*rel="next"/i);
      nextUrl = nextMatch ? nextMatch[1] : null;
    }
    return results;
  }

  // Mode B: Headless Shopify Storefront GraphQL Token
  if (credentials?.shopifyStorefrontToken?.trim()) {
    const sfToken = credentials.shopifyStorefrontToken.trim();
    const gqlRes = await safeFetch(`${origin}/api/2024-10/graphql.json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Storefront-Access-Token': sfToken,
      },
      body: JSON.stringify({
        query: `query GetProducts($first: Int!) {
          products(first: $first) {
            edges {
              node {
                id
                handle
                title
                onlineStoreUrl
                images(first: 8) { edges { node { url } } }
                variants(first: 5) { edges { node { sku price { amount currencyCode } } } }
              }
            }
          }
        }`,
        variables: { first: Math.min(maxItems, 250) },
      }),
    });
    if (gqlRes.ok) {
      const gqlJson = await gqlRes.json().catch(() => null);
      const edges = gqlJson?.data?.products?.edges ?? [];
      for (const edge of edges) {
        const node = edge?.node;
        if (!node) continue;
        const imgs = cleanAndRankProductImages(
          (node.images?.edges ?? []).map((e: any) => e?.node?.url),
          targetUrl,
          preferCleanStudio
        );
        if (!imgs.length) continue;
        const numericId = String(node.id).replace(/^gid:\/\/shopify\/Product\//, '');
        if (seen.has(numericId)) continue;
        seen.add(numericId);
        const vNode = node.variants?.edges?.[0]?.node;
        results.push({
          external_id: numericId,
          external_handle: node.handle || null,
          sku:
            node.variants?.edges
              ?.map((e: any) => e?.node?.sku)
              .find(Boolean) || null,
          name: node.title || 'Shopify Product',
          image_url: imgs[0],
          images: imgs,
          product_url:
            node.onlineStoreUrl ||
            (node.handle ? `${origin}/products/${node.handle}` : origin),
          price: vNode?.price?.amount
            ? `${vNode.price.currencyCode || '$'}${vNode.price.amount}`
            : null,
        });
      }
      if (results.length > 0) return results;
    }
  }

  // Mode C: Zero-Key Public Storefront JSON (/products.json, localized /collections/.../products.json, or single /products/<handle>.json)
  const cleanPath = targetUrl.pathname.replace(/\/+$/, '');
  const singleProdMatch = cleanPath.match(/\/products\/([^/?#]+)$/i);
  if (singleProdMatch) {
    const handle = singleProdMatch[1];
    const singleRes = await safeFetch(`${origin}/products/${handle}.json`);
    if (singleRes.ok) {
      const json = await singleRes.json().catch(() => null);
      const p = json?.product;
      if (p) {
        const imgs = cleanAndRankProductImages(
          [...(p.images ?? []).map((im: any) => im?.src), p.image?.src],
          targetUrl,
          preferCleanStudio
        );
        if (imgs.length) {
          return [
            {
              external_id: String(p.id),
              external_handle: p.handle || handle,
              sku: p.variants?.find((v: any) => v.sku)?.sku || null,
              name: p.title || 'Shopify Product',
              image_url: imgs[0],
              images: imgs,
              product_url: `${origin}/products/${p.handle || handle}`,
              price: p.variants?.[0]?.price ? `$${p.variants[0].price}` : null,
            },
          ];
        }
      }
    }
  }

  const collectionMatch = cleanPath.match(/(\/collections\/[^/?#]+)/i);
  const baseJsonPath = collectionMatch
    ? `${origin}${collectionMatch[1]}/products.json`
    : `${origin}/products.json`;

  const maxPages = Math.ceil(maxItems / 250) + 1;
  for (let page = 1; page <= Math.min(maxPages, 4) && results.length < maxItems; page++) {
    const url = `${baseJsonPath}?limit=250&page=${page}`;
    const res = await safeFetch(url);
    if (!res.ok) break;
    const json = await res.json().catch(() => null);
    const items = json?.products;
    if (!Array.isArray(items) || items.length === 0) break;

    for (const p of items) {
      const imgs = cleanAndRankProductImages(
        [...(p.images ?? []).map((im: any) => im?.src), p.image?.src],
        targetUrl,
        preferCleanStudio
      );
      if (!imgs.length) continue;
      const extId = String(p.id);
      if (seen.has(extId)) continue;
      seen.add(extId);
      const firstVariant = p.variants?.[0];
      results.push({
        external_id: extId,
        external_handle: p.handle || null,
        sku: p.variants?.find((v: any) => v.sku)?.sku || null,
        name: p.title || 'Untitled Product',
        image_url: imgs[0],
        images: imgs,
        product_url: p.handle ? `${origin}/products/${p.handle}` : origin,
        price: firstVariant?.price ? `$${firstVariant.price}` : null,
      });
      if (results.length >= maxItems) break;
    }
    if (items.length < 250) break;
  }

  if (results.length > 0) return results;

  // Mode D: Fallback for Shopify stores that disable /products.json — use /sitemap_products_1.xml + /products/<handle>.js
  try {
    const smRes = await safeFetch(`${origin}/sitemap_products_1.xml`, {}, 8000);
    if (smRes.ok) {
      const xml = await smRes.text();
      const handles = extractLocUrlsFromXml(xml)
        .map((u) => u.match(/\/products\/([^/?#]+)/i)?.[1])
        .filter(Boolean)
        .slice(0, Math.min(maxItems, 40)) as string[];

      const batchSize = 6;
      for (let i = 0; i < handles.length && results.length < maxItems; i += batchSize) {
        const chunk = handles.slice(i, i + batchSize);
        const settled = await Promise.allSettled(
          chunk.map(async (h) => {
            const r = await safeFetch(`${origin}/products/${h}.js`, {}, 7000);
            if (!r.ok) return null;
            return await r.json().catch(() => null);
          })
        );
        for (const item of settled) {
          if (item.status === 'fulfilled' && item.value?.id) {
            const p = item.value;
            const imgs = cleanAndRankProductImages(
              p.images || [p.featured_image],
              targetUrl,
              preferCleanStudio
            );
            if (!imgs.length) continue;
            const extId = String(p.id);
            if (seen.has(extId)) continue;
            seen.add(extId);
            results.push({
              external_id: extId,
              external_handle: p.handle || null,
              sku: p.variants?.find((v: any) => v.sku)?.sku || null,
              name: p.title || 'Shopify Product',
              image_url: imgs[0],
              images: imgs,
              product_url: `${origin}/products/${p.handle}`,
              price: p.price ? `$${(Number(p.price) / 100).toFixed(2)}` : null,
            });
          }
        }
      }
    }
  } catch {
    /* ignore */
  }

  return results;
}

// ============================================================================
// 2. WooCommerce All-Scenario Extractor
//    (REST v3 Basic Auth + Query Auth Fallback | Store API v1 Multi-Page | Sitemap/HTML)
// ============================================================================
export async function extractWooCommerceProducts(
  targetUrl: URL,
  credentials?: StoreCredentials,
  maxItems = 200,
  preferCleanStudio = true
): Promise<ExtractedProduct[]> {
  const origin = targetUrl.origin;
  const results: ExtractedProduct[] = [];
  const seen = new Set<string>();

  // Mode A: WooCommerce REST API v3 (Consumer Key + Secret)
  if (
    credentials?.wcConsumerKey?.trim() &&
    credentials?.wcConsumerSecret?.trim()
  ) {
    const ck = credentials.wcConsumerKey.trim();
    const cs = credentials.wcConsumerSecret.trim();
    const auth = Buffer.from(`${ck}:${cs}`).toString('base64');

    const maxPages = Math.ceil(maxItems / 100);
    for (let page = 1; page <= Math.min(maxPages, 4) && results.length < maxItems; page++) {
      const baseEndpoint = `${origin}/wp-json/wc/v3/products?per_page=${Math.min(
        maxItems,
        100
      )}&page=${page}&status=publish`;

      let res = await safeFetch(baseEndpoint, {
        headers: { Authorization: `Basic ${auth}` },
      });
      // Many Nginx/Apache hosts strip Authorization headers — retry with query params over HTTPS
      if ((res.status === 401 || res.status === 403) && origin.startsWith('https://')) {
        res = await safeFetch(
          `${baseEndpoint}&consumer_key=${encodeURIComponent(ck)}&consumer_secret=${encodeURIComponent(cs)}`
        );
      }

      if (!res.ok) {
        if (page === 1) {
          throw new Error(
            `WooCommerce REST API returned ${res.status}. Check your Consumer Key & Secret.`
          );
        }
        break;
      }

      const items = await res.json();
      if (!Array.isArray(items) || items.length === 0) break;

      for (const p of items) {
        const imgs = cleanAndRankProductImages(
          (p.images ?? []).map((im: any) => im?.src),
          targetUrl,
          preferCleanStudio
        );
        if (!imgs.length) continue;
        const extId = String(p.id);
        if (seen.has(extId)) continue;
        seen.add(extId);
        results.push({
          external_id: extId,
          external_handle: p.slug || null,
          sku: p.sku || null,
          name: stripHtmlTags(p.name || 'WooCommerce Product'),
          image_url: imgs[0],
          images: imgs,
          product_url: p.permalink || origin,
          price: p.price ? `$${p.price}` : null,
        });
        if (results.length >= maxItems) break;
      }
      if (items.length < 100) break;
    }
    return results;
  }

  // Mode B: Public WooCommerce Store API v1 (multi-page)
  const maxPages = Math.ceil(maxItems / 100);
  for (let page = 1; page <= Math.min(maxPages, 3) && results.length < maxItems; page++) {
    const storeApiUrl = `${origin}/wp-json/wc/store/v1/products?per_page=${Math.min(
      maxItems,
      100
    )}&page=${page}`;
    const res = await safeFetch(storeApiUrl);
    if (!res.ok) break;
    const items = await res.json().catch(() => null);
    if (!Array.isArray(items) || items.length === 0) break;

    for (const p of items) {
      const imgs = cleanAndRankProductImages(
        (p.images ?? []).map((im: any) => im?.src || im?.thumbnail),
        targetUrl,
        preferCleanStudio
      );
      if (!imgs.length) continue;
      const extId = String(p.id);
      if (seen.has(extId)) continue;
      seen.add(extId);

      let formattedPrice: string | null = null;
      if (p.prices?.price) {
        const minor = Number(p.prices.currency_minor_unit ?? 2);
        const num = Number(p.prices.price) / Math.pow(10, minor);
        const sym = p.prices.currency_symbol || p.prices.currency_code || '$';
        formattedPrice = !isNaN(num) ? `${sym}${num.toFixed(minor)}` : null;
      }

      results.push({
        external_id: extId,
        external_handle: p.slug || null,
        sku: p.sku || null,
        name: stripHtmlTags(p.name || 'WooCommerce Product'),
        image_url: imgs[0],
        images: imgs,
        product_url: p.permalink || origin,
        price: formattedPrice,
      });
      if (results.length >= maxItems) break;
    }
    if (items.length < 100) break;
  }

  if (results.length > 0) return results;
  return extractUniversalProducts(targetUrl, maxItems, preferCleanStudio);
}

// ============================================================================
// 3. Squarespace Commerce Native JSON Extractor (?format=json)
// ============================================================================
export async function extractSquarespaceProducts(
  targetUrl: URL,
  maxItems = 150,
  preferCleanStudio = true
): Promise<ExtractedProduct[]> {
  const results: ExtractedProduct[] = [];
  const seen = new Set<string>();

  const candidatePaths = Array.from(
    new Set([
      targetUrl.pathname === '/' ? '/shop' : targetUrl.pathname,
      '/store',
      '/products',
      '/',
    ])
  );

  for (const pPath of candidatePaths) {
    if (results.length >= maxItems) break;
    try {
      const u = new URL(pPath, targetUrl.origin);
      u.searchParams.set('format', 'json');
      const res = await safeFetch(u.toString(), {}, 9000);
      if (!res.ok) continue;
      const json = await res.json().catch(() => null);
      const items = json?.items || json?.collection?.items;
      if (!Array.isArray(items) || items.length === 0) continue;

      for (const it of items) {
        const rawImgs = [
          it.assetUrl,
          ...(it.items ?? []).map((sub: any) => sub?.assetUrl),
        ];
        const imgs = cleanAndRankProductImages(
          rawImgs,
          targetUrl,
          preferCleanStudio
        );
        if (!imgs.length || !it.title) continue;
        const extId = String(it.id || it.urlId || it.fullUrl);
        if (seen.has(extId)) continue;
        seen.add(extId);

        const variant = it.structuredContent?.variants?.[0];
        const cents =
          variant?.priceMoney?.value ||
          variant?.price ||
          it.structuredContent?.priceMoney?.value;

        results.push({
          external_id: extId,
          external_handle: it.urlId || slugFromUrl(it.fullUrl || ''),
          sku: variant?.sku || null,
          name: stripHtmlTags(it.title),
          image_url: imgs[0],
          images: imgs,
          product_url: it.fullUrl
            ? new URL(it.fullUrl, targetUrl.origin).toString()
            : targetUrl.toString(),
          price: cents ? `$${cents}` : null,
        });
        if (results.length >= maxItems) break;
      }
    } catch {
      /* try next path */
    }
  }

  if (results.length > 0) return results;
  return extractUniversalProducts(targetUrl, maxItems, preferCleanStudio);
}

// ============================================================================
// 4. BigCommerce Catalog API v3 + Storefront Fallback
// ============================================================================
export async function extractBigCommerceProducts(
  targetUrl: URL,
  credentials?: StoreCredentials,
  maxItems = 150,
  preferCleanStudio = true
): Promise<ExtractedProduct[]> {
  if (
    credentials?.bigcommerceStoreHash?.trim() &&
    credentials?.bigcommerceAccessToken?.trim()
  ) {
    const hash = credentials.bigcommerceStoreHash.trim();
    const token = credentials.bigcommerceAccessToken.trim();
    const apiUrl = `https://api.bigcommerce.com/stores/${encodeURIComponent(
      hash
    )}/v3/catalog/products?include=images,variants&is_visible=true&limit=${Math.min(
      maxItems,
      250
    )}`;
    const res = await http1Fetch(apiUrl, {
      headers: {
        'X-Auth-Token': token,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(
        `BigCommerce API returned ${res.status}. Verify Store Hash and X-Auth-Token.`
      );
    }
    const json = await res.json();
    const out: ExtractedProduct[] = [];
    for (const p of json.data ?? []) {
      const sortedImages = [...(p.images ?? [])].sort(
        (a: any, b: any) => Number(Boolean(b.is_thumbnail)) - Number(Boolean(a.is_thumbnail))
      );
      const imgs = cleanAndRankProductImages(
        sortedImages.map((im: any) => im?.url_zoom || im?.url_standard),
        targetUrl,
        preferCleanStudio
      );
      if (!imgs.length) continue;
      const customPath = p.custom_url?.url || `/products/${p.id}`;
      out.push({
        external_id: String(p.id),
        external_handle: slugFromUrl(`${targetUrl.origin}${customPath}`),
        sku: p.sku || p.variants?.[0]?.sku || null,
        name: p.name || 'BigCommerce Product',
        image_url: imgs[0],
        images: imgs,
        product_url: new URL(customPath, targetUrl.origin).toString(),
        price: p.price !== undefined ? `$${p.price}` : null,
      });
    }
    return out;
  }

  return extractUniversalProducts(targetUrl, maxItems, preferCleanStudio);
}

// ============================================================================
// 5. Google Merchant Center / Facebook / RSS / Atom XML Product Feed Extractor
// ============================================================================
function extractXmlTagValue(block: string, tagNames: string[]): string | null {
  for (const tag of tagNames) {
    const escaped = tag.replace(':', '\\:');
    const re = new RegExp(
      `<${escaped}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?\\s*<\\/${escaped}>`,
      'i'
    );
    const m = re.exec(block);
    if (m?.[1]?.trim()) {
      return decodeHtmlEntities(m[1].trim());
    }
  }
  return null;
}

function extractAllXmlTagValues(block: string, tag: string): string[] {
  const escaped = tag.replace(':', '\\:');
  const re = new RegExp(
    `<${escaped}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?\\s*<\\/${escaped}>`,
    'gi'
  );
  const vals: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(block)) !== null) {
    if (m[1]?.trim()) vals.push(decodeHtmlEntities(m[1].trim()));
  }
  return vals;
}

export function parseXmlProductFeedString(
  xml: string,
  baseUrl: URL,
  maxItems = 250,
  preferCleanStudio = true
): ExtractedProduct[] {
  const results: ExtractedProduct[] = [];
  const seen = new Set<string>();
  const itemBlocks =
    xml.match(/<(?:item|entry)(?:\s[^>]*)?>[\s\S]*?<\/(?:item|entry)>/gi) ?? [];

  for (const block of itemBlocks) {
    const title = extractXmlTagValue(block, ['g:title', 'title']);
    const primaryImg = extractXmlTagValue(block, [
      'g:image_link',
      'image_link',
      'g:image',
      'enclosure',
    ]);
    const extraImgs = extractAllXmlTagValues(block, 'g:additional_image_link');
    const imgs = cleanAndRankProductImages(
      [primaryImg, ...extraImgs],
      baseUrl,
      preferCleanStudio
    );
    if (!title || !imgs.length) continue;

    let link = extractXmlTagValue(block, ['g:link', 'link']);
    if (!link) {
      const atomHref = block.match(/<link[^>]+href=["']([^"']+)["']/i);
      if (atomHref?.[1]) link = atomHref[1];
    }
    const prodUrl = normalizeAssetUrl(link, baseUrl) || baseUrl.toString();
    const idVal =
      extractXmlTagValue(block, ['g:id', 'id', 'guid', 'g:item_group_id']) ||
      slugFromUrl(prodUrl) ||
      prodUrl;
    if (seen.has(idVal)) continue;
    seen.add(idVal);

    const sku = extractXmlTagValue(block, ['g:mpn', 'g:sku', 'sku', 'g:gtin']);
    const price = extractXmlTagValue(block, ['g:sale_price', 'g:price', 'price']);

    results.push({
      external_id: String(idVal),
      external_handle: slugFromUrl(prodUrl),
      sku,
      name: stripHtmlTags(title),
      image_url: imgs[0],
      images: imgs,
      product_url: prodUrl,
      price,
    });
    if (results.length >= maxItems) break;
  }

  return results;
}

export async function extractXmlProductFeed(
  feedUrl: URL,
  credentials?: StoreCredentials,
  maxItems = 250,
  preferCleanStudio = true
): Promise<ExtractedProduct[]> {
  const headers: Record<string, string> = {};
  if (credentials?.customAuthHeader?.trim()) {
    headers.Authorization = credentials.customAuthHeader.trim();
  }
  const res = await safeFetch(feedUrl.toString(), { headers }, 15000);
  if (!res.ok) {
    throw new Error(`XML Product Feed returned HTTP ${res.status}.`);
  }
  const xml = await res.text();
  return parseXmlProductFeedString(xml, feedUrl, maxItems, preferCleanStudio);
}

// ============================================================================
// 6. Universal Deep Storefront Extractor
//    (JSON-LD + __NEXT_DATA__ + Sitemaps + robots.txt + Category HTML + OG)
// ============================================================================
function extractProductsFromJsonLd(
  html: string,
  pageUrl: URL,
  preferCleanStudio = true
): ExtractedProduct[] {
  const found: ExtractedProduct[] = [];
  const scriptRegex =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  function visit(node: any) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (node['@graph']) visit(node['@graph']);
    if (node.itemListElement) visit(node.itemListElement);
    if (node.hasVariant) visit(node.hasVariant);
    if (node.item) visit(node.item);

    const rawType = node['@type'];
    const types = Array.isArray(rawType) ? rawType : [rawType];
    const isProduct = types.some(
      (t) =>
        typeof t === 'string' &&
        (t.toLowerCase() === 'product' || t.toLowerCase() === 'productgroup')
    );

    if (isProduct && node.name) {
      const rawImgList: string[] = [];
      if (typeof node.image === 'string') rawImgList.push(node.image);
      else if (Array.isArray(node.image)) {
        for (const entry of node.image) {
          if (typeof entry === 'string') rawImgList.push(entry);
          else if (entry?.url || entry?.contentUrl) {
            rawImgList.push(entry.url || entry.contentUrl);
          }
        }
      } else if (node.image && typeof node.image === 'object') {
        rawImgList.push(node.image.url || node.image.contentUrl);
      }

      const imgs = cleanAndRankProductImages(
        rawImgList,
        pageUrl,
        preferCleanStudio
      );
      if (!imgs.length) return;

      const prodUrl =
        normalizeAssetUrl(
          node.url ||
            (Array.isArray(node.offers) ? node.offers[0]?.url : node.offers?.url),
          pageUrl
        ) || pageUrl.toString();

      const handle = slugFromUrl(prodUrl);
      const sku =
        (typeof node.sku === 'string' && node.sku.trim()) ||
        (typeof node.mpn === 'string' && node.mpn.trim()) ||
        null;
      const extId =
        (typeof node.productID === 'string' && node.productID.trim()) ||
        (typeof node['@id'] === 'string' && !node['@id'].startsWith('http')
          ? node['@id'].trim()
          : null) ||
        sku ||
        handle ||
        prodUrl;

      const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
      const priceVal = offer?.price ?? offer?.lowPrice;
      const currency = offer?.priceCurrency || '';
      const price =
        priceVal !== undefined && priceVal !== null
          ? `${currency ? currency + ' ' : ''}${priceVal}`
          : null;

      found.push({
        external_id: String(extId),
        external_handle: handle,
        sku,
        name: stripHtmlTags(String(node.name)),
        image_url: imgs[0],
        images: imgs,
        product_url: prodUrl,
        price,
      });
    }
  }

  while ((match = scriptRegex.exec(html)) !== null) {
    const raw = match[1].trim();
    if (!raw) continue;
    try {
      visit(JSON.parse(raw));
    } catch {
      /* ignore malformed JSON-LD block */
    }
  }

  return found;
}

/**
 * Extracts products from Next.js `__NEXT_DATA__` hydration state for modern
 * headless React storefronts (Vercel Commerce, Shopify Hydrogen/Next, Medusa, Saleor).
 */
function extractProductsFromNextData(
  html: string,
  pageUrl: URL,
  preferCleanStudio = true
): ExtractedProduct[] {
  const m = html.match(
    /<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!m?.[1]) return [];
  const found: ExtractedProduct[] = [];
  const seen = new Set<string>();

  try {
    const root = JSON.parse(m[1]);
    const walk = (obj: any, depth = 0) => {
      if (!obj || typeof obj !== 'object' || depth > 14 || found.length >= 100) {
        return;
      }
      if (Array.isArray(obj)) {
        for (const item of obj) walk(item, depth + 1);
        return;
      }
      const title = obj.title || obj.name;
      const slug = obj.handle || obj.slug;
      const rawImg =
        obj.featuredImage?.url ||
        obj.featuredImage?.src ||
        obj.thumbnail ||
        obj.image?.url ||
        obj.image?.src ||
        (typeof obj.image === 'string' ? obj.image : null) ||
        obj.images?.[0]?.url ||
        obj.images?.[0]?.src ||
        (typeof obj.images?.[0] === 'string' ? obj.images[0] : null);

      if (
        typeof title === 'string' &&
        title.length > 2 &&
        title.length < 180 &&
        rawImg &&
        (slug || obj.sku || obj.price || obj.variants)
      ) {
        const imgs = cleanAndRankProductImages(
          [
            rawImg,
            ...(Array.isArray(obj.images)
              ? obj.images.map((i: any) =>
                  typeof i === 'string' ? i : i?.url || i?.src
                )
              : []),
          ],
          pageUrl,
          preferCleanStudio
        );
        if (imgs.length) {
          const extId = String(obj.id || obj.sku || slug || title);
          if (!seen.has(extId)) {
            seen.add(extId);
            const pUrl = slug
              ? `${pageUrl.origin}/products/${slug}`
              : pageUrl.toString();
            found.push({
              external_id: extId,
              external_handle: slug ? String(slug) : null,
              sku: obj.sku ? String(obj.sku) : null,
              name: stripHtmlTags(title),
              image_url: imgs[0],
              images: imgs,
              product_url: pUrl,
              price:
                obj.price?.amount || obj.price
                  ? String(obj.price?.amount ?? obj.price)
                  : null,
            });
          }
        }
      }

      for (const k of Object.keys(obj)) {
        walk(obj[k], depth + 1);
      }
    };
    walk(root.props);
  } catch {
    /* ignore */
  }
  return found;
}

function getMetaContent(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const r1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const m1 = r1.exec(html);
  if (m1?.[1]) return decodeHtmlEntities(m1[1].trim());

  const r2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const m2 = r2.exec(html);
  return m2?.[1] ? decodeHtmlEntities(m2[1].trim()) : null;
}

function extractOpenGraphProduct(
  html: string,
  pageUrl: URL,
  requireProductSignal: boolean
): ExtractedProduct | null {
  const ogType = getMetaContent(html, 'og:type')?.toLowerCase() || '';
  const priceAmount =
    getMetaContent(html, 'product:price:amount') ||
    getMetaContent(html, 'og:price:amount');
  const retailerId = getMetaContent(html, 'product:retailer_item_id');

  const looksLikeProductPath =
    /\/(products?|shop|items?|p|catalog|goods|merch)\/[^/]+/i.test(
      pageUrl.pathname
    );

  if (
    requireProductSignal &&
    !ogType.includes('product') &&
    !priceAmount &&
    !retailerId &&
    !looksLikeProductPath
  ) {
    return null;
  }

  const title =
    getMetaContent(html, 'og:title') ||
    getMetaContent(html, 'twitter:title') ||
    html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ||
    null;

  const rawImg =
    getMetaContent(html, 'og:image:secure_url') ||
    getMetaContent(html, 'og:image') ||
    getMetaContent(html, 'twitter:image');

  const imgs = cleanAndRankProductImages([rawImg], pageUrl, false);
  if (!title || !imgs.length) return null;

  const canonicalMatch = html.match(
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i
  );
  const prodUrl =
    normalizeAssetUrl(
      canonicalMatch?.[1] || getMetaContent(html, 'og:url'),
      pageUrl
    ) || pageUrl.toString();

  const handle = slugFromUrl(prodUrl);
  const currency =
    getMetaContent(html, 'product:price:currency') ||
    getMetaContent(html, 'og:price:currency') ||
    '';

  return {
    external_id: retailerId || handle || prodUrl,
    external_handle: handle,
    sku: retailerId || null,
    name: stripHtmlTags(title.replace(/\s+[|\-–—]\s+[^|\-–—]+$/, '')),
    image_url: imgs[0],
    images: imgs,
    product_url: prodUrl,
    price: priceAmount ? `${currency ? currency + ' ' : ''}${priceAmount}` : null,
  };
}

function extractLocUrlsFromXml(xml: string): string[] {
  const urls: string[] = [];
  const re = /<loc>\s*(?:<!\[CDATA\[)?(https?:\/\/[^<\]]+?)(?:\]\]>)?\s*<\/loc>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    urls.push(decodeHtmlEntities(m[1].trim()));
  }
  return urls;
}

const PRODUCT_PATH_RE =
  /\/(products?|shop|items?|p|catalog|merch|store|goods|collections\/[^/]+\/products)\/[^/?#]+/i;

async function discoverProductPageUrls(
  targetUrl: URL,
  landingHtml: string,
  limit: number
): Promise<string[]> {
  const origin = targetUrl.origin;
  const candidates = new Set<string>();

  const hrefRe = /<a[^>]+href=["']([^"'#]+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRe.exec(landingHtml)) !== null) {
    const abs = normalizeAssetUrl(m[1], targetUrl);
    if (!abs) continue;
    try {
      const u = new URL(abs);
      if (u.origin !== origin) continue;
      if (/\.(jpg|jpeg|png|webp|gif|svg|pdf|css|js|xml)$/i.test(u.pathname)) {
        continue;
      }
      if (PRODUCT_PATH_RE.test(u.pathname)) {
        u.search = '';
        u.hash = '';
        candidates.add(u.toString());
      }
    } catch {
      /* ignore */
    }
    if (candidates.size >= limit) break;
  }

  if (candidates.size < limit) {
    const sitemapUrls = new Set<string>([
      `${origin}/sitemap_products_1.xml`,
      `${origin}/product-sitemap.xml`,
      `${origin}/sitemap_index.xml`,
      `${origin}/sitemap.xml`,
    ]);

    // Also inspect robots.txt for custom Sitemap paths
    try {
      const robRes = await safeFetch(`${origin}/robots.txt`, {}, 4500);
      if (robRes.ok) {
        const robTxt = await robRes.text();
        const smMatches = robTxt.matchAll(/^Sitemap:\s*(https?:\/\/\S+)/gim);
        for (const sm of smMatches) {
          if (sm[1]) sitemapUrls.add(sm[1].trim());
        }
      }
    } catch {
      /* ignore */
    }

    for (const smUrl of sitemapUrls) {
      if (candidates.size >= limit) break;
      try {
        const res = await safeFetch(smUrl, {}, 7000);
        if (!res.ok) continue;
        const xml = await res.text();
        if (!xml.includes('<loc>')) continue;

        const locs = extractLocUrlsFromXml(xml);
        if (xml.includes('<sitemapindex')) {
          const prodSitemaps = locs
            .filter((u) => /product|shop|store|item/i.test(u))
            .slice(0, 3);
          for (const childUrl of prodSitemaps) {
            const childRes = await safeFetch(childUrl, {}, 7000);
            if (!childRes.ok) continue;
            const childXml = await childRes.text();
            for (const u of extractLocUrlsFromXml(childXml)) {
              if (
                u.startsWith(origin) &&
                !/\.(jpg|jpeg|png|webp|gif|xml)$/i.test(u)
              ) {
                candidates.add(u);
                if (candidates.size >= limit) break;
              }
            }
          }
        } else {
          for (const u of locs) {
            if (!u.startsWith(origin)) continue;
            if (/\.(jpg|jpeg|png|webp|gif|xml)$/i.test(u)) continue;
            if (/product/i.test(smUrl) || PRODUCT_PATH_RE.test(u)) {
              candidates.add(u);
              if (candidates.size >= limit) break;
            }
          }
        }
      } catch {
        /* ignore */
      }
    }
  }

  return Array.from(candidates).slice(0, limit);
}

const SPA_DEPS: SpaDeps = {
  fetchText: async (url, timeoutMs = 12000) => {
    const res = await safeFetch(url, { headers: { Accept: '*/*' } }, timeoutMs);
    const text = res.ok ? await res.text() : '';
    return { ok: res.ok, status: res.status, text, contentType: res.headers.get('content-type') || '' };
  },
  rankImages: (urls, base, preferClean) => cleanAndRankProductImages(urls, base, preferClean),
};

/** Read the catalog of a client-rendered React / Vue / Vite store from its JS bundles. */
export async function extractJsAppProducts(
  targetUrl: URL,
  landingHtml: string,
  maxItems = 60,
  preferCleanStudio = true
): Promise<ExtractedProduct[]> {
  try {
    const r = await extractSpaCatalog(targetUrl, landingHtml, maxItems, preferCleanStudio, SPA_DEPS);
    console.log(
      `[extract] JS app ${targetUrl.origin}: ${r.products.length} products from ${r.scriptsScanned} bundle(s)` +
        (r.endpointsTried ? `, ${r.endpointsTried} endpoint(s)` : '') +
        (r.routeTemplate ? `, route ${r.routeTemplate}` : '')
    );
    return r.products;
  } catch (e) {
    console.warn('[extract] JS app extraction failed', e);
    return [];
  }
}

export async function extractUniversalProducts(
  targetUrl: URL,
  maxItems = 60,
  preferCleanStudio = true
): Promise<ExtractedProduct[]> {
  // Fast-path 0: Direct XML / RSS / Google Merchant Feed URL
  if (/\.(?:xml|rss|atom)(?:$|\?)|\/feed\/?$/i.test(targetUrl.pathname)) {
    try {
      const xmlItems = await extractXmlProductFeed(
        targetUrl,
        undefined,
        maxItems,
        preferCleanStudio
      );
      if (xmlItems.length > 0) return xmlItems;
    } catch {
      /* continue */
    }
  }

  // Fast-path 1: Shopify public JSON
  try {
    const shopifyProbe = await extractShopifyProducts(
      targetUrl,
      undefined,
      maxItems,
      preferCleanStudio
    );
    if (shopifyProbe.length > 0) return shopifyProbe;
  } catch {
    /* continue */
  }

  // Fast-path 2: WooCommerce Store API
  try {
    const wcRes = await safeFetch(
      `${targetUrl.origin}/wp-json/wc/store/v1/products?per_page=${Math.min(
        maxItems,
        50
      )}`,
      {},
      6000
    );
    if (wcRes.ok) {
      const wcItems = await wcRes.json().catch(() => null);
      if (Array.isArray(wcItems) && wcItems.length > 0) {
        return extractWooCommerceProducts(
          targetUrl,
          undefined,
          maxItems,
          preferCleanStudio
        );
      }
    }
  } catch {
    /* continue */
  }

  // Fetch landing HTML (or XML if Content-Type turns out to be XML)
  const landingRes = await safeFetch(targetUrl.toString());
  if (!landingRes.ok) {
    throw new Error(`Website returned HTTP ${landingRes.status}.`);
  }
  const bodyText = await landingRes.text();

  if (
    bodyText.trimStart().startsWith('<?xml') ||
    bodyText.includes('<g:image_link>')
  ) {
    const xmlParsed = parseXmlProductFeedString(
      bodyText,
      targetUrl,
      maxItems,
      preferCleanStudio
    );
    if (xmlParsed.length > 0) return xmlParsed;
  }

  // Fast-path 3: Squarespace signature detection
  if (/squarespace\.com|Static\.SQUARESPACE_CONTEXT/i.test(bodyText)) {
    const sq = await extractSquarespaceProducts(
      targetUrl,
      maxItems,
      preferCleanStudio
    );
    if (sq.length > 0) return sq;
  }

  const byId = new Map<string, ExtractedProduct>();
  for (const p of extractProductsFromJsonLd(
    bodyText,
    targetUrl,
    preferCleanStudio
  )) {
    byId.set(p.external_id, p);
  }
  for (const p of extractProductsFromNextData(
    bodyText,
    targetUrl,
    preferCleanStudio
  )) {
    if (!byId.has(p.external_id)) byId.set(p.external_id, p);
  }

  // Client-rendered React / Vue / Vite storefront: read the catalog from its bundles
  let triedJsApp = false;
  if (byId.size === 0 && looksLikeJsApp(bodyText)) {
    triedJsApp = true;
    const appItems = await extractJsAppProducts(targetUrl, bodyText, maxItems, preferCleanStudio);
    if (appItems.length > 0) return appItems.slice(0, maxItems);
  }

  // Crawl discovered product pages in polite batches of 6
  if (byId.size < maxItems) {
    const pageUrls = await discoverProductPageUrls(
      targetUrl,
      bodyText,
      Math.min(maxItems, 48)
    );

    const batchSize = 6;
    for (let i = 0; i < pageUrls.length && byId.size < maxItems; i += batchSize) {
      const batch = pageUrls.slice(i, i + batchSize);
      const settled = await Promise.allSettled(
        batch.map(async (u) => {
          const pageUrl = new URL(u);
          const res = await safeFetch(u, {}, 8000);
          if (!res.ok) return [];
          const html = await res.text();
          const jsonLdProducts = extractProductsFromJsonLd(
            html,
            pageUrl,
            preferCleanStudio
          );
          if (jsonLdProducts.length > 0) return jsonLdProducts;
          const nextProds = extractProductsFromNextData(
            html,
            pageUrl,
            preferCleanStudio
          );
          if (nextProds.length > 0) return nextProds;
          const ogProd = extractOpenGraphProduct(html, pageUrl, true);
          return ogProd ? [ogProd] : [];
        })
      );

      for (const item of settled) {
        if (item.status === 'fulfilled') {
          for (const p of item.value) {
            if (!byId.has(p.external_id)) {
              byId.set(p.external_id, p);
            }
          }
        }
      }
    }
  }

  // Last resort for hybrid apps that render a little HTML but keep the catalog in JS
  if (byId.size === 0 && !triedJsApp) {
    const appItems = await extractJsAppProducts(targetUrl, bodyText, maxItems, preferCleanStudio);
    for (const p of appItems) byId.set(p.external_id, p);
  }

  if (byId.size === 0) {
    const singleOg = extractOpenGraphProduct(bodyText, targetUrl, false);
    if (singleOg) byId.set(singleOg.external_id, singleOg);
  }

  return Array.from(byId.values()).slice(0, maxItems);
}

// ============================================================================
// 7. Direct CSV / JSON / Multi-URL Batch Importer
//    (Shopify CSV, WooCommerce CSV, Generic CSV, JSON Array, or Raw URL List)
// ============================================================================
function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const c = csvText[i];
    if (inQuotes) {
      if (c === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field.trim());
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && csvText[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }
  return rows;
}

export function parseStructuredCatalogPayload(
  rawText: string,
  fallbackOrigin = 'https://imported-catalog.local'
): ExtractedProduct[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  const baseUrl = new URL(
    fallbackOrigin.startsWith('http')
      ? fallbackOrigin
      : `https://${fallbackOrigin}`
  );

  // Format A: JSON Array or { products: [...] }
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.products)
        ? parsed.products
        : Array.isArray(parsed.items)
          ? parsed.items
          : [];
    const out: ExtractedProduct[] = [];
    for (const it of arr) {
      if (!it || typeof it !== 'object') continue;
      const name = it.name || it.title;
      const rawImgs = [
        it.image_url,
        it.image?.src,
        typeof it.image === 'string' ? it.image : null,
        ...(Array.isArray(it.images)
          ? it.images.map((im: any) =>
              typeof im === 'string' ? im : im?.src || im?.url
            )
          : []),
      ];
      const imgs = cleanAndRankProductImages(rawImgs, baseUrl, true);
      if (!name || !imgs.length) continue;
      const handle = it.handle || it.slug || slugFromUrl(it.url || it.product_url || '');
      const sku = it.sku || it.variants?.[0]?.sku || null;
      const extId = String(it.id || it.external_id || sku || handle || name);
      out.push({
        external_id: extId,
        external_handle: handle || null,
        sku: sku ? String(sku) : null,
        name: String(name),
        image_url: imgs[0],
        images: imgs,
        product_url: it.product_url || it.url || null,
        price: it.price ? String(it.price) : null,
      });
    }
    return out;
  }

  // Format B: XML / Google Merchant Feed pasted directly
  if (trimmed.startsWith('<?xml') || trimmed.startsWith('<rss') || trimmed.startsWith('<feed')) {
    return parseXmlProductFeedString(trimmed, baseUrl, 500, true);
  }

  // Format C: CSV (Shopify export, WooCommerce export, or Custom CSV)
  const rows = parseCsvRows(trimmed);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9_ ]/g, '').trim());

  const idxOf = (...candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const handleIdx = idxOf('handle', 'slug');
  const idIdx = idxOf('id', 'product id', 'external_id');
  const titleIdx = idxOf('title', 'name', 'product name');
  const skuIdx = idxOf('variant sku', 'sku');
  const priceIdx = idxOf('variant price', 'regular price', 'price');
  const imgIdx = idxOf('image src', 'images', 'image_url', 'image url', 'image', 'photo');
  const urlIdx = idxOf('url', 'product_url', 'permalink', 'link');

  if (imgIdx === -1) {
    throw new Error(
      'CSV must include an image column (e.g., "Image Src", "Images", or "image_url").'
    );
  }

  // Group multi-row Shopify CSV variants/images by Handle or ID
  const grouped = new Map<
    string,
    {
      external_id: string;
      handle: string | null;
      sku: string | null;
      name: string;
      rawImgs: string[];
      url: string | null;
      price: string | null;
    }
  >();

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const handle = handleIdx >= 0 ? cells[handleIdx] || null : null;
    const rawId = idIdx >= 0 ? cells[idIdx] || null : null;
    const title = titleIdx >= 0 ? cells[titleIdx] || '' : '';
    const sku = skuIdx >= 0 ? cells[skuIdx] || null : null;
    const price = priceIdx >= 0 ? cells[priceIdx] || null : null;
    const rawImgCell = cells[imgIdx] || '';
    const rowUrl = urlIdx >= 0 ? cells[urlIdx] || null : null;

    // WooCommerce CSVs store comma-separated image URLs inside one "Images" cell
    const rowImgs = rawImgCell
      .split(/\s*,\s*(?=https?:\/\/)/i)
      .map((s) => s.trim())
      .filter(Boolean);

    const key = handle || rawId || sku || title;
    if (!key) continue;

    const existing = grouped.get(key);
    if (existing) {
      if (!existing.name && title) existing.name = title;
      if (!existing.sku && sku) existing.sku = sku;
      if (!existing.price && price) existing.price = price;
      existing.rawImgs.push(...rowImgs);
    } else {
      grouped.set(key, {
        external_id: String(rawId || handle || sku || key),
        handle,
        sku,
        name: title || handle || String(key),
        rawImgs: [...rowImgs],
        url:
          rowUrl ||
          (handle && baseUrl.hostname !== 'imported-catalog.local'
            ? `${baseUrl.origin}/products/${handle}`
            : null),
        price,
      });
    }
  }

  const out: ExtractedProduct[] = [];
  for (const g of grouped.values()) {
    const imgs = cleanAndRankProductImages(g.rawImgs, baseUrl, true);
    if (!imgs.length) continue;
    out.push({
      external_id: g.external_id,
      external_handle: g.handle,
      sku: g.sku,
      name: g.name,
      image_url: imgs[0],
      images: imgs,
      product_url: g.url,
      price: g.price,
    });
  }
  return out;
}

/**
 * Scrapes a user-pasted list of direct product page URLs (1 per line).
 */
export async function extractProductUrlList(
  urls: string[]
): Promise<ExtractedProduct[]> {
  const cleanUrls = Array.from(
    new Set(urls.map((u) => u.trim()).filter(Boolean))
  ).slice(0, 40);

  const byId = new Map<string, ExtractedProduct>();
  const batchSize = 5;

  for (let i = 0; i < cleanUrls.length; i += batchSize) {
    const chunk = cleanUrls.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      chunk.map(async (raw) => {
        const parsed = await normalizeAndValidatePublicUrl(raw);
        return await extractUniversalProducts(parsed, 5, true);
      })
    );
    for (const item of settled) {
      if (item.status === 'fulfilled') {
        for (const p of item.value) {
          if (!byId.has(p.external_id)) byId.set(p.external_id, p);
        }
      }
    }
  }
  return Array.from(byId.values());
}

// ============================================================================
// Smart Store Auto-Detection Probe
// ============================================================================
export async function probeStoreUrl(rawUrl: string): Promise<StoreProbeResult> {
  const parsed = await normalizeAndValidatePublicUrl(rawUrl);
  const hostLabel = parsed.hostname.replace(/^www\./i, '');

  // 1. Direct XML / Merchant Feed check
  if (/\.(?:xml|rss|atom)(?:$|\?)|\/feed\/?$/i.test(parsed.pathname)) {
    const sample = await extractXmlProductFeed(parsed, undefined, 6, true);
    if (sample.length > 0) {
      return {
        normalizedUrl: parsed.toString(),
        suggestedName: hostLabel,
        detectedPlatform: 'xml_feed',
        strategyLabel: 'Google Merchant / XML Catalog Feed',
        hasExistingTreveaScript: false,
        sampleProducts: sample.slice(0, 6),
      };
    }
  }

  // 2. Check Shopify JSON feed + landing HTML in parallel
  const [shopifyProbe, wcProbe, htmlProbe] = await Promise.allSettled([
    extractShopifyProducts(parsed, undefined, 6, true),
    safeFetch(
      `${parsed.origin}/wp-json/wc/store/v1/products?per_page=6`,
      {},
      6500
    ).then((r) => (r.ok ? r.json() : null)),
    safeFetch(parsed.toString(), {}, 8000).then((r) =>
      r.ok ? r.text() : ''
    ),
  ]);

  const html = htmlProbe.status === 'fulfilled' ? htmlProbe.value : '';
  const hasExistingTreveaScript = /(?:trevea|3dify)\.js|(?:trevea|threedify)-viewer/i.test(html);

  if (
    shopifyProbe.status === 'fulfilled' &&
    shopifyProbe.value.length > 0
  ) {
    return {
      normalizedUrl:
        parsed.pathname === '/' ? parsed.origin : parsed.toString(),
      suggestedName: hostLabel,
      detectedPlatform: 'shopify',
      strategyLabel: 'Shopify Native Feed (/products.json + High-Res CDN)',
      hasExistingTreveaScript,
      sampleProducts: shopifyProbe.value.slice(0, 6),
    };
  }

  if (
    wcProbe.status === 'fulfilled' &&
    Array.isArray(wcProbe.value) &&
    wcProbe.value.length > 0
  ) {
    const wcSample = await extractWooCommerceProducts(
      parsed,
      undefined,
      6,
      true
    );
    return {
      normalizedUrl: parsed.origin,
      suggestedName: hostLabel,
      detectedPlatform: 'woocommerce',
      strategyLabel: 'WooCommerce Store API v1',
      hasExistingTreveaScript,
      sampleProducts: wcSample.slice(0, 6),
    };
  }

  if (/squarespace\.com|SQUARESPACE_CONTEXT/i.test(html)) {
    const sqSample = await extractSquarespaceProducts(parsed, 6, true);
    if (sqSample.length > 0) {
      return {
        normalizedUrl: parsed.origin,
        suggestedName: hostLabel,
        detectedPlatform: 'squarespace',
        strategyLabel: 'Squarespace Commerce JSON (?format=json)',
        hasExistingTreveaScript,
        sampleProducts: sqSample.slice(0, 6),
      };
    }
  }

  if (/bigcommerce\.com|cdn\d+\.bigcommerce\.com/i.test(html)) {
    const bcSample = await extractUniversalProducts(parsed, 6, true);
    return {
      normalizedUrl: parsed.origin,
      suggestedName: hostLabel,
      detectedPlatform: 'bigcommerce',
      strategyLabel: 'BigCommerce Storefront Schema & Sitemap',
      hasExistingTreveaScript,
      sampleProducts: bcSample.slice(0, 6),
    };
  }

  const uniSample = await extractUniversalProducts(parsed, 6, true);
  return {
    normalizedUrl:
      parsed.pathname === '/' ? parsed.origin : parsed.toString(),
    suggestedName: hostLabel,
    detectedPlatform: 'custom',
    strategyLabel:
      uniSample.length > 0
        ? looksLikeJsApp(html)
          ? 'JavaScript App Catalog (React / Vue / Vite bundle reader)'
          : 'Universal Schema.org JSON-LD / Next.js / Sitemap Crawler'
        : looksLikeJsApp(html)
          ? 'JavaScript App — no readable catalog found (use CSV / URL import)'
          : 'Protected or Custom Storefront (Use API Keys or CSV/URL Import)',
    hasExistingTreveaScript,
    sampleProducts: uniSample.slice(0, 6),
  };
}

// ============================================================================
// Unified Dispatcher
// ============================================================================
export async function extractStoreCatalog(params: {
  storeUrl: string;
  platform: StorePlatform;
  credentials?: StoreCredentials;
  maxItems?: number;
  preferCleanStudioImages?: boolean;
}): Promise<{ normalizedUrl: string; products: ExtractedProduct[] }> {
  if (params.platform === 'csv_import') {
    return { normalizedUrl: params.storeUrl, products: [] };
  }

  const parsedUrl = await normalizeAndValidatePublicUrl(params.storeUrl);
  const maxItems = params.maxItems ?? 200;
  const preferClean = params.preferCleanStudioImages !== false;

  let products: ExtractedProduct[] = [];
  switch (params.platform) {
    case 'shopify':
      products = await extractShopifyProducts(
        parsedUrl,
        params.credentials,
        maxItems,
        preferClean
      );
      break;
    case 'woocommerce':
      products = await extractWooCommerceProducts(
        parsedUrl,
        params.credentials,
        maxItems,
        preferClean
      );
      break;
    case 'squarespace':
      products = await extractSquarespaceProducts(
        parsedUrl,
        maxItems,
        preferClean
      );
      break;
    case 'bigcommerce':
      products = await extractBigCommerceProducts(
        parsedUrl,
        params.credentials,
        maxItems,
        preferClean
      );
      break;
    case 'xml_feed':
      products = await extractXmlProductFeed(
        parsedUrl,
        params.credentials,
        maxItems,
        preferClean
      );
      break;
    default:
      products = await extractUniversalProducts(
        parsedUrl,
        maxItems,
        preferClean
      );
      break;
  }

  const cleanOrigin =
    parsedUrl.pathname === '/' || parsedUrl.pathname === ''
      ? parsedUrl.origin
      : `${parsedUrl.origin}${parsedUrl.pathname.replace(/\/+$/, '')}`;

  return { normalizedUrl: cleanOrigin, products };
}
