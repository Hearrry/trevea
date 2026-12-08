'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import SignOutButton from './SignOutButton';

export default function DashboardHeader({
  userEmail,
}: {
  userEmail?: string | null;
}) {
  const pathname = usePathname();
  const onStores = pathname?.startsWith('/dashboard/stores');
  const onNew = pathname?.startsWith('/dashboard/new');
  const onProducts =
    pathname === '/dashboard' || pathname?.startsWith('/dashboard/products');

  return (
    <header className="sticky top-0 z-30 border-b border-[#0C0C0D]/8 bg-[#FAF9F6]/95">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-5">
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-[#0C0C0D]"
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#0C0C0D] font-serif text-base italic text-[#FAF9F6]">
              T
            </span>
            <span>Trevea</span>
            <span className="rounded-full border border-[#0C0C0D]/10 bg-[#F3F1EC] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/65">
              Atelier
            </span>
          </Link>

          <nav className="flex items-center gap-1 rounded-full border border-[#0C0C0D]/8 bg-[#F3F1EC] p-1 text-xs">
            <Link
              href="/dashboard"
              className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                onProducts
                  ? 'bg-[#0C0C0D] text-[#FAF9F6] shadow-sm'
                  : 'text-[#0C0C0D]/65 hover:text-[#0C0C0D]'
              }`}
            >
              Catalog &amp; Queue
            </Link>
            <Link
              href="/dashboard/stores"
              className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                onStores
                  ? 'bg-[#0C0C0D] text-[#FAF9F6] shadow-sm'
                  : 'text-[#0C0C0D]/65 hover:text-[#0C0C0D]'
              }`}
            >
              Connected Stores
            </Link>
            <Link
              href="/dashboard/new"
              className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                onNew
                  ? 'bg-[#0C0C0D] text-[#FAF9F6] shadow-sm'
                  : 'text-[#0C0C0D]/65 hover:text-[#0C0C0D]'
              }`}
            >
              + Single Specimen
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {userEmail && (
            <span className="hidden font-mono text-[11px] text-[#0C0C0D]/50 md:inline">
              {userEmail}
            </span>
          )}
          <Link
            href="/"
            className="hidden rounded-full px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#0C0C0D]/50 transition hover:text-[#0C0C0D] sm:inline-block"
          >
            Story ↗
          </Link>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
