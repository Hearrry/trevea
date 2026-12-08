'use client';

import { useEffect, useRef, useState } from 'react';
import ModelViewer from '@/components/ModelViewer';

interface ShowcaseItem {
  id: string;
  index: string;
  name: string;
  material: string;
  sku: string;
  price: string;
  faces: string;
  photoUrl: string;
  modelUrl: string;
}

const SHOWCASE_ITEMS: ShowcaseItem[] = [
  {
    id: 'chair',
    index: '01',
    name: 'Sculpted Lounge Chair',
    material: 'Turned Oak & Woven Bouclé',
    sku: 'ATLR-CHR-01',
    price: '$1,280',
    faces: '38,420 tris',
    photoUrl: 'https://modelviewer.dev/assets/ShopifyModels/Chair.webp',
    modelUrl: 'https://modelviewer.dev/assets/ShopifyModels/Chair.glb',
  },
  {
    id: 'mixer',
    index: '02',
    name: 'Artisan Counter Mixer',
    material: 'Anodised Die-Cast Steel',
    sku: 'KTCN-MXR-04',
    price: '$640',
    faces: '44,190 tris',
    photoUrl: 'https://modelviewer.dev/assets/ShopifyModels/Mixer.webp',
    modelUrl: 'https://modelviewer.dev/assets/ShopifyModels/Mixer.glb',
  },
  {
    id: 'planter',
    index: '03',
    name: 'Faceted Geo Planter',
    material: 'Raw Matte Stoneware & Brass',
    sku: 'STRC-PLN-09',
    price: '$185',
    faces: '26,800 tris',
    photoUrl: 'https://modelviewer.dev/assets/ShopifyModels/GeoPlanter.webp',
    modelUrl: 'https://modelviewer.dev/assets/ShopifyModels/GeoPlanter.glb',
  },
];

const BACKDROPS = [
  { id: 'ivory', label: 'Gallery Ivory', hex: '#F6F4EE', dark: false },
  { id: 'sand', label: 'Limestone', hex: '#EAE5DA', dark: false },
  { id: 'mist', label: 'Daylight Mist', hex: '#EEF1F4', dark: false },
  { id: 'noir', label: 'Obsidian Studio', hex: '#141416', dark: true },
];

/**
 * Feather-light Split-Reality Stage:
 * Uses ultra-light 15KB `.webp` studio renders for instant 60fps Split X-Ray
 * and Studio Light previewing, and only mounts WebGL `<ModelViewer>` on click
 * (and automatically hibernates WebGL if scrolled out of view).
 */
