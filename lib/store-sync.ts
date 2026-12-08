import { createAdminClient } from './supabase/admin';
import { extractStoreCatalog, type ExtractedProduct } from './extractors';
import { maybeProcessPendingTasks } from './worker';
import {
  DEFAULT_OPTIONS,
  DEFAULT_STORE_EMBED_CONFIG,
  type GenerationOptions,
  type StoreCredentials,
  type StorePlatform,
  type StoreSyncConfig,
} from './types';

export function sanitizeStoreRow(row: any, statsMap?: Map<string, any>) {
  const creds = row.credentials || {};
  const hasCredentials = Boolean(
    creds.shopifyAccessToken ||
      creds.shopifyStorefrontToken ||
      creds.wcConsumerKey ||
      creds.wcConsumerSecret ||
      creds.bigcommerceAccessToken ||
      creds.customAuthHeader
  );
  const hasShopifyAdmin = Boolean(creds.shopifyAccessToken);
  const { credentials: _hidden, ...rest } = row;
  return {
    ...rest,
    has_credentials: hasCredentials,
    has_shopify_admin: hasShopifyAdmin,
    embed_config: {
      ...DEFAULT_STORE_EMBED_CONFIG,
      ...(row.embed_config || {}),
    },
    stats: statsMap?.get(row.id) ?? {
      total: row.product_count ?? 0,
      imported: 0,
      queued: 0,
      processing: 0,
      ready: 0,
      failed: 0,
    },
  };
}

export interface SyncResult {
  extracted: number;
  inserted: number;
  updated: number;
  queued: number;
}

export async function upsertExtractedProductsForStore(params: {
  storeId: string;
  userId: string;
  extracted: ExtractedProduct[];
  platform: StorePlatform;
  autoGenerate: boolean;
  autoLimit: number;
  defaultOptions: GenerationOptions;
}): Promise<SyncResult> {
  const admin = createAdminClient();
  const {
    storeId,
    userId,
    extracted,
    platform,
    autoGenerate,
    autoLimit,
    defaultOptions,
  } = params;

  // Match both this store's products AND any orphaned products (store_id IS NULL)
  // from an earlier disconnect so reconnecting a store re-links existing 3D models cleanly!
  const { data: existingRows } = await admin
    .from('products')
    .select('id, external_id, store_id, status')
    .eq('user_id', userId)
    .or(`store_id.eq.${storeId},store_id.is.null`);

  const existingByExtId = new Map<
    string,
    { id: string; store_id: string | null; status: string }
  >();
  for (const row of existingRows ?? []) {
    if (row.external_id) {
      // Prefer an exact store_id match if both exist
      const prev = existingByExtId.get(row.external_id);
      if (!prev || row.store_id === storeId) {
        existingByExtId.set(row.external_id, {
          id: row.id,
          store_id: row.store_id,
          status: row.status,
        });
      }
    }
  }

  let inserted = 0;
  let updated = 0;
  let queued = 0;
  const toInsert: Record<string, unknown>[] = [];
  const nowIso = new Date().toISOString();

  for (const item of extracted) {
    const gallery = item.images?.length ? item.images : [item.image_url];
    const existing = existingByExtId.get(item.external_id);
    if (existing) {
      await admin
        .from('products')
        .update({
          store_id: storeId,
          name: item.name,
          images: gallery,
          external_handle: item.external_handle,
          sku: item.sku,
          product_url: item.product_url,
          price: item.price,
          updated_at: nowIso,
        })
        .eq('id', existing.id);
      updated++;
    } else {
      const shouldQueue = autoGenerate && queued < autoLimit;
      if (shouldQueue) queued++;

      toInsert.push({
        user_id: userId,
        store_id: storeId,
        name: item.name,
        original_image: item.image_url,
        images: gallery,
        task_id: null,
        status: shouldQueue ? 'queued' : 'imported',
        progress: 0,
        published: true,
        options: defaultOptions,
        credits_used: 0,
        external_id: item.external_id,
        external_handle: item.external_handle,
        sku: item.sku,
        product_url: item.product_url,
        price: item.price,
        source_platform: platform,
      });
    }
  }

  if (toInsert.length > 0) {
    const { error: insErr } = await admin.from('products').insert(toInsert);
    if (insErr) throw new Error(insErr.message);
    inserted = toInsert.length;
  }

  const { count } = await admin
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('store_id', storeId);

  await admin
    .from('stores')
    .update({
      last_synced_at: nowIso,
      product_count: count ?? existingByExtId.size + inserted,
      updated_at: nowIso,
    })
    .eq('id', storeId);

  if (queued > 0) {
    maybeProcessPendingTasks(0);
  }

  return {
    extracted: extracted.length,
    inserted,
    updated,
    queued,
  };
}

export async function syncStoreProducts(
  storeId: string,
  userId: string
): Promise<SyncResult> {
  const admin = createAdminClient();

  const { data: store, error: sErr } = await admin
    .from('stores')
    .select('*')
    .eq('id', storeId)
    .eq('user_id', userId)
    .single();

  if (sErr || !store) {
    throw new Error(sErr?.message || 'Store not found.');
  }

  const credentials = (store.credentials || {}) as StoreCredentials;
  const platform = store.platform as StorePlatform;
  const syncCfg = (store.sync_config || {}) as StoreSyncConfig;
  const defaultOptions: GenerationOptions = {
    ...DEFAULT_OPTIONS,
    ...(store.default_options || {}),
  };

  const { products: extracted } = await extractStoreCatalog({
    storeUrl: store.store_url,
    platform,
    credentials,
    maxItems: Math.min(500, Math.max(20, Number(syncCfg.maxItems ?? 250))),
    preferCleanStudioImages: syncCfg.preferCleanStudioImages !== false,
  });

  return upsertExtractedProductsForStore({
    storeId,
    userId,
    extracted,
    platform,
    autoGenerate: Boolean(store.auto_generate),
    autoLimit: Math.max(0, Number(store.auto_generate_limit ?? 5)),
    defaultOptions,
  });
}
