'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import SpatialSculptureCanvas from '@/components/marketing/SpatialSculptureCanvas';

const STUDIO_NOTES = [
  {
    quote:
      'Every great physical object deserves to be turned in the light before it is bought.',
    caption: '01 · Tactile Conviction',
  },
  {
    quote:
      'Connect your catalog once. Keep every SKU, handle, and clean studio angle intact.',
    caption: '02 · Effortless Sync',
  },
  {
    quote:
      'One universal snippet in your theme lights up every published 3D product automatically.',
    caption: '03 · Zero-Touch Presence',
  },
];

interface AuthPortalShellProps {
  mode: 'login' | 'signup';
  title: React.ReactNode;
  subtitle: string;
  storePrefill?: string | null;
  children: React.ReactNode;
}

export default function AuthPortalShell({
  mode,
  title,
  subtitle,
  storePrefill,
  children,
}: AuthPortalShellProps) {
  const [noteIdx, setNoteIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setNoteIdx((prev) => (prev + 1) % STUDIO_NOTES.length);
    }, 6200);
    return () => clearInterval(id);
  }, []);

  const activeNote = STUDIO_NOTES[noteIdx];

  return (
    <div className="grid min-h-screen bg-[#FAF9F6] text-[#0C0C0D] lg:grid-cols-12">
      {/* Left Interactive Atelier Stage (Desktop) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0C0C0D] p-10 text-[#FAF9F6] lg:col-span-7 lg:flex xl:p-14">
        {/* Top bar */}
        <div className="relative z-10 flex items-center justify-between">
          <Link
            href="/"
            className="group inline-flex items-center gap-3 text-sm font-medium text-white/80 transition hover:text-white"
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-white/10 font-serif text-base italic text-white transition group-hover:bg-[#E04F33]">
              T
            </span>
            <span>Trevea</span>
            <span className="font-mono text-[11px] text-white/40 transition group-hover:text-white/70">
              ← Back to story
            </span>
          </Link>

          <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/65">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E04F33]" />
            Trevea Studio · Ready
          </span>
        </div>

        {/* Center Living 3D Sculpture Canvas + Soft Bottom Vignette */}
        <div className="absolute inset-0">
          <SpatialSculptureCanvas mode="atelier" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[#0C0C0D] via-[#0C0C0D]/80 to-transparent" />
        </div>

        {/* Bottom Editorial Quote & Capabilities */}
        <div className="relative z-10 max-w-lg">
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E04F33]">
            {activeNote.caption}
          </div>
          <p className="mt-2 font-serif text-3xl leading-[1.18] text-white/95 transition-all duration-500">
            “{activeNote.quote}”
          </p>

          {/* Progress dots */}
          <div className="mt-5 flex items-center gap-2">
            {STUDIO_NOTES.map((n, idx) => (
              <button
                key={n.caption}
                type="button"
                aria-label={n.caption}
                onClick={() => setNoteIdx(idx)}
                className={`h-1 rounded-full transition-all ${
                  idx === noteIdx
                    ? 'w-8 bg-[#E04F33]'
                    : 'w-2 bg-white/25 hover:bg-white/45'
                }`}
              />
            ))}
          </div>

          <div className="mt-8 flex flex-wrap gap-2 border-t border-white/10 pt-5 font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">
            <span className="rounded-full border border-white/10 px-3 py-1">
              Shopify &amp; WooCommerce
            </span>
            <span className="rounded-full border border-white/10 px-3 py-1">
              Instant Queue Stop
            </span>
            <span className="rounded-full border border-white/10 px-3 py-1">
              WebGL + Mobile AR
            </span>
          </div>
        </div>
      </aside>

      {/* Right Minimal Studio Form */}
      <main className="relative flex flex-col justify-between px-6 py-8 sm:px-12 lg:col-span-5 lg:px-12 xl:px-16">
        <div className="editorial-grain pointer-events-none absolute inset-0 opacity-55" />

        {/* Mobile Header */}
        <div className="relative z-10 flex items-center justify-between lg:justify-end">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-semibold lg:hidden"
          >
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[#0C0C0D] font-serif text-sm italic text-white">
              T
            </span>
            <span>Trevea</span>
          </Link>

          <Link
            href="/"
            className="font-mono text-[11px] uppercase tracking-[0.15em] text-[#0C0C0D]/50 transition hover:text-[#0C0C0D]"
          >
            Home ↗
          </Link>
        </div>

        {/* Form Core */}
        <div className="relative z-10 mx-auto my-10 w-full max-w-sm">
          {/* Tactile Mode Switcher */}
          <div className="inline-flex rounded-full border border-[#0C0C0D]/10 bg-[#F3F1EC] p-1 text-xs">
            <Link
              href="/login"
              className={`rounded-full px-4 py-1.5 font-medium transition ${
                mode === 'login'
                  ? 'bg-[#0C0C0D] text-[#FAF9F6] shadow-sm'
                  : 'text-[#0C0C0D]/60 hover:text-[#0C0C0D]'
              }`}
            >
              Sign in
            </Link>
            <Link
              href={
                storePrefill
                  ? `/signup?store=${encodeURIComponent(storePrefill)}`
                  : '/signup'
              }
              className={`rounded-full px-4 py-1.5 font-medium transition ${
                mode === 'signup'
                  ? 'bg-[#0C0C0D] text-[#FAF9F6] shadow-sm'
                  : 'text-[#0C0C0D]/60 hover:text-[#0C0C0D]'
              }`}
            >
              Create studio
            </Link>
          </div>

          <h1 className="mt-7 font-serif text-4xl leading-[1.06] text-[#0C0C0D] sm:text-[44px]">
            {title}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#0C0C0D]/60">
            {subtitle}
          </p>

          {storePrefill && (
            <div className="mt-5 flex items-center gap-2.5 rounded-2xl border border-[#E04F33]/25 bg-[#E04F33]/[0.06] px-3.5 py-2.5 text-xs text-[#0C0C0D]">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#E04F33]" />
              <span className="truncate">
                Store queued:{' '}
                <strong className="font-mono">{storePrefill}</strong>
              </span>
            </div>
          )}

          <div className="mt-7">{children}</div>
        </div>

        {/* Quiet bottom reassurance */}
        <div className="relative z-10 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/40 lg:text-left">
          Protected Workspace · End-to-End Catalog Sync
        </div>
      </main>
    </div>
  );
}
