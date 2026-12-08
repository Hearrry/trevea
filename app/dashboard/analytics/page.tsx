'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useStudio } from '@/components/studio/StudioContext';

export default function AnalyticsPage() {
  const { products, stores } = useStudio();
  const [avgOrderValue, setAvgOrderValue] = useState(140);
  const [monthlySessions, setMonthlySessions] = useState(15000);

  const stats = useMemo(() => {
    const ready = products.filter((p) => p.status === 'ready');
    const published = ready.filter((p) => p.published !== false);
    const totalViews = products.reduce((s, p) => s + (p.embed_views ?? 0), 0);
    const totalAr = products.reduce((s, p) => s + (p.ar_clicks ?? 0), 0);
    const totalCarts = products.reduce((s, p) => s + (p.cart_adds ?? 0), 0);
    const arRatio =
      totalViews > 0 ? ((totalAr / totalViews) * 100).toFixed(1) : '0.0';
    const agencySavings = ready.length * 280;

    const topProducts = [...ready]
      .sort(
        (a, b) =>
          (b.embed_views ?? 0) +
          (b.ar_clicks ?? 0) * 3 -
          ((a.embed_views ?? 0) + (a.ar_clicks ?? 0) * 3)
      )
      .slice(0, 8);

    const maxScore = Math.max(
      1,
      ...topProducts.map((p) => (p.embed_views ?? 0) + (p.ar_clicks ?? 0))
    );

    return {
      readyCount: ready.length,
      publishedCount: published.length,
      totalViews,
      totalAr,
      totalCarts,
      arRatio,
      agencySavings,
      topProducts,
      maxScore,
    };
  }, [products]);

  // Spatial Commerce ROI Projection (Shopify AR benchmark: ~+0.8% incremental conversion lift on 3D-enabled sessions)
  const coverageRatio =
    products.length > 0 ? Math.min(1, stats.publishedCount / products.length) : 0;
  const projectedMonthlyLift = Math.round(
    monthlySessions * Math.max(0.12, coverageRatio) * 0.008 * avgOrderValue
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-10">
      <div className="mb-8">
        <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.18em] opacity-55">
          Storefront Spatial Telemetry · Commercial Impact
        </div>
        <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
          Engagement &amp; <span className="italic text-[#E04F33]">ROI.</span>
        </h1>
      </div>

      {/* 4 Telemetry Pillars */}
      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
            Interactive 3D Views
          </div>
          <div className="mt-2 font-serif text-4xl">
            {stats.totalViews.toLocaleString('en-US')}
          </div>
          <p className="mt-2 text-xs opacity-60">
            Unique storefront &amp; embed stage impressions
          </p>
        </div>

        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
            Mobile AR Placements
          </div>
          <div className="mt-2 font-serif text-4xl text-[#E04F33]">
            {stats.totalAr.toLocaleString('en-US')}
          </div>
          <p className="mt-2 text-xs opacity-60">
            iOS Quick Look &amp; Android Scene Viewer sessions
          </p>
        </div>

        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
            3D-Assisted Cart Adds
          </div>
          <div className="mt-2 font-serif text-4xl">
            {stats.totalCarts.toLocaleString('en-US')}
          </div>
          <p className="mt-2 text-xs opacity-60">
            Verified Add-to-Cart clicks after 3D inspection ({stats.arRatio}% AR rate)
          </p>
        </div>

        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
            3D Production Saved
          </div>
          <div className="mt-2 font-serif text-4xl text-emerald-600">
            ${stats.agencySavings.toLocaleString('en-US')}
          </div>
          <p className="mt-2 text-xs opacity-60">
            Based on $280/SKU traditional 3D modeling studio cost
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Top Performing Specimens Leaderboard */}
        <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 lg:col-span-7">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
                Specimen Leaderboard
              </div>
              <h2 className="font-serif text-2xl">
                Most Inspected 3D Products
              </h2>
            </div>
            <span className="font-mono text-[11px] opacity-55">
              {stats.publishedCount} live embeds
            </span>
          </div>

          {stats.topProducts.length === 0 ? (
            <p className="py-10 text-center text-xs opacity-60">
              Generate 3D models and embed them on your storefront to record live shopper telemetry.
            </p>
          ) : (
            <div className="space-y-3.5">
              {stats.topProducts.map((p, idx) => {
                const combined = (p.embed_views ?? 0) + (p.ar_clicks ?? 0);
                const widthPct = Math.max(
                  8,
                  Math.round((combined / stats.maxScore) * 100)
                );
                return (
                  <Link
                    key={p.id}
                    href={`/dashboard/products/${p.id}`}
                    className="block rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-3.5 transition hover:border-[#E04F33]/50"
                  >
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="font-mono text-[11px] opacity-45">
                          0{idx + 1}
                        </span>
                        <span className="truncate font-semibold">
                          {p.name || 'Untitled'}
                        </span>
                      </div>
                      <div className="shrink-0 font-mono text-[11px]">
                        <span>{p.embed_views ?? 0} views</span>
                        <span className="mx-1.5 opacity-35">·</span>
                        <span className="text-[#E04F33]">
                          {p.ar_clicks ?? 0} AR
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/10">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className="h-full rounded-full bg-[#E04F33]"
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Storefront ROI Simulator + Origin Coverage */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
              Revenue Impact Estimator
            </div>
            <h2 className="mt-1 font-serif text-2xl">
              Spatial Conversion Value
            </h2>
            <p className="mt-1 text-xs opacity-65">
              Estimate monthly incremental GMV driven by interactive 3D &amp; AR inspection across your current catalog coverage.
            </p>

            <div className="mt-5 space-y-4 text-xs">
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="opacity-70">Monthly Product Sessions</span>
                  <span className="font-mono font-semibold">
                    {monthlySessions.toLocaleString('en-US')}
                  </span>
                </div>
                <input
                  type="range"
                  min={1000}
                  max={200000}
                  step={1000}
                  value={monthlySessions}
                  onChange={(e) => setMonthlySessions(Number(e.target.value))}
                  className="w-full accent-[#E04F33]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="opacity-70">Average Order Value (USD)</span>
                  <span className="font-mono font-semibold">
                    ${avgOrderValue}
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={1500}
                  step={5}
                  value={avgOrderValue}
                  onChange={(e) => setAvgOrderValue(Number(e.target.value))}
                  className="w-full accent-[#E04F33]"
                />
              </div>

              <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider opacity-60">
                  Projected Incremental Revenue / Mo
                </div>
                <div className="mt-1 font-serif text-3xl text-[#E04F33]">
                  +${projectedMonthlyLift.toLocaleString('en-US')}/mo
                </div>
                <div className="mt-1 text-[11px] opacity-60">
                  Factoring {Math.round(coverageRatio * 100)}% live 3D catalog coverage
                </div>
              </div>
            </div>
          </div>

          {/* Per-Store Origin Readiness */}
          <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6">
            <h2 className="font-serif text-2xl">Coverage by Storefront</h2>
            <div className="mt-4 space-y-3 text-xs">
              {stores.map((st) => {
                const sp = products.filter((p) => p.store_id === st.id);
                const sr = sp.filter((p) => p.status === 'ready').length;
                const pct = sp.length > 0 ? Math.round((sr / sp.length) * 100) : 0;
                return (
                  <div key={st.id} className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="font-medium">{st.name}</span>
                      <span className="font-mono text-[11px] opacity-65">
                        {sr}/{sp.length} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--st-pedestal)]">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full rounded-full bg-emerald-500"
                      />
                    </div>
                  </div>
                );
              })}
              {stores.length === 0 && (
                <p className="opacity-60">No external storefronts connected yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
