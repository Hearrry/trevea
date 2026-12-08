import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { sanitizeStoreRow } from '@/lib/store-sync';

type RouteContext = {
  params: Promise<{ id: string }> | { id: string };
};

export async function PATCH(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: existing, error: fetchErr } = await admin
    .from('stores')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body.name === 'string' && body.name.trim()) {
    patch.name = body.name.trim();
  }
  if (typeof body.store_url === 'string' && body.store_url.trim()) {
    patch.store_url = body.store_url.trim();
  }
  if (typeof body.auto_generate === 'boolean') {
    patch.auto_generate = body.auto_generate;
  }
  if (body.auto_generate_limit !== undefined) {
    patch.auto_generate_limit = Math.min(
      100,
      Math.max(1, Number(body.auto_generate_limit) || 5)
    );
  }
  if (body.default_options && typeof body.default_options === 'object') {
    patch.default_options = {
      ...(existing.default_options || {}),
      ...body.default_options,
    };
  }
  if (body.embed_config && typeof body.embed_config === 'object') {
    patch.embed_config = {
      ...(existing.embed_config || {}),
      ...body.embed_config,
    };
  }
  if (body.sync_config && typeof body.sync_config === 'object') {
    patch.sync_config = {
      ...(existing.sync_config || {}),
      ...body.sync_config,
    };
  }
  if (body.credentials && typeof body.credentials === 'object') {
    const nextCreds = { ...(existing.credentials || {}) };
    for (const [k, v] of Object.entries(body.credentials)) {
      if (typeof v === 'string') {
        if (v.trim() === '') delete nextCreds[k];
        else nextCreds[k] = v.trim();
      }
    }
    patch.credentials = nextCreds;
  }

  const { data, error } = await admin
    .from('stores')
    .update(patch)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message || 'Update failed.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ store: sanitizeStoreRow(data) });
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const deleteImported =
    req.nextUrl.searchParams.get('deleteImported') === 'true';

  const admin = createAdminClient();
  if (deleteImported) {
    await admin
      .from('products')
      .delete()
      .eq('user_id', user.id)
      .eq('store_id', id)
      .in('status', ['imported', 'queued', 'failed']);
  }

  const { error } = await admin
    .from('stores')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
  return NextResponse.json({ ok: true });
}
