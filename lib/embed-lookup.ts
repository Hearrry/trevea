import { createAdminClient } from './supabase/admin';
import type { Product } from './types';

function extractLastSegment(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const u = rawUrl.startsWith('http')
      ? new URL(rawUrl)
      : new URL(rawUrl, 'https://placeholder.local');
    const clean = u.pathname.replace(/\/+$/, '');
    const seg = clean.split('/').filter(Boolean).pop();
    return seg ? decodeURIComponent(seg).toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Handle from hash-routed SPAs: #product/x, #/products/x, #!/item/x … */
function extractHashHandle(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const hash = rawUrl.includes('#') ? rawUrl.slice(rawUrl.indexOf('#')) : '';
  const m = /^#!?\/?(?:shop\/)?(?:products?|items?|p)\/([^/?#&]+)/i.exec(hash);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]).toLowerCase();
  } catch {
    return m[1].toLowerCase();
  }
}

function normalizePath(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const u = rawUrl.startsWith('http')
      ? new URL(rawUrl)
      : new URL(rawUrl, 'https://placeholder.local');
    return u.pathname.replace(/\/+$/, '').toLowerCase();
  } catch {
    return null;
  }
}

export async function findReadyStoreProduct(params: {
  storeId: string;
  externalId?: string | null;
  handle?: string | null;
  sku?: string | null;
  url?: string | null;
}): Promise<Product | null> {
  const admin = createAdminClient();
  const { data: candidates, error } = await admin
    .from('products')
    .select('*')
    .eq('store_id', params.storeId)
    // Any product with a finished model stays live — including while a new
    // version is being rebuilt (e.g. after the user replaced the photo).
    .neq('published', false)
    .not('model_url', 'is', null);

  if (error || !candidates?.length) return null;

  const rows = candidates as Product[];
  const extId = params.externalId?.trim().toLowerCase();
  const sku = params.sku?.trim().toLowerCase();
  const handle =
    params.handle?.trim().toLowerCase() ||
    extractHashHandle(params.url) ||
    extractLastSegment(params.url);
  const targetPath = normalizePath(params.url);

  // Priority 1: Exact external_id match
  if (extId) {
    const hit = rows.find((r) => r.external_id?.trim().toLowerCase() === extId);
    if (hit) return hit;
  }

  // Priority 2: Exact SKU match
  if (sku) {
    const hit = rows.find((r) => r.sku?.trim().toLowerCase() === sku);
    if (hit) return hit;
  }

  // Priority 3: Exact external_handle match
  if (handle) {
    const hit = rows.find(
      (r) => r.external_handle?.trim().toLowerCase() === handle
    );
    if (hit) return hit;
  }

  // Priority 4: Canonical URL path match
  if (targetPath && targetPath !== '') {
    const hit = rows.find(
      (r) => normalizePath(r.product_url) === targetPath
    );
    if (hit) return hit;
  }

  return null;
}
