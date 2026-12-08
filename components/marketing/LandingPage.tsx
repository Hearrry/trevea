'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ModelViewer from '@/components/ModelViewer';
import SpatialSculptureCanvas from '@/components/marketing/SpatialSculptureCanvas';
import InteractiveAtelierStage from '@/components/marketing/InteractiveAtelierStage';
import CatalogPipelineStory from '@/components/marketing/CatalogPipelineStory';
import { createClient } from '@/lib/supabase/client';

const MARQUEE_ITEMS = [
  'SHOPIFY NATIVE SYNC',
  'WOOCOMMERCE STORE API',
  'UNIVERSAL JSON-LD EXTRACTOR',
  'STUDIO-GRADE 3D GEOMETRY',
  'PBR METALLIC-ROUGHNESS GLB',
  'APPLE QUICK LOOK AR',
  'GOOGLE SCENE VIEWER',
  'REAL-TIME QUEUE CONTROL',
];

export default function LandingPage() {
  const router = useRouter();
  const [hasSession, setHasSession] = useState(false);
  const [storeInput, setStoreInput] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [activeChapter, setActiveChapter] = useState('Prologue');

  // Hero 3D WebGL is loaded ONLY on click -> 0 MB initial GLB download & silky scroll!
  const [heroWebglActive, setHeroWebglActive] = useState(false);
  const heroSectionRef = useRef<HTMLElement | null>(null);

  // Act I sticky scrollytelling progress (0..1)
  const storyRef = useRef<HTMLElement | null>(null);
  const [storyProgress, setStoryProgress] = useState(0);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      const s = data.session;
      if (s && (!s.expires_at || s.expires_at * 1000 > Date.now() + 5_000)) {
        setHasSession(true);
      }
    });
  }, []);

  // Auto-hibernate Hero WebGL if user scrolls past Hero
  useEffect(() => {
    if (!heroWebglActive || !heroSectionRef.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) {
          setHeroWebglActive(false);
        }
      },
      { rootMargin: '200px' }
    );
    io.observe(heroSectionRef.current);
    return () => io.disconnect();
  }, [heroWebglActive]);

  // Lightweight scroll listener (only updates state when quantized values change!)
  useEffect(() => {
    let ticking = false;
    let prevProg = -1;
    let prevScrolled = false;
    let prevChap = 'Prologue';

    const updateOnScroll = () => {
      const y = window.scrollY;
      const isScr = y > 24;
      if (isScr !== prevScrolled) {
        prevScrolled = isScr;
        setScrolled(isScr);
      }

      if (storyRef.current) {
        const rect = storyRef.current.getBoundingClientRect();
        const vh = window.innerHeight || 1;
        // Only compute & set progress when Act I is near/inside viewport
        if (rect.bottom > -200 && rect.top < vh + 200) {
          const totalScrollable = Math.max(1, rect.height - vh);
          const clamped = Math.max(0, Math.min(1, -rect.top / totalScrollable));
          const rounded = Math.round(clamped * 200) / 200;
          if (rounded !== prevProg) {
            prevProg = rounded;
            setStoryProgress(rounded);
          }
        }
      }

      const docH =
        document.documentElement.scrollHeight - window.innerHeight || 1;
      const ratio = y / docH;
      const chap =
        ratio < 0.14
          ? 'Prologue'
          : ratio < 0.44
            ? '01 · Flatness'
            : ratio < 0.68
              ? '02 · Alchemy'
              : ratio < 0.86
                ? '03 · Scale'
                : '04 · Presence';
      if (chap !== prevChap) {
        prevChap = chap;
        setActiveChapter(chap);
      }

      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        requestAnimationFrame(updateOnScroll);
        ticking = true;
      }
    };

    updateOnScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  // IntersectionObserver for `.reveal-up` elements
  useEffect(() => {
    const els = document.querySelectorAll('.reveal-up');
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  function handleLaunchStore(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = storeInput.trim();
    if (hasSession) {
      router.push(
        trimmed
          ? `/dashboard/stores?prefill=${encodeURIComponent(trimmed)}`
          : '/dashboard'
      );
      return;
    }
    router.push(
      trimmed ? `/signup?store=${encodeURIComponent(trimmed)}` : '/signup'
    );
  }

  const activeBeat =
    storyProgress < 0.34 ? 0 : storyProgress < 0.68 ? 1 : 2;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#0C0C0D]">
      {/* Floating Minimal Navigation */}
      <header className="fixed inset-x-0 top-0 z-50 px-4 pt-4">
        <div
          className={`mx-auto flex max-w-6xl items-center justify-between rounded-full px-5 py-3 transition-colors duration-200 ${
            scrolled
              ? 'border border-[#0C0C0D]/10 bg-[#FAF9F6]/95 shadow-[0_8px_24px_rgba(12,12,13,0.06)]'
              : 'border border-transparent bg-transparent'
          }`}
        >
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#0C0C0D] font-serif text-base italic text-[#FAF9F6]">
              T
            </span>
            <span className="text-base font-semibold tracking-tight">Trevea</span>
          </Link>

          <div className="hidden items-center gap-6 text-xs md:flex">
            <span className="flex items-center gap-2 rounded-full border border-[#0C0C0D]/10 bg-white px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] text-[#0C0C0D]/70">
              <span className="h-1.5 w-1.5 rounded-full bg-[#E04F33]" />
              {activeChapter}
            </span>
            <a
              href="#story"
              className="text-[#0C0C0D]/60 transition hover:text-[#0C0C0D]"
            >
              Story
            </a>
            <a
              href="#atelier"
              className="text-[#0C0C0D]/60 transition hover:text-[#0C0C0D]"
            >
              Atelier
            </a>
            <a
              href="#pipeline"
              className="text-[#0C0C0D]/60 transition hover:text-[#0C0C0D]"
            >
              Catalog Sync
            </a>
          </div>

          <nav className="flex items-center gap-2.5 text-xs sm:text-sm">
            {hasSession ? (
              <Link
                href="/dashboard"
                className="rounded-full bg-[#0C0C0D] px-4 py-2 font-medium text-[#FAF9F6] transition hover:bg-[#E04F33]"
              >
                Open Studio →
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-full px-3.5 py-2 font-medium text-[#0C0C0D]/70 transition hover:text-[#0C0C0D]"
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className="rounded-full bg-[#0C0C0D] px-4 py-2 font-medium text-[#FAF9F6] transition hover:bg-[#E04F33]"
                >
                  Start free →
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* =====================================================================
          PROLOGUE / HERO — Spatial Atelier (Feather-light 16KB initial load)
      ===================================================================== */}
      <section
        ref={heroSectionRef}
        className="relative overflow-hidden pb-16 pt-28 sm:pb-24 sm:pt-36"
      >
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 lg:grid-cols-12 lg:gap-10">
          {/* Left Narrative */}
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-[#0C0C0D]/12 bg-white px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-[#0C0C0D]/70">
              <span className="h-1.5 w-1.5 rounded-full bg-[#E04F33]" />
              Spatial Commerce Studio · Trevea
            </div>

            <h1 className="mt-6 font-serif text-5xl leading-[1.02] tracking-[-0.02em] text-[#0C0C0D] sm:text-6xl lg:text-[72px]">
              Your craft was shaped in{' '}
              <span className="italic text-[#E04F33]">three dimensions.</span>{' '}
              Why sell it in two?
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#0C0C0D]/65 sm:text-lg">
              Every curve, stitch, and shadow you spent months perfecting gets
              compressed into a flat square on a screen. Trevea connects to your
              storefront and turns ordinary product photos into living,
              touchable 3D &amp; AR objects—automatically.
            </p>

            {/* Direct Store URL Launcher */}
            <form
              onSubmit={handleLaunchStore}
              className="mt-8 flex max-w-xl flex-col gap-2 rounded-2xl border border-[#0C0C0D]/12 bg-white p-2 shadow-[0_14px_40px_-20px_rgba(12,12,13,0.12)] sm:flex-row sm:items-center sm:rounded-full"
            >
              <input
                type="text"
                value={storeInput}
                onChange={(e) => setStoreInput(e.target.value)}
                placeholder="yourstore.myshopify.com or store URL…"
                className="w-full flex-1 bg-transparent px-4 py-2.5 text-sm text-[#0C0C0D] placeholder:text-[#0C0C0D]/38 focus:outline-none"
              />
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-[#0C0C0D] px-6 py-3 text-sm font-medium text-[#FAF9F6] transition hover:bg-[#E04F33] sm:rounded-full"
              >
                {hasSession ? 'Sync Store →' : 'Begin Free →'}
              </button>
            </form>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-[11px] text-[#0C0C0D]/50">
              <span>✓ Shopify, WooCommerce &amp; Custom URLs</span>
              <span>✓ Keeps Product ID, SKU &amp; Handle</span>
              <span>✓ 1-Line Auto-Match Embed</span>
            </div>
          </div>

          {/* Right Pedestal — Instant 16KB WebP Preview + On-Demand Live WebGL */}
          <div className="lg:col-span-5">
            <div className="studio-stage relative h-[440px] overflow-hidden rounded-[32px] border border-[#0C0C0D]/10 bg-[#F3F1EC] shadow-[0_24px_70px_-35px_rgba(12,12,13,0.18)] sm:h-[500px]">
              {/* Subtle orbital geometry rings */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-72 w-72 rounded-full border border-dashed border-[#0C0C0D]/12" />
                <div className="absolute h-96 w-96 rounded-full border border-[#0C0C0D]/[0.06]" />
              </div>

              {/* Top coordinate strip */}
              <div className="absolute inset-x-5 top-5 z-20 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#0C0C0D]/55">
                <span>SPECIMEN 01 · OAK LOUNGE</span>
                <button
                  type="button"
                  onClick={() => setHeroWebglActive((v) => !v)}
                  className={`rounded-full px-3 py-1 transition ${
                    heroWebglActive
                      ? 'bg-[#0C0C0D] text-white'
                      : 'bg-white text-[#0C0C0D] shadow-sm hover:bg-[#0C0C0D] hover:text-white'
                  }`}
                >
                  {heroWebglActive ? '● 3D Active (Exit)' : '● Activate 3D'}
                </button>
              </div>

              {heroWebglActive ? (
                <ModelViewer
                  src="https://modelviewer.dev/assets/ShopifyModels/Chair.glb"
                  poster="https://modelviewer.dev/assets/ShopifyModels/Chair.webp"
                  alt="Interactive 3D sculpted chair"
                  viewerConfig={{
                    bgColor: 'transparent',
                    autoRotate: true,
                    shadowIntensity: 1.2,
                    exposure: 1.02,
                    enableAr: true,
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setHeroWebglActive(true)}
                  className="group relative flex h-full w-full cursor-pointer items-center justify-center p-10 focus:outline-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="https://modelviewer.dev/assets/ShopifyModels/Chair.webp"
                    alt="Sculpted Oak & Leather Lounge Chair"
                    className="max-h-[320px] w-auto animate-float-slow object-contain drop-shadow-[0_26px_24px_rgba(12,12,13,0.18)] transition-transform duration-500 group-hover:scale-105"
                  />
                </button>
              )}

              {/* Bottom tactile prompt */}
              <div className="pointer-events-none absolute inset-x-5 bottom-5 z-20 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setHeroWebglActive((v) => !v)}
                  className="pointer-events-auto rounded-full border border-[#0C0C0D]/10 bg-white px-3.5 py-1.5 font-mono text-[10px] text-[#0C0C0D]/80 shadow-sm transition hover:border-[#0C0C0D]"
                >
                  {heroWebglActive
                    ? '↻ Drag to hold & turn 360°'
                    : '▶ Click to inspect live 360° 3D'}
                </button>
                <span className="font-mono text-[10px] text-[#0C0C0D]/45">
                  GLB · AR READY
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Architectural Ecosystem Marquee */}
      <div className="overflow-hidden border-y border-[#0C0C0D]/8 bg-[#F3F1EC]/70 py-3.5">
        <div className="flex w-max animate-marquee items-center gap-10 will-change-transform">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((label, i) => (
            <div
              key={`${label}-${i}`}
              className="flex items-center gap-10 font-mono text-[11px] tracking-[0.18em] text-[#0C0C0D]/55"
            >
              <span>{label}</span>
              <span className="text-[#E04F33]">✦</span>
            </div>
          ))}
        </div>
      </div>

      {/* =====================================================================
          ACT I — Sticky Scrollytelling: Flatness -> Reconstruction -> Belief
      ===================================================================== */}
      <section
        id="story"
        ref={storyRef}
        className="relative mx-auto max-w-6xl px-4 py-20 lg:min-h-[245vh] lg:py-28"
      >
        <div className="grid items-start gap-12 lg:grid-cols-12">
          <div className="space-y-20 lg:col-span-5 lg:space-y-[38vh] lg:py-[10vh]">
            <div
              className={`transition-opacity duration-500 ${
                activeBeat === 0 ? 'opacity-100' : 'lg:opacity-30'
              }`}
            >
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#E04F33]">
                Chapter 01 · The Silence of Flatness
              </span>
              <h2 className="mt-3 font-serif text-4xl leading-[1.08] text-[#0C0C0D] sm:text-5xl">
                A flat photograph asks your buyer to{' '}
                <span className="italic">guess.</span>
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#0C0C0D]/65">
                How deep is the seat? How does light catch the glaze? Will the
                silhouette feel heavy in a small room? When shoppers cannot turn
                an object in their hands, hesitation wins—and tabs close
                quietly.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#0C0C0D]/10 bg-white px-3.5 py-1.5 font-mono text-[11px] text-[#0C0C0D]/60">
                Z-Axis Depth: 0.00 · Single Frozen Angle
              </div>
            </div>

            <div
              className={`transition-opacity duration-500 ${
                activeBeat === 1 ? 'opacity-100' : 'lg:opacity-30'
              }`}
            >
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#E04F33]">
                Chapter 01 · Spatial Awakening
              </span>
              <h2 className="mt-3 font-serif text-4xl leading-[1.08] text-[#0C0C0D] sm:text-5xl">
                Neural geometry lifts form out of{' '}
                <span className="italic">stillness.</span>
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#0C0C0D]/65">
                From a single clean product photo, Trevea’s 3D studio
                infers hidden back-surfaces, sculpts watertight topology, and
                bakes physically based metallic-roughness textures in under
                ninety seconds.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#E04F33]/25 bg-[#E04F33]/5 px-3.5 py-1.5 font-mono text-[11px] text-[#E04F33]">
                Reconstructing Normals, Albedo &amp; Curvature
              </div>
            </div>

            <div
              className={`transition-opacity duration-500 ${
                activeBeat === 2 ? 'opacity-100' : 'lg:opacity-30'
              }`}
            >
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#E04F33]">
                Chapter 01 · Tactile Conviction
              </span>
              <h2 className="mt-3 font-serif text-4xl leading-[1.08] text-[#0C0C0D] sm:text-5xl">
                Touch turns curiosity into{' '}
                <span className="italic">ownership.</span>
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#0C0C0D]/65">
                The moment someone spins your product with their thumb—or places
                it life-sized onto their own floor in AR—it stops being a picture
                on the internet and starts feeling like theirs.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-600/25 bg-emerald-50 px-3.5 py-1.5 font-mono text-[11px] text-emerald-800">
                ● 360° WebGL + Native iOS &amp; Android AR
              </div>
            </div>
          </div>

          <div className="lg:sticky lg:top-24 lg:col-span-7">
            <div className="relative h-[420px] overflow-hidden rounded-[32px] border border-[#0C0C0D]/10 bg-[#F3F1EC] sm:h-[520px]">
              <div className="editorial-grain pointer-events-none absolute inset-0 opacity-50" />

              <div className="pointer-events-none absolute inset-x-6 top-5 z-10 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[#0C0C0D]/50">
                <span>
                  {activeBeat === 0
                    ? 'STATE 01 · FLAT 2D FRAME'
                    : activeBeat === 1
                      ? 'STATE 02 · DEPTH EXTRUSION'
                      : 'STATE 03 · VOLUMETRIC MESH'}
                </span>
                <span>SCROLL PROGRESS · {Math.round(storyProgress * 100)}%</span>
              </div>

              <SpatialSculptureCanvas mode="story" progress={storyProgress} />

              <div className="pointer-events-none absolute inset-x-6 bottom-5 z-10">
                <div className="h-[2px] w-full overflow-hidden rounded-full bg-[#0C0C0D]/10">
                  <div
                    className="h-full bg-[#E04F33]"
                    style={{ width: `${Math.round(storyProgress * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ACT II — Interactive Split-Reality Atelier
      ===================================================================== */}
      <section
        id="atelier"
        className="border-t border-[#0C0C0D]/8 bg-[#F3F1EC]/60 py-24 sm:py-32"
      >
        <div className="mx-auto max-w-6xl px-4">
          <div className="reveal-up mx-auto max-w-2xl text-center">
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#E04F33]">
              Chapter 02 · The Alchemy
            </span>
            <h2 className="mt-3 font-serif text-4xl leading-[1.06] text-[#0C0C0D] sm:text-6xl">
              Slide away the{' '}
              <span className="italic">flat photograph.</span>
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#0C0C0D]/65 sm:text-lg">
              Drag the curtain below, switch studio backdrops, and activate live
              360° WebGL whenever you want to orbit a specimen.
            </p>
          </div>

          <div className="reveal-up mt-12">
            <InteractiveAtelierStage />
          </div>
        </div>
      </section>

      {/* =====================================================================
          ACT III — Autonomous Catalog Orchestration
      ===================================================================== */}
      <section id="pipeline" className="py-24 sm:py-32">
        <div className="mx-auto max-w-6xl px-4">
          <div className="reveal-up flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#E04F33]">
                Chapter 03 · Effortless Scale
              </span>
              <h2 className="mt-3 font-serif text-4xl leading-[1.06] text-[#0C0C0D] sm:text-6xl">
                Not a tedious agency project.{' '}
                <span className="italic">An autonomous studio.</span>
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-[#0C0C0D]/60">
              Traditional 3D costs $350+ and weeks per product. Trevea syncs your
              entire catalog, gives you granular queue controls, and deploys
              everywhere with one snippet.
            </p>
          </div>

          <div className="reveal-up mt-12">
            <CatalogPipelineStory />
          </div>
        </div>
      </section>

      {/* =====================================================================
          ACT IV — Emotional Manifesto & Quiet Proof
      ===================================================================== */}
      <section className="border-t border-[#0C0C0D]/8 py-24 sm:py-32">
        <div className="mx-auto max-w-5xl px-4">
          <blockquote className="reveal-up text-center font-serif text-3xl leading-[1.22] text-[#0C0C0D] sm:text-5xl">
            “When a customer can turn your work toward the light, inspect its
            joinery from behind, and set it on their own floor—
            <span className="italic text-[#E04F33]">
              hesitation quietly disappears.
            </span>
            ”
          </blockquote>

          <div className="reveal-up mt-20 grid gap-8 border-t border-[#0C0C0D]/10 pt-12 sm:grid-cols-3">
            <div>
              <div className="font-serif text-5xl text-[#0C0C0D] sm:text-6xl">
                +94<span className="text-[#E04F33]">%</span>
              </div>
              <div className="mt-2 text-sm font-semibold text-[#0C0C0D]">
                Higher conversion rate lift
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#0C0C0D]/55">
                Reported across e-commerce product pages where shoppers interact
                with 3D &amp; room-scale AR before checkout.
              </p>
            </div>

            <div>
              <div className="font-serif text-5xl text-[#0C0C0D] sm:text-6xl">
                &lt;90<span className="italic text-[#E04F33]">s</span>
              </div>
              <div className="mt-2 text-sm font-semibold text-[#0C0C0D]">
                From 2D gallery shot to PBR .GLB
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#0C0C0D]/55">
                Pick any clean angle from your synced store gallery or upload a
                studio override without losing SKU matching.
              </p>
            </div>

            <div>
              <div className="font-serif text-5xl text-[#0C0C0D] sm:text-6xl">
                1 <span className="italic text-[#E04F33]">line</span>
              </div>
              <div className="mt-2 text-sm font-semibold text-[#0C0C0D]">
                Universal theme installation
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#0C0C0D]/55">
                Install once in Shopify, WooCommerce, or custom HTML. Publish or
                unpublish models anytime from your dashboard.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          FINALE — Dark Obsidian Curtain
      ===================================================================== */}
      <section className="relative overflow-hidden bg-[#0C0C0D] py-28 text-[#FAF9F6] sm:py-36">
        <div className="pointer-events-none absolute inset-0 opacity-45">
          <SpatialSculptureCanvas mode="atelier" />
        </div>

        <div className="relative mx-auto max-w-4xl px-4 text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-white/70">
            <span className="h-1.5 w-1.5 rounded-full bg-[#E04F33]" />
            Epilogue · Open Your Studio
          </span>

          <h2 className="mt-6 font-serif text-5xl leading-[1.03] text-white sm:text-7xl">
            Step out of the{' '}
            <span className="italic text-[#E04F33]">flat screen.</span>
          </h2>

          <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-white/65 sm:text-lg">
            Connect your online store in thirty seconds, review your imported
            catalog, and bring your signature products into living 3D today.
          </p>

          <form
            onSubmit={handleLaunchStore}
            className="mx-auto mt-10 flex max-w-lg flex-col gap-2 rounded-2xl border border-white/15 bg-[#161618] p-2 sm:flex-row sm:items-center sm:rounded-full"
          >
            <input
              type="text"
              value={storeInput}
              onChange={(e) => setStoreInput(e.target.value)}
              placeholder="Enter your store URL…"
              className="w-full flex-1 bg-transparent px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none"
            />
            <button
              type="submit"
              className="shrink-0 rounded-xl bg-[#E04F33] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#f05c3f] sm:rounded-full"
            >
              {hasSession ? 'Open Dashboard →' : 'Create Your Studio →'}
            </button>
          </form>

          <div className="mt-6 flex items-center justify-center gap-6 text-xs text-white/50">
            <Link href="/login" className="transition hover:text-white">
              Already have a studio? Sign in →
            </Link>
          </div>
        </div>

        <footer className="relative mx-auto mt-24 max-w-6xl border-t border-white/10 px-4 pt-8">
          <div className="flex flex-col items-center justify-between gap-4 text-xs text-white/45 sm:flex-row">
            <div className="flex items-center gap-2.5">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-white/10 font-serif text-xs italic text-white">
                T
              </span>
              <span className="font-medium text-white/80">Trevea</span>
              <span>· Spatial Commerce Infrastructure</span>
            </div>
            <div className="flex items-center gap-6 font-mono text-[11px]">
              <a href="#story" className="hover:text-white">
                Story
              </a>
              <a href="#atelier" className="hover:text-white">
                Atelier
              </a>
              <Link href="/login" className="hover:text-white">
                Sign In
              </Link>
              <Link href="/signup" className="hover:text-white">
                Start Free
              </Link>
            </div>
          </div>
        </footer>
      </section>
    </div>
  );
}
