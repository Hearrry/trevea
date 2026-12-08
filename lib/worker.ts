import { createAdminClient } from './supabase/admin';
import { createImageToModelTask, getTask, downloadBuffer } from './tripo';
import { saveFile } from './storage';
import { normalizeAndValidatePublicUrl } from './extractors';
import { http1Fetch } from './supabase/http1-fetch';
import { compressGlbBuffer } from './glb-compress';
import {
  SERVICE_DELAY_NOTICE,
  SERVICE_WAIT_NOTICE,
  isCapacityExhausted,
  isServiceIssue,
  toFriendlyError,
} from './friendly-errors';
import {
  DEFAULT_OPTIONS,
  type CompressionPreset,
  type Product,
} from './types';

const TERMINAL_FAILURE = new Set(['failed', 'cancelled', 'banned', 'expired']);
const GLOBAL_MAX_CONCURRENT = 5;

let inFlight = false;
let rerunRequested = false;
let lastRunAt = 0;
let creditBackoffUntil = 0;

export function resetWorkerCreditBackoff(): void {
  creditBackoffUntil = 0;
}

export function maybeProcessPendingTasks(minIntervalMs = 2500): void {
  const now = Date.now();
  if (inFlight) {
    if (minIntervalMs === 0) {
      rerunRequested = true;
    }
    return;
  }
  if (minIntervalMs > 0 && now - lastRunAt < minIntervalMs) return;
  inFlight = true;
  lastRunAt = now;
  processPendingTasks()
    .catch((e) => console.error('[worker] background poll error', e))
    .finally(() => {
      inFlight = false;
      if (rerunRequested) {
        rerunRequested = false;
        maybeProcessPendingTasks(0);
      }
    });
}

function detectImageFormat(
  url: string,
  contentType?: string | null
): { ext: string; mime: string } {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('webp')) return { ext: 'webp', mime: 'image/webp' };
  if (ct.includes('jpeg') || ct.includes('jpg')) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (ct.includes('png')) return { ext: 'png', mime: 'image/png' };

  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.webp')) return { ext: 'webp', mime: 'image/webp' };
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  return { ext: 'png', mime: 'image/png' };
}

