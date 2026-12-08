'use client';

import { useEffect, useRef, useState } from 'react';

type DemoPlatform = 'shopify' | 'woocommerce' | 'custom';

interface SimItem {
  id: string;
  name: string;
  sku: string;
  progress: number;
  published: boolean;
}

const INITIAL_ITEMS: SimItem[] = [
  {
    id: '1',
    name: 'Nordic Lounge Chair',
    sku: 'ATLR-CHR-01',
    progress: 100,
    published: true,
  },
  {
    id: '2',
    name: 'Turned Oak Side Table',
    sku: 'ATLR-TBL-04',
    progress: 74,
    published: true,
  },
  {
    id: '3',
    name: 'Matte Ceramic Carafe',
    sku: 'ATLR-CRF-09',
    progress: 28,
    published: true,
  },
  {
    id: '4',
    name: 'Brushed Brass Sconce',
    sku: 'ATLR-LMP-12',
    progress: 0,
    published: false,
  },
];

export default function CatalogPipelineStory() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [platform, setPlatform] = useState<DemoPlatform>('shopify');
  const [paused, setPaused] = useState(false);
  const [items, setItems] = useState<SimItem[]>(INITIAL_ITEMS);

  // Only tick simulation when visible in viewport
  useEffect(() => {
    if (!rootRef.current) return;
    const io = new IntersectionObserver(
      (entries) => setInView(Boolean(entries[0]?.isIntersecting)),
      { threshold: 0.1 }
    );
    io.observe(rootRef.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (paused || !inView) return;
    const id = setInterval(() => {
      setItems((prev) => {
        const allDone = prev.every((x) => x.progress >= 100);
        if (allDone) {
          return INITIAL_ITEMS.map((x, idx) => ({
            ...x,
            progress: idx === 0 ? 100 : idx === 1 ? 18 : 0,
          }));
        }
        return prev.map((item, idx) => {
          if (item.progress >= 100) return item;
          const prevDone = idx === 0 || prev[idx - 1].progress >= 55;
          if (!prevDone) return item;
          const nextProg = Math.min(
            100,
            item.progress + (idx % 2 === 0 ? 11 : 9)
          );
          return {
            ...item,
            progress: nextProg,
            published: nextProg === 100 ? true : item.published,
          };
        });
      });
    }, 1050);
    return () => clearInterval(id);
  }, [paused, inView]);

  function replaySync() {
    setPaused(false);
    setItems(
      INITIAL_ITEMS.map((x, i) => ({
        ...x,
        progress: i === 0 ? 32 : 0,
        published: i === 0,
      }))
    );
  }

  function togglePublished(id: string) {
    setItems((prev) =>
      prev.map((x) => (x.id === id ? { ...x, published: !x.published } : x))
    );
  }

  const readyItems = items.filter((x) => x.progress >= 100 && x.published);

  const snippetByPlatform: Record<
    DemoPlatform,
    { domain: string; code: string }
  > = {
    shopify: {
      domain: 'atelier-nord.myshopify.com',
      code: `<!-- Shopify Custom Liquid Block -->
<script src="https://trevea.com/sdk/trevea.js"
  data-store="str_9f42a8c1" async></script>`,
    },
    woocommerce: {
      domain: 'shop.atelier-nord.com',
      code: `// WooCommerce Product Hook
<script src="https://trevea.com/sdk/trevea.js"
  data-store="str_9f42a8c1" async></script>`,
    },
    custom: {
      domain: 'atelier-nord.studio/catalog',
      code: `<!-- Universal JSON-LD / URL Auto-Match -->
<div id="trevea-viewer"></div>
<script src="https://trevea.com/sdk/trevea.js"
  data-store="str_9f42a8c1" async></script>`,
    },
  };

  const activeSnippet = snippetByPlatform[platform];

  return (
    <div ref={rootRef} className="grid gap-6 lg:grid-cols-12">
      {/* Step 1: Store Extraction */}
      <div className="flex flex-col justify-between rounded-[24px] border border-[#0C0C0D]/10 bg-white p-6 sm:p-7 lg:col-span-4">
        <div>
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#E04F33]">
              I · Store Extraction
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] text-emerald-700">
              Webhook Active
            </span>
          </div>

          <h3 className="mt-4 font-serif text-2xl text-[#0C0C0D]">
            Paste a URL. Keep every SKU, handle &amp; angle.
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#0C0C0D]/60">
            Zero CSV wrangling. Trevea pulls your catalog alongside clean
            secondary gallery shots—so lifestyle photos never ruin geometry.
          </p>

          <div className="mt-5 flex gap-1.5 rounded-xl bg-[#F3F1EC] p-1">
            {(
              [
                ['shopify', 'Shopify'],
                ['woocommerce', 'WooCommerce'],
                ['custom', 'Any URL'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPlatform(id)}
                className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition ${
                  platform === id
                    ? 'bg-white text-[#0C0C0D] shadow-sm'
                    : 'text-[#0C0C0D]/55 hover:text-[#0C0C0D]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-[#0C0C0D]/8 bg-[#FAF9F6] p-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#0C0C0D]/45">
            Connected Origin
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="truncate font-mono text-xs text-[#0C0C0D]">
              {activeSnippet.domain}
            </span>
            <button
              type="button"
              onClick={replaySync}
              className="shrink-0 rounded-full border border-[#0C0C0D]/15 bg-white px-2.5 py-1 font-mono text-[10px] font-medium text-[#0C0C0D] hover:border-[#0C0C0D]"
            >
              ↻ Re-Sync
            </button>
          </div>
        </div>
      </div>

      {/* Step 2: Autonomous Queue Control Center */}
      <div className="flex flex-col justify-between rounded-[24px] border border-[#0C0C0D]/10 bg-white p-6 sm:p-7 lg:col-span-4">
        <div>
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#E04F33]">
              II · Precision Queue
            </span>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[10px] font-medium transition ${
                paused
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-[#0C0C0D] text-white hover:bg-[#0C0C0D]/85'
              }`}
            >
              {paused ? '▶ Resume Queue' : '❚❚ Pause Queue'}
            </button>
          </div>

          <h3 className="mt-4 font-serif text-2xl text-[#0C0C0D]">
            Total command over every model.
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#0C0C0D]/60">
            Watch every model take shape in real time. Pause dispatches,
            stop queued items instantly, or swap source angles in one click.
          </p>
        </div>

        <div className="mt-5 space-y-2.5">
          {items.map((it) => {
            const isReady = it.progress >= 100;
            const isQueued = it.progress === 0;
            return (
              <div
                key={it.id}
                className="rounded-xl border border-[#0C0C0D]/8 bg-[#FAF9F6] px-3.5 py-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0C0C0D]">{it.name}</span>
                  {isReady ? (
                    <button
                      type="button"
                      onClick={() => togglePublished(it.id)}
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] transition ${
                        it.published
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {it.published ? '● Published' : '○ Draft'}
                    </button>
                  ) : isQueued ? (
                    <span className="font-mono text-[10px] text-[#0C0C0D]/45">
                      Queued
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-[#E04F33]">
                      {it.progress}%
                    </span>
                  )}
                </div>
                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#0C0C0D]/8">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isReady ? 'bg-emerald-600' : 'bg-[#E04F33]'
                    }`}
                    style={{
                      width: `${Math.max(isQueued ? 4 : it.progress, 4)}%`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Step 3: Zero-Touch Storefront Auto-Match */}
      <div className="flex flex-col justify-between rounded-[24px] border border-[#0C0C0D]/10 bg-[#0C0C0D] p-6 text-[#FAF9F6] sm:p-7 lg:col-span-4">
        <div>
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#E04F33]">
              III · Live Storefront
            </span>
            <span className="font-mono text-[10px] text-white/50">
              {readyItems.length} / {items.length} Live
            </span>
          </div>

          <h3 className="mt-4 font-serif text-2xl text-white">
            Install once. Every product finds its twin.
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-white/60">
            Paste a single script into your theme. Whenever a 3D model is marked
            Published, it automatically lights up on its matching product page.
          </p>

          <pre className="mt-5 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.04] p-4 font-mono text-[11px] leading-relaxed text-white/85">
            {activeSnippet.code}
          </pre>
        </div>

        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
            <span>Live Shopper Telemetry</span>
            <span className="text-emerald-400">● Streaming</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <div className="font-serif text-2xl text-white">14,820</div>
              <div className="font-mono text-[10px] text-white/50">
                3D Embed Views
              </div>
            </div>
            <div>
              <div className="font-serif text-2xl text-[#E04F33]">3,410</div>
              <div className="font-mono text-[10px] text-white/50">
                AR Room Launches
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
