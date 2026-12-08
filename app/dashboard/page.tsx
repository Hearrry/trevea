'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useStudio } from '@/components/studio/StudioContext';
import StoreEmbedModal from '@/components/StoreEmbedModal';

export default function StudioOverviewPage() {
  const { loading, products, stores, profile, runQueueAction } = useStudio();
  const [embedModalStore, setEmbedModalStore] = useState<string | null>(null);
  const [busyBatch, setBusyBatch] = useState(false);

  const metrics = useMemo(() => {
    const total = products.length;
    const ready = products.filter((p) => p.status === 'ready');
    const published = ready.filter((p) => p.published !== false);
    const processing = products.filter((p) => p.status === 'processing');
    const queued = products.filter((p) => p.status === 'queued');
    const imported = products.filter((p) => p.status === 'imported');
    const failed = products.filter((p) => p.status === 'failed');

    const totalViews = products.reduce((s, p) => s + (p.embed_views ?? 0), 0);
    const totalAr = products.reduce((s, p) => s + (p.ar_clicks ?? 0), 0);
    const coveragePct = total > 0 ? Math.round((ready.length / total) * 100) : 0;
    const arRate =
      totalViews > 0 ? ((totalAr / totalViews) * 100).toFixed(1) : '0.0';
    // Industry benchmark: ~$280 saved per SKU vs manual 3D studio modeling
    const estSavings = ready.length * 280;

    return {
      total,
      ready,
      published,
      processing,
      queued,
      imported,
      failed,
      totalViews,
      totalAr,
      coveragePct,
      arRate,
      estSavings,
    };
  }, [products]);

  const recentReady = useMemo(
    () =>
      products
        .filter((p) => p.status === 'ready')
        .slice(0, 6),
    [products]
  );

  const activeJobs = useMemo(
    () =>
      products
        .filter((p) => p.status === 'processing' || p.status === 'queued')
        .slice(0, 6),
    [products]
  );

  async function enqueueNextFive() {
    const nextIds = metrics.imported.slice(0, 5).map((p) => p.id);
    if (!nextIds.length) return;
    setBusyBatch(true);
    await runQueueAction({
      action: 'enqueue',
      ids: nextIds,
      options: profile.settings.defaultOptions,
    });
    setBusyBatch(false);
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-10">
      {/* Executive Header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] opacity-55">
            <span className="h-1.5 w-1.5 rounded-full bg-[#E04F33]" />
            Executive Telemetry · 3D Studio Pipeline
          </div>
          <h1 className="font-serif text-4xl leading-[1.04] tracking-[-0.02em] sm:text-5xl">
            {profile.studio_name || 'Spatial Commerce'}{' '}
            <span className="italic text-[#E04F33]">Overview.</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/deploy"
            className="rounded-full border border-[#E04F33]/40 bg-[#E04F33]/10 px-4 py-2.5 text-xs font-semibold text-[#E04F33] transition hover:bg-[#E04F33] hover:text-white"
          >
            ⚡ 1-Click Storefront Deploy
          </Link>
          <Link
            href="/dashboard/stores"
            className="rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-2.5 text-xs font-medium transition hover:border-[#E04F33]"
          >
            Sync Storefront
          </Link>
          <Link
            href="/dashboard/catalog"
            className="rounded-full bg-[#0C0C0D] px-5 py-2.5 text-xs font-medium text-[#FAF9F6] transition hover:bg-[#E04F33]"
          >
            Open Spatial Catalog →
          </Link>
        </div>
      </div>

      {/* 6 Executive KPI Cards */}
      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Card 1: Catalog Coverage */}
        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5 shadow-[0_12px_32px_-20px_rgba(12,12,13,0.18)]">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
            <span>Spatial Coverage</span>
            <span className="text-[#E04F33]">{metrics.coveragePct}%</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-serif text-4xl leading-none">
              {metrics.ready.length}
            </span>
            <span className="text-xs opacity-55">
              of {metrics.total} SKUs in 3D
            </span>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[var(--st-pedestal)]">
            <div
              className="h-full rounded-full bg-[#E04F33] transition-all duration-500"
              style={{ width: `${Math.max(metrics.coveragePct, metrics.ready.length > 0 ? 4 : 0)}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] opacity-60">
            <span>{metrics.published.length} live on storefront</span>
            <Link href="/dashboard/catalog?status=ready" className="font-medium text-[#E04F33] hover:underline">
              Inspect →
            </Link>
          </div>
        </div>

        {/* Card 2: Queue & Engine Concurrency */}
        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5 shadow-[0_12px_32px_-20px_rgba(12,12,13,0.18)]">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
            <span>Reconstruction Engine</span>
            <span
              className={
                profile.queue_paused ? 'text-amber-600' : 'text-emerald-600'
              }
            >
              {profile.queue_paused
                ? 'PAUSED'
                : `${profile.concurrency_limit}x PARALLEL`}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-serif text-4xl leading-none">
              {metrics.processing.length + metrics.queued.length}
            </span>
            <span className="text-xs opacity-55">
              active ({metrics.processing.length} running · {metrics.queued.length} queued)
            </span>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-[var(--st-border)] pt-3 text-[11px]">
            <span className="opacity-60">
              {metrics.imported.length} imported awaiting 3D
            </span>
            <Link
              href="/dashboard/queue"
              className="font-medium text-[#E04F33] hover:underline"
            >
              Queue Center →
            </Link>
          </div>
        </div>

        {/* Card 3: Shopper 3D & AR Telemetry */}
        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5 shadow-[0_12px_32px_-20px_rgba(12,12,13,0.18)]">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
            <span>Storefront Engagement</span>
            <span>AR RATE {metrics.arRate}%</span>
          </div>
          <div className="mt-2 flex items-baseline gap-4">
            <div>
              <span className="font-serif text-4xl leading-none">
                {metrics.totalViews.toLocaleString('en-US')}
              </span>
              <span className="ml-1.5 text-xs opacity-55">3D views</span>
            </div>
            <div className="border-l border-[var(--st-border)] pl-4">
              <span className="font-serif text-3xl leading-none text-[#E04F33]">
                {metrics.totalAr.toLocaleString('en-US')}
              </span>
              <span className="ml-1.5 text-xs opacity-55">AR</span>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-[var(--st-border)] pt-3 text-[11px]">
            <span className="opacity-60">
              Est. ${metrics.estSavings.toLocaleString('en-US')} studio cost saved
            </span>
            <Link
              href="/dashboard/analytics"
              className="font-medium text-[#E04F33] hover:underline"
            >
              ROI Report →
            </Link>
          </div>
        </div>
      </div>

      {/* Proportional Pipeline Distribution Strip */}
      <div className="mb-8 rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-60">
            Catalog Pipeline Breakdown ({metrics.total} Total Specimens)
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Ready ({metrics.ready.length})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#E04F33]" />
              Processing ({metrics.processing.length})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Queued ({metrics.queued.length})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-stone-400" />
              Imported ({metrics.imported.length})
            </span>
            {metrics.failed.length > 0 && (
              <span className="flex items-center gap-1.5 text-red-500">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                Failed ({metrics.failed.length})
              </span>
            )}
          </div>
        </div>

        <div className="flex h-3 overflow-hidden rounded-full bg-[var(--st-pedestal)]">
          {metrics.total > 0 && (
            <>
              <div
                style={{ width: `${(metrics.ready.length / metrics.total) * 100}%` }}
                className="bg-emerald-500 transition-all"
              />
              <div
                style={{ width: `${(metrics.processing.length / metrics.total) * 100}%` }}
                className="bg-[#E04F33] transition-all"
              />
              <div
                style={{ width: `${(metrics.queued.length / metrics.total) * 100}%` }}
                className="bg-amber-400 transition-all"
              />
              <div
                style={{ width: `${(metrics.imported.length / metrics.total) * 100}%` }}
                className="bg-stone-400/55 transition-all"
              />
              <div
                style={{ width: `${(metrics.failed.length / metrics.total) * 100}%` }}
                className="bg-red-500 transition-all"
              />
            </>
          )}
        </div>
      </div>

      {/* Main Two-Column Executive Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 7 cols: Ready 3D Showcase */}
        <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 lg:col-span-7">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
                Spatial Showcase
              </div>
              <h2 className="font-serif text-2xl">
                Ready 3D Specimens
              </h2>
            </div>
            <Link
              href="/dashboard/catalog"
              className="rounded-full border border-[var(--st-border)] px-3.5 py-1.5 text-xs font-medium transition hover:border-[#E04F33]"
            >
              View all {metrics.total} →
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="aspect-square animate-pulse rounded-2xl bg-[var(--st-pedestal)]"
                />
              ))}
            </div>
          ) : recentReady.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--st-border)] bg-[var(--st-pedestal)] p-8 text-center">
              <p className="font-serif text-2xl">No ready 3D meshes yet</p>
              <p className="mt-1 text-xs opacity-60">
                Upload a single product photo or batch-enqueue items from your connected store.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <Link
                  href="/dashboard/new"
                  className="rounded-full bg-[#0C0C0D] px-4 py-2 text-xs font-medium text-[#FAF9F6]"
                >
                  + Single Specimen
                </Link>
                {metrics.imported.length > 0 && (
                  <button
                    type="button"
                    disabled={busyBatch}
                    onClick={enqueueNextFive}
                    className="rounded-full bg-[#E04F33] px-4 py-2 text-xs font-medium text-white"
                  >
                    Generate First 5 Imported
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3">
              {recentReady.map((p) => {
                const thumb = p.preview_url || p.original_image;
                return (
                  <Link
                    key={p.id}
                    href={`/dashboard/products/${p.id}`}
                    className="group overflow-hidden rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] transition hover:-translate-y-0.5 hover:border-[#E04F33]/50"
                  >
                    <div className="relative aspect-square overflow-hidden p-3">
                      {thumb && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumb}
                          alt={p.name || 'Specimen'}
                          loading="lazy"
                          className="h-full w-full object-contain transition duration-300 group-hover:scale-105"
                        />
                      )}
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-emerald-500/90 px-2 py-0.5 font-mono text-[9px] font-medium uppercase text-white">
                        3D Ready
                      </span>
                    </div>
                    <div className="border-t border-[var(--st-border)] bg-[var(--st-surface)] px-3.5 py-2.5">
                      <div className="truncate text-xs font-semibold group-hover:text-[#E04F33]">
                        {p.name || 'Untitled specimen'}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] opacity-55">
                        <span>{p.embed_views ?? 0} views</span>
                        <span>{p.published !== false ? '● Live' : '○ Draft'}</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Right 5 cols: Live Queue Feed + Storefronts Accelerator */}
        <div className="space-y-6 lg:col-span-5">
          {/* Active Queue Box */}
          <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
                  Live Worker Stream
                </div>
                <h2 className="font-serif text-2xl">Queue Activity</h2>
              </div>
              <Link
                href="/dashboard/queue"
                className="font-mono text-[11px] text-[#E04F33] hover:underline"
              >
                Manage →
              </Link>
            </div>

            {activeJobs.length > 0 ? (
              <div className="space-y-2.5">
                {activeJobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium">
                        {job.name || 'Untitled'}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] uppercase text-[#E04F33]">
                        {job.status === 'processing'
                          ? `${job.progress ?? 0}%`
                          : 'Queued'}
                      </span>
                    </div>
                    {job.status === 'processing' && (
                      <div className="mt-2 h-1 overflow-hidden rounded-full bg-black/10">
                        <div
                          className="h-full rounded-full bg-[#E04F33] transition-all"
                          style={{ width: `${Math.max(job.progress ?? 0, 6)}%` }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4 text-xs">
                <div className="font-medium">
                  Worker idle · Ready for batch reconstruction
                </div>
                <p className="mt-1 opacity-65">
                  {metrics.imported.length > 0
                    ? `${metrics.imported.length} synced store products are waiting to be converted into 3D.`
                    : 'All synced products have been processed or are ready.'}
                </p>
                {metrics.imported.length > 0 && (
                  <button
                    type="button"
                    disabled={busyBatch}
                    onClick={enqueueNextFive}
                    className="mt-3 rounded-full bg-[#E04F33] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#c84127] disabled:opacity-50"
                  >
                    {busyBatch
                      ? 'Dispatching…'
                      : `Enqueue Next ${Math.min(5, metrics.imported.length)} Specimens →`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Connected Storefronts Summary */}
          <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] opacity-55">
                  Catalog Sync
                </div>
                <h2 className="font-serif text-2xl">Storefront Origins</h2>
              </div>
              <Link
                href="/dashboard/stores"
                className="rounded-full border border-[var(--st-border)] px-3 py-1 text-xs font-medium hover:border-[#E04F33]"
              >
                {stores.length > 0 ? 'Configure' : '+ Connect'}
              </Link>
            </div>

            {stores.length === 0 ? (
              <p className="text-xs opacity-65">
                Connect Shopify, WooCommerce, or any custom catalog URL to pull product photography automatically.
              </p>
            ) : (
              <div className="space-y-2.5">
                {stores.map((st) => {
                  const storeProducts = products.filter(
                    (p) => p.store_id === st.id
                  );
                  const storeReady = storeProducts.filter(
                    (p) => p.status === 'ready'
                  ).length;
                  return (
                    <div
                      key={st.id}
                      className="flex items-center justify-between rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{st.name}</div>
                        <div className="truncate font-mono text-[10px] opacity-55">
                          {st.platform.toUpperCase()} · {storeReady}/{storeProducts.length} ready
                        </div>
                      </div>
                      <Link
                        href={`/dashboard/catalog?store=${st.id}`}
                        className="shrink-0 font-mono text-[11px] text-[#E04F33] hover:underline"
                      >
                        Filter →
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {embedModalStore && stores.find((s) => s.id === embedModalStore) && (
        <StoreEmbedModal
          store={stores.find((s) => s.id === embedModalStore)!}
          onClose={() => setEmbedModalStore(null)}
        />
      )}
    </main>
  );
}
