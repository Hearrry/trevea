import { NextRequest, NextResponse } from 'next/server';
import { getRequestUser } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { saveFile } from '@/lib/storage';
import { normalizeAndValidatePublicUrl } from '@/lib/extractors';
import { maybeProcessPendingTasks, resetWorkerCreditBackoff } from '@/lib/worker';
import { DEFAULT_OPTIONS, type GenerationOptions } from '@/lib/types';

export const dynamic = 'force-dynamic';
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' };
const MAX_BYTES = 15 * 1024 * 1024;

type RouteContext = { params: Promise<{ id: string }> | { id: string } };

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
}

/** Detect real image type from magic bytes (never trust the file extension). */
function sniffImage(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  if (buf.toString('ascii', 4, 12) === 'ftypavif' || buf.toString('ascii', 4, 12) === 'ftypavis') {
    return { ext: 'avif', mime: 'image/avif' };
  }
  return null;
}

/** SSRF-safe image download: validates every redirect hop, enforces type + size. */
async function downloadPublicImage(rawUrl: string): Promise<Buffer> {
  let current = (await normalizeAndValidatePublicUrl(rawUrl)).toString();
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TreveaCatalogSync/1.0; +https://trevea.com)',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) break;
      current = (await normalizeAndValidatePublicUrl(new URL(loc, current).toString())).toString();
      continue;
    }
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > MAX_BYTES) throw new Error('TOO_LARGE');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('TOO_LARGE');
    return buf;
  }
  throw new Error('TOO_MANY_REDIRECTS');
}

/**
 * POST /api/products/[id]/image — replace a product's source photo.
 *
 * Accepts either:
 *   • multipart/form-data: `image` (file), optional `regenerate` ("1"/"true")
 *   • application/json:    { url: string, regenerate?: boolean }
 *       – `url` may be one of the product's already-extracted gallery images, or
 *         any public image link (downloaded + re-hosted safely).
 *
 * When `regenerate` is true the product is (re)queued for 3D with the new photo.
 * Processing items can only be replaced with `regenerate` (restarts the build).
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const user = await getRequestUser(req);
  if (!user) return fail('unauthorized', 401);

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from('products')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .single();
  if (!existing) return fail('Product not found.', 404);

  const contentType = req.headers.get('content-type') || '';
  let regenerate = false;
  let newImageUrl: string | null = null;

  try {
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('image') as File | null;
      const regen = String(form.get('regenerate') || '');
      regenerate = regen === '1' || regen === 'true';
      if (!file || file.size === 0) return fail('Please choose a photo to upload.');
      if (file.size > MAX_BYTES) return fail('That photo is larger than 15 MB. Please use a smaller file.');
      const bytes = Buffer.from(await file.arrayBuffer());
      const kind = sniffImage(bytes);
      if (!kind) return fail('Please upload a JPG, PNG, WebP or AVIF image.');
      newImageUrl = await saveFile(
        `${user.id}/${id}/replace-${Date.now()}.${kind.ext}`,
        bytes,
        kind.mime
      );
    } else {
      let body: any = {};
      try {
        body = await req.json();
      } catch {
        return fail('Invalid request.');
      }
      regenerate = Boolean(body.regenerate);
      const url = typeof body.url === 'string' ? body.url.trim() : '';
      if (!url) return fail('Please choose a photo or paste an image link.');

      const gallery: string[] = Array.isArray(existing.images) ? existing.images : [];
      if (gallery.includes(url) || url === existing.original_image) {
        // Already-extracted store image — use as-is (the worker re-hosts it on dispatch)
        newImageUrl = url;
      } else {
        let bytes: Buffer;
        try {
          bytes = await downloadPublicImage(url);
        } catch (e) {
          const code = e instanceof Error ? e.message : '';
          if (code === 'TOO_LARGE') return fail('That image is larger than 15 MB. Please use a smaller one.');
          return fail("We couldn't open that image link. Make sure it's a direct, public link to a photo (or upload the file instead).");
        }
        const kind = sniffImage(bytes);
        if (!kind) return fail("That link doesn't point to a JPG, PNG, WebP or AVIF image.");
        newImageUrl = await saveFile(
          `${user.id}/${id}/replace-${Date.now()}.${kind.ext}`,
          bytes,
          kind.mime
        );
      }
    }
  } catch (e) {
    console.error('[replace-image] failed', e);
    return fail('We could not save this photo. Please try again.', 500);
  }

  if (!newImageUrl) return fail('Please choose a photo.');

  if (existing.status === 'processing' && !regenerate) {
    return fail(
      'This product is being turned into 3D right now. Choose “Rebuild with this photo” to restart it, or wait until it finishes.',
      409
    );
  }

  const prevGallery: string[] = Array.isArray(existing.images) ? existing.images : [];
  const nextGallery = [
    newImageUrl,
    ...prevGallery.filter((u) => u !== newImageUrl),
    // Keep the previous photo available so the user can switch back
    ...(existing.original_image && !prevGallery.includes(existing.original_image) && existing.original_image !== newImageUrl
      ? [existing.original_image]
      : []),
  ].slice(0, 16);

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    original_image: newImageUrl,
    images: nextGallery,
    updated_at: nowIso,
  };

  if (regenerate) {
    patch.status = 'queued';
    patch.task_id = null;
    patch.progress = 0;
    patch.error_message = null;
    patch.options = { ...DEFAULT_OPTIONS, ...((existing.options || {}) as GenerationOptions) };
  } else if (existing.status === 'failed') {
    // The failure belonged to the old photo — reset so the user can start fresh
    patch.status = 'imported';
    patch.progress = 0;
    patch.error_message = null;
  }
  if (existing.status !== 'ready') {
    // Thumbnails should immediately reflect the corrected photo
    patch.preview_url = null;
  }

  const { data: updated, error } = await admin
    .from('products')
    .update(patch)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (error || !updated) {
    console.error('[replace-image] update failed', error?.message);
    return fail('We could not save this photo. Please try again.', 500);
  }

  let queuePaused = false;
  if (regenerate) {
    const { data: prof } = await admin
      .from('profiles')
      .select('queue_paused')
      .eq('id', user.id)
      .maybeSingle();
    queuePaused = Boolean(prof?.queue_paused);
    resetWorkerCreditBackoff();
    maybeProcessPendingTasks(0);
  }

  return NextResponse.json(
    { product: updated, queued: regenerate, queuePaused },
    { headers: NO_STORE_HEADERS }
  );
}
