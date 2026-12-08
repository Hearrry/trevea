'use client';

import { useEffect, useState } from 'react';
import { getPublicOrigin } from '@/lib/site';
import { authFetch } from '@/lib/supabase/client';
import { DEFAULT_VIEWER_CONFIG, type ViewerConfig } from '@/lib/types';
import ModelViewer from './ModelViewer';

const BG_PRESETS = [
  { label: 'Gallery Ivory', value: '#FAF9F6' },
  { label: 'Limestone', value: '#F3F1EC' },
  { label: 'Pure White', value: '#ffffff' },
  { label: 'Obsidian Studio', value: '#0C0C0D' },
  { label: 'Transparent', value: 'transparent' },
];

export default function EmbedPanel({
  productId,
  productName,
  price,
  modelUrl,
  previewUrl,
  embedUrl,
  storeAutoEmbedUrl,
  initialViewerConfig,
  onSavedConfig,
}: {
  productId: string;
  productName?: string | null;
  price?: string | null;
  modelUrl: string;
  previewUrl?: string;
  embedUrl: string;
  storeAutoEmbedUrl?: string;
  initialViewerConfig?: ViewerConfig | null;
  onSavedConfig?: (cfg: ViewerConfig) => void;
}) {
  const [resolvedEmbedUrl, setResolvedEmbedUrl] = useState(embedUrl);
  const [iframeHeight, setIframeHeight] = useState<'380' | '480' | '600'>('480');
  const [cfg, setCfg] = useState<Required<ViewerConfig>>({
    ...DEFAULT_VIEWER_CONFIG,
    ...(initialViewerConfig || {}),
  });
  const [savingCfg, setSavingCfg] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [showSimulator, setShowSimulator] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && embedUrl.includes('localhost')) {
      try {
        const u = new URL(embedUrl);
        setResolvedEmbedUrl(`${getPublicOrigin()}${u.pathname}`);
      } catch {
        /* keep server embedUrl */
      }
    } else {
      setResolvedEmbedUrl(embedUrl);
    }
  }, [embedUrl]);

  const iframeCode = `<iframe
  src="${resolvedEmbedUrl}"
  width="100%"
  height="${iframeHeight}"
  frameborder="0"
  allow="fullscreen; xr-spatial-tracking"
  allowfullscreen
  loading="lazy"
  style="border-radius: 16px;"
></iframe>`;

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard not available */
    }
  }

  async function saveViewerStyle() {
    setSavingCfg(true);
    const res = await authFetch(`/api/products/${productId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ viewer_config: cfg }),
    });
    setSavingCfg(false);
    if (res.ok) {
      setSavedMsg(true);
      onSavedConfig?.(cfg);
      setTimeout(() => setSavedMsg(false), 2000);
    }
  }

  async function downloadGlb() {
    try {
      const res = await fetch(modelUrl);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = (productName || 'product-3d')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      a.href = url;
      a.download = `${slug || 'model'}.glb`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      window.open(modelUrl, '_blank');
    }
  }

  return (
    <div className="space-y-6">
      {/* Live 3D Specimen Pedestal */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/55">
            Interactive 3D Specimen
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowSimulator(true)}
              className="rounded-full bg-[#0C0C0D] px-4 py-1.5 text-xs font-medium text-[#FAF9F6] transition hover:bg-[#E04F33]"
            >
              Preview on Mock Storefront
            </button>
            <button
              type="button"
              onClick={downloadGlb}
              className="rounded-full border border-[#0C0C0D]/15 bg-white px-4 py-1.5 text-xs font-medium text-[#0C0C0D] transition hover:border-[#0C0C0D]"
            >
              ↓ Download .GLB
            </button>
          </div>
        </div>

        <div className="h-[460px] overflow-hidden rounded-[28px] border border-[#0C0C0D]/10 bg-[#F3F1EC]">
          {/* Pause background WebGL while Simulator modal is open so only 1 WebGL context ever runs! */}
          {!showSimulator && (
            <ModelViewer
              src={modelUrl}
              poster={previewUrl}
              title={productName ?? undefined}
              viewerConfig={cfg}
            />
          )}
        </div>
        <p className="mt-2 font-mono text-[11px] text-[#0C0C0D]/50">
          ↻ Drag to orbit · scroll to inspect · ⤢ full screen · Brand Studio adjustments below
          sync live to every storefront embed.
        </p>
      </div>

      {/* 3D Viewer Brand Studio */}
      <div className="rounded-[24px] border border-[#0C0C0D]/10 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
              Brand Studio
            </span>
            <h3 className="mt-0.5 font-serif text-2xl text-[#0C0C0D]">
              Lighting &amp; Storefront Backdrop
            </h3>
          </div>
          <button
            type="button"
            onClick={saveViewerStyle}
            disabled={savingCfg}
            className="rounded-full bg-[#0C0C0D] px-5 py-2 text-xs font-medium text-[#FAF9F6] transition hover:bg-[#E04F33] disabled:opacity-50"
          >
            {savingCfg
              ? 'Saving…'
              : savedMsg
                ? '✓ Synced to Live Embeds'
                : 'Save to Live Embeds'}
          </button>
        </div>

        <div className="mt-5">
          <label className="mb-2 block font-mono text-[10px] uppercase tracking-[0.14em] text-[#0C0C0D]/55">
            Stage Backdrop
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {BG_PRESETS.map((b) => (
              <button
                key={b.value}
                type="button"
                onClick={() => setCfg((c) => ({ ...c, bgColor: b.value }))}
                className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  cfg.bgColor.toLowerCase() === b.value.toLowerCase()
                    ? 'border-[#0C0C0D] bg-[#0C0C0D] text-white'
                    : 'border-[#0C0C0D]/12 bg-[#FAF9F6] text-[#0C0C0D]/75 hover:border-[#0C0C0D]/35'
                }`}
              >
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border border-black/20"
                  style={{
                    background:
                      b.value === 'transparent'
                        ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #fff 0% 50%) 50% / 8px 8px'
                        : b.value,
                  }}
                />
                {b.label}
              </button>
            ))}
            <label className="flex cursor-pointer items-center gap-2 rounded-full border border-[#0C0C0D]/12 bg-[#FAF9F6] px-3.5 py-1 text-xs text-[#0C0C0D]/70">
              <span>Custom</span>
              <input
                type="color"
                value={cfg.bgColor.startsWith('#') ? cfg.bgColor : '#FAF9F6'}
                onChange={(e) =>
                  setCfg((c) => ({ ...c, bgColor: e.target.value }))
                }
                className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          </div>
        </div>

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 flex justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#0C0C0D]/60">
              <span>Floor Shadow</span>
              <span>{cfg.shadowIntensity.toFixed(1)}</span>
            </label>
            <input
              type="range"
              min={0}
              max={2}
              step={0.2}
              value={cfg.shadowIntensity}
              onChange={(e) =>
                setCfg((c) => ({
                  ...c,
                  shadowIntensity: Number(e.target.value),
                }))
              }
              className="w-full accent-[#E04F33]"
            />
          </div>
          <div>
            <label className="mb-1.5 flex justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#0C0C0D]/60">
              <span>Studio Exposure</span>
              <span>{cfg.exposure.toFixed(1)}</span>
            </label>
            <input
              type="range"
              min={0.5}
              max={1.7}
              step={0.1}
              value={cfg.exposure}
              onChange={(e) =>
                setCfg((c) => ({ ...c, exposure: Number(e.target.value) }))
              }
              className="w-full accent-[#E04F33]"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-6 text-xs text-[#0C0C0D]/75">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={cfg.autoRotate}
              onChange={(e) =>
                setCfg((c) => ({ ...c, autoRotate: e.target.checked }))
              }
              className="accent-[#0C0C0D]"
            />
            Gentle auto-orbit
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={cfg.enableAr}
              onChange={(e) =>
                setCfg((c) => ({ ...c, enableAr: e.target.checked }))
              }
              className="accent-[#0C0C0D]"
            />
            Enable mobile AR (&ldquo;View in your space&rdquo;)
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={cfg.enableFullscreen !== false}
              onChange={(e) =>
                setCfg((c) => ({ ...c, enableFullscreen: e.target.checked }))
              }
              className="accent-[#0C0C0D]"
            />
            &ldquo;Full screen&rdquo; immersive button
          </label>
        </div>

        {cfg.enableFullscreen !== false && (
          <div className="mt-5">
            <label className="mb-2 block font-mono text-[10px] uppercase tracking-[0.14em] text-[#0C0C0D]/55">
              Full-screen Backdrop
            </label>
            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  { id: 'blur', label: 'Frosted blur', hint: 'Page softly blurred behind', swatch: 'linear-gradient(135deg,#6b6b72,#2a2a30)' },
                  { id: 'dark', label: 'Midnight', hint: 'Deep, focused dark room', swatch: 'radial-gradient(circle at 50% 40%,#2a2a30,#050506)' },
                  { id: 'studio', label: 'Spotlight', hint: 'Warm gallery spotlight', swatch: 'radial-gradient(circle at 50% 30%,#5b5348,#0b0b0d 70%)' },
                ] as const
              ).map((b) => {
                const active = (cfg.fullscreenBackdrop || 'blur') === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setCfg((c) => ({ ...c, fullscreenBackdrop: b.id }))}
                    className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition ${
                      active
                        ? 'border-[#0C0C0D] ring-1 ring-[#0C0C0D]'
                        : 'border-[#0C0C0D]/12 hover:border-[#0C0C0D]/35'
                    }`}
                  >
                    <span className="h-8 w-8 shrink-0 rounded-xl border border-black/10" style={{ background: b.swatch }} />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[#0C0C0D]">{b.label}</span>
                      <span className="block truncate text-[10px] text-[#0C0C0D]/50">{b.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 font-mono text-[10px] text-[#0C0C0D]/45">
              Shoppers tap ⤢ Full screen on any embed to explore the model edge-to-edge. Try it on the preview above.
            </p>
          </div>
        )}
      </div>

      {/* Direct Product Embed Code */}
      <div className="rounded-[24px] border border-[#0C0C0D]/10 bg-white p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-2xl text-[#0C0C0D]">
            Direct Specimen Embed
          </h3>
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#0C0C0D]/55">
            <span>HEIGHT</span>
            {(['380', '480', '600'] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setIframeHeight(h)}
                className={`rounded-full px-2.5 py-1 font-medium transition ${
                  iframeHeight === h
                    ? 'bg-[#0C0C0D] text-white'
                    : 'bg-[#F3F1EC] text-[#0C0C0D]/65'
                }`}
              >
                {h}px
              </button>
            ))}
          </div>
        </div>
        <pre className="overflow-x-auto rounded-2xl bg-[#0C0C0D] p-4 font-mono text-xs leading-relaxed text-[#FAF9F6]">
          {iframeCode}
        </pre>
        <button
          onClick={() => copy(iframeCode, 'iframe')}
          className="mt-3 rounded-full bg-[#0C0C0D] px-5 py-2 text-xs font-medium text-[#FAF9F6] transition hover:bg-[#E04F33]"
        >
          {copied === 'iframe' ? '✓ Copied' : 'Copy Embed Code'}
        </button>
      </div>

      {storeAutoEmbedUrl && (
        <div className="rounded-[24px] border border-[#0C0C0D]/10 bg-white p-6">
          <h3 className="font-serif text-2xl text-[#0C0C0D]">
            Store Auto-Match Endpoint
          </h3>
          <p className="mt-1 mb-3 text-xs text-[#0C0C0D]/60">
            Served automatically whenever your Universal Store Theme snippet
            queries this product&apos;s ID, handle, or SKU.
          </p>
          <pre className="overflow-x-auto rounded-2xl bg-[#0C0C0D] p-4 font-mono text-xs leading-relaxed text-[#FAF9F6]">
            {storeAutoEmbedUrl}
          </pre>
          <button
            onClick={() => copy(storeAutoEmbedUrl, 'auto')}
            className="mt-3 rounded-full border border-[#0C0C0D]/15 bg-white px-5 py-2 text-xs font-medium text-[#0C0C0D] transition hover:border-[#0C0C0D]"
          >
            {copied === 'auto' ? '✓ Copied' : 'Copy Auto-Match URL'}
          </button>
        </div>
      )}

      {/* Mock Storefront Simulator Modal */}
      {showSimulator && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C0C0D]/75 p-4">
          <div className="w-full max-w-4xl overflow-hidden rounded-[28px] border border-[#0C0C0D]/12 bg-[#FAF9F6] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#0C0C0D]/8 bg-white px-6 py-3.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E04F33]">
                Storefront Customer View Simulator
              </span>
              <button
                onClick={() => setShowSimulator(false)}
                className="rounded-full border border-[#0C0C0D]/12 px-3 py-1 text-xs text-[#0C0C0D]/65 hover:border-[#0C0C0D]"
              >
                ✕ Close
              </button>
            </div>
            <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-2">
              <div className="h-[380px] overflow-hidden rounded-2xl border border-[#0C0C0D]/10 bg-[#F3F1EC]">
                <ModelViewer
                  src={modelUrl}
                  poster={previewUrl}
                  viewerConfig={cfg}
                />
              </div>
              <div className="flex flex-col justify-center">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
                  ● Interactive 3D &amp; AR Active
                </span>
                <h2 className="mt-2 font-serif text-4xl text-[#0C0C0D]">
                  {productName || 'Store Specimen'}
                </h2>
                <div className="mt-2 font-mono text-lg text-[#0C0C0D]">
                  {price || '$180.00'}
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#0C0C0D]/60">
                  Turn every detail toward the light in real-time 360° 3D before
                  checkout—or tap AR on mobile to set it true-to-scale on your
                  own floor.
                </p>
                <button
                  type="button"
                  className="mt-6 w-full rounded-full bg-[#0C0C0D] py-3.5 text-sm font-medium text-[#FAF9F6]"
                >
                  Add to Bag
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
