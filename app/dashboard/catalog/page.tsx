'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useStudio } from '@/components/studio/StudioContext';
import { useConfirm } from '@/components/studio/ConfirmDialog';
import { describeProductIssue } from '@/lib/friendly-errors';
import {
  formatModelBytes,
  type CatalogLayoutMode,
  type Product,
  type ProductStatus,
} from '@/lib/types';

const STATUS_BADGE: Record<ProductStatus, string> = {
  imported: 'bg-stone-500/15 text-current border-[var(--st-border)]',
  queued: 'bg-amber-500/15 text-amber-600 border-amber-500/30',
  processing: 'bg-[#E04F33]/15 text-[#E04F33] border-[#E04F33]/35',
  ready: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30',
  failed: 'bg-red-500/15 text-red-500 border-red-500/30',
};

type SortKey = 'newest' | 'views' | 'ar' | 'name';

export default function SpatialCatalogPage() {
  return (
    <Suspense fallback={<div className="p-10 text-xs opacity-60">Loading catalog…</div>}>
      <SpatialCatalogInner />
    </Suspense>
  );
}

function SpatialCatalogInner() {
  const searchParams = useSearchParams();
  const {
    loading,
    products,
    stores,
    profile,
    runQueueAction,
    updateSettings,
    openReplaceImage,
  } = useStudio();

  const [storeFilter, setStoreFilter] = useState<string>(
    searchParams.get('store') || 'all'
  );
  const [statusFilter, setStatusFilter] = useState<string>(
    searchParams.get('status') || 'all'
  );
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [layout, setLayout] = useState<CatalogLayoutMode>(
    profile.settings.catalogLayout || 'grid'
  );
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busyAction, setBusyAction] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDialog, askConfirm] = useConfirm();

  useEffect(() => {
    if (!bulkNotice) return;
    const t = setTimeout(() => setBulkNotice(null), 4500);
    return () => clearTimeout(t);
  }, [bulkNotice]);

  useEffect(() => {
    if (profile.settings.catalogLayout) {
      setLayout(profile.settings.catalogLayout);
    }
  }, [profile.settings.catalogLayout]);

  const pageSize = profile.settings.itemsPerPage || 24;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (storeFilter === 'manual' && p.store_id !== null) return false;
      if (
        storeFilter !== 'all' &&
        storeFilter !== 'manual' &&
        p.store_id !== storeFilter
      ) {
        return false;
      }
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q) {
        const hay = [p.name, p.sku, p.external_id, p.external_handle]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'views') {
      sorted.sort((a, b) => (b.embed_views ?? 0) - (a.embed_views ?? 0));
    } else if (sortBy === 'ar') {
      sorted.sort((a, b) => (b.ar_clicks ?? 0) - (a.ar_clicks ?? 0));
    } else if (sortBy === 'name') {
      sorted.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    return sorted;
  }, [products, storeFilter, statusFilter, search, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [storeFilter, statusFilter, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize]
  );

  const counts = useMemo(() => {
    const c = { all: products.length, imported: 0, queued: 0, processing: 0, ready: 0, failed: 0 };
    for (const p of products) c[p.status] = (c[p.status] ?? 0) + 1;
    return c;
  }, [products]);

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllFiltered() {
    if (selected.size === filtered.length && filtered.length > 0) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map((p) => p.id)));
    }
  }

  async function execBulk(payload: Record<string, unknown>, clear = true) {
    setBusyAction(true);
    const ok = await runQueueAction(payload);
    if (clear && ok) setSelected(new Set());
    setBusyAction(false);
    return ok;
  }

  async function deleteSelected() {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    const everything = ids.length === products.length;
    const withModels = products.filter((p) => selected.has(p.id) && p.status === 'ready').length;
    const confirmed = await askConfirm({
      title: everything
        ? `Delete all ${ids.length} products?`
        : `Delete ${ids.length} product${ids.length === 1 ? '' : 's'}?`,
      message:
        (withModels > 0
          ? `${withModels} of them have 3D models — those will disappear from your storefront too. `
          : '') + 'This cannot be undone. Re-sync the store any time to import products again.',
      confirmLabel: everything ? 'Delete all' : 'Delete',
      destructive: true,
    });
    if (!confirmed) return;
    const ok = await execBulk({ action: 'bulk_delete', ids });
    setBulkNotice(
      ok
        ? { ok: true, text: `Deleted ${ids.length} product${ids.length === 1 ? '' : 's'}.` }
        : { ok: false, text: 'Could not delete the selected products. Please try again.' }
    );
  }

  function switchLayout(next: CatalogLayoutMode) {
    setLayout(next);
    updateSettings({ settings: { catalogLayout: next } });
  }

  function exportCsv() {
    const headers = [
      'id',
      'name',
      'sku',
      'external_id',
      'status',
      'published',
      'embed_views',
      'ar_clicks',
      'model_url',
    ];
    const rows = filtered.map((p: Product) =>
      headers
        .map((k) => {
          const val = String((p as any)[k] ?? '');
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trevea-catalog-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const selectedList = products.filter((p) => selected.has(p.id));
  const canGenerateIds = selectedList
    .filter((p) => p.status === 'imported' || p.status === 'failed')
    .map((p) => p.id);
  const canStopIds = selectedList
    .filter((p) => p.status === 'queued' || p.status === 'processing')
    .map((p) => p.id);
  const readySelectedIds = selectedList
    .filter((p) => p.status === 'ready')
    .map((p) => p.id);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-10">
      {confirmDialog}
      {bulkNotice && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 z-[150] -translate-x-1/2 rounded-full px-5 py-2.5 text-xs font-medium shadow-xl ${
            bulkNotice.ok ? 'bg-[#0C0C0D] text-[#FAF9F6]' : 'bg-red-600 text-white'
          }`}
        >
          {bulkNotice.text}
        </div>
      )}
      {/* Header */}
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.18em] opacity-55">
            Specimen Registry · {products.length} Total Items
          </div>
          <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
            Spatial <span className="italic text-[#E04F33]">Catalog.</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Grid / Table Switcher */}
          <div className="flex rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] p-1 text-xs">
            <button
              type="button"
              onClick={() => switchLayout('grid')}
              className={`rounded-full px-3.5 py-1 font-medium transition ${
                layout === 'grid'
                  ? 'bg-[#0C0C0D] text-[#FAF9F6]'
                  : 'opacity-65 hover:opacity-100'
              }`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => switchLayout('table')}
              className={`rounded-full px-3.5 py-1 font-medium transition ${
                layout === 'table'
                  ? 'bg-[#0C0C0D] text-[#FAF9F6]'
                  : 'opacity-65 hover:opacity-100'
              }`}
            >
              Table
            </button>
          </div>

          <button
            type="button"
            onClick={exportCsv}
            className="rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-2 text-xs font-medium transition hover:border-[#E04F33]"
          >
            ↓ Export CSV
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="mb-6 space-y-3 rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
              className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2 text-xs font-medium outline-none"
            >
              <option value="all">All Origins ({products.length})</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.platform})
                </option>
              ))}
              <option value="manual">Single Uploads</option>
            </select>

            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by name, SKU, handle, or ID…"
              className="w-64 rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-2 text-xs outline-none focus:border-[#E04F33]"
            />

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2 text-xs font-medium outline-none"
            >
              <option value="newest">Sort: Newest</option>
              <option value="views">Sort: Most 3D Views</option>
              <option value="ar">Sort: Most AR Launches</option>
              <option value="name">Sort: Name A–Z</option>
            </select>
          </div>

          {filtered.length > 0 && (
            <button
              type="button"
              onClick={selectAllFiltered}
              className="font-mono text-[11px] uppercase tracking-wider opacity-65 hover:text-[#E04F33] hover:opacity-100"
            >
              {selected.size === filtered.length
                ? 'Clear Selection'
                : `Select All ${filtered.length}`}
            </button>
          )}
        </div>

        {/* Status Pills */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--st-border)] pt-3">
          {(
            ['all', 'ready', 'imported', 'queued', 'processing', 'failed'] as const
          ).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full px-3.5 py-1 text-xs font-medium capitalize transition ${
                statusFilter === st
                  ? 'bg-[#0C0C0D] text-[#FAF9F6]'
                  : 'bg-[var(--st-pedestal)] opacity-70 hover:opacity-100'
              }`}
            >
              {st} ({counts[st] ?? 0})
            </button>
          ))}
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selected.size > 0 && (
        <div className="sticky top-16 z-20 mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0C0C0D] px-5 py-3.5 text-xs text-[#FAF9F6] shadow-xl">
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-[#E04F33] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
              {selected.size} selected
            </span>
            <span className="hidden opacity-65 sm:inline">
              Uses your default 3D preset ({profile.settings.defaultOptions?.texture_quality ?? 'standard'} texture · PBR {profile.settings.defaultOptions?.pbr !== false ? 'On' : 'Off'})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canGenerateIds.length > 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  execBulk({
                    action: 'enqueue',
                    ids: canGenerateIds,
                    options: profile.settings.defaultOptions,
                  })
                }
                className="rounded-full bg-[#E04F33] px-4 py-1.5 font-semibold text-white hover:bg-[#c84127]"
              >
                Generate 3D ({canGenerateIds.length})
              </button>
            )}
            {readySelectedIds.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    execBulk({ action: 'bulk_publish', ids: readySelectedIds })
                  }
                  className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3.5 py-1.5 text-emerald-200 hover:bg-emerald-500/30"
                >
                  Publish ({readySelectedIds.length})
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    execBulk({ action: 'bulk_unpublish', ids: readySelectedIds })
                  }
                  className="rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 hover:bg-white/20"
                >
                  Unpublish
                </button>
              </>
            )}
            {canStopIds.length > 0 && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => execBulk({ action: 'stop', ids: canStopIds })}
                className="rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 hover:bg-white/20"
              >
                Stop ({canStopIds.length})
              </button>
            )}
            <button
              type="button"
              disabled={busyAction}
              onClick={deleteSelected}
              data-testid="bulk-delete"
              className="rounded-full border border-red-400/40 bg-red-500/20 px-3.5 py-1.5 text-red-200 hover:bg-red-500/35 disabled:opacity-50"
            >
              {busyAction ? 'Working…' : selected.size === products.length ? `Delete all (${selected.size})` : `Delete (${selected.size})`}
            </button>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="px-2 opacity-60 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div
              key={i}
              className="aspect-[4/5] animate-pulse rounded-[24px] bg-[var(--st-surface)]"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-14 text-center">
          <h2 className="font-serif text-3xl">No matching specimens</h2>
          <p className="mt-2 text-xs opacity-60">
            Adjust your filter criteria, sync a storefront, or upload a single product photo.
          </p>
        </div>
      ) : layout === 'grid' ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {paged.map((p) => {
            const thumb = p.preview_url || p.original_image;
            const checked = selected.has(p.id);
            return (
              <div
                key={p.id}
                className={`group relative overflow-hidden rounded-[24px] border bg-[var(--st-surface)] transition duration-200 hover:-translate-y-0.5 ${
                  checked
                    ? 'border-[#E04F33] ring-2 ring-[#E04F33]/25'
                    : 'border-[var(--st-border)]'
                }`}
              >
                <label
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-3.5 top-3.5 z-10 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] shadow-sm"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOne(p.id)}
                    className="h-3.5 w-3.5 accent-[#E04F33]"
                  />
                </label>

                {(p.status === 'imported' || p.status === 'failed') && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      execBulk(
                        {
                          action: 'enqueue',
                          ids: [p.id],
                          options: profile.settings.defaultOptions,
                        },
                        false
                      )
                    }
                    className="absolute right-3.5 top-3.5 z-10 rounded-full bg-[#0C0C0D] px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-[#FAF9F6] opacity-100 shadow transition hover:bg-[#E04F33] sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    + Make 3D
                  </button>
                )}

                {/* Replace-photo affordance pinned to the image area */}
                <div className="pointer-events-none absolute inset-x-0 top-0 z-10 aspect-square">
                  <button
                    type="button"
                    onClick={() => openReplaceImage(p.id)}
                    title="Wrong image? Replace the product photo"
                    data-testid="card-replace-photo"
                    className={`pointer-events-auto absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full border border-[var(--st-border)] bg-[var(--st-surface)]/95 px-2.5 py-1 text-[10px] font-semibold shadow-sm backdrop-blur transition hover:border-[#E04F33] hover:text-[#E04F33] ${
                      p.status === 'failed'
                        ? 'opacity-100'
                        : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100'
                    }`}
                  >
                    ⇄ {p.status === 'failed' ? 'Replace photo' : 'Photo'}
                  </button>
                </div>

                <Link href={`/dashboard/products/${p.id}`} className="block">
                  <div className="relative aspect-square overflow-hidden bg-[var(--st-pedestal)] p-4">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt={p.name || 'Product'}
                        loading="lazy"
                        className="h-full w-full object-contain transition duration-300 group-hover:scale-[1.04]"
                      />
                    ) : null}

                    {p.status === 'processing' && (
                      <div className="absolute inset-x-4 bottom-3 overflow-hidden rounded-full bg-black/15">
                        <div
                          className="h-1.5 bg-[#E04F33] transition-all"
                          style={{ width: `${Math.max(p.progress ?? 0, 8)}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="border-t border-[var(--st-border)] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-sm font-semibold group-hover:text-[#E04F33]">
                        {p.name || 'Untitled specimen'}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${STATUS_BADGE[p.status]}`}
                      >
                        {p.status === 'processing'
                          ? `${p.progress ?? 0}%`
                          : p.status}
                      </span>
                    </div>

                    {p.status === 'failed' && (
                      <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-red-600/90">
                        {describeProductIssue(p)?.title}
                      </p>
                    )}
                    {p.status === 'queued' && profile.queue_paused && (
                      <p className="mt-1.5 text-[11px] leading-snug text-amber-700">
                        ❚❚ Waiting — queue paused
                      </p>
                    )}

                    <div className="mt-2 flex items-center justify-between font-mono text-[10px] opacity-55">
                      <span className="truncate">
                        {p.sku
                          ? `SKU ${p.sku}`
                          : p.external_id
                            ? `ID ${p.external_id}`
                            : 'Manual'}
                      </span>
                      {p.status === 'ready' && (
                        <span>
                          {p.model_size_bytes
                            ? `${formatModelBytes(p.model_size_bytes)} · `
                            : ''}
                          {p.embed_views ?? 0}v · {p.ar_clicks ?? 0}ar
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </div>
            );
          })}
        </div>
      ) : (
        /* Compact High-Density Table Mode */
        <div className="overflow-hidden rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--st-border)] bg-[var(--st-pedestal)] font-mono text-[10px] uppercase tracking-[0.14em] opacity-65">
                  <th className="w-10 px-4 py-3">Sel</th>
                  <th className="px-4 py-3">Specimen</th>
                  <th className="px-4 py-3">SKU / Origin ID</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Visibility</th>
                  <th className="px-4 py-3">Telemetry</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--st-border)]">
                {paged.map((p) => {
                  const thumb = p.preview_url || p.original_image;
                  return (
                    <tr
                      key={p.id}
                      className="transition hover:bg-[var(--st-pedestal)]/60"
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selected.has(p.id)}
                          onChange={() => toggleOne(p.id)}
                          className="h-3.5 w-3.5 accent-[#E04F33]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/dashboard/products/${p.id}`}
                          className="flex items-center gap-3 font-semibold hover:text-[#E04F33]"
                        >
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-[var(--st-pedestal)] p-1">
                            {thumb && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={thumb}
                                alt=""
                                loading="lazy"
                                className="h-full w-full object-contain"
                              />
                            )}
                          </div>
                          <span className="max-w-[240px] truncate">
                            {p.name || 'Untitled specimen'}
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] opacity-65">
                        {p.sku || p.external_id || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase ${STATUS_BADGE[p.status]}`}
                        >
                          {p.status === 'processing'
                            ? `${p.progress}%`
                            : p.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        {p.status === 'ready'
                          ? p.published !== false
                            ? '● Live'
                            : '○ Draft'
                          : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] opacity-70">
                        {p.embed_views ?? 0} views · {p.ar_clicks ?? 0} AR
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openReplaceImage(p.id)}
                          title="Replace product photo"
                          className="mr-2 rounded-full border border-[var(--st-border)] px-2.5 py-1 font-mono text-[10px] hover:border-[#E04F33] hover:text-[#E04F33]"
                        >
                          ⇄ Photo
                        </button>
                        {p.status === 'imported' || p.status === 'failed' ? (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              execBulk(
                                {
                                  action: 'enqueue',
                                  ids: [p.id],
                                  options: profile.settings.defaultOptions,
                                },
                                false
                              )
                            }
                            className="rounded-full bg-[#0C0C0D] px-3 py-1 font-mono text-[10px] text-[#FAF9F6] hover:bg-[#E04F33]"
                          >
                            + Make 3D
                          </button>
                        ) : (
                          <Link
                            href={`/dashboard/products/${p.id}`}
                            className="font-mono text-[11px] text-[#E04F33] hover:underline"
                          >
                            Studio →
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-8 flex items-center justify-between rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-5 py-3 text-xs">
          <span className="font-mono text-[11px] opacity-60">
            Showing {(page - 1) * pageSize + 1}–
            {Math.min(page * pageSize, filtered.length)} of {filtered.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-full border border-[var(--st-border)] px-3.5 py-1.5 font-medium disabled:opacity-40"
            >
              ← Prev
            </button>
            <span className="px-2 font-mono text-[11px]">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-full border border-[var(--st-border)] px-3.5 py-1.5 font-medium disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
