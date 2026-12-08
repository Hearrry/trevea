'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useStudio } from '@/components/studio/StudioContext';
import { COMPRESSION_PRESETS, formatModelBytes } from '@/lib/types';

type Step = {
  id: string;
  title: string;
  plain: string;
  done: boolean;
  href: string;
  cta: string;
};

const WORKFLOW = [
  {
    n: '01',
    title: 'Add your products',
    body: 'Connect your store (Shopify, WooCommerce, a CSV, XML feed or website link) or upload a single product photo.',
    where: 'Storefront Origins or + New Specimen',
  },
  {
    n: '02',
    title: 'Click “+ Make 3D”',
    body: 'Pick the products you want in 3D and add them to the queue. You can select one or many at once.',
    where: 'Spatial Catalog',
  },
  {
    n: '03',
    title: 'Wait a few minutes',
    body: 'Our AI turns each photo into a 3D model. Progress updates live — no need to refresh the page.',
    where: 'Queue Center',
  },
  {
    n: '04',
    title: 'Show it to customers',
    body: 'Publish the model, then use 1-Click Deploy (or copy the embed code) so shoppers can spin it in 3D and view it in AR.',
    where: '1-Click Deploy',
  },
];

const PHOTO_DOS = [
  'One product per photo, fully in frame',
  'Plain, light background (white or grey is best)',
  'Even, soft lighting with no harsh shadows',
  'A 3/4 angle that shows the front and one side',
  'At least 1000 × 1000 pixels, sharp and in focus',
];

const PHOTO_DONTS = [
  'Several products or busy lifestyle scenes',
  'Hands, models or mannequins covering the item',
  'Blurry, dark or heavily filtered pictures',
  'Text, watermarks or price stickers on top',
  'Cropped edges where part of the product is cut off',
];

const FAQ = [
  {
    q: 'How long does one 3D model take?',
    a: 'Usually 1–4 minutes per product. Several products run side-by-side depending on your worker concurrency in Studio Settings. Everything else waits in the queue and starts automatically.',
  },
  {
    q: 'Do I need to refresh the page to see progress?',
    a: 'No. The Queue Center, Catalog and Overview update live the moment you queue, pause, stop or finish a job.',
  },
  {
    q: 'A model failed. What should I do?',
    a: 'Open the product and press “Retry”, or select it in the Catalog and click “+ Make 3D” again. If it keeps failing, try a cleaner photo (see the photo tips above).',
  },
  {
    q: 'Can I pause or stop the queue?',
    a: 'Yes. Use Pause in the sidebar or in the Queue Center to hold new jobs. “Stop” removes selected items from the queue and sends them back to “imported”.',
  },
  {
    q: 'Why are my models smaller than before?',
    a: 'Every model is compressed automatically before it is saved. With the default Balanced preset files are about 80% smaller, load much faster on phones, and look the same.',
  },
  {
    q: 'Will compression hurt quality?',
    a: 'Not visibly on the Balanced or High presets. If you need every detail for close-up zoom, choose High Detail or Lossless in Studio Settings → Compression.',
  },
  {
    q: 'How do customers see the 3D model?',
    a: 'Published models show a “View in 3D” button on your product page. On phones customers can tap “View in AR” to place the item in their room.',
  },
  {
    q: 'Do new products from my store get 3D automatically?',
    a: 'Only if you turn it on. Enable auto-generate on a store (Storefront Origins) or “Auto-queue new syncs” in Studio Settings.',
  },
];

