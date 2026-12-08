'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authFetch } from '@/lib/supabase/client';
import { useStudio } from './StudioContext';

type Source =
  | { kind: 'gallery'; url: string }
  | { kind: 'file'; file: File; previewUrl: string }
  | { kind: 'link'; url: string };

type Tab = 'gallery' | 'upload' | 'link';

const MAX_BYTES = 15 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

/**
 * Global "Replace product photo" dialog. Lets the user fix a wrongly-detected
 * store image by picking another extracted photo, uploading their own (click,
 * drag & drop or paste), or pasting an image link — and optionally (re)build the
 * 3D model with it right away.
 */
export default function ReplaceImageModal() {
  const {
    replaceTargetId,
    closeReplaceImage,
    products,
    profile,
    upsertProducts,
    showPausedNotice,
  } = useStudio();

  const product = useMemo(
    () => products.find((p) => p.id === replaceTargetId) ?? null,
    [products, replaceTargetId]
  );

  const [tab, setTab] = useState<Tab>('gallery');
  const [source, setSource] = useState<Source | null>(null);
  const [linkInput, setLinkInput] = useState('');
  const [regenerate, setRegenerate] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const alternates = useMemo(() => {
    if (!product) return [] as string[];
    const list = Array.isArray(product.images) ? product.images : [];
    return Array.from(new Set(list)).filter((u) => u && u !== product.original_image);
  }, [product]);

  // Reset every time the dialog opens for a product
  useEffect(() => {
    if (!replaceTargetId) return;
    setSource(null);
    setLinkInput('');
    setError(null);
    setSaving(false);
    setDragOver(false);
  }, [replaceTargetId]);

  useEffect(() => {
    if (!product) return;
    setTab(alternates.length > 0 ? 'gallery' : 'upload');
    setRegenerate(product.status !== 'ready');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replaceTargetId]);

  // Revoke object URLs for uploaded previews
  useEffect(() => {
    return () => {
      if (source?.kind === 'file') URL.revokeObjectURL(source.previewUrl);
    };
  }, [source]);

  const acceptFile = useCallback((file: File | null | undefined) => {
    setError(null);
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setError('Please choose a JPG, PNG, WebP or AVIF image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('That photo is larger than 15 MB. Please use a smaller file.');
      return;
    }
    setSource({ kind: 'file', file, previewUrl: URL.createObjectURL(file) });
    setTab('upload');
  }, []);

  // Esc to close + paste an image from the clipboard
  useEffect(() => {
    if (!replaceTargetId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) closeReplaceImage();
    };
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items || []).find((i) =>
        i.type.startsWith('image/')
      );
      if (item) {
        e.preventDefault();
        acceptFile(item.getAsFile());
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, [replaceTargetId, saving, closeReplaceImage, acceptFile]);

  if (!replaceTargetId || !product) return null;

  const isProcessing = product.status === 'processing';
  const isQueued = product.status === 'queued';
  const isReady = product.status === 'ready';
  const willQueue = isProcessing || (!isQueued && regenerate);

  const previewSrc =
    source?.kind === 'file'
      ? source.previewUrl
      : source?.kind === 'gallery' || source?.kind === 'link'
        ? source.url
        : null;

  function applyLink() {
    setError(null);
    const v = linkInput.trim();
    if (!/^https?:\/\/\S+$/i.test(v)) {
      setError('Paste a full image link starting with http:// or https://');
      return;
    }
    setSource({ kind: 'link', url: v });
  }

  async function save() {
    if (!product || !source) return;
    setSaving(true);
    setError(null);
    try {
      const regen = isProcessing ? true : isQueued ? false : regenerate;
      let res: Response;
      if (source.kind === 'file') {
        const fd = new FormData();
        fd.append('image', source.file);
        fd.append('regenerate', regen ? '1' : '0');
        res = await authFetch(`/api/products/${product.id}/image`, {
          method: 'POST',
          body: fd,
        });
      } else {
        res = await authFetch(`/api/products/${product.id}/image`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: source.url, regenerate: regen }),
        });
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'We could not save this photo. Please try again.');
        setSaving(false);
        return;
      }
      if (json.product) upsertProducts(json.product);
      closeReplaceImage();
      if (json.queued && json.queuePaused) showPausedNotice(1);
    } catch {
      setError('We could not save this photo. Please check your connection and try again.');
      setSaving(false);
    }
  }

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'gallery', label: 'Store photos', badge: alternates.length },
    { id: 'upload', label: 'Upload' },
    { id: 'link', label: 'Image link' },
  ];

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/50 backdrop-blur-[3px] sm:items-center sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) closeReplaceImage();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="replace-photo-title"
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[26px] border border-[var(--st-border)] bg-[var(--st-surface)] text-[var(--st-ink)] shadow-[0_30px_90px_rgba(0,0,0,0.4)] sm:rounded-[26px]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--st-border)] px-5 py-4 sm:px-7">
          <div className="min-w-0">
            <h2 id="replace-photo-title" className="text-lg font-semibold tracking-tight">
              Replace product photo
            </h2>
            <p className="mt-0.5 truncate text-xs opacity-60">
              {product.name || 'Untitled product'} — picked the wrong image? Choose the right one.
            </p>
          </div>
          <button
            type="button"
            onClick={closeReplaceImage}
            disabled={saving}
            aria-label="Close"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--st-border)] text-sm transition hover:border-[#E04F33] hover:text-[#E04F33]"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7" data-lenis-prevent>
          {/* Before / After */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Current photo', src: product.original_image, empty: 'No photo' },
              { label: 'New photo', src: previewSrc, empty: 'Choose a photo below' },
            ].map((box, i) => (
              <div key={box.label}>
                <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] opacity-55">
                  {box.label}
                </div>
                <div
                  className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl border bg-[var(--st-pedestal)] p-3 ${
                    i === 1 && box.src
                      ? 'border-[#E04F33] ring-2 ring-[#E04F33]/20'
                      : 'border-[var(--st-border)]'
                  }`}
                >
                  {box.src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={box.src}
                      alt={box.label}
                      className={`max-h-full max-w-full object-contain ${i === 0 && previewSrc ? 'opacity-60 grayscale-[30%]' : ''}`}
                      onError={(e) => {
                        if (i === 1 && source?.kind === 'link') {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                          setError("We can't preview that link. It may still work — or upload the file instead.");
                        }
                      }}
                    />
                  ) : (
                    <span className="px-3 text-center text-xs opacity-45">{box.empty}</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Tabs */}
          <div className="mt-5 flex gap-1 rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] p-1 text-xs">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 font-medium transition ${
                  tab === t.id ? 'bg-[#0C0C0D] text-[#FAF9F6]' : 'opacity-70 hover:opacity-100'
                }`}
              >
                {t.label}
                {typeof t.badge === 'number' && t.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 font-mono text-[10px] ${
                      tab === t.id ? 'bg-white/20' : 'bg-[var(--st-surface)]'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="mt-4 min-h-[150px]">
            {tab === 'gallery' &&
              (alternates.length > 0 ? (
                <>
                  <p className="mb-2.5 text-xs opacity-60">
                    Other photos we found for this product. Tap the one that shows the product clearly.
                  </p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {alternates.map((url) => {
                      const active = source?.kind === 'gallery' && source.url === url;
                      return (
                        <button
                          key={url}
                          type="button"
                          onClick={() => {
                            setError(null);
                            setSource({ kind: 'gallery', url });
                          }}
                          className={`relative aspect-square overflow-hidden rounded-xl border bg-[var(--st-pedestal)] p-1.5 transition ${
                            active
                              ? 'border-[#E04F33] ring-2 ring-[#E04F33]/30'
                              : 'border-[var(--st-border)] hover:border-[#E04F33]/60'
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt="" loading="lazy" className="h-full w-full object-contain" />
                          {active && (
                            <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[#E04F33] text-[10px] text-white">
                              ✓
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="rounded-2xl border border-dashed border-[var(--st-border)] p-6 text-center text-xs opacity-65">
                  We didn’t find any other photos for this product.
                  <br />
                  <button type="button" onClick={() => setTab('upload')} className="mt-2 font-semibold text-[#E04F33] underline">
                    Upload your own photo instead
                  </button>
                </div>
              ))}

            {tab === 'upload' && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  acceptFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-9 text-center transition ${
                  dragOver
                    ? 'border-[#E04F33] bg-[#E04F33]/[0.06]'
                    : 'border-[var(--st-border)] hover:border-[#E04F33]/60'
                }`}
              >
                <span className="text-2xl">⇪</span>
                <div className="mt-2 text-sm font-semibold">
                  {source?.kind === 'file' ? source.file.name : 'Drop a photo here or click to browse'}
                </div>
                <div className="mt-1 text-[11px] opacity-55">
                  JPG, PNG, WebP or AVIF · up to 15 MB · you can also paste with Ctrl/⌘ + V
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  className="hidden"
                  onChange={(e) => {
                    acceptFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>
            )}

            {tab === 'link' && (
              <div>
                <p className="mb-2.5 text-xs opacity-60">
                  Paste a direct link to the product photo (right-click the image on your store → “Copy image address”).
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyLink();
                    }}
                    placeholder="https://yourstore.com/images/product.jpg"
                    className="min-w-0 flex-1 rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5 text-xs outline-none focus:border-[#E04F33]"
                  />
                  <button
                    type="button"
                    onClick={applyLink}
                    className="rounded-xl border border-[var(--st-border)] px-4 py-2.5 text-xs font-semibold transition hover:border-[#E04F33] hover:text-[#E04F33]"
                  >
                    Preview
                  </button>
                </div>
              </div>
            )}
          </div>

          <p className="mt-4 rounded-xl bg-[var(--st-pedestal)] px-3.5 py-2.5 text-[11px] leading-relaxed opacity-75">
            <strong>Best results:</strong> one product only, plain light background, whole item visible, sharp and well lit.
          </p>

          {/* Rebuild option */}
          <div className="mt-4">
            {isProcessing ? (
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-700">
                This product is being turned into 3D right now. Saving will <strong>restart</strong> it with the new photo.
              </div>
            ) : isQueued ? (
              <div className="rounded-2xl border border-[var(--st-border)] px-4 py-3 text-xs opacity-80">
                This product is already waiting in the queue — it will use the new photo when it starts.
              </div>
            ) : (
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--st-border)] px-4 py-3 text-xs">
                <input
                  type="checkbox"
                  checked={regenerate}
                  onChange={(e) => setRegenerate(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#E04F33]"
                />
                <span>
                  <span className="font-semibold">
                    {isReady ? 'Also rebuild the 3D model with this photo' : 'Turn into 3D with this photo right away'}
                  </span>
                  <span className="mt-0.5 block opacity-60">
                    {isReady
                      ? 'Your current 3D model stays live until the new one is ready.'
                      : 'Adds it to your queue as soon as you save.'}
                  </span>
                </span>
              </label>
            )}
            {willQueue && profile.queue_paused && (
              <p className="mt-2 text-[11px] text-amber-700">
                ❚❚ Your queue is paused — it will wait in line until you resume.
              </p>
            )}
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600" role="alert">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-[var(--st-border)] px-5 py-4 sm:flex-row sm:justify-end sm:px-7">
          <button
            type="button"
            onClick={closeReplaceImage}
            disabled={saving}
            className="rounded-full border border-[var(--st-border)] px-5 py-2.5 text-xs font-medium transition hover:border-[#E04F33]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!source || saving}
            className="rounded-full bg-[#0C0C0D] px-6 py-2.5 text-xs font-semibold text-[#FAF9F6] transition hover:bg-[#E04F33] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving
              ? 'Saving…'
              : willQueue
                ? isProcessing
                  ? 'Save & restart 3D'
                  : isReady
                    ? 'Save & rebuild 3D'
                    : 'Save & turn into 3D'
                : 'Save photo'}
          </button>
        </div>
      </div>
    </div>
  );
}
