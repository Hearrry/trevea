'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useStudio } from './StudioContext';
import CommandPalette from './CommandPalette';
import QueuePausedNotice from './QueuePausedNotice';
import ReplaceImageModal from './ReplaceImageModal';
import type { StudioTheme } from '@/lib/types';

function NavIcon({ name }: { name: string }) {
  const cls = 'h-4 w-4 shrink-0';
  switch (name) {
    case 'overview':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={cls}>
          <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
        </svg>
      );
    case 'catalog':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={cls}>
          <path d="M12 2.5 3.5 7v10L12 21.5l8.5-4.5V7L12 2.5Z" />
          <path d="M3.5 7 12 11.5 20.5 7M12 11.5v10" />
        </svg>
      );
    case 'queue':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={cls}>
          <path d="M4 7h16M4 12h10M4 17h13" strokeLinecap="round" />
          <circle cx="18.5" cy="12" r="2" fill="currentColor" />
        </svg>
      );
    case 'stores':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={cls}>
          <path d="M3.5 9.5 5 4h14l1.5 5.5a3.5 3.5 0 0 1-6.8 1.2 3.5 3.5 0 0 1-3.4 0A3.5 3.5 0 0 1 3.5 9.5Z" />
          <path d="M5 10.8V20h14v-9.2" />
        </svg>
      );
    case 'deploy':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={cls}>
          <path d="M13 2.5 5.5 13h5.5l-1 8.5 8.5-10.5H13l0-8.5Z" strokeLinejoin="round" />
        </svg>
      );
    case 'new':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={cls}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 8.2v7.6M8.2 12h7.6" strokeLinecap="round" />
        </svg>
      );
    case 'help':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={cls}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6" strokeLinecap="round" />
          <circle cx="12" cy="16.9" r="0.6" fill="currentColor" />
        </svg>
      );
    case 'analytics':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={cls}>
          <path d="M4 19.5V13M9.5 19.5V8.5M15 19.5V11M20 19.5V5" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className={cls}>
          <circle cx="12" cy="12" r="3.2" />
          <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" strokeLinecap="round" />
        </svg>
      );
  }
}

