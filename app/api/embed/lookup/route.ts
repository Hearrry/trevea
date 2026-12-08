import { NextRequest, NextResponse } from 'next/server';
import { findReadyStoreProduct } from '@/lib/embed-lookup';
import { createAdminClient } from '@/lib/supabase/admin';
import { DEFAULT_STORE_EMBED_CONFIG, type StoreEmbedConfig } from '@/lib/types';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const storeId = sp.get('store_id') || sp.get('store');
  if (!storeId) {
    return NextResponse.json(
      { ready: false, error: 'store_id is required' },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const admin = createAdminClient();
  const { data: storeRow } = await admin
    .from('stores')
    .select('id, embed_config')
    .eq('id', storeId)
    .maybeSingle();

  const embedConfig: StoreEmbedConfig = {
    ...DEFAULT_STORE_EMBED_CONFIG,
    ...(storeRow?.embed_config || {}),
  };

  if (embedConfig.enabled === false) {
    return NextResponse.json(
      { ready: false, disabled: true },
      { headers: CORS_HEADERS }
    );
  }

  const product = await findReadyStoreProduct({
    storeId,
    externalId: sp.get('external_id') || sp.get('product_id'),
    handle: sp.get('handle') || sp.get('slug'),
    sku: sp.get('sku'),
    url: sp.get('url'),
  });

  if (!product || !product.model_url) {
    return NextResponse.json({ ready: false }, { headers: CORS_HEADERS });
  }

  const host =
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    'localhost:3000';
  const proto =
    req.headers.get('x-forwarded-proto') ||
    (host.startsWith('localhost') ? 'http' : 'https');
  const origin = `${proto}://${host}`;

  return NextResponse.json(
    {
      ready: true,
      embed_config: embedConfig,
      product: {
        id: product.id,
        name: product.name,
        external_id: product.external_id,
        external_handle: product.external_handle,
        sku: product.sku,
        model_url: product.model_url,
        preview_url: product.preview_url,
        embed_url: `${origin}/embed/${product.id}`,
      },
    },
    { headers: CORS_HEADERS }
  );
}
