'use client';

import { useEffect, useState } from 'react';
import { getPublicOrigin } from '@/lib/site';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  authFetch,
  createClient,
  handleUnauthorizedRedirect,
} from '@/lib/supabase/client';
import {
  COMPRESSION_PRESETS,
  MODEL_CHOICES,
  formatModelBytes,
  normalizeModelTier,
  type CompressionPreset,
  type Product,
  type ViewerConfig,
} from '@/lib/types';
import { useStudio } from './studio/StudioContext';
import EmbedPanel from './EmbedPanel';
import { describeProductIssue, isWaitingOnService } from '@/lib/friendly-errors';

const STATUS_STYLES: Record<string, string> = {
  imported: 'border-[var(--st-border)] bg-[var(--st-pedestal)] opacity-75',
  queued: 'border-amber-500/35 bg-amber-500/12 text-amber-600',
  processing: 'border-[#E04F33]/35 bg-[#E04F33]/12 text-[#E04F33]',
  ready: 'border-emerald-600/30 bg-emerald-500/12 text-emerald-600',
  failed: 'border-red-400/40 bg-red-500/12 text-red-500',
};

export default function ProductView({ productId }: { productId: string }) {
  const router = useRouter();
  const {
    products: studioProducts,
    profile,
    refreshAll,
    upsertProducts,
    removeProducts,
    runQueueAction,
    openReplaceImage,
  } = useStudio();

  const [product, setProduct] = useState<Product | null>(null);
  const [origin, setOrigin] = useState('');
  const [notFoundErr, setNotFoundErr] = useState(false);

  const [deleting, setDeleting] = useState(false);
  const [queueing, setQueueing] = useState(false);
  const [showRegenerate, setShowRegenerate] = useState(false);

  // Compression controls
  const [compressPreset, setCompressPreset] =
    useState<CompressionPreset>('balanced');
  const [compressing, setCompressing] = useState(false);
  const [compressNotice, setCompressNotice] = useState<string | null>(null);

  const [model, setModel] = useState(MODEL_CHOICES[0].value);
  const [quality, setQuality] = useState<'standard' | 'detailed' | 'extreme'>(
    'standard'
  );
  const [autofix, setAutofix] = useState(false);

  useEffect(() => {
    setOrigin(getPublicOrigin());
  }, []);

  useEffect(() => {
    const saved = profile.settings.compressionPreset;
    if (saved && saved !== 'off') {
      setCompressPreset(saved);
    }
  }, [profile.settings.compressionPreset]);

  // Keep local `product` automatically synchronized with live StudioContext updates (Realtime + Queue ticks)
  useEffect(() => {
    const match = studioProducts.find((p) => p.id === productId);
    if (match) {
      setProduct((prev) => (prev ? { ...prev, ...match } : match));
    }
  }, [studioProducts, productId]);

  useEffect(() => {
    if (!productId) return;
    const supabase = createClient();
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) {
        router.replace('/login');
        return;
      }
      const res = await authFetch(`/api/products/${productId}`);
      if (res.status === 401) {
        await handleUnauthorizedRedirect(router);
        return;
      }
      if (!res.ok) {
        setNotFoundErr(true);
        return;
      }
      const json = await res.json();
      if (json.product) {
        setProduct(json.product);
        upsertProducts(json.product);
        if (json.product?.options?.model) setModel(normalizeModelTier(json.product.options.model));
        if (json.product?.options?.texture_quality) {
          setQuality(json.product.options.texture_quality);
        }
        if (json.product?.options?.enable_image_autofix) {
          setAutofix(Boolean(json.product.options.enable_image_autofix));
        }
        // Backfill missing byte size for legacy ready models so storage card displays exact MB
        if (
          json.product.status === 'ready' &&
          json.product.model_url &&
          json.product.model_size_bytes == null
        ) {
          authFetch('/api/products/compress')
            .then(() => authFetch(`/api/products/${productId}`))
            .then((r) => (r.ok ? r.json() : null))
            .then((fresh) => {
              if (fresh?.product) {
                setProduct(fresh.product);
                upsertProducts(fresh.product);
              }
            })
            .catch(() => {});
        }
      }
    });
  }, [productId, router, upsertProducts]);

  // Fast 2.5s direct poll while queued or processing so progress bar moves fluidly
  useEffect(() => {
    if (
      !product ||
      (product.status !== 'queued' && product.status !== 'processing')
    ) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await authFetch(`/api/products/${product.id}`);
        if (res.ok) {
          const json = await res.json();
          if (json.product) {
            setProduct(json.product);
            upsertProducts(json.product);
          }
        }
      } catch {
        /* ignore transient errors */
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [product, upsertProducts]);

  async function handleGenerateNow(regenerate = false) {
    if (!product) return;
    setQueueing(true);
    setCompressNotice(null);

    // Optimistic local state update so UI transitions on the exact click frame
    setProduct((prev) =>
      prev
        ? {
            ...prev,
            status: 'queued',
            progress: 0,
            task_id: null,
            error_message: null,
          }
        : prev
    );

    const ok = await runQueueAction({
      action: 'enqueue',
      regenerate,
      productIds: [product.id],
      options: {
        model,
        texture: true,
        pbr: true,
        texture_quality: quality,
        face_limit: profile.settings.defaultOptions?.face_limit ?? 45000,
        enable_image_autofix: autofix,
      },
    });
    setQueueing(false);
    setShowRegenerate(false);

    if (ok) {
      const r = await authFetch(`/api/products/${product.id}`);
      if (r.ok) {
        const j = await r.json();
        if (j.product) {
          setProduct(j.product);
          upsertProducts(j.product);
        }
      }
    }
  }

  async function handleStopQueued() {
    if (!product) return;
    setQueueing(true);
    setProduct((prev) =>
      prev ? { ...prev, status: 'imported', progress: 0, task_id: null } : prev
    );
    await runQueueAction({
      action: 'stop',
      productIds: [product.id],
    });
    setQueueing(false);
  }

  async function handleCompressModel() {
    if (!product) return;
    setCompressing(true);
    setCompressNotice(null);
    try {
      const res = await authFetch('/api/products/compress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          preset: compressPreset,
          force: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCompressNotice(json.error || 'Compression failed.');
      } else if (Array.isArray(json.products) && json.products[0]) {
        const updated = json.products[0] as Product;
        setProduct(updated);
        upsertProducts(updated);
        if (json.savedBytes > 0) {
          setCompressNotice(
            `Compressed to ${formatModelBytes(updated.model_size_bytes)} (saved ${formatModelBytes(json.savedBytes)})!`
          );
        } else {
          setCompressNotice(
            `Model is already compact (${formatModelBytes(updated.model_size_bytes)}).`
          );
        }
      }
    } finally {
      setCompressing(false);
    }
  }

  async function handleTogglePublished() {
    if (!product) return;
    const nextPub = product.published === false ? true : false;
    setProduct((prev) => (prev ? { ...prev, published: nextPub } : prev));
    const res = await authFetch(`/api/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ published: nextPub }),
    });
    if (res.ok) {
      const j = await res.json();
      if (j.product) {
        setProduct(j.product);
        upsertProducts(j.product);
      }
    }
  }

  async function handleSelectGalleryImage(imgUrl: string) {
    if (!product || imgUrl === product.original_image) return;
    setProduct((prev) => (prev ? { ...prev, original_image: imgUrl } : prev));
    const res = await authFetch(`/api/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ original_image: imgUrl }),
    });
    if (res.ok) {
      const j = await res.json();
      if (j.product) {
        setProduct(j.product);
        upsertProducts(j.product);
      }
    }
  }

  async function handleDelete() {
    if (!product) return;
    setDeleting(true);
    const res = await authFetch(`/api/products/${product.id}`, {
      method: 'DELETE',
    });
    setDeleting(false);
    if (res.ok) {
      removeProducts([product.id]);
      refreshAll();
      router.push('/dashboard/catalog');
    }
  }

  if (notFoundErr) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="font-serif text-2xl">Specimen not found.</p>
        <Link
          href="/dashboard/catalog"
          className="mt-4 inline-block text-xs font-medium underline decoration-[#E04F33] underline-offset-4"
        >
          ← Back to Spatial Catalog
        </Link>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="grid min-h-[60vh] place-items-center font-mono text-xs uppercase tracking-[0.18em] opacity-50">
        Loading specimen studio…
      </div>
    );
  }

  const embedUrl = origin
    ? `${origin}/embed/${product.id}`
    : `/embed/${product.id}`;

  const storeAutoEmbedUrl =
    product.store_id && origin
      ? `${origin}/embed/store/${product.store_id}?external_id=${encodeURIComponent(
          product.external_id || ''
        )}&handle=${encodeURIComponent(
          product.external_handle || ''
        )}&sku=${encodeURIComponent(product.sku || '')}`
      : undefined;

  const isReady = product.status === 'ready';
  const isFailed = product.status === 'failed';
  const isImported = product.status === 'imported';
  const isQueued = product.status === 'queued';
  const isProcessing = product.status === 'processing';
  const isPublished = product.published !== false;

  const gallery =
    Array.isArray(product.images) && product.images.length > 0
      ? product.images
      : product.original_image
        ? [product.original_image]
        : [];

  const hasStoreMeta = Boolean(
    product.external_id ||
      product.external_handle ||
      product.sku ||
      product.product_url
  );

  const pct = Math.min(99, Math.max(5, Number(product.progress ?? 10)));
  const issue = describeProductIssue(product);
  const pausedWhileQueued = isQueued && profile.queue_paused;
  const waitingOnStudio = isWaitingOnService(product);

  const curBytes = Number(product.model_size_bytes || 0);
  const origBytes = Number(product.original_size_bytes || 0);
  const savedPct =
    origBytes > 0 && curBytes > 0 && origBytes > curBytes
      ? Math.round(((origBytes - curBytes) / origBytes) * 100)
      : 0;
  const canCompressFurther = curBytes === 0 || curBytes > 12 * 1024 * 1024;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/dashboard/catalog"
            className="font-mono text-xs opacity-60 transition hover:opacity-100"
          >
            ← Spatial Catalog
          </Link>
          {(isQueued || isProcessing) && (
            <Link
              href="/dashboard/queue"
              className="rounded-full border border-[#E04F33]/35 bg-[#E04F33]/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#E04F33] transition hover:bg-[#E04F33] hover:text-white"
            >
              ● Live in Queue Center →
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isReady && (
            <button
              type="button"
              onClick={() => setShowRegenerate((v) => !v)}
              className="rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-3.5 py-1.5 text-xs font-medium transition hover:border-[#E04F33]"
            >
              {showRegenerate ? 'Hide Regenerate' : '↻ Regenerate 3D'}
            </button>
          )}
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="text-xs opacity-50 transition hover:text-red-500 hover:opacity-100 disabled:opacity-30"
          >
            {deleting ? 'Deleting…' : 'Delete Specimen'}
          </button>
        </div>
      </div>

      {/* Specimen Title + Publish Control */}
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E04F33]">
            Specimen Studio · Brand &amp; Embed
          </span>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="break-words font-serif text-3xl leading-[1.08] sm:text-5xl">
              {product.name ?? 'Untitled specimen'}
            </h1>
            <span
              className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[10px] uppercase tracking-wider ${
                STATUS_STYLES[product.status] ??
                'border-[var(--st-border)] bg-[var(--st-pedestal)] opacity-70'
              }`}
            >
              {isProcessing ? `processing ${pct}%` : product.status}
            </span>
          </div>
        </div>

        {isReady && (
          <button
            type="button"
            onClick={handleTogglePublished}
            className={`self-start rounded-full px-4 py-2 font-mono text-[11px] uppercase tracking-[0.12em] transition sm:self-auto ${
              isPublished
                ? 'border border-emerald-600/30 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20'
                : 'border border-amber-500/35 bg-amber-500/12 text-amber-700 hover:bg-amber-500/20'
            }`}
          >
            {isPublished
              ? '● Published on Storefront'
              : '○ Hidden Draft (Click to Publish)'}
          </button>
        )}
      </div>

      {/* Analytics + GLB Compression Telemetry Strip */}
      {isReady && (
        <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-3.5">
            <div className="font-serif text-3xl">
              {(product.embed_views ?? 0).toLocaleString('en-US')}
            </div>
            <div className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] opacity-55">
              Shopper 3D Views
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-3.5">
            <div className="font-serif text-3xl text-[#E04F33]">
              {(product.ar_clicks ?? 0).toLocaleString('en-US')}
            </div>
            <div className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] opacity-55">
              Mobile AR Launches
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="font-serif text-3xl">
                {formatModelBytes(product.model_size_bytes)}
              </div>
              {savedPct > 0 && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-600">
                  −{savedPct}% saved
                </span>
              )}
            </div>
            <div className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] opacity-55">
              {origBytes > curBytes && curBytes > 0
                ? `Compressed from ${formatModelBytes(origBytes)}`
                : '.GLB Cloud Storage Size'}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <select
                value={compressPreset}
                onChange={(e) =>
                  setCompressPreset(e.target.value as CompressionPreset)
                }
                aria-label="Compression preset"
                className="rounded-lg border border-[var(--st-border)] bg-[var(--st-pedestal)] px-2 py-1 font-mono text-[10px] outline-none"
              >
                {COMPRESSION_PRESETS.filter((p) => p.value !== 'off').map(
                  (p) => (
                    <option key={p.value} value={p.value}>
                      {p.value.toUpperCase()} ({p.targetNote})
                    </option>
                  )
                )}
              </select>
              <button
                type="button"
                disabled={compressing}
                onClick={handleCompressModel}
                className={`rounded-lg px-2.5 py-1 font-mono text-[10px] font-semibold transition disabled:opacity-50 ${
                  canCompressFurther
                    ? 'bg-[#E04F33] text-white hover:bg-[#c84127]'
                    : 'border border-[var(--st-border)] bg-[var(--st-pedestal)] hover:border-[#E04F33]'
                }`}
              >
                {compressing
                  ? 'Compressing…'
                  : canCompressFurther
                    ? '⚡ Compress .GLB'
                    : 'Re-optimize'}
              </button>
            </div>
            {compressNotice && (
              <p className="mt-1.5 font-mono text-[10px] text-emerald-600">
                {compressNotice}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Source Image Picker + Store Identity */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
              Source 2D Photograph
            </span>
            <button
              type="button"
              onClick={() => openReplaceImage(product.id)}
              data-testid="replace-photo"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E04F33]/35 bg-[#E04F33]/10 px-3 py-1 text-[11px] font-semibold text-[#E04F33] transition hover:bg-[#E04F33] hover:text-white"
            >
              ⇄ Replace photo
            </button>
          </div>

          {product.original_image ? (
            <button
              type="button"
              onClick={() => openReplaceImage(product.id)}
              className="group/src relative mt-3 flex h-40 w-full items-center justify-center overflow-hidden rounded-2xl bg-[var(--st-pedestal)] p-3"
              aria-label="Replace product photo"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={product.original_image}
                alt="Active source"
                className="max-h-full max-w-full object-contain transition group-hover/src:scale-[1.02] group-hover/src:opacity-60"
              />
              <span className="pointer-events-none absolute inset-x-0 bottom-2 mx-auto w-max rounded-full bg-[#0C0C0D]/85 px-3 py-1 text-[11px] font-medium text-white opacity-0 transition group-hover/src:opacity-100">
                Wrong image? Click to replace
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openReplaceImage(product.id)}
              className="mt-3 flex h-40 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--st-border)] text-xs opacity-70 transition hover:border-[#E04F33] hover:opacity-100"
            >
              <span className="text-lg">⇪</span>
              Add a product photo
            </button>
          )}
          <p className="mt-2 text-[11px] opacity-55">
            Not the right product photo? Replace it with another store image, your own upload, or an image link.
          </p>

          {gallery.length > 1 && (
            <div className="mt-3">
              <p className="mb-1.5 text-[11px] opacity-60">
                Synced gallery ({gallery.length}) — select cleanest studio
                angle:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {gallery.map((imgUrl) => (
                  <button
                    key={imgUrl}
                    type="button"
                    onClick={() => handleSelectGalleryImage(imgUrl)}
                    className={`h-12 w-12 overflow-hidden rounded-xl border bg-[var(--st-pedestal)] p-1 transition ${
                      product.original_image === imgUrl
                        ? 'border-[#E04F33] ring-2 ring-[#E04F33]/30'
                        : 'border-[var(--st-border)] opacity-70 hover:opacity-100'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imgUrl}
                      alt="Variant"
                      className="h-full w-full object-contain"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {hasStoreMeta && (
          <div className="flex flex-col justify-between rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5 text-xs">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
                Synced Storefront Identity
              </div>
              <dl className="mt-3 space-y-2.5">
                {product.external_id && (
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--st-border)] pb-2">
                    <span className="opacity-55">Product ID</span>
                    <code className="max-w-[65%] truncate rounded bg-[var(--st-pedestal)] px-2 py-0.5 font-mono text-[11px]">
                      {product.external_id}
                    </code>
                  </div>
                )}
                {product.sku && (
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--st-border)] pb-2">
                    <span className="opacity-55">SKU</span>
                    <code className="max-w-[65%] truncate rounded bg-[var(--st-pedestal)] px-2 py-0.5 font-mono text-[11px]">
                      {product.sku}
                    </code>
                  </div>
                )}
                {product.external_handle && (
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--st-border)] pb-2">
                    <span className="opacity-55">Handle</span>
                    <code className="max-w-[65%] truncate rounded bg-[var(--st-pedestal)] px-2 py-0.5 font-mono text-[11px]">
                      {product.external_handle}
                    </code>
                  </div>
                )}
                {product.price && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="opacity-55">Price</span>
                    <span className="font-mono font-semibold">
                      {product.price}
                    </span>
                  </div>
                )}
              </dl>
            </div>
            {product.product_url && (
              <a
                href={product.product_url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-block font-mono text-[11px] underline decoration-[#E04F33] underline-offset-4 hover:text-[#E04F33]"
              >
                Open original store page ↗
              </a>
            )}
          </div>
        )}
      </div>

      {/* Regenerate Drawer */}
      {isReady && showRegenerate && (
        <div className="mt-6 rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5 sm:p-6">
          <h3 className="font-serif text-2xl">Regenerate 3D Specimen</h3>
          <p className="mt-1 text-xs opacity-60">
            Choose a cleaner studio angle above or refine parameters below to
            build a fresh 3D model.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5 text-xs"
            >
              {MODEL_CHOICES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              value={quality}
              onChange={(e) => setQuality(e.target.value as any)}
              className="rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5 text-xs"
            >
              <option value="standard">Standard texture</option>
              <option value="detailed">Detailed PBR</option>
              <option value="extreme">Extreme 4K</option>
            </select>
          </div>
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs opacity-80">
            <input
              type="checkbox"
              checked={autofix}
              onChange={(e) => setAutofix(e.target.checked)}
              className="accent-[#E04F33]"
            />
            Auto-fix framing &amp; lighting on source photo
          </label>
          <button
            type="button"
            disabled={queueing}
            onClick={() => handleGenerateNow(true)}
            className="mt-4 rounded-full bg-[#0C0C0D] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#E04F33] disabled:opacity-50"
          >
            {queueing ? 'Queueing…' : 'Start Regeneration →'}
          </button>
        </div>
      )}

      {/* Main Studio Body */}
      <div className="mt-7">
        {isReady && product.model_url ? (
          <EmbedPanel
            productId={product.id}
            productName={product.name}
            price={product.price}
            modelUrl={product.model_url}
            previewUrl={product.preview_url ?? undefined}
            embedUrl={embedUrl}
            storeAutoEmbedUrl={storeAutoEmbedUrl}
            initialViewerConfig={product.viewer_config}
            onSavedConfig={(cfg: ViewerConfig) => {
              setProduct((prev) => {
                if (!prev) return prev;
                const next = { ...prev, viewer_config: cfg };
                upsertProducts(next);
                return next;
              });
            }}
          />
        ) : isImported || isFailed ? (
          <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 sm:p-8">
            {isFailed && issue && (
              <div
                role="alert"
                className="mb-6 flex flex-col gap-3 rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-xs text-red-700 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="font-semibold">{issue.title}</div>
                  <div className="mt-1 opacity-85">{issue.message}</div>
                </div>
                {issue.suggestReplacePhoto && (
                  <button
                    type="button"
                    onClick={() => openReplaceImage(product.id)}
                    className="shrink-0 self-start rounded-full bg-red-600 px-4 py-2 text-[11px] font-semibold text-white transition hover:bg-red-700 sm:self-auto"
                  >
                    ⇄ Replace photo
                  </button>
                )}
              </div>
            )}

            <h3 className="font-serif text-3xl">
              {isFailed
                ? 'Retry 3D Reconstruction'
                : 'Ready to lift into three dimensions'}
            </h3>
            <p className="mt-1 text-sm opacity-60">
              Tip: If the photo shows the wrong item, a model or a busy lifestyle
              scene, use <strong>⇄ Replace photo</strong> above to pick a clean
              product-only shot. Models are automatically optimized (~80%
              smaller) before going live.
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] opacity-60">
                  3D Quality
                </label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5 text-xs outline-none focus:border-[#E04F33]"
                >
                  {MODEL_CHOICES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] opacity-60">
                  Texture Fidelity
                </label>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as any)}
                  className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5 text-xs outline-none focus:border-[#E04F33]"
                >
                  <option value="standard">Standard</option>
                  <option value="detailed">Detailed PBR</option>
                  <option value="extreme">Extreme 4K</option>
                </select>
              </div>
            </div>

            <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs opacity-80">
              <input
                type="checkbox"
                checked={autofix}
                onChange={(e) => setAutofix(e.target.checked)}
                className="accent-[#E04F33]"
              />
              Auto-fix input framing &amp; lighting
            </label>

            <button
              onClick={() => handleGenerateNow(false)}
              disabled={queueing}
              className="mt-6 w-full rounded-full bg-[#0C0C0D] px-7 py-3 text-xs font-medium text-[#FAF9F6] transition hover:bg-[#E04F33] disabled:opacity-60 sm:w-auto sm:text-sm"
            >
              {queueing
                ? 'Adding to queue…'
                : isFailed
                  ? 'Retry 3D Reconstruction →'
                  : 'Generate 3D Specimen →'}
            </button>
          </div>
        ) : (
          <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-8 text-center sm:p-12">
            {pausedWhileQueued ? (
              <div className="mx-auto mb-5 grid h-10 w-10 place-items-center rounded-2xl bg-amber-500/15 text-amber-600">❚❚</div>
            ) : (
              <div className="mx-auto mb-5 h-8 w-8 animate-spin rounded-full border-2 border-[var(--st-border)] border-t-[#E04F33]" />
            )}
            <p className="font-serif text-2xl sm:text-3xl">
              {pausedWhileQueued
                ? 'Waiting — your queue is paused'
                : isQueued
                  ? 'Queued in your spatial studio…'
                  : `Building your 3D model (${pct}%)`}
            </p>

            {pausedWhileQueued && (
              <div
                role="status"
                className="mx-auto mt-4 max-w-md rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-left text-xs"
              >
                <p className="opacity-80">
                  This product is safely in line, but it won’t start until you resume
                  the queue. It was paused from the sidebar, Queue Center or Settings.
                </p>
                <button
                  type="button"
                  onClick={() => runQueueAction({ action: 'resume' })}
                  className="mt-3 rounded-full bg-emerald-600 px-4 py-2 text-[11px] font-semibold text-white transition hover:bg-emerald-700"
                >
                  ▶ Resume queue
                </button>
              </div>
            )}

            {!pausedWhileQueued && waitingOnStudio && issue && (
              <div role="status" className="mx-auto mt-4 max-w-md rounded-2xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs">
                <div className="font-semibold">{issue.title}</div>
                <p className="mt-0.5 opacity-75">{issue.message}</p>
              </div>
            )}

            {!isQueued && (
              <div className="mx-auto mt-4 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[var(--st-pedestal)]">
                <div
                  className="h-full rounded-full bg-[#E04F33] transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}

            <p className="mt-3 text-xs opacity-60">
              Most 3D models are ready in 1–3 minutes and are automatically
              optimized (~80% smaller) before going live.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => openReplaceImage(product.id)}
                className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-5 py-2 text-xs font-medium transition hover:border-[#E04F33]"
              >
                ⇄ Wrong photo? Replace
              </button>
              <Link
                href="/dashboard/queue"
                className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-5 py-2 text-xs font-medium transition hover:border-[#E04F33]"
              >
                Open Queue Center →
              </Link>
              <button
                type="button"
                disabled={queueing}
                onClick={handleStopQueued}
                className="rounded-full border border-red-400/35 bg-red-500/10 px-5 py-2 text-xs font-medium text-red-600 hover:bg-red-500/20 disabled:opacity-50"
              >
                {queueing ? 'Stopping…' : '■ Cancel Generation'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