export default function StudioShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    products,
    stores,
    profile,
    theme,
    setCommandOpen,
    runQueueAction,
    setQuickTheme,
  } = useStudio();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      if ((localStorage.getItem('trevea_sidebar_collapsed') ?? localStorage.getItem('threedify_sidebar_collapsed')) === '1') {
        setCollapsed(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  function toggleCollapse() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('trevea_sidebar_collapsed', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  }

  const queuedCount = products.filter((p) => p.status === 'queued').length;
  const processingCount = products.filter(
    (p) => p.status === 'processing'
  ).length;
  const activeJobs = queuedCount + processingCount;
  const studioTitle = profile.studio_name || 'Trevea';

  const navGroups = [
    {
      heading: 'Workspace',
      items: [
        {
          id: 'overview',
          label: 'Studio Overview',
          href: '/dashboard',
          active: pathname === '/dashboard',
          badge: null as string | null,
        },
        {
          id: 'catalog',
          label: 'Spatial Catalog',
          href: '/dashboard/catalog',
          active:
            pathname?.startsWith('/dashboard/catalog') ||
            pathname?.startsWith('/dashboard/products'),
          badge: products.length > 0 ? String(products.length) : null,
        },
        {
          id: 'queue',
          label: 'Queue Center',
          href: '/dashboard/queue',
          active: pathname?.startsWith('/dashboard/queue'),
          badge:
            activeJobs > 0
              ? String(activeJobs)
              : profile.queue_paused
                ? 'PAUSED'
                : null,
          accentBadge: activeJobs > 0,
        },
      ],
    },
    {
      heading: 'Storefronts',
      items: [
        {
          id: 'stores',
          label: 'Storefront Origins',
          href: '/dashboard/stores',
          active: pathname?.startsWith('/dashboard/stores'),
          badge: stores.length > 0 ? String(stores.length) : null,
        },
        {
          id: 'deploy',
          label: '1-Click Deploy',
          href: '/dashboard/deploy',
          active: pathname?.startsWith('/dashboard/deploy'),
          badge: stores.some((s) => s.embed_config?.verifiedLive)
            ? 'LIVE'
            : null,
          accentBadge: stores.some((s) => s.embed_config?.verifiedLive),
        },
        {
          id: 'new',
          label: 'Single Specimen',
          href: '/dashboard/new',
          active: pathname?.startsWith('/dashboard/new'),
          badge: null,
        },
      ],
    },
    {
      heading: 'Intelligence',
      items: [
        {
          id: 'analytics',
          label: 'Engagement & ROI',
          href: '/dashboard/analytics',
          active: pathname?.startsWith('/dashboard/analytics'),
          badge: null,
        },
        {
          id: 'settings',
          label: 'Studio Settings',
          href: '/dashboard/settings',
          active: pathname?.startsWith('/dashboard/settings'),
          badge: null,
        },
        {
          id: 'help',
          label: 'Guide & Help',
          href: '/dashboard/help',
          active: pathname?.startsWith('/dashboard/help'),
          badge: products.length === 0 ? 'START' : null,
          accentBadge: products.length === 0,
        },
      ],
    },
  ];

  // Current breadcrumb label
  const currentCrumb =
    pathname === '/dashboard'
      ? 'Studio Overview'
      : pathname?.startsWith('/dashboard/catalog')
        ? 'Spatial Catalog'
        : pathname?.startsWith('/dashboard/products')
          ? 'Specimen Brand Studio'
          : pathname?.startsWith('/dashboard/queue')
            ? 'Queue Control Center'
            : pathname?.startsWith('/dashboard/stores')
              ? 'Storefront Origins'
              : pathname?.startsWith('/dashboard/deploy')
                ? '1-Click Storefront Deploy'
                : pathname?.startsWith('/dashboard/new')
                ? 'Single Specimen'
                : pathname?.startsWith('/dashboard/analytics')
                  ? 'Engagement & ROI'
                  : pathname?.startsWith('/dashboard/settings')
                    ? 'Studio Settings'
                    : pathname?.startsWith('/dashboard/help')
                      ? 'Guide & Help'
                      : 'Studio';

  const SidebarBody = ({ mobile = false }: { mobile?: boolean }) => {
    const isCompact = !mobile && collapsed;
    return (
      <div
        data-lenis-prevent
        className="flex h-full flex-col justify-between border-r border-[var(--st-border)] bg-[var(--st-sidebar)] text-[var(--st-ink)] select-none"
      >
        {/* Top Brand + Search */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/dashboard"
              className="flex min-w-0 items-center gap-2.5"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#0C0C0D] font-serif text-base italic text-[#FAF9F6] ring-1 ring-white/15">
                T
              </span>
              {!isCompact && (
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold tracking-tight">
                    {studioTitle}
                  </div>
                  <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-[#E04F33]">
                    Spatial Studio
                  </div>
                </div>
              )}
            </Link>

            {!mobile ? (
              <button
                type="button"
                onClick={toggleCollapse}
                title={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
                className="hidden h-7 w-7 shrink-0 place-items-center rounded-full border border-[var(--st-border)] text-xs opacity-60 transition hover:opacity-100 lg:grid"
              >
                {isCompact ? '»' : '«'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-full border border-[var(--st-border)] px-2.5 py-1 text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Quick Cmd+K Trigger */}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className={`mt-4 flex w-full items-center justify-between rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-2 text-xs transition hover:border-[#E04F33]/50 ${
              isCompact ? 'justify-center px-0' : ''
            }`}
          >
            {isCompact ? (
              <span className="font-mono text-[10px] text-[#E04F33]">⌘K</span>
            ) : (
              <>
                <span className="opacity-55">Quick jump…</span>
                <kbd className="rounded bg-[var(--st-pedestal)] px-1.5 py-0.5 font-mono text-[10px] opacity-70">
                  ⌘K
                </kbd>
              </>
            )}
          </button>

          {/* Navigation Groups */}
          <div className="mt-5 space-y-5">
            {navGroups.map((group) => (
              <div key={group.heading}>
                {!isCompact && (
                  <div className="mb-1.5 px-2.5 font-mono text-[9px] uppercase tracking-[0.18em] opacity-45">
                    {group.heading}
                  </div>
                )}
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const active = Boolean(item.active);
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        title={isCompact ? item.label : undefined}
                        className={`group flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                          isCompact ? 'justify-center px-0' : ''
                        } ${
                          active
                            ? 'bg-[#0C0C0D] text-[#FAF9F6] shadow-sm'
                            : 'opacity-70 hover:bg-[var(--st-pedestal)] hover:opacity-100'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <NavIcon name={item.id} />
                          {!isCompact && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </div>
                        {!isCompact && item.badge && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                              (item as any).accentBadge
                                ? 'bg-[#E04F33] text-white'
                                : active
                                  ? 'bg-white/20 text-current'
                                  : 'bg-[var(--st-pedestal)] opacity-80'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Queue Pulse + Theme + User Account */}
        <div className="space-y-3 border-t border-[var(--st-border)] p-4">
          {/* Compact Queue Status Card */}
          {!isCompact && (
            <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-surface)] p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.13em]">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      profile.queue_paused
                        ? 'bg-amber-500'
                        : activeJobs > 0
                          ? 'animate-pulse bg-[#E04F33]'
                          : 'bg-emerald-500'
                    }`}
                  />
                  <span>
                    {profile.queue_paused
                      ? queuedCount > 0
                        ? `Paused · ${queuedCount} waiting`
                        : 'Queue Paused'
                      : activeJobs > 0
                        ? `${processingCount} Active · ${queuedCount} Queued`
                        : 'Studio Idle'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    runQueueAction({
                      action: profile.queue_paused ? 'resume' : 'pause',
                    })
                  }
                  className="font-mono text-[10px] text-[#E04F33] hover:underline"
                >
                  {profile.queue_paused ? 'Resume' : 'Pause'}
                </button>
              </div>
            </div>
          )}

          {/* Quick Studio Theme Swatches */}
          {!isCompact && (
            <div className="flex items-center justify-between rounded-xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3 py-1.5">
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] opacity-55">
                Theme
              </span>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'alabaster', hex: '#FAF9F6', label: 'Alabaster' },
                    { id: 'limestone', hex: '#EAE4D8', label: 'Limestone' },
                    { id: 'obsidian', hex: '#121215', label: 'Obsidian Dark' },
                  ] as { id: StudioTheme; hex: string; label: string }[]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    title={t.label}
                    onClick={() => setQuickTheme(t.id)}
                    style={{ backgroundColor: t.hex }}
                    className={`h-4 w-4 rounded-full border transition ${
                      theme === t.id
                        ? 'scale-110 border-[#E04F33] ring-2 ring-[#E04F33]/35'
                        : 'border-black/25 opacity-75 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* User Row */}
          <div
            className={`flex items-center justify-between gap-2 pt-1 text-xs ${
              isCompact ? 'flex-col' : ''
            }`}
          >
            {!isCompact && (
              <div className="min-w-0">
                <div className="truncate font-mono text-[11px] opacity-70">
                  {profile.email || 'studio@trevea.com'}
                </div>
                <Link
                  href="/"
                  className="font-mono text-[10px] uppercase tracking-wider opacity-45 hover:text-[#E04F33] hover:opacity-100"
                >
                  Public Story ↗
                </Link>
              </div>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="shrink-0 rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-1.5 text-[11px] font-medium opacity-75 transition hover:border-[#E04F33] hover:opacity-100"
            >
              {isCompact ? '↪' : 'Sign out'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      data-studio-theme={theme}
      className="min-h-screen bg-[var(--st-bg)] text-[var(--st-ink)] transition-colors duration-200"
    >
      <CommandPalette />
      <QueuePausedNotice />
      <ReplaceImageModal />

      <div className="flex min-h-screen">
        {/* Desktop Persistent Slide-Bar */}
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 transition-[width] duration-300 ease-out lg:block ${
            collapsed ? 'w-[76px]' : 'w-[264px]'
          }`}
        >
          <SidebarBody />
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/55"
            />
            <div className="relative z-10 h-full w-[276px]">
              <SidebarBody mobile />
            </div>
          </div>
        )}

        {/* Main Workspace Pane */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Slim Contextual Top Utility Bar */}
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--st-border)] bg-[var(--st-bg)] px-4 py-3 sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="shrink-0 rounded-xl border border-[var(--st-border)] bg-[var(--st-surface)] px-3 py-1.5 text-xs font-medium lg:hidden"
              >
                ☰<span className="hidden sm:inline"> Menu</span>
              </button>
              <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.15em]">
                <span className="hidden truncate opacity-45 md:inline">{studioTitle}</span>
                <span className="hidden opacity-30 md:inline">/</span>
                <span className="truncate font-semibold text-[#E04F33]">
                  {currentCrumb}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/dashboard/help"
                title="Guide & Help"
                aria-label="Guide & Help"
                className={`grid h-8 w-8 place-items-center rounded-full border text-xs font-semibold transition hover:border-[#E04F33] hover:text-[#E04F33] ${
                  pathname?.startsWith('/dashboard/help')
                    ? 'border-[#E04F33] text-[#E04F33]'
                    : 'border-[var(--st-border)] bg-[var(--st-surface)]'
                }`}
              >
                ?
              </Link>
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="hidden items-center gap-2 rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-3.5 py-1.5 text-xs opacity-75 transition hover:border-[#E04F33] hover:opacity-100 sm:flex"
              >
                <span>Search studio</span>
                <kbd className="font-mono text-[10px] opacity-60">⌘K</kbd>
              </button>
              <Link
                href="/dashboard/new"
                className="whitespace-nowrap rounded-full bg-[#0C0C0D] px-3.5 py-1.5 text-xs font-medium text-[#FAF9F6] transition hover:bg-[#E04F33] sm:px-4"
              >
                +<span className="hidden sm:inline"> New Specimen</span><span className="sm:hidden"> New</span>
              </Link>
            </div>
          </header>

          {/* Active Sidebar Page Content */}
          <div className="flex-1">{children}</div>
        </div>
      </div>
    </div>
  );
}