export default function HelpGuidePage() {
  const { products, stores, profile } = useStudio();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const counts = useMemo(() => {
    const c = { total: products.length, queued: 0, processing: 0, ready: 0, failed: 0, published: 0, bytes: 0, saved: 0 };
    for (const p of products) {
      if (p.status === 'queued') c.queued++;
      if (p.status === 'processing') c.processing++;
      if (p.status === 'ready') c.ready++;
      if (p.status === 'failed') c.failed++;
      if (p.published && p.status === 'ready') c.published++;
      if (p.model_size_bytes) {
        c.bytes += p.model_size_bytes;
        if (p.original_size_bytes && p.original_size_bytes > p.model_size_bytes) {
          c.saved += p.original_size_bytes - p.model_size_bytes;
        }
      }
    }
    return c;
  }, [products]);

  const deployedLive = stores.some((s) => s.embed_config?.verifiedLive);

  const steps: Step[] = [
    {
      id: 'add',
      title: 'Add your first products',
      plain: 'Connect a store or upload one product photo.',
      done: stores.length > 0 || counts.total > 0,
      href: stores.length > 0 ? '/dashboard/catalog' : '/dashboard/stores',
      cta: 'Connect a store',
    },
    {
      id: 'queue',
      title: 'Turn a product into 3D',
      plain: 'Click “+ Make 3D” on any product in the Catalog.',
      done: counts.queued + counts.processing + counts.ready + counts.failed > 0,
      href: '/dashboard/catalog',
      cta: 'Open Catalog',
    },
    {
      id: 'ready',
      title: 'Get your first 3D model',
      plain: 'Watch it build live in the Queue Center.',
      done: counts.ready > 0,
      href: '/dashboard/queue',
      cta: 'Open Queue',
    },
    {
      id: 'publish',
      title: 'Publish it',
      plain: 'Open a ready model and switch it to Published.',
      done: counts.published > 0,
      href: '/dashboard/catalog?status=ready',
      cta: 'Find ready models',
    },
    {
      id: 'deploy',
      title: 'Put it on your store',
      plain: 'Use 1-Click Deploy or copy the embed code.',
      done: deployedLive,
      href: '/dashboard/deploy',
      cta: 'Go to Deploy',
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const nextStep = steps.find((s) => !s.done);
  const pct = Math.round((doneCount / steps.length) * 100);
  const activePreset =
    COMPRESSION_PRESETS.find(
      (p) => p.value === (profile.settings.compressionPreset || 'balanced')
    ) || COMPRESSION_PRESETS[1];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 text-[var(--st-ink)] sm:px-8 sm:py-10">
      {/* Hero */}
      <section className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 sm:p-10">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#E04F33]">
          Guide & Help
        </p>
        <h1 className="mt-3 max-w-3xl font-serif text-3xl leading-tight tracking-tight sm:text-5xl">
          Trevea turns your product photos into 3D models your customers can spin and view in AR.
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed opacity-70 sm:text-base">
          You don’t need any 3D skills. Add your products, click one button, and
          we handle the rest. This page tells you exactly what to do next.
        </p>
        {nextStep ? (
          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-[#E04F33]/35 bg-[#E04F33]/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
                Your next step
              </div>
              <div className="mt-1 text-sm font-semibold">
                {nextStep.title} — <span className="font-normal opacity-75">{nextStep.plain}</span>
              </div>
            </div>
            <Link
              href={nextStep.href}
              className="shrink-0 rounded-full bg-[#0C0C0D] px-5 py-2 text-center text-xs font-medium text-[#FAF9F6] transition hover:bg-[#E04F33]"
            >
              {nextStep.cta} →
            </Link>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-sm">
            🎉 You’re all set! Your 3D models are live. Keep adding products, and check{' '}
            <Link href="/dashboard/analytics" className="font-semibold text-[#E04F33] underline">
              Engagement & ROI
            </Link>{' '}
            to see how shoppers interact.
          </div>
        )}
      </section>

      {/* Checklist */}
      <section className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5 sm:p-7">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Quick-start checklist</h2>
              <p className="mt-1 text-xs opacity-60">Ticks itself automatically as you go.</p>
            </div>
            <div className="font-mono text-xs opacity-70">
              {doneCount}/{steps.length}
            </div>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[var(--st-pedestal)]">
            <div className="h-full bg-[#E04F33] transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
          <ol className="mt-5 space-y-2.5">
            {steps.map((s, i) => (
              <li
                key={s.id}
                className={`flex flex-col gap-3 rounded-2xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                  s.done
                    ? 'border-emerald-500/25 bg-emerald-500/[0.06]'
                    : nextStep?.id === s.id
                      ? 'border-[#E04F33]/40 bg-[#E04F33]/[0.05]'
                      : 'border-[var(--st-border)]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full font-mono text-[11px] ${
                      s.done ? 'bg-emerald-500 text-white' : 'border border-[var(--st-border)] bg-[var(--st-pedestal)]'
                    }`}
                  >
                    {s.done ? '✓' : i + 1}
                  </span>
                  <div>
                    <div className={`text-sm font-semibold ${s.done ? 'opacity-60 line-through decoration-emerald-500/60' : ''}`}>
                      {s.title}
                    </div>
                    <div className="text-xs opacity-60">{s.plain}</div>
                  </div>
                </div>
                {!s.done && (
                  <Link
                    href={s.href}
                    className="ml-9 shrink-0 self-start rounded-full border border-[var(--st-border)] px-3.5 py-1.5 text-[11px] font-medium transition hover:border-[#E04F33] hover:text-[#E04F33] sm:ml-0 sm:self-auto"
                  >
                    {s.cta} →
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </div>

        {/* Live status */}
        <div className="rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5 sm:p-7">
          <h2 className="text-lg font-semibold tracking-tight">Your studio right now</h2>
          <p className="mt-1 text-xs opacity-60">Live — updates without refreshing.</p>
          <div className="mt-5 grid grid-cols-2 gap-2.5">
            {[
              { label: 'Products', value: counts.total, href: '/dashboard/catalog' },
              { label: 'Connected stores', value: stores.length, href: '/dashboard/stores' },
              { label: 'Waiting in queue', value: counts.queued, href: '/dashboard/queue' },
              { label: 'Building now', value: counts.processing, href: '/dashboard/queue', accent: counts.processing > 0 },
              { label: '3D models ready', value: counts.ready, href: '/dashboard/catalog?status=ready' },
              { label: 'Need a retry', value: counts.failed, href: '/dashboard/catalog?status=failed', warn: counts.failed > 0 },
            ].map((m) => (
              <Link
                key={m.label}
                href={m.href}
                className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-3 transition hover:border-[#E04F33]"
              >
                <div
                  className={`font-serif text-2xl ${m.accent ? 'text-[#E04F33]' : ''} ${m.warn ? 'text-red-500' : ''}`}
                >
                  {m.value}
                </div>
                <div className="mt-0.5 text-[11px] opacity-60">{m.label}</div>
              </Link>
            ))}
          </div>
          <div className="mt-3 rounded-2xl border border-[var(--st-border)] p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="opacity-60">Queue engine</span>
              <span className={`font-mono text-[11px] ${profile.queue_paused ? 'text-amber-600' : 'text-emerald-600'}`}>
                {profile.queue_paused ? 'PAUSED — resume in sidebar' : 'RUNNING'}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="opacity-60">3D storage used</span>
              <span className="font-mono text-[11px]">
                {formatModelBytes(counts.bytes)}
                {counts.saved > 0 ? ` · ${formatModelBytes(counts.saved)} saved` : ''}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mt-10">
        <h2 className="font-serif text-2xl tracking-tight sm:text-3xl">How it works in 4 steps</h2>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW.map((w) => (
            <div key={w.n} className="flex flex-col rounded-[22px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
              <div className="font-mono text-xs text-[#E04F33]">{w.n}</div>
              <h3 className="mt-3 text-base font-semibold">{w.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed opacity-70">{w.body}</p>
              <div className="mt-4 border-t border-[var(--st-border)] pt-3 font-mono text-[10px] uppercase tracking-[0.13em] opacity-55">
                Where: {w.where}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Photo tips */}
      <section className="mt-10">
        <h2 className="font-serif text-2xl tracking-tight sm:text-3xl">Photo tips for the best 3D results</h2>
        <p className="mt-2 max-w-2xl text-sm opacity-65">
          The AI can only build what it can see. A clean photo is the single biggest factor in quality.
        </p>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          <div className="rounded-[22px] border border-emerald-500/30 bg-emerald-500/[0.05] p-5">
            <h3 className="text-sm font-semibold text-emerald-600">✓ Do</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {PHOTO_DOS.map((t) => (
                <li key={t} className="flex gap-2"><span className="text-emerald-600">•</span><span className="opacity-80">{t}</span></li>
              ))}
            </ul>
          </div>
          <div className="rounded-[22px] border border-red-500/30 bg-red-500/[0.05] p-5">
            <h3 className="text-sm font-semibold text-red-500">✕ Avoid</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {PHOTO_DONTS.map((t) => (
                <li key={t} className="flex gap-2"><span className="text-red-500">•</span><span className="opacity-80">{t}</span></li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Guides */}
      <section className="mt-10 grid gap-3 lg:grid-cols-3">
        <GuideCard
          tag="Stores"
          title="Connecting your store"
          href="/dashboard/stores"
          cta="Open Storefront Origins"
          items={[
            'Go to Storefront Origins and click “Add store”.',
            'Choose your platform and paste your store link (and API key if asked).',
            'Press Sync — your products appear in the Catalog.',
            'Optional: turn on auto-generate so new products become 3D on their own.',
          ]}
        />
        <GuideCard
          tag="Queue"
          title="Managing the queue"
          href="/dashboard/queue"
          cta="Open Queue Center"
          items={[
            'Queued = waiting. Processing = being built right now.',
            'Pause holds new jobs; running jobs finish normally.',
            'Stop sends selected items back to “imported”.',
            'Failed items can be retried with one click.',
          ]}
        />
        <GuideCard
          tag="Deploy"
          title="Showing 3D on your store"
          href="/dashboard/deploy"
          cta="Open 1-Click Deploy"
          items={[
            'Make sure your ready models are Published.',
            'Shopify: press 1-Click Deploy to install automatically.',
            'WooCommerce: download the plugin zip and upload it.',
            'Any other site: copy the single script tag into your theme.',
          ]}
        />
      </section>

      {/* Compression */}
      <section className="mt-10 rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E04F33]">Automatic</p>
            <h2 className="mt-2 text-lg font-semibold tracking-tight">Smaller 3D files, faster pages</h2>
            <p className="mt-2 text-sm leading-relaxed opacity-70">
              Freshly generated 3D models can be 40 MB or more. Before saving, Trevea automatically shrinks each model
              (fewer hidden triangles + compact geometry) so it loads quickly on phones and uses less
              storage — without visible quality loss. Older models can be shrunk in one click from Settings
              or from the product page.
            </p>
          </div>
          <Link
            href="/dashboard/settings"
            className="shrink-0 self-start rounded-full border border-[var(--st-border)] px-4 py-2 text-xs font-medium transition hover:border-[#E04F33] hover:text-[#E04F33]"
          >
            Change compression →
          </Link>
        </div>
        <div className="mt-5 rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4 text-sm">
          <span className="opacity-60">Your current preset: </span>
          <span className="font-semibold">{activePreset.label}</span>
          <span className="opacity-60"> — {activePreset.targetNote}</span>
        </div>
      </section>

      {/* FAQ */}
      <section className="mt-10">
        <h2 className="font-serif text-2xl tracking-tight sm:text-3xl">Common questions</h2>
        <div className="mt-5 divide-y divide-[var(--st-border)] overflow-hidden rounded-[22px] border border-[var(--st-border)] bg-[var(--st-surface)]">
          {FAQ.map((f, i) => {
            const open = openFaq === i;
            return (
              <div key={f.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? null : i)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium transition hover:text-[#E04F33]"
                >
                  <span>{f.q}</span>
                  <span className={`shrink-0 font-mono text-base transition ${open ? 'rotate-45 text-[#E04F33]' : 'opacity-50'}`}>+</span>
                </button>
                {open && <p className="px-5 pb-5 text-sm leading-relaxed opacity-70">{f.a}</p>}
              </div>
            );
          })}
        </div>
      </section>

      <p className="mt-10 pb-6 text-center text-xs opacity-55">
        Tip: press <kbd className="rounded border border-[var(--st-border)] px-1.5 py-0.5 font-mono">⌘K</kbd> /{' '}
        <kbd className="rounded border border-[var(--st-border)] px-1.5 py-0.5 font-mono">Ctrl K</kbd> anywhere to jump to any page.
      </p>
    </div>
  );
}

function GuideCard({
  tag,
  title,
  items,
  href,
  cta,
}: {
  tag: string;
  title: string;
  items: string[];
  href: string;
  cta: string;
}) {
  return (
    <div className="flex flex-col rounded-[22px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#E04F33]">{tag}</p>
      <h3 className="mt-2 text-base font-semibold">{title}</h3>
      <ol className="mt-3 flex-1 space-y-2 text-sm">
        {items.map((t, i) => (
          <li key={t} className="flex gap-2.5">
            <span className="font-mono text-[11px] opacity-45">{i + 1}.</span>
            <span className="opacity-80">{t}</span>
          </li>
        ))}
      </ol>
      <Link href={href} className="mt-4 text-xs font-medium text-[#E04F33] hover:underline">
        {cta} →
      </Link>
    </div>
  );
}