async function ensureHostedSourceImage(p: Product): Promise<string> {
  if (!p.original_image) {
    throw new Error('Product has no source image URL.');
  }
  const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  if (supabaseHost && p.original_image.startsWith(supabaseHost)) {
    return p.original_image;
  }

  await normalizeAndValidatePublicUrl(p.original_image);
  const res = await http1Fetch(p.original_image, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (compatible; TreveaCatalogSync/1.0; +https://trevea.com)',
      Accept: 'image/*,*/*;q=0.8',
    },
  });
  if (!res.ok) {
    throw new Error(`Could not fetch store image (${res.status}).`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const { ext, mime } = detectImageFormat(
    p.original_image,
    res.headers.get('content-type')
  );
  const imgPath = `${p.user_id}/${p.id}/source-${Date.now()}.${ext}`;
  return saveFile(imgPath, buf, mime);
}

interface ProfileRuntimeCfg {
  queue_paused: boolean;
  concurrency_limit: number;
  autoPublishOnReady: boolean;
  compressionPreset: CompressionPreset;
  defaultViewerConfig: Record<string, unknown> | null;
}

const VALID_COMPRESSION_PRESETS = new Set<CompressionPreset>([
  'ultra',
  'balanced',
  'high',
  'lossless',
  'off',
]);

export async function processPendingTasks(): Promise<number> {
  const admin = createAdminClient();
  let processed = 0;

  // Load user profile configs so concurrency, auto-publish, compression & viewer defaults apply
  const { data: profileRows } = await admin
    .from('profiles')
    .select('id, queue_paused, concurrency_limit, studio_settings');

  const profileMap = new Map<string, ProfileRuntimeCfg>();
  for (const row of profileRows ?? []) {
    const rawSettings = (row.studio_settings || {}) as Record<string, any>;
    const rawPreset = rawSettings.compressionPreset as CompressionPreset;
    profileMap.set(row.id, {
      queue_paused: Boolean(row.queue_paused),
      concurrency_limit: Math.min(
        GLOBAL_MAX_CONCURRENT,
        Math.max(1, Number(row.concurrency_limit ?? 2))
      ),
      autoPublishOnReady:
        rawSettings.autoPublishOnReady === undefined
          ? true
          : Boolean(rawSettings.autoPublishOnReady),
      compressionPreset: VALID_COMPRESSION_PRESETS.has(rawPreset)
        ? rawPreset
        : 'balanced',
      defaultViewerConfig: rawSettings.defaultViewerConfig || null,
    });
  }

  // ---- Stage 1: Poll active `processing` tasks already running on the generation service ----
  const { data: activeRows, error: activeErr } = await admin
    .from('products')
    .select('*')
    .in('status', ['queued', 'processing'])
    .not('task_id', 'is', null);

  if (activeErr) {
    console.error('[worker] active query error', activeErr.message);
    return 0;
  }

  let globalActiveCount = 0;
  const activePerUser = new Map<string, number>();

  for (const p of (activeRows ?? []) as Product[]) {
    if (!p.task_id) continue;
    const pCfg = profileMap.get(p.user_id);
    try {
      const task = await getTask(p.task_id);

      if (task.status === 'queued' || task.status === 'running') {
        globalActiveCount++;
        activePerUser.set(p.user_id, (activePerUser.get(p.user_id) ?? 0) + 1);
        const nextProgress = Math.min(
          99,
          Math.max(5, Number(task.progress ?? 10))
        );
        if (nextProgress !== (p.progress ?? 0) || p.error_message) {
          // Clear any temporary "taking longer" notice as soon as status checks recover
          await admin
            .from('products')
            .update({ progress: nextProgress, error_message: null })
            .eq('id', p.id);
        }
        continue;
      }

      if (TERMINAL_FAILURE.has(task.status)) {
        await admin
          .from('products')
          .update({
            status: 'failed',
            progress: 0,
            // Never store raw provider errors — translate to friendly language
            error_message: toFriendlyError(
              task.error?.message ||
                `generation ended with status "${task.status}"`
            ),
            updated_at: new Date().toISOString(),
          })
          .eq('id', p.id);
        processed++;
        continue;
      }

      const glbSourceUrl =
        task.output?.pbr_model_url ||
        task.output?.model_url ||
        task.output?.base_model_url;

      if (task.status === 'success' && glbSourceUrl) {
        const rawGlb = await downloadBuffer(glbSourceUrl);
        const preset: CompressionPreset = pCfg?.compressionPreset ?? 'balanced';
        const comp = compressGlbBuffer(rawGlb, preset);
        console.log(
          `[worker] compressed ${p.id} [${preset}]: ${(comp.originalBytes / 1048576).toFixed(2)} MB -> ${(comp.compressedBytes / 1048576).toFixed(2)} MB (saved ${comp.savedPercent}%)`
        );

        const modelPath = `${p.user_id}/${p.id}/model.glb`;
        const modelUrl = await saveFile(
          modelPath,
          comp.buffer,
          'model/gltf-binary'
        );

        let previewUrl = p.preview_url;
        if (task.output?.rendered_image_url) {
          const img = await downloadBuffer(task.output.rendered_image_url);
          const { ext, mime } = detectImageFormat(
            task.output.rendered_image_url
          );
          const previewPath = `${p.user_id}/${p.id}/preview.${ext}`;
          previewUrl = await saveFile(previewPath, img, mime);
        }

        const hasExistingViewerCfg =
          p.viewer_config && Object.keys(p.viewer_config).length > 0;

        await admin
          .from('products')
          .update({
            status: 'ready',
            progress: 100,
            model_url: `${modelUrl}?v=${Date.now()}`,
            model_size_bytes: comp.compressedBytes,
            original_size_bytes: comp.originalBytes,
            preview_url: previewUrl,
            published: pCfg ? pCfg.autoPublishOnReady : true,
            ...(hasExistingViewerCfg || !pCfg?.defaultViewerConfig
              ? {}
              : { viewer_config: pCfg.defaultViewerConfig }),
            error_message: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', p.id);
        console.log(`[worker] product ${p.id} is ready`);
        processed++;
      }
    } catch (e) {
      globalActiveCount++;
      activePerUser.set(p.user_id, (activePerUser.get(p.user_id) ?? 0) + 1);
      const rawMsg = e instanceof Error ? e.message : String(e);
      console.error(`[worker] error polling ${p.id}:`, rawMsg);
      // Show a calm "taking a little longer" notice instead of a technical error
      if (
        p.status === 'processing' &&
        isServiceIssue(rawMsg) &&
        p.error_message !== SERVICE_DELAY_NOTICE
      ) {
        await admin
          .from('products')
          .update({ error_message: SERVICE_DELAY_NOTICE })
          .eq('id', p.id);
      }
    }
  }

  // ---- Stage 2: Dispatch waiting `queued` products respecting per-user concurrency ----
  const globalSlots =
    Date.now() < creditBackoffUntil
      ? 0
      : Math.max(0, GLOBAL_MAX_CONCURRENT - globalActiveCount);

  // While the studio is backing off, make sure every waiting item explains why
  if (Date.now() < creditBackoffUntil) {
    await admin
      .from('products')
      .update({ error_message: SERVICE_WAIT_NOTICE })
      .eq('status', 'queued')
      .is('task_id', null)
      .is('error_message', null);
  }

  if (globalSlots > 0) {
    const { data: waitingRows } = await admin
      .from('products')
      .select('*')
      .eq('status', 'queued')
      .is('task_id', null)
      .order('updated_at', { ascending: true })
      .limit(25);

    let dispatchedThisTick = 0;

    for (const p of (waitingRows ?? []) as Product[]) {
      if (dispatchedThisTick >= globalSlots) break;

      const uCfg = profileMap.get(p.user_id) ?? {
        queue_paused: false,
        concurrency_limit: 2,
        autoPublishOnReady: true,
        compressionPreset: 'balanced' as CompressionPreset,
        defaultViewerConfig: null,
      };
      if (uCfg.queue_paused) continue;

      const userInFlight = activePerUser.get(p.user_id) ?? 0;
      if (userInFlight >= uCfg.concurrency_limit) continue;

      // Re-verify row is still `queued` (in case user clicked Stop Queue concurrently)
      const { data: fresh } = await admin
        .from('products')
        .select('status')
        .eq('id', p.id)
        .single();
      if (fresh?.status !== 'queued') continue;

      try {
        const hostedImg = await ensureHostedSourceImage(p);
        const opts = {
          ...DEFAULT_OPTIONS,
          ...(p.options || {}),
        };
        const taskId = await createImageToModelTask(hostedImg, opts);

        await admin
          .from('products')
          .update({
            original_image: hostedImg,
            task_id: taskId,
            status: 'processing',
            progress: 5,
            credits_used: (p.credits_used ?? 0) + 1,
            error_message: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', p.id);

        activePerUser.set(p.user_id, userInFlight + 1);
        dispatchedThisTick++;
        console.log(
          `[worker] dispatched queued product ${p.id} -> task ${taskId}`
        );
        processed++;
      } catch (err: any) {
        const msg =
          err instanceof Error ? err.message : 'Failed to start generation.';
        console.error(`[worker] dispatch failed for ${p.id}:`, msg);

        if (isServiceIssue(msg)) {
          // Platform-side problem (capacity / account / connectivity): NOT the
          // user's fault. Keep the product safely `queued` with a calm notice and
          // retry automatically after a short back-off instead of failing it.
          await admin
            .from('products')
            .update({ error_message: SERVICE_WAIT_NOTICE })
            .eq('id', p.id)
            .eq('status', 'queued');
          creditBackoffUntil =
            Date.now() + (isCapacityExhausted(msg) ? 3 * 60 * 1000 : 60 * 1000);
          processed++;
          break;
        }

        await admin
          .from('products')
          .update({
            status: 'failed',
            progress: 0,
            error_message: toFriendlyError(msg),
            updated_at: new Date().toISOString(),
          })
          .eq('id', p.id);
        processed++;
      }
    }
  }

  return processed;
}
