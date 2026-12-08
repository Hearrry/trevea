import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { saveFile } from '@/lib/storage';
import { http1Fetch } from '@/lib/supabase/http1-fetch';
import { compressGlbBuffer, glbHasVendorMetadata } from '@/lib/glb-compress';
import type { CompressionPreset, Product } from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_PRESETS = new Set<CompressionPreset>([
  'ultra',
  'balanced',
  'high',
  'lossless',
  'off',
]);

/**
 * GET /api/products/compress
 * Backfills missing `model_size_bytes` via fast HTTP HEAD requests on existing `ready` models
 * and returns storage summary metrics for the user's catalog.
 */
export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: readyRows } = await admin
    .from('products')
    .select('id, model_url, model_size_bytes, original_size_bytes')
    .eq('user_id', user.id)
    .eq('status', 'ready')
    .not('model_url', 'is', null);

  const rows = readyRows ?? [];
  let backfilled = 0;

  for (const row of rows) {
    if (row.model_size_bytes == null && row.model_url) {
      try {
        const headRes = await http1Fetch(row.model_url, { method: 'HEAD' });
        const len = Number(headRes.headers.get('content-length') || 0);
        if (len > 0) {
          row.model_size_bytes = len;
          await admin
            .from('products')
            .update({ model_size_bytes: len })
            .eq('id', row.id)
            .eq('user_id', user.id);
          backfilled++;
        }
      } catch {
        /* ignore network errors during size probe */
      }
    }
  }

  let totalCurrentBytes = 0;
  let totalOriginalBytes = 0;
  let uncompressedCount = 0;

  for (const r of rows) {
    const cur = Number(r.model_size_bytes || 0);
    const orig = Number(r.original_size_bytes || cur);
    totalCurrentBytes += cur;
    totalOriginalBytes += orig;
    // Models without original_size_bytes or > 14 MB are prime candidates for compression
    if (!r.original_size_bytes || cur > 14 * 1024 * 1024) {
      uncompressedCount++;
    }
  }

  return NextResponse.json(
    {
      readyCount: rows.length,
      uncompressedCount,
      backfilled,
      totalCurrentBytes,
      totalOriginalBytes,
      totalSavedBytes: Math.max(0, totalOriginalBytes - totalCurrentBytes),
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

/**
 * POST /api/products/compress
 * Body: { productId?: string, allReady?: boolean, preset?: CompressionPreset }
 * Compresses one or all existing `ready` .glb models in Supabase Storage and updates DB metrics.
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
    body = {};
  }

  const admin = createAdminClient();

  // Resolve requested preset or user's default compressionPreset
  let preset: CompressionPreset = 'balanced';
  if (body.preset && VALID_PRESETS.has(body.preset)) {
    preset = body.preset;
  } else {
    const { data: profile } = await admin
      .from('profiles')
      .select('studio_settings')
      .eq('id', user.id)
      .maybeSingle();
    const savedPreset = (profile?.studio_settings as any)?.compressionPreset;
    if (savedPreset && VALID_PRESETS.has(savedPreset) && savedPreset !== 'off') {
      preset = savedPreset;
    }
  }

  if (preset === 'off') {
    return NextResponse.json(
      { error: 'Choose Ultra, Balanced, High, or Lossless preset to compress.' },
      { status: 400 }
    );
  }

  let query = admin
    .from('products')
    .select('*')
    .eq('user_id', user.id)
    .eq('status', 'ready')
    .not('model_url', 'is', null);

  if (typeof body.productId === 'string' && body.productId.trim()) {
    query = query.eq('id', body.productId.trim());
  } else if (!body.allReady) {
    return NextResponse.json(
      { error: 'Specify productId or allReady: true.' },
      { status: 400 }
    );
  }

  const { data: products, error } = await query.limit(25);
  if (error) {
    { console.error('[api] db error:', error.message); return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 }); }
  }

  const targets = (products ?? []) as Product[];
  if (targets.length === 0) {
    return NextResponse.json({
      ok: true,
      compressedCount: 0,
      savedBytes: 0,
      products: [],
    });
  }

  let compressedCount = 0;
  let totalSavedBytes = 0;
  const updatedProducts: Product[] = [];

  for (const p of targets) {
    if (!p.model_url) continue;
    // Skip bulk re-compressing models that were already compressed under 12 MB unless explicitly targeted
    if (
      body.allReady &&
      !body.force &&
      p.original_size_bytes &&
      p.model_size_bytes &&
      p.model_size_bytes < p.original_size_bytes * 0.85 &&
      p.model_size_bytes < 14 * 1024 * 1024
    ) {
      continue;
    }

    try {
      const res = await http1Fetch(p.model_url);
      if (!res.ok) continue;
      const rawBuf = Buffer.from(await res.arrayBuffer());
      const baselineOriginal =
        p.original_size_bytes && p.original_size_bytes > rawBuf.length
          ? p.original_size_bytes
          : rawBuf.length;

      const comp = compressGlbBuffer(rawBuf, preset);
      let nextModelUrl = p.model_url;
      let nextSize = rawBuf.length;

      if (comp.wasCompressed && comp.compressedBytes < rawBuf.length) {
        const modelPath = `${user.id}/${p.id}/model.glb`;
        const publicUrl = await saveFile(
          modelPath,
          comp.buffer,
          'model/gltf-binary'
        );
        nextModelUrl = `${publicUrl}?v=${Date.now()}`;
        nextSize = comp.compressedBytes;
        compressedCount++;
        totalSavedBytes += rawBuf.length - comp.compressedBytes;
      } else if (glbHasVendorMetadata(rawBuf)) {
        // Already optimized, but still carries upstream generator metadata:
        // store the white-labelled copy (geometry is byte-identical).
        const publicUrl = await saveFile(
          `${user.id}/${p.id}/model.glb`,
          comp.buffer,
          'model/gltf-binary'
        );
        nextModelUrl = `${publicUrl}?v=${Date.now()}`;
        nextSize = comp.buffer.length;
      }

      const { data: updated } = await admin
        .from('products')
        .update({
          model_url: nextModelUrl,
          model_size_bytes: nextSize,
          original_size_bytes: baselineOriginal,
          updated_at: new Date().toISOString(),
        })
        .eq('id', p.id)
        .eq('user_id', user.id)
        .select('*')
        .single();

      if (updated) {
        updatedProducts.push(updated as Product);
      }
    } catch (e) {
      console.error(`[compress] failed for ${p.id}:`, e);
    }
  }

  return NextResponse.json(
    {
      ok: true,
      preset,
      compressedCount,
      savedBytes: totalSavedBytes,
      products: updatedProducts,
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}
