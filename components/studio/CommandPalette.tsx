'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStudio } from './StudioContext';

const QUICK_ROUTES = [
  { label: 'Studio Overview', sub: 'Executive stats & pipeline summary', href: '/dashboard' },
  { label: 'Spatial Catalog', sub: 'Browse, filter & bulk-manage specimens', href: '/dashboard/catalog' },
  { label: 'Queue Control Center', sub: 'Live 3D progress, pause & stop', href: '/dashboard/queue' },
  { label: 'Storefront Origins', sub: 'Shopify, WooCommerce, XML, CSV & URL sync', href: '/dashboard/stores' },
  { label: '1-Click Storefront Deploy', sub: 'Auto-inject 3D & AR onto live stores + preview', href: '/dashboard/deploy' },
  { label: 'Upload Single Specimen', sub: 'Reconstruct one 2D product photo', href: '/dashboard/new' },
  { label: 'Engagement & ROI', sub: '3D views, mobile AR launches & cost savings', href: '/dashboard/analytics' },
  { label: 'Studio Settings', sub: 'Themes, parallel jobs, defaults & backups', href: '/dashboard/settings' },
  { label: 'Guide & Help', sub: 'How Trevea works, step-by-step checklist, photo tips & FAQ', href: '/dashboard/help' },
];

export default function CommandPalette() {
  const router = useRouter();
  const {
    commandOpen,
    setCommandOpen,
    products,
    profile,
    runQueueAction,
    setQuickTheme,
  } = useStudio();
  const [q, setQ] = useState('');

  const matchingPages = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return QUICK_ROUTES;
    return QUICK_ROUTES.filter(
      (r) =>
        r.label.toLowerCase().includes(s) || r.sub.toLowerCase().includes(s)
    );
  }, [q]);

  const matchingProducts = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return products.slice(0, 6);
    return products
      .filter((p) =>
        [p.name, p.sku, p.external_id, p.external_handle, p.status]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(s)
      )
      .slice(0, 8);
  }, [q, products]);

  if (!commandOpen) return null;

  function go(href: string) {
    setCommandOpen(false);
    setQ('');
    router.push(href);
  }

  return (
    <div
      onClick={() => setCommandOpen(false)}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[12vh]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-lenis-prevent
        className="w-full max-w-xl overflow-hidden rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] text-[var(--st-ink)] shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-[var(--st-border)] px-5 py-3.5">
          <span className="font-mono text-xs text-[#E04F33]">⌘K</span>
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Jump to page, search specimen by name/SKU, or switch theme…"
            className="w-full bg-transparent text-sm outline-none placeholder:opacity-45"
          />
          <button
            type="button"
            onClick={() => setCommandOpen(false)}
            className="rounded-full border border-[var(--st-border)] px-2.5 py-0.5 font-mono text-[10px] opacity-60 hover:opacity-100"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto p-3">
          {/* Quick Studio Actions */}
          <div className="mb-3">
            <div className="px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] opacity-45">
              Quick Studio Commands
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5 px-2">
              <button
                type="button"
                onClick={() => {
                  runQueueAction({
                    action: profile.queue_paused ? 'resume' : 'pause',
                  });
                  setCommandOpen(false);
                }}
                className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-1 text-xs font-medium hover:border-[#E04F33]"
              >
                {profile.queue_paused ? '▶ Resume Queue' : '❚❚ Pause Queue'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickTheme('alabaster');
                  setCommandOpen(false);
                }}
                className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-1 text-xs font-medium hover:border-[#E04F33]"
              >
                Theme: Alabaster
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickTheme('limestone');
                  setCommandOpen(false);
                }}
                className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-1 text-xs font-medium hover:border-[#E04F33]"
              >
                Theme: Limestone
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickTheme('obsidian');
                  setCommandOpen(false);
                }}
                className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-1 text-xs font-medium hover:border-[#E04F33]"
              >
                Theme: Obsidian Dark
              </button>
            </div>
          </div>

          {/* Pages */}
          {matchingPages.length > 0 && (
            <div className="mb-3">
              <div className="px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] opacity-45">
                Studio Pages
              </div>
              <div className="space-y-0.5">
                {matchingPages.map((r) => (
                  <button
                    key={r.href}
                    type="button"
                    onClick={() => go(r.href)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-[var(--st-pedestal)]"
                  >
                    <div>
                      <div className="font-semibold">{r.label}</div>
                      <div className="text-[11px] opacity-55">{r.sub}</div>
                    </div>
                    <span className="font-mono text-[10px] opacity-40">→</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Specimens */}
          {matchingProducts.length > 0 && (
            <div>
              <div className="px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] opacity-45">
                Specimens ({matchingProducts.length})
              </div>
              <div className="space-y-0.5">
                {matchingProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => go(`/dashboard/products/${p.id}`)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition hover:bg-[var(--st-pedestal)]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-[var(--st-pedestal)] p-0.5">
                        {(p.preview_url || p.original_image) && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.preview_url || p.original_image || ''}
                            alt=""
                            className="h-full w-full object-contain"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {p.name || 'Untitled specimen'}
                        </div>
                        <div className="truncate font-mono text-[10px] opacity-50">
                          {p.sku ? `SKU ${p.sku}` : p.external_id ? `ID ${p.external_id}` : p.id.slice(0, 8)}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-[var(--st-border)] px-2 py-0.5 font-mono text-[10px] uppercase">
                      {p.status}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
