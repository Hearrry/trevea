'use client';

import { useEffect, useState } from 'react';
import { authFetch } from '@/lib/supabase/client';
import { useStudio } from '@/components/studio/StudioContext';
import {
  COMPRESSION_PRESETS,
  formatModelBytes,
  type CatalogLayoutMode,
  type CompressionPreset,
  type SmoothScrollMode,
  type StudioTheme,
} from '@/lib/types';

export default function StudioSettingsPage() {
  const { products, stores, profile, updateSettings, upsertProducts, refreshProducts } =
    useStudio();

  // Studio Identity & Appearance
  const [studioName, setStudioName] = useState('');
  const [theme, setTheme] = useState<StudioTheme>('alabaster');
  const [smoothScroll, setSmoothScroll] = useState<SmoothScrollMode>('silky');
  const [catalogLayout, setCatalogLayout] =
    useState<CatalogLayoutMode>('grid');
  const [itemsPerPage, setItemsPerPage] = useState<12 | 24 | 48>(24);

  // Queue & Dispatch Preferences
  const [concurrency, setConcurrency] = useState(2);
  const [queuePaused, setQueuePaused] = useState(false);
  const [autoPublishOnReady, setAutoPublishOnReady] = useState(true);
  const [autoQueueNewSyncs, setAutoQueueNewSyncs] = useState(false);

  // Default 3D generation preset + compression
  const [pbr, setPbr] = useState(true);
  const [textureQuality, setTextureQuality] = useState<
    'standard' | 'detailed' | 'extreme'
  >('standard');
  const [geometryQuality, setGeometryQuality] = useState<
    'standard' | 'detailed'
  >('standard');
  const [faceLimit, setFaceLimit] = useState<string>('45000');
  const [compressionPreset, setCompressionPreset] =
    useState<CompressionPreset>('balanced');
  const [storageStats, setStorageStats] = useState<{
    readyCount: number;
    uncompressedCount: number;
    totalCurrentBytes: number;
    totalOriginalBytes: number;
    totalSavedBytes: number;
  } | null>(null);
  const [compressingAll, setCompressingAll] = useState(false);

  // Default Brand Viewer Preset
  const [bgColor, setBgColor] = useState('#F3F1EC');
  const [autoRotate, setAutoRotate] = useState(true);
  const [shadowIntensity, setShadowIntensity] = useState(1);
  const [exposure, setExposure] = useState(1);
  const [environmentPreset, setEnvironmentPreset] = useState<
    'neutral' | 'legacy' | 'warm'
  >('neutral');

  const [saving, setSaving] = useState(false);
  const [applyingAll, setApplyingAll] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setStudioName(profile.studio_name ?? '');
    setTheme(profile.settings.theme ?? 'alabaster');
    setSmoothScroll(profile.settings.smoothScroll ?? 'silky');
    setCatalogLayout(profile.settings.catalogLayout ?? 'grid');
    setItemsPerPage(profile.settings.itemsPerPage ?? 24);
    setConcurrency(profile.concurrency_limit);
    setQueuePaused(profile.queue_paused);
    setAutoPublishOnReady(profile.settings.autoPublishOnReady ?? true);
    setAutoQueueNewSyncs(profile.settings.autoQueueNewSyncs ?? false);
    setCompressionPreset(profile.settings.compressionPreset ?? 'balanced');

    const o = profile.settings.defaultOptions;
    if (o) {
      setPbr(o.pbr ?? true);
      setTextureQuality(o.texture_quality ?? 'standard');
      setGeometryQuality(o.geometry_quality ?? 'standard');
      setFaceLimit(o.face_limit ? String(o.face_limit) : '');
    }

    const v = profile.settings.defaultViewerConfig;
    if (v) {
      setBgColor(v.bgColor ?? '#F3F1EC');
      setAutoRotate(v.autoRotate ?? true);
      setShadowIntensity(v.shadowIntensity ?? 1);
      setExposure(v.exposure ?? 1);
      setEnvironmentPreset(v.environmentPreset ?? 'neutral');
    }
  }, [profile]);

  useEffect(() => {
    authFetch('/api/products/compress')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && typeof j.readyCount === 'number') {
          setStorageStats(j);
          if (j.backfilled > 0) {
            refreshProducts();
          }
        }
      })
      .catch(() => {});
  }, [refreshProducts]);

  async function handleCompressAllExisting() {
    const activePreset =
      compressionPreset === 'off' ? 'balanced' : compressionPreset;
    setCompressingAll(true);
    try {
      const res = await authFetch('/api/products/compress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          allReady: true,
          preset: activePreset,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(json.products) && json.products.length > 0) {
          upsertProducts(json.products);
        }
        const statsRes = await authFetch('/api/products/compress');
        if (statsRes.ok) {
          setStorageStats(await statsRes.json());
        }
        notify(
          json.compressedCount > 0
            ? `Compressed ${json.compressedCount} 3D model(s) — saved ${formatModelBytes(json.savedBytes)} of storage!`
            : 'All ready 3D models are already compressed and storage-optimized.'
        );
      } else {
        notify(json.error || 'Bulk compression failed.');
      }
    } finally {
      setCompressingAll(false);
    }
  }

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3600);
  }

  async function saveAll(applyViewerToAll = false) {
    if (applyViewerToAll) setApplyingAll(true);
    else setSaving(true);

    const payload: Record<string, unknown> = {
      studio_name: studioName,
      concurrency_limit: concurrency,
      queue_paused: queuePaused,
      settings: {
        theme,
        smoothScroll,
        catalogLayout,
        itemsPerPage,
        autoPublishOnReady,
        autoQueueNewSyncs,
        compressionPreset,
        defaultOptions: {
          pbr,
          texture_quality: textureQuality,
          geometry_quality: geometryQuality,
          face_limit: faceLimit ? Number(faceLimit) : null,
        },
        defaultViewerConfig: {
          bgColor,
          autoRotate,
          shadowIntensity,
          exposure,
          environmentPreset,
        },
      },
      applyViewerConfigToAll: applyViewerToAll,
    };

    const res = await updateSettings(payload);
    setSaving(false);
    setApplyingAll(false);

    if (res.ok) {
      notify(
        applyViewerToAll
          ? `Saved & applied viewer preset across ${res.appliedCount ?? 0} ready 3D models.`
          : 'Studio settings saved and active.'
      );
    } else {
      notify(res.error || 'Could not save settings.');
    }
  }

  function downloadStudioBackup() {
    const backup = {
      exportedAt: new Date().toISOString(),
      studio_name: profile.studio_name,
      settings: profile.settings,
      stores,
      products,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trevea-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const readyCount = products.filter((p) => p.status === 'ready').length;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-10">
      {/* Sticky Header + Save Button */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.18em] opacity-55">
            Atelier Preferences · Studio &amp; Brand Presets
          </div>
          <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
            Studio <span className="italic text-[#E04F33]">Settings.</span>
          </h1>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => saveAll(false)}
          className="rounded-full bg-[#0C0C0D] px-6 py-2.5 text-xs font-semibold text-[#FAF9F6] shadow-md transition hover:bg-[#E04F33] disabled:opacity-50"
        >
          {saving ? 'Saving Studio…' : 'Save All Changes'}
        </button>
      </div>

      {toast && (
        <div className="mb-6 rounded-2xl border border-[#E04F33]/35 bg-[#E04F33]/10 px-4 py-3 text-xs font-medium text-[#E04F33]">
          ✓ {toast}
        </div>
      )}

      <div className="space-y-6">
        {/* SECTION 1: Atelier Appearance, Themes & Lenis Smoothness */}
        <section className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 sm:p-8">
          <div className="mb-5">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
              01 · Appearance &amp; Motion
            </div>
            <h2 className="font-serif text-2xl">
              Studio Theme &amp; Lenis Scroll Physics
            </h2>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold">
                Studio / Brand Display Name
              </label>
              <input
                type="text"
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                placeholder="e.g., Atelier Lumière 3D"
                className="w-full max-w-md rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-2.5 text-sm outline-none focus:border-[#E04F33]"
              />
            </div>

            {/* Theme Cards */}
            <div className="sm:col-span-2">
              <label className="mb-2 block text-xs font-semibold">
                Workspace Surface Theme
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    {
                      id: 'alabaster',
                      name: 'Gallery Alabaster',
                      desc: 'Signature warm museum daylight (#FAF9F6)',
                      swatchBg: '#FAF9F6',
                      swatchCard: '#FFFFFF',
                      swatchInk: '#0C0C0D',
                    },
                    {
                      id: 'limestone',
                      name: 'Warm Limestone',
                      desc: 'Soft architectural parchment for long sessions',
                      swatchBg: '#F1EDE4',
                      swatchCard: '#FAF8F3',
                      swatchInk: '#0C0C0D',
                    },
                    {
                      id: 'obsidian',
                      name: 'Obsidian Darkroom',
                      desc: 'Deep studio contrast for 3D shader & PBR inspection',
                      swatchBg: '#0E0E10',
                      swatchCard: '#17171B',
                      swatchInk: '#FAF9F6',
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTheme(t.id)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      theme === t.id
                        ? 'border-[#E04F33] ring-2 ring-[#E04F33]/25'
                        : 'border-[var(--st-border)] hover:border-[#E04F33]/40'
                    }`}
                  >
                    <div
                      style={{ backgroundColor: t.swatchBg }}
                      className="mb-3 flex h-12 items-center justify-between rounded-xl border border-black/10 px-3"
                    >
                      <span
                        style={{
                          backgroundColor: t.swatchCard,
                          color: t.swatchInk,
                        }}
                        className="rounded-md px-2 py-0.5 font-mono text-[10px]"
                      >
                        Aa 3D
                      </span>
                      <span className="h-3.5 w-3.5 rounded-full bg-[#E04F33]" />
                    </div>
                    <div className="text-xs font-semibold">{t.name}</div>
                    <p className="mt-0.5 text-[11px] opacity-60">{t.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Lenis Smooth Scroll */}
            <div>
              <label className="mb-2 block text-xs font-semibold">
                Lenis Inertial Smooth Scrolling
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'silky', label: 'Silky', sub: 'Editorial glide' },
                    { id: 'crisp', label: 'Crisp', sub: 'Fast studio' },
                    { id: 'off', label: 'Off', sub: 'Native OS' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSmoothScroll(m.id)}
                    className={`rounded-xl border p-2.5 text-left text-xs transition ${
                      smoothScroll === m.id
                        ? 'border-[#E04F33] bg-[#E04F33]/10 font-semibold'
                        : 'border-[var(--st-border)] bg-[var(--st-pedestal)] opacity-75'
                    }`}
                  >
                    <div>{m.label}</div>
                    <div className="text-[10px] opacity-60">{m.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Catalog Default Density */}
            <div>
              <label className="mb-2 block text-xs font-semibold">
                Default Spatial Catalog View
              </label>
              <div className="flex gap-2">
                <select
                  value={catalogLayout}
                  onChange={(e) =>
                    setCatalogLayout(e.target.value as CatalogLayoutMode)
                  }
                  className="flex-1 rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-2.5 text-xs outline-none"
                >
                  <option value="grid">Pedestal Card Grid</option>
                  <option value="table">High-Density Table</option>
                </select>
                <select
                  value={itemsPerPage}
                  onChange={(e) =>
                    setItemsPerPage(Number(e.target.value) as 12 | 24 | 48)
                  }
                  className="rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-2.5 text-xs outline-none"
                >
                  <option value={12}>12 / page</option>
                  <option value={24}>24 / page</option>
                  <option value={48}>48 / page</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: Queue Engine & Concurrency */}
        <section className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 sm:p-8">
          <div className="mb-5">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
              02 · Queue &amp; Worker Dispatch
            </div>
            <h2 className="font-serif text-2xl">
              Concurrency &amp; Automation Rules
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Parallel Worker Concurrency</span>
                <span className="font-mono text-[#E04F33]">
                  {concurrency} simultaneous tasks
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={concurrency}
                onChange={(e) => setConcurrency(Number(e.target.value))}
                className="mt-3 w-full accent-[#E04F33]"
              />
              <p className="mt-1.5 text-[11px] opacity-60">
                Controls how many products are turned into 3D at the same time for your studio.
              </p>
            </div>

            <div className="space-y-2.5">
              <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-3 text-xs">
                <div>
                  <div className="font-semibold">
                    Auto-Publish Completed 3D Models
                  </div>
                  <div className="text-[11px] opacity-60">
                    Make newly generated meshes live on storefront embeds immediately
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoPublishOnReady}
                  onChange={(e) => setAutoPublishOnReady(e.target.checked)}
                  className="h-4 w-4 accent-[#E04F33]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-3 text-xs">
                <div>
                  <div className="font-semibold">Pause Worker Queue</div>
                  <div className="text-[11px] opacity-60">
                    Hold queued specimens until you manually resume dispatch
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={queuePaused}
                  onChange={(e) => setQueuePaused(e.target.checked)}
                  className="h-4 w-4 accent-[#E04F33]"
                />
              </label>
            </div>
          </div>
        </section>

        {/* SECTION 3: Default 3D generation preset */}
        <section className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 sm:p-8">
          <div className="mb-5">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
              03 · 3D Model Preset
            </div>
            <h2 className="font-serif text-2xl">
              Default 3D Reconstruction Parameters
            </h2>
            <p className="mt-1 text-xs opacity-60">
              Applied automatically to catalog batch enqueues and pre-selected on single uploads.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4 text-xs">
              <div>
                <div className="font-semibold">PBR Materials</div>
                <div className="text-[11px] opacity-60">Roughness + metallic</div>
              </div>
              <input
                type="checkbox"
                checked={pbr}
                onChange={(e) => setPbr(e.target.checked)}
                className="h-4 w-4 accent-[#E04F33]"
              />
            </label>

            <div>
              <label className="mb-1 block text-xs font-semibold">
                Texture Resolution
              </label>
              <select
                value={textureQuality}
                onChange={(e) =>
                  setTextureQuality(e.target.value as 'standard' | 'detailed')
                }
                className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-2.5 text-xs outline-none"
              >
                <option value="standard">Standard (Fast)</option>
                <option value="detailed">HD 4K Texture</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">
                Mesh Geometry
              </label>
              <select
                value={geometryQuality}
                onChange={(e) =>
                  setGeometryQuality(e.target.value as 'standard' | 'detailed')
                }
                className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-2.5 text-xs outline-none"
              >
                <option value="standard">Standard Topology</option>
                <option value="detailed">UltraMesh Detailed</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">
                Polygon Budget
              </label>
              <select
                value={faceLimit}
                onChange={(e) => setFaceLimit(e.target.value)}
                className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-2.5 text-xs outline-none"
              >
                <option value="">Adaptive (Auto)</option>
                <option value="10000">10k (Ultra-light Web)</option>
                <option value="25000">25k (E-commerce Sweet Spot)</option>
                <option value="45000">45k (Default Balanced)</option>
                <option value="50000">50k (High Fidelity)</option>
                <option value="100000">100k (Close-up Luxury)</option>
              </select>
            </div>
          </div>

          {/* Automatic Pre-Storage .GLB Compression Pipeline */}
          <div className="mt-6 rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
                  Smart .GLB Optimization
                </div>
                <h3 className="mt-1 font-serif text-xl">
                  Automatic 3D Model Storage Compression
                </h3>
                <p className="mt-0.5 max-w-2xl text-xs opacity-65">
                  Freshly generated 3D models can be 40 MB or more. Trevea
                  automatically optimizes every model before it goes live —
                  cutting storage &amp; shopper loading time by ~80% with no
                  visible quality loss.
                </p>
              </div>

              {readyCount > 0 && (
                <button
                  type="button"
                  disabled={compressingAll}
                  onClick={handleCompressAllExisting}
                  className="shrink-0 rounded-full bg-[#E04F33] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#c84127] disabled:opacity-50"
                >
                  {compressingAll
                    ? 'Compressing Cloud Models…'
                    : storageStats && storageStats.uncompressedCount > 0
                      ? `⚡ Compress ${storageStats.uncompressedCount} Unoptimized Model(s)`
                      : `↻ Optimize All ${readyCount} Stored Model(s)`}
                </button>
              )}
            </div>

            {storageStats && storageStats.readyCount > 0 && (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-3">
                  <div className="font-serif text-2xl">
                    {formatModelBytes(storageStats.totalCurrentBytes)}
                  </div>
                  <div className="font-mono text-[10px] uppercase tracking-wider opacity-55">
                    Current Bucket Footprint ({storageStats.readyCount} models)
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-3">
                  <div className="font-serif text-2xl text-emerald-600">
                    {storageStats.totalSavedBytes > 0
                      ? `−${formatModelBytes(storageStats.totalSavedBytes)}`
                      : '0 MB'}
                  </div>
                  <div className="font-mono text-[10px] uppercase tracking-wider opacity-55">
                    Cloud Storage Reclaimed
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-3">
                  <div className="font-serif text-2xl">
                    {storageStats.uncompressedCount}
                  </div>
                  <div className="font-mono text-[10px] uppercase tracking-wider opacity-55">
                    Large Models (&gt;14 MB) Eligible
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {COMPRESSION_PRESETS.map((p) => {
                const active = compressionPreset === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setCompressionPreset(p.value)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      active
                        ? 'border-[#E04F33] bg-[var(--st-surface)] ring-2 ring-[#E04F33]/20'
                        : 'border-[var(--st-border)] bg-[var(--st-surface)]/65 hover:border-[#E04F33]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{p.label}</span>
                      <span className="rounded-full bg-[#E04F33]/12 px-2 py-0.5 font-mono text-[9px] font-semibold text-[#E04F33]">
                        {p.targetNote}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed opacity-65">
                      {p.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 4: Default Brand Viewer Preset */}
        <section className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 sm:p-8">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
                04 · Storefront Embed Stage
              </div>
              <h2 className="font-serif text-2xl">
                Default Brand 3D Viewer Preset
              </h2>
              <p className="mt-1 text-xs opacity-60">
                Standardize lighting, backdrop, and rotation across all storefront embeds.
              </p>
            </div>

            {readyCount > 0 && (
              <button
                type="button"
                disabled={applyingAll}
                onClick={() => saveAll(true)}
                className="rounded-full border border-[#E04F33]/40 bg-[#E04F33]/10 px-4 py-2 text-xs font-semibold text-[#E04F33] transition hover:bg-[#E04F33] hover:text-white disabled:opacity-50"
              >
                {applyingAll
                  ? 'Applying…'
                  : `Apply Preset to All ${readyCount} Ready Models`}
              </button>
            )}
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold">
                Stage Backdrop Hex
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="h-10 w-12 cursor-pointer rounded-lg border border-[var(--st-border)] bg-transparent"
                />
                <input
                  type="text"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold">
                Lighting Rig
              </label>
              <select
                value={environmentPreset}
                onChange={(e) =>
                  setEnvironmentPreset(
                    e.target.value as 'neutral' | 'legacy' | 'warm'
                  )
                }
                className="w-full rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-2.5 text-xs outline-none"
              >
                <option value="neutral">Neutral Studio</option>
                <option value="legacy">Crisp Showroom</option>
                <option value="warm">Warm Editorial</option>
              </select>
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs font-semibold">
                <span>Exposure</span>
                <span className="font-mono">{exposure.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.1}
                value={exposure}
                onChange={(e) => setExposure(Number(e.target.value))}
                className="mt-2 w-full accent-[#E04F33]"
              />
            </div>

            <div className="flex items-center">
              <label className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-3 text-xs">
                <span className="font-semibold">Auto-Rotate Turntable</span>
                <input
                  type="checkbox"
                  checked={autoRotate}
                  onChange={(e) => setAutoRotate(e.target.checked)}
                  className="h-4 w-4 accent-[#E04F33]"
                />
              </label>
            </div>
          </div>
        </section>

        {/* SECTION 5: Data Portability */}
        <section className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 sm:p-8">
          <div className="mb-5">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
              05 · Data Portability
            </div>
            <h2 className="font-serif text-2xl">Studio Backups</h2>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs font-semibold">Full Studio Snapshot (.JSON)</div>
              <p className="mt-1 max-w-xl text-[11px] opacity-65">
                Export all {products.length} product manifests, 3D model links, SKUs, viewer settings, and storefront origins.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadStudioBackup}
              className="shrink-0 self-start rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-2 text-xs font-semibold transition hover:border-[#E04F33] sm:self-auto"
            >
              ↓ Download Studio Backup
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
