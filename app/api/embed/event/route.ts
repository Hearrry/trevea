import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const { productId, metric } = await req.json();
    if (
      !productId ||
      (metric !== 'view' && metric !== 'ar' && metric !== 'cart')
    ) {
      return NextResponse.json(
        { ok: false },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const admin = createAdminClient();
    await admin.rpc('increment_product_metric', {
      p_id: productId,
      p_metric: metric,
    });

    return NextResponse.json({ ok: true }, { headers: CORS_HEADERS });
  } catch {
    return NextResponse.json(
      { ok: false },
      { status: 200, headers: CORS_HEADERS }
    );
  }
}
