import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  buildShopifyLiquidSection,
  buildWooCommercePluginZip,
} from '@/lib/storefront-packages';

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

export async function GET(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  const { data: store, error } = await admin
    .from('stores')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (error || !store) {
    return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
  }

  const host =
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    'localhost:3000';
  const proto =
    req.headers.get('x-forwarded-proto') ||
    (host.startsWith('localhost') ? 'http' : 'https');
  const appOrigin = process.env.APP_URL?.trim() || `${proto}://${host}`;

  const format = req.nextUrl.searchParams.get('format') || 'woocommerce_zip';

  if (format === 'shopify_liquid') {
    const liquid = buildShopifyLiquidSection(store.id, appOrigin);
    return new NextResponse(liquid, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition':
          'attachment; filename="trevea-spatial-viewer.liquid"',
      },
    });
  }

  const zipBuf = buildWooCommercePluginZip({
    storeId: store.id,
    storeName: store.name,
    webhookSecret: store.webhook_secret || '',
    appOrigin,
  });

  return new NextResponse(new Uint8Array(zipBuf), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition':
        'attachment; filename="trevea-spatial-commerce.zip"',
    },
  });
}