export default function InteractiveAtelierStage() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [split, setSplit] = useState(50);
  const [backdrop, setBackdrop] = useState(BACKDROPS[0]);
  const [live3d, setLive3d] = useState(false);

  const item = SHOWCASE_ITEMS[activeIdx];

  // Auto-hibernate heavy WebGL if user scrolls far away from the stage
  useEffect(() => {
    if (!live3d || !containerRef.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) {
          setLive3d(false);
        }
      },
      { rootMargin: '250px' }
    );
    io.observe(containerRef.current);
    return () => io.disconnect();
  }, [live3d]);

  return (
    <div
      ref={containerRef}
      className="overflow-hidden rounded-[28px] border border-[#0C0C0D]/10 bg-white shadow-[0_24px_70px_-36px_rgba(12,12,13,0.12)]"
    >
      {/* Top Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#0C0C0D]/8 px-5 py-4 sm:px-8">
        <div className="flex flex-wrap items-center gap-2">
          {SHOWCASE_ITEMS.map((it, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`flex items-center gap-2.5 rounded-full px-4 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-[#0C0C0D] text-[#FAF9F6]'
                    : 'bg-[#F3F1EC] text-[#0C0C0D]/70 hover:bg-[#0C0C0D]/10 hover:text-[#0C0C0D]'
                }`}
              >
                <span
                  className={`font-mono text-[10px] ${
                    active ? 'text-[#E04F33]' : 'text-[#0C0C0D]/40'
                  }`}
                >
                  {it.index}
                </span>
                <span>{it.name}</span>
              </button>
            );
          })}
        </div>

        {/* Backdrop Studio Swatches */}
        <div className="flex items-center gap-2.5">
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/45 sm:inline">
            Studio Light
          </span>
          <div className="flex items-center gap-1.5 rounded-full border border-[#0C0C0D]/10 bg-[#FAF9F6] px-2.5 py-1.5">
            {BACKDROPS.map((b) => (
              <button
                key={b.id}
                type="button"
                title={b.label}
                onClick={() => setBackdrop(b)}
                style={{ backgroundColor: b.hex }}
                className={`h-4 w-4 rounded-full border transition-transform ${
                  backdrop.id === b.id
                    ? 'scale-110 border-[#E04F33] ring-2 ring-[#E04F33]/30'
                    : 'border-[#0C0C0D]/20 hover:scale-105'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Main Split-Reality Viewport */}
      <div
        className="studio-stage relative h-[420px] w-full select-none transition-colors duration-300 sm:h-[500px]"
        style={{ backgroundColor: backdrop.hex }}
      >
        {/* Right / 3D Studio Layer (Instant 15KB render by default; real WebGL on click!) */}
        <div className="absolute inset-0 flex items-center justify-center">
          {live3d ? (
            <ModelViewer
              key={item.id}
              src={item.modelUrl}
              poster={item.photoUrl}
              alt={item.name}
              viewerConfig={{
                bgColor: backdrop.hex,
                autoRotate: true,
                shadowIntensity: 1.15,
                exposure: backdrop.dark ? 1.1 : 1.0,
                enableAr: true,
              }}
            />
          ) : (
            <div
              onClick={() => {
                setLive3d(true);
                if (split > 35) setSplit(0);
              }}
              title="Click to load interactive 360° WebGL mesh"
              className="group relative flex h-full w-full cursor-pointer items-center justify-center p-8 sm:p-12"
            >
              {/* Subtle studio orbital floor shadow */}
              <div className="pointer-events-none absolute h-72 w-72 rounded-full border border-dashed border-current opacity-10" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.photoUrl}
                alt={`${item.name} 3D studio render`}
                className="max-h-full max-w-full object-contain drop-shadow-[0_28px_28px_rgba(0,0,0,0.22)] transition-transform duration-500 group-hover:scale-[1.03]"
              />
            </div>
          )}
        </div>

        {/* Left / Clipped Flat 2D Source Photograph Layer */}
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          style={{
            clipPath: `inset(0 ${100 - split}% 0 0)`,
            backgroundColor: '#F3F1EC',
          }}
        >
          <div className="editorial-grain absolute inset-0 opacity-60" />
          <div className="relative flex h-full w-full items-center justify-center p-8 sm:p-12">
            {/* Flat crop box */}
            <div className="pointer-events-none absolute h-[74%] w-[56%] border border-dashed border-[#0C0C0D]/15" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.photoUrl}
              alt={`${item.name} flat 2D source`}
              className="max-h-full max-w-full object-contain opacity-75 grayscale-[35%]"
            />
          </div>

          <div className="absolute left-5 top-5 flex items-center gap-2 rounded-full border border-[#0C0C0D]/12 bg-white/95 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#0C0C0D]/70">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0C0C0D]/40" />
            Source 2D Photo · Flat JPEG
          </div>
        </div>

        {/* Top-right Interactive 3D Toggle Pill */}
        <button
          type="button"
          onClick={() => {
            const next = !live3d;
            setLive3d(next);
            if (next && split > 40) setSplit(0);
          }}
          className={`absolute right-5 top-5 z-20 flex items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] transition ${
            live3d
              ? 'border-[#E04F33] bg-[#0C0C0D] text-white'
              : backdrop.dark
                ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                : 'border-[#0C0C0D]/15 bg-white/95 text-[#0C0C0D] shadow-sm hover:border-[#0C0C0D]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              live3d ? 'animate-pulse bg-[#E04F33]' : 'bg-emerald-500'
            }`}
          />
          {live3d ? '360° WebGL Active (Exit)' : '▶ Click for Live 360° WebGL'}
        </button>

        {/* Vertical Loupe Divider Line */}
        {split > 1 && split < 99 && (
          <div
            className="pointer-events-none absolute bottom-0 top-0 z-10 w-px bg-[#E04F33]"
            style={{ left: `${split}%` }}
          >
            <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#E04F33]/40 bg-[#0C0C0D] font-mono text-[10px] text-white shadow-md">
              ↔
            </div>
          </div>
        )}

        {/* Product Telemetry Pill Bottom-Left */}
        <div
          className={`pointer-events-none absolute bottom-5 left-5 hidden rounded-2xl border px-4 py-2.5 sm:block ${
            backdrop.dark && split < 25
              ? 'border-white/15 bg-[#1C1C1F] text-white'
              : 'border-[#0C0C0D]/10 bg-white/95 text-[#0C0C0D]'
          }`}
        >
          <div className="flex items-center gap-3 text-xs font-semibold">
            <span>{item.name}</span>
            <span className="opacity-40">·</span>
            <span className="font-mono text-[11px] text-[#E04F33]">
              {item.price}
            </span>
          </div>
          <div className="mt-0.5 font-mono text-[10px] opacity-60">
            {item.material} · SKU {item.sku} · {item.faces}
          </div>
        </div>
      </div>

      {/* Bottom Interactive Curtain Slider & Quick Modes */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#0C0C0D]/8 bg-[#FAF9F6] px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/55">
            Peel Flatness
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={split}
            aria-label="Compare 2D source image and 3D object"
            onChange={(e) => setSplit(Number(e.target.value))}
            className="h-1.5 w-36 cursor-ew-resize accent-[#E04F33] sm:w-52"
          />
          <span className="w-20 font-mono text-[11px] text-[#0C0C0D]/70">
            {100 - split}% 3D
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          {[
            { label: 'Pure 3D', val: 0 },
            { label: 'Split X-Ray', val: 50 },
            { label: 'Original 2D', val: 100 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setSplit(preset.val)}
              className={`rounded-full px-3 py-1 font-medium transition ${
                Math.abs(split - preset.val) <= 5
                  ? 'bg-[#0C0C0D] text-white'
                  : 'text-[#0C0C0D]/60 hover:bg-[#0C0C0D]/8 hover:text-[#0C0C0D]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
