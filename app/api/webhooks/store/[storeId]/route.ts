import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { maybeProcessPendingTasks } from '@/lib/worker';
import { DEFAULT_OPTIONS } from '@/lib/types';

type RouteContext = {
  params: Promise<{ storeId: string }> | { storeId: string };
};

/**
 * Store Product Webhook Receiver (Shopify `products/create` / `products/update`
 * and WooCommerce `product.created` / `product.updated`).
 * URL: POST /api/webhooks/store/[storeId]?secret=WEBHOOK_SECRET
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const { storeId } = await context.params;
  const secret = req.nextUrl.searchParams.get('secret') || '';

  const admin = createAdminClient();
  const { data: store } = await admin
    .from('stores')
    .select('*')
    .eq('id', storeId)
    .single();

  if (!store || !store.webhook_secret || store.webhook_secret !== secret) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }

  if (!payload || !payload.id) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const externalId = String(payload.id);
  const name = String(payload.title || payload.name || 'Synced Product');
  const handle = payload.handle || payload.slug || null;
  const sku =
    payload.sku ||
    payload.variants?.find((v: any) => v.sku)?.sku ||
    null;
  const price =
    payload.price ||
    payload.variants?.[0]?.price ||
    null;

  const images: string[] = (payload.images ?? [])
    .map((im: any) => (typeof im === 'string' ? im : im?.src))
    .filter(Boolean);
  const firstImg = images[0] || payload.image?.src || null;

  if (!firstImg) {
    return NextResponse.json({ ok: true, ignored: 'no_image' });
  }

  const origin = String(store.store_url).replace(/\/+$/, '');
  const productUrl =
    payload.permalink ||
    (handle ? `${origin}/products/${handle}` : origin);

  const { data: existing } = await admin
    .from('products')
    .select('id, status')
    .eq('user_id', store.user_id)
    .eq('store_id', store.id)
    .eq('external_id', externalId)
    .maybeSingle();

  const nowIso = new Date().toISOString();

  if (existing) {
    await admin
      .from('products')
      .update({
        name,
        images: images.length ? images.slice(0, 8) : [firstImg],
        external_handle: handle,
        sku,
        price: price ? String(price) : null,
        product_url: productUrl,
        updated_at: nowIso,
      })
      .eq('id', existing.id);
    return NextResponse.json({ ok: true, updated: existing.id });
  }

  const shouldQueue = Boolean(store.auto_generate);
  const { data: inserted, error } = await admin
    .from('products')
    .insert({
      user_id: store.user_id,
      store_id: store.id,
      name,
      original_image: firstImg,
      images: images.length ? images.slice(0, 8) : [firstImg],
      status: shouldQueue ? 'queued' : 'imported',
      progress: 0,
      published: true,
      options: { ...DEFAULT_OPTIONS, ...(store.default_options || {}) },
      external_id: externalId,
      external_handle: handle,
      sku,
      price: price ? String(price) : null,
      product_url: productUrl,
      source_platform: store.platform,
    })
    .select('id')
    .single();

  if (error) {
    { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
  }

  if (shouldQueue) {
    maybeProcessPendingTasks(0);
  }

  return NextResponse.json({
    ok: true,
    created: inserted?.id,
    queued: shouldQueue,
  });
}
