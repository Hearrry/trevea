import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  extractProductUrlList,
  normalizeAndValidatePublicUrl,
  parseStructuredCatalogPayload,
  probeStoreUrl,
} from '@/lib/extractors';
import {
  sanitizeStoreRow,
  syncStoreProducts,
  upsertExtractedProductsForStore,
} from '@/lib/store-sync';
import {
  DEFAULT_OPTIONS,
  DEFAULT_STORE_EMBED_CONFIG,
  type GenerationOptions,
  type StoreCredentials,
  type StorePlatform,
} from '@/lib/types';

const VALID_PLATFORMS: StorePlatform[] = [
  'shopify',
  'woocommerce',
  'squarespace',
  'bigcommerce',
  'xml_feed',
  'csv_import',
  'custom',
];

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  const { data: stores, error } = await admin
    .from('stores')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }

  const { data: prodRows } = await admin
    .from('products')
    .select('store_id, status')
    .eq('user_id', user.id)
    .not('store_id', 'is', null);

  const statsMap = new Map<
    string,
    {
      total: number;
      imported: number;
      queued: number;
      processing: number;
      ready: number;
      failed: number;
    }
  >();

  for (const r of prodRows ?? []) {
    if (!r.store_id) continue;
    if (!statsMap.has(r.store_id)) {
      statsMap.set(r.store_id, {
        total: 0,
        imported: 0,
        queued: 0,
        processing: 0,
        ready: 0,
        failed: 0,
      });
    }
    const bucket = statsMap.get(r.store_id)!;
    bucket.total++;
    if (r.status in bucket) {
      (bucket as any)[r.status]++;
    }
  }

  return NextResponse.json({
    stores: (stores ?? []).map((s) => sanitizeStoreRow(s, statsMap)),
  });
}

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const rawUrl = String(body.store_url || '').trim();
  let platform = (body.platform || 'auto') as StorePlatform | 'auto';
  const importPayload =
    typeof body.import_payload === 'string' ? body.import_payload.trim() : '';
  const urlList: string[] = Array.isArray(body.url_list) ? body.url_list : [];

  let cleanStoreUrl = rawUrl || 'https://catalog-import.local';
  let suggestedHost = 'Imported Catalog';

  if (platform !== 'csv_import' && !importPayload && urlList.length === 0) {
    let parsedUrl: URL;
    try {
      parsedUrl = await normalizeAndValidatePublicUrl(rawUrl);
    } catch (err: any) {
      return NextResponse.json(
        { error: err?.message || 'Invalid store URL.' },
        { status: 400 }
      );
    }
    suggestedHost = parsedUrl.hostname.replace(/^www\./i, '');
    cleanStoreUrl =
      parsedUrl.pathname === '/' || parsedUrl.pathname === ''
        ? parsedUrl.origin
        : `${parsedUrl.origin}${parsedUrl.pathname.replace(/\/+$/, '')}`;

    if (platform === 'auto') {
      try {
        const probe = await probeStoreUrl(cleanStoreUrl);
        platform = probe.detectedPlatform;
      } catch {
        platform = 'custom';
      }
    }
  } else if (rawUrl) {
    try {
      const parsed = new URL(
        rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`
      );
      suggestedHost = parsed.hostname.replace(/^www\./i, '');
      cleanStoreUrl = parsed.origin;
    } catch {
      /* keep fallback */
    }
    if (platform === 'auto') platform = 'csv_import';
  } else {
    platform = 'csv_import';
  }

  if (!VALID_PLATFORMS.includes(platform as StorePlatform)) {
    return NextResponse.json({ error: 'Invalid platform.' }, { status: 400 });
  }

  const storeName = String(body.name || '').trim() || suggestedHost;

  const credentials: StoreCredentials = {};
  if (body.credentials?.shopifyAccessToken?.trim()) {
    credentials.shopifyAccessToken = body.credentials.shopifyAccessToken.trim();
  }
  if (body.credentials?.shopifyStorefrontToken?.trim()) {
    credentials.shopifyStorefrontToken =
      body.credentials.shopifyStorefrontToken.trim();
  }
  if (body.credentials?.wcConsumerKey?.trim()) {
    credentials.wcConsumerKey = body.credentials.wcConsumerKey.trim();
  }
  if (body.credentials?.wcConsumerSecret?.trim()) {
    credentials.wcConsumerSecret = body.credentials.wcConsumerSecret.trim();
  }
  if (body.credentials?.bigcommerceStoreHash?.trim()) {
    credentials.bigcommerceStoreHash =
      body.credentials.bigcommerceStoreHash.trim();
  }
  if (body.credentials?.bigcommerceAccessToken?.trim()) {
    credentials.bigcommerceAccessToken =
      body.credentials.bigcommerceAccessToken.trim();
  }
  if (body.credentials?.customAuthHeader?.trim()) {
    credentials.customAuthHeader = body.credentials.customAuthHeader.trim();
  }

  const autoGenerate = Boolean(body.auto_generate);
  const autoGenerateLimit = Math.min(
    100,
    Math.max(1, Number(body.auto_generate_limit ?? 5))
  );
  const defaultOptions: GenerationOptions = {
    ...DEFAULT_OPTIONS,
    ...(body.default_options || {}),
  };

  const syncConfig = {
    maxItems: Math.min(500, Math.max(20, Number(body.max_items ?? 250))),
    preferCleanStudioImages: body.prefer_clean_images !== false,
  };

  const admin = createAdminClient();
  const { data: created, error: createErr } = await admin
    .from('stores')
    .insert({
      user_id: user.id,
      name: storeName,
      platform,
      store_url: cleanStoreUrl,
      credentials,
      auto_generate: autoGenerate,
      auto_generate_limit: autoGenerateLimit,
      default_options: defaultOptions,
      embed_config: DEFAULT_STORE_EMBED_CONFIG,
      sync_config: syncConfig,
    })
    .select('*')
    .single();

  if (createErr || !created) {
    return NextResponse.json(
      { error: createErr?.message || 'Could not save store.' },
      { status: 500 }
    );
  }

  try {
    let sync;
    if (importPayload) {
      const items = parseStructuredCatalogPayload(importPayload, cleanStoreUrl);
      sync = await upsertExtractedProductsForStore({
        storeId: created.id,
        userId: user.id,
        extracted: items,
        platform: platform as StorePlatform,
        autoGenerate,
        autoLimit: autoGenerateLimit,
        defaultOptions,
      });
    } else if (urlList.length > 0) {
      const items = await extractProductUrlList(urlList);
      sync = await upsertExtractedProductsForStore({
        storeId: created.id,
        userId: user.id,
        extracted: items,
        platform: platform as StorePlatform,
        autoGenerate,
        autoLimit: autoGenerateLimit,
        defaultOptions,
      });
    } else {
      sync = await syncStoreProducts(created.id, user.id);
    }

    if (sync.extracted === 0) {
      await admin.from('stores').delete().eq('id', created.id);
      return NextResponse.json(
        {
          error:
            'Connected to the origin, but extracted 0 products with valid images. Try Smart Detect, paste a direct collection/XML feed URL, add API keys, or use CSV / Product URL Batch Import.',
        },
        { status: 422 }
      );
    }

    const { data: refreshed } = await admin
      .from('stores')
      .select('*')
      .eq('id', created.id)
      .single();

    return NextResponse.json({
      store: sanitizeStoreRow(refreshed ?? created),
      sync,
    });
  } catch (err: any) {
    await admin.from('stores').delete().eq('id', created.id);
    return NextResponse.json(
      { error: err?.message || 'Failed to extract products from store.' },
      { status: 502 }
    );
  }
}
