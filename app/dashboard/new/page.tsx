'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  authFetch,
  createClient,
  handleUnauthorizedRedirect,
} from '@/lib/supabase/client';
import { MODEL_CHOICES } from '@/lib/types';
import { useStudio } from '@/components/studio/StudioContext';

export default function NewProduct() {
  const router = useRouter();
  const { profile, refreshAll, upsertProducts, showPausedNotice } = useStudio();
  const [, setUserEmail] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [model, setModel] = useState(MODEL_CHOICES[0].value);
  const [quality, setQuality] = useState<'standard' | 'detailed' | 'extreme'>(
    'standard'
  );
  const [pbr, setPbr] = useState(true);
  const [faceLimit, setFaceLimit] = useState('');
  const [autofix, setAutofix] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const d = profile.settings.defaultOptions;
    if (!d) return;
    if (d.pbr !== undefined) setPbr(d.pbr);
    if (d.texture_quality) setQuality(d.texture_quality);
    if (d.face_limit) setFaceLimit(String(d.face_limit));
  }, [profile.settings.defaultOptions]);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.replace('/login');
        return;
      }
      setUserEmail(data.session.user.email ?? null);
    });
  }, [router]);

  useEffect(() => {
    if (!file) {
      setPreviewSrc(null);
      return;
    }
    const u = URL.createObjectURL(file);
    setPreviewSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!file) {
      setError('Please choose a clean product photograph.');
      return;
    }
    setLoading(true);

    const options: Record<string, unknown> = {
      model,
      texture: true,
      pbr,
      texture_quality: quality,
      enable_image_autofix: autofix,
    };
    if (faceLimit) {
      const n = parseInt(faceLimit, 10);
      if (!isNaN(n)) options.face_limit = n;
    }

    const fd = new FormData();
    fd.append('image', file);
    fd.append('name', name || 'Untitled specimen');
    fd.append('options', JSON.stringify(options));

    const res = await authFetch('/api/products', { method: 'POST', body: fd });
    setLoading(false);

    if (res.status === 401) {
      await handleUnauthorizedRedirect(router);
      return;
    }

    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? 'Upload failed.');
      return;
    }
    const { product, queuePaused } = await res.json();
    if (product) upsertProducts(product);
    refreshAll();
    if (queuePaused ?? profile.queue_paused) showPausedNotice(1);
    router.push(`/dashboard/products/${product.id}`);
  }

  return (
    <div className="text-[#0C0C0D]">
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#E04F33]">
              Single Specimen · Direct Reconstruction
            </span>
            <h1 className="mt-2 font-serif text-4xl leading-[1.06] text-[#0C0C0D] sm:text-5xl">
              Bring a single object{' '}
              <span className="italic text-[#E04F33]">into light.</span>
            </h1>
            <p className="mt-2 text-sm text-[#0C0C0D]/60">
              Upload one clean, centered product photograph—or{' '}
              <Link
                href="/dashboard/stores"
                className="font-medium text-[#0C0C0D] underline decoration-[#E04F33] underline-offset-4 hover:text-[#E04F33]"
              >
                connect your storefront
              </Link>{' '}
              to sync an entire catalog automatically.
            </p>
          </div>
        </div>

        <form
          onSubmit={onSubmit}
          className="mt-8 grid gap-8 rounded-[28px] border border-[#0C0C0D]/10 bg-white p-6 shadow-[0_20px_60px_-35px_rgba(12,12,13,0.12)] sm:p-8 md:grid-cols-12"
        >
          {/* Left Photo Pedestal */}
          <div className="md:col-span-5">
            <label className="group relative flex aspect-square cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[22px] border border-dashed border-[#0C0C0D]/20 bg-[#F3F1EC] p-6 text-center transition hover:border-[#0C0C0D]">
              {previewSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewSrc}
                  alt="Selected specimen"
                  className="h-full w-full object-contain"
                />
              ) : (
                <div>
                  <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-white font-serif text-xl italic text-[#0C0C0D] shadow-sm">
                    3d
                  </div>
                  <p className="mt-3 text-xs font-medium text-[#0C0C0D]">
                    Click to select 2D photo
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-[#0C0C0D]/45">
                    PNG · JPG · WEBP (Clean background ideal)
                  </p>
                </div>
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>
          </div>

          {/* Right Configuration */}
          <div className="flex flex-col justify-between space-y-4 md:col-span-7">
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/60">
                  Specimen Title
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Sculpted Leather Lounge Chair"
                  className="w-full rounded-xl border border-[#0C0C0D]/15 bg-[#FAF9F6] px-4 py-3 text-sm outline-none transition focus:border-[#0C0C0D] focus:bg-white"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/60">
                    3D Quality
                  </label>
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full rounded-xl border border-[#0C0C0D]/15 bg-[#FAF9F6] px-3.5 py-3 text-xs outline-none focus:border-[#0C0C0D] focus:bg-white"
                  >
                    {MODEL_CHOICES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/60">
                    Texture Fidelity
                  </label>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as any)}
                    className="w-full rounded-xl border border-[#0C0C0D]/15 bg-[#FAF9F6] px-3.5 py-3 text-xs outline-none focus:border-[#0C0C0D] focus:bg-white"
                  >
                    <option value="standard">Standard</option>
                    <option value="detailed">Detailed PBR</option>
                    <option value="extreme">Extreme 4K</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/60">
                  Polygon Cap (Optional)
                </label>
                <input
                  type="number"
                  value={faceLimit}
                  onChange={(e) => setFaceLimit(e.target.value)}
                  placeholder="e.g. 12000 (lower = ultra-light web delivery)"
                  className="w-full rounded-xl border border-[#0C0C0D]/15 bg-[#FAF9F6] px-4 py-2.5 text-xs outline-none focus:border-[#0C0C0D] focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap gap-6 pt-1 text-xs text-[#0C0C0D]/75">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={pbr}
                    onChange={(e) => setPbr(e.target.checked)}
                    className="accent-[#0C0C0D]"
                  />
                  Physically Based (PBR) Materials
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={autofix}
                    onChange={(e) => setAutofix(e.target.checked)}
                    className="accent-[#0C0C0D]"
                  />
                  Auto-fix framing &amp; exposure
                </label>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            {profile.queue_paused && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800">
                ❚❚ Your queue is paused — this product will wait in line until you resume it.
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-[#0C0C0D] py-3.5 text-sm font-medium text-[#FAF9F6] transition hover:bg-[#E04F33] disabled:opacity-60"
            >
              {loading
                ? 'Adding to your studio…'
                : 'Reconstruct in 3D →'}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
