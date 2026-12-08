import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  maybeProcessPendingTasks,
  resetWorkerCreditBackoff,
} from '@/lib/worker';
import { DEFAULT_OPTIONS, type GenerationOptions } from '@/lib/types';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' };

function extractTargetIds(body: any): string[] {
  if (Array.isArray(body?.productIds) && body.productIds.length > 0) {
    return body.productIds.map(String);
  }
  if (Array.isArray(body?.ids) && body.ids.length > 0) {
    return body.ids.map(String);
  }
  return [];
}

/**
 * GET /api/products/queue -> returns user's queue pause & concurrency state.
 */
export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from('profiles')
    .select('queue_paused, concurrency_limit')
    .eq('id', user.id)
    .maybeSingle();

  return NextResponse.json(
    {
      queue_paused: Boolean(profile?.queue_paused),
      concurrency_limit: Number(profile?.concurrency_limit ?? 2),
    },
    { headers: NO_STORE_HEADERS }
  );
}

/**
 * Unified Queue & Bulk Catalog Controller:
 *  - action = 'enqueue' (default): queues `productIds`/`ids`, `allImported`, or `retryAllFailed`
 *  - action = 'stop': cancels waiting `queued` or active `processing` items -> `imported`
 *  - action = 'pause' / 'resume': toggles queue dispatches for this user
 *  - action = 'bulk_delete': deletes `productIds`/`ids`
 *  - action = 'bulk_publish' / 'bulk_unpublish': updates `published` on `productIds`/`ids`
 */
export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const action = String(body.action || 'enqueue');
  const targetIds = extractTargetIds(body);
  const admin = createAdminClient();

  // ---- PAUSE / RESUME ----
  if (action === 'pause' || action === 'resume') {
    const paused = action === 'pause';
    await admin.from('profiles').upsert(
      {
        id: user.id,
        email: user.email ?? null,
        queue_paused: paused,
      },
      { onConflict: 'id' }
    );

    if (!paused) {
      resetWorkerCreditBackoff();
      maybeProcessPendingTasks(0);
    }
    return NextResponse.json(
      { ok: true, queue_paused: paused },
      { headers: NO_STORE_HEADERS }
    );
  }

  // ---- STOP / CANCEL QUEUE & ACTIVE JOBS ----
  if (action === 'stop' || action === 'cancel') {
    let q = admin
      .from('products')
      .select('id')
      .eq('user_id', user.id)
      .in('status', ['queued', 'processing']);

    if (targetIds.length > 0) {
      q = q.in('id', targetIds);
    } else if (body.storeId) {
      q = q.eq('store_id', body.storeId);
    }

    const { data: rows } = await q;
    const ids = (rows ?? []).map((r) => r.id);
    if (ids.length === 0) {
      return NextResponse.json(
        { ok: true, stopped: 0, stoppedIds: [] },
        { headers: NO_STORE_HEADERS }
      );
    }

    const { data: updatedRows, error } = await admin
      .from('products')
      .update({
        status: 'imported',
        task_id: null,
        progress: 0,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .in('id', ids)
      .select('*');

    if (error) {
      { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
    }
    return NextResponse.json(
      {
        ok: true,
        stopped: ids.length,
        stoppedIds: ids,
        products: updatedRows ?? [],
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  // ---- BULK PUBLISH / UNPUBLISH ----
  if (action === 'bulk_publish' || action === 'bulk_unpublish') {
    if (targetIds.length === 0) {
      return NextResponse.json(
        { ok: true, updated: 0, products: [] },
        { headers: NO_STORE_HEADERS }
      );
    }
    const pub = action === 'bulk_publish';
    const { data: updatedRows, error } = await admin
      .from('products')
      .update({ published: pub, updated_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .in('id', targetIds)
      .select('*');

    if (error) {
      { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
    }
    return NextResponse.json(
      {
        ok: true,
        updated: targetIds.length,
        products: updatedRows ?? [],
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  // ---- BULK DELETE ----
  if (action === 'bulk_delete') {
    if (targetIds.length === 0) {
      return NextResponse.json(
        { ok: true, deleted: 0, deletedIds: [] },
        { headers: NO_STORE_HEADERS }
      );
    }
    const { error } = await admin
      .from('products')
      .delete()
      .eq('user_id', user.id)
      .in('id', targetIds);

    if (error) {
      { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
    }
    return NextResponse.json(
      { ok: true, deleted: targetIds.length, deletedIds: targetIds },
      { headers: NO_STORE_HEADERS }
    );
  }

  // ---- ENQUEUE (Default) ----
  let idsToQueue: string[] = [];
  const allowedSourceStatuses = body.regenerate
    ? ['imported', 'failed', 'ready']
    : ['imported', 'failed'];

  if (targetIds.length > 0) {
    const { data } = await admin
      .from('products')
      .select('id')
      .eq('user_id', user.id)
      .in('status', allowedSourceStatuses)
      .in('id', targetIds);
    idsToQueue = (data ?? []).map((r) => r.id);
  } else if (body.retryAllFailed) {
    let q = admin
      .from('products')
      .select('id')
      .eq('user_id', user.id)
      .eq('status', 'failed');
    if (body.storeId) q = q.eq('store_id', body.storeId);
    const { data } = await q;
    idsToQueue = (data ?? []).map((r) => r.id);
  } else if (body.allImported) {
    let q = admin
      .from('products')
      .select('id')
      .eq('user_id', user.id)
      .eq('status', 'imported')
      .order('created_at', { ascending: true });

    if (body.storeId) q = q.eq('store_id', body.storeId);
    if (body.limit && Number(body.limit) > 0) {
      q = q.limit(Math.min(200, Number(body.limit)));
    }
    const { data } = await q;
    idsToQueue = (data ?? []).map((r) => r.id);
  }

  if (idsToQueue.length === 0) {
    return NextResponse.json(
      { ok: true, queued: 0, queuedIds: [], products: [] },
      { headers: NO_STORE_HEADERS }
    );
  }

  const patch: Record<string, unknown> = {
    status: 'queued',
    task_id: null,
    progress: 0,
    error_message: null,
    updated_at: new Date().toISOString(),
  };

  if (body.options && typeof body.options === 'object') {
    const merged: GenerationOptions = {
      ...DEFAULT_OPTIONS,
      ...body.options,
    };
    patch.options = merged;
  }

  const { data: queuedRows, error } = await admin
    .from('products')
    .update(patch)
    .eq('user_id', user.id)
    .in('id', idsToQueue)
    .select('*');

  if (error) {
    { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
  }

  resetWorkerCreditBackoff();
  maybeProcessPendingTasks(0);

  const { data: qProfile } = await admin
    .from('profiles')
    .select('queue_paused')
    .eq('id', user.id)
    .maybeSingle();

  return NextResponse.json(
    {
      ok: true,
      queuePaused: Boolean(qProfile?.queue_paused),
      queued: idsToQueue.length,
      queuedIds: idsToQueue,
      products: queuedRows ?? [],
    },
    { headers: NO_STORE_HEADERS }
  );
}
