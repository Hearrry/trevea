import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { saveFile } from '@/lib/storage';
import { maybeProcessPendingTasks } from '@/lib/worker';

export const dynamic = 'force-dynamic';
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' };

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

export async function GET(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!id || id === 'undefined') {
    return NextResponse.json({ error: 'invalid product id' }, { status: 400 });
  }

  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('products')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? 'not found' },
      { status: 404 }
    );
  }

  if (data.status === 'queued' || data.status === 'processing') {
    maybeProcessPendingTasks();
  }

  return NextResponse.json({ product: data }, { headers: NO_STORE_HEADERS });
}

/**
 * PATCH /api/products/[id]
 * Supports either:
 * 1) `multipart/form-data` with `image` file -> uploads custom source image override
 *    for this product while preserving its Store ID / SKU / Handle!
 * 2) `application/json` -> updates `name`, `published`, `viewer_config`, `original_image`, `options`.
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from('products')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (!existing) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }

  const contentType = req.headers.get('content-type') || '';

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    const file = form.get('image') as File | null;
    if (!file || file.size === 0) {
      return NextResponse.json({ error: 'image file required' }, { status: 400 });
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const ext = (file.name.split('.').pop() || 'png').toLowerCase();
    const imgPath = `${user.id}/${id}/override-${Date.now()}.${ext}`;
    const uploadedUrl = await saveFile(imgPath, bytes, file.type || 'image/png');

    const prevGallery = Array.isArray(existing.images) ? existing.images : [];
    const nextGallery = [
      uploadedUrl,
      ...prevGallery.filter((u: string) => u !== uploadedUrl),
    ].slice(0, 10);

    const { data, error } = await admin
      .from('products')
      .update({
        original_image: uploadedUrl,
        images: nextGallery,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (error) { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
    return NextResponse.json({ product: data });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body.name === 'string') patch.name = body.name.trim();
  if (typeof body.published === 'boolean') patch.published = body.published;
  if (typeof body.original_image === 'string' && body.original_image.trim()) {
    patch.original_image = body.original_image.trim();
  }
  if (body.viewer_config && typeof body.viewer_config === 'object') {
    patch.viewer_config = {
      ...(existing.viewer_config || {}),
      ...body.viewer_config,
    };
  }
  if (body.options && typeof body.options === 'object') {
    patch.options = {
      ...(existing.options || {}),
      ...body.options,
    };
  }

  const { data, error } = await admin
    .from('products')
    .update(patch)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (error) { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
  return NextResponse.json({ product: data });
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  const { error } = await admin
    .from('products')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
  return NextResponse.json({ ok: true });
}
