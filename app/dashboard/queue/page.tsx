'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useStudio } from '@/components/studio/StudioContext';
import { describeProductIssue, isWaitingOnService } from '@/lib/friendly-errors';

export default function QueueCenterPage() {
  const {
    products,
    profile,
    runQueueAction,
    updateSettings,
    openReplaceImage,
  } = useStudio();

  const [busy, setBusy] = useState(false);

  const processing = useMemo(
    () => products.filter((p) => p.status === 'processing'),
    [products]
  );
  const queued = useMemo(
    () => products.filter((p) => p.status === 'queued'),
    [products]
  );
  const failed = useMemo(
    () => products.filter((p) => p.status === 'failed'),
    [products]
  );
  const imported = useMemo(
    () => products.filter((p) => p.status === 'imported'),
    [products]
  );

  async function enqueueBatch(limit: number) {
    const ids = imported.slice(0, limit).map((p) => p.id);
    if (!ids.length) return;
    setBusy(true);
    await runQueueAction({
      action: 'enqueue',
      ids,
      options: profile.settings.defaultOptions,
    });
    setBusy(false);
  }

  async function retryAllFailed() {
    if (!failed.length) return;
    setBusy(true);
    await runQueueAction({
      action: 'enqueue',
      ids: failed.map((p) => p.id),
      options: profile.settings.defaultOptions,
    });
    setBusy(false);
  }

  async function stopAllPending() {
    const ids = [...processing, ...queued].map((p) => p.id);
    if (!ids.length) return;
    setBusy(true);
    await runQueueAction({ action: 'stop', ids });
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8 sm:py-10">
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.18em] opacity-55">
            3D Studio Queue · Live Progress
          </div>
          <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
            Queue <span className="italic text-[#E04F33]">Control Center.</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Live Concurrency Selector */}
          <div className="flex items-center gap-2 rounded-full border border-[var(--st-border)] bg-[var(--st-surface)] px-4 py-1.5 text-xs">
            <span className="font-mono text-[10px] uppercase tracking-wider opacity-60">
              Parallel Slots
            </span>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => updateSettings({ concurrency_limit: n })}
                className={`h-6 w-6 rounded-full font-mono text-[11px] font-semibold transition ${
                  profile.concurrency_limit === n
                    ? 'bg-[#E04F33] text-white'
                    : 'opacity-55 hover:bg-[var(--st-pedestal)] hover:opacity-100'
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runQueueAction({
                action: profile.queue_paused ? 'resume' : 'pause',
              })
            }
            className={`rounded-full px-4 py-2 text-xs font-medium transition ${
              profile.queue_paused
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border border-[var(--st-border)] bg-[var(--st-surface)] hover:border-[#E04F33]'
            }`}
          >
            {profile.queue_paused ? '▶ Resume Queue' : '❚❚ Pause Queue'}
          </button>

          {(processing.length > 0 || queued.length > 0) && (
            <button
              type="button"
              disabled={busy}
              onClick={stopAllPending}
              className="rounded-full border border-red-500/35 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-500 hover:bg-red-500/20"
            >
              Stop All ({processing.length + queued.length})
            </button>
          )}
        </div>
      </div>

      {/* Paused explanation */}
      {profile.queue_paused && (
        <div
          role="status"
          className="mb-6 flex flex-col gap-3 rounded-[22px] border border-amber-500/35 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
        >
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-500/20 text-amber-700">❚❚</span>
            <div>
              <div className="text-sm font-semibold">Your queue is paused</div>
              <p className="mt-0.5 text-xs opacity-75">
                {queued.length > 0
                  ? `${queued.length} product${queued.length === 1 ? ' is' : 's are'} waiting and won’t start until you resume. `
                  : 'New products you add will wait here instead of starting. '}
                Anything already in progress will still finish.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => runQueueAction({ action: 'resume' })}
            className="shrink-0 self-start rounded-full bg-emerald-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 sm:self-auto"
          >
            ▶ Resume queue
          </button>
        </div>
      )}

      {/* Studio busy explanation */}
      {!profile.queue_paused && queued.some((p) => isWaitingOnService(p)) && (
        <div role="status" className="mb-6 flex items-start gap-3 rounded-[22px] border border-sky-500/30 bg-sky-500/10 p-4 text-xs sm:p-5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-500/20 text-sky-700">◷</span>
          <div>
            <div className="text-sm font-semibold">Our 3D studio is a little busy</div>
            <p className="mt-0.5 opacity-75">
              Your products are safe in line and will start automatically in a few minutes — nothing for you to do.
            </p>
          </div>
        </div>
      )}

      {/* Quick Batch Enqueue Accelerator */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#E04F33]">
            Batch Reconstruction Launcher
          </div>
          <div className="mt-1 text-sm font-medium">
            {imported.length > 0
              ? `${imported.length} imported store products ready for 3D conversion`
              : 'No unprocessed imported products waiting'}
          </div>
          <p className="mt-0.5 text-xs opacity-60">
            Preset: PBR {profile.settings.defaultOptions?.pbr !== false ? 'On' : 'Off'} ·{' '}
            {profile.settings.defaultOptions?.texture_quality ?? 'standard'} texture ·{' '}
            {profile.settings.defaultOptions?.geometry_quality ?? 'standard'} mesh (
            <Link href="/dashboard/settings" className="text-[#E04F33] underline">
              customize preset
            </Link>
            )
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[5, 10, 25].map((count) => (
            <button
              key={count}
              type="button"
              disabled={busy || imported.length === 0}
              onClick={() => enqueueBatch(count)}
              className="rounded-full border border-[var(--st-border)] bg-[var(--st-pedestal)] px-4 py-2 text-xs font-medium transition hover:border-[#E04F33] hover:bg-[#E04F33] hover:text-white disabled:opacity-40"
            >
              + Enqueue Next {Math.min(count, Math.max(imported.length, count))}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Operational Lanes */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Lane 1: Active Reconstructions */}
        <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
          <div className="mb-4 flex items-center justify-between border-b border-[var(--st-border)] pb-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#E04F33]" />
              <h2 className="font-serif text-2xl">Active Jobs</h2>
            </div>
            <span className="rounded-full bg-[#E04F33]/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#E04F33]">
              {processing.length} / {profile.concurrency_limit}
            </span>
          </div>

          {processing.length === 0 ? (
            <p className="py-8 text-center text-xs opacity-55">
              Nothing is being turned into 3D right now.
            </p>
          ) : (
            <div className="space-y-3">
              {processing.map((job) => (
                <div
                  key={job.id}
                  className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/dashboard/products/${job.id}`}
                      className="truncate text-xs font-semibold hover:text-[#E04F33]"
                    >
                      {job.name || 'Untitled'}
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        runQueueAction({ action: 'stop', ids: [job.id] })
                      }
                      className="font-mono text-[10px] opacity-60 hover:text-red-500 hover:opacity-100"
                    >
                      Stop
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between font-mono text-[10px] opacity-60">
                    <span>Task {job.task_id?.slice(0, 12) || 'init'}</span>
                    <span className="font-semibold text-[#E04F33]">
                      {job.progress ?? 0}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/10">
                    <div
                      className="h-full rounded-full bg-[#E04F33] transition-all"
                      style={{ width: `${Math.max(job.progress ?? 0, 8)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Lane 2: Waiting FIFO Queue */}
        <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
          <div className="mb-4 flex items-center justify-between border-b border-[var(--st-border)] pb-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              <h2 className="font-serif text-2xl">Waiting Queue</h2>
            </div>
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-600">
              {queued.length}
            </span>
          </div>

          {queued.length === 0 ? (
            <p className="py-8 text-center text-xs opacity-55">
              Nothing is waiting in line.
            </p>
          ) : (
            <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
              {queued.map((job, idx) => (
                <div
                  key={job.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono text-[10px] opacity-45">
                      #{idx + 1}
                    </span>
                    <Link
                      href={`/dashboard/products/${job.id}`}
                      className="truncate font-medium hover:text-[#E04F33]"
                    >
                      {job.name || 'Untitled'}
                    </Link>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      runQueueAction({ action: 'stop', ids: [job.id] })
                    }
                    className="shrink-0 font-mono text-[10px] opacity-55 hover:text-red-500 hover:opacity-100"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Lane 3: Failed Diagnostics */}
        <div className="rounded-[28px] border border-[var(--st-border)] bg-[var(--st-surface)] p-5">
          <div className="mb-4 flex items-center justify-between border-b border-[var(--st-border)] pb-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              <h2 className="font-serif text-2xl">Attention / Failed</h2>
            </div>
            {failed.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={retryAllFailed}
                className="rounded-full bg-[#0C0C0D] px-3 py-1 font-mono text-[10px] text-[#FAF9F6] hover:bg-[#E04F33]"
              >
                Retry All ({failed.length})
              </button>
            )}
          </div>

          {failed.length === 0 ? (
            <p className="py-8 text-center text-xs opacity-55">
              No failed items. Everything looks good.
            </p>
          ) : (
            <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
              {failed.map((job) => (
                <div
                  key={job.id}
                  className="rounded-2xl border border-red-500/25 bg-red-500/5 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/dashboard/products/${job.id}`}
                      className="truncate font-semibold hover:text-[#E04F33]"
                    >
                      {job.name || 'Untitled'}
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        runQueueAction({
                          action: 'enqueue',
                          ids: [job.id],
                          options: profile.settings.defaultOptions,
                        })
                      }
                      className="shrink-0 font-mono text-[10px] font-semibold text-[#E04F33] hover:underline"
                    >
                      Retry ↻
                    </button>
                  </div>
                  {(() => {
                    const issue = describeProductIssue(job);
                    return (
                      <>
                        <p className="mt-1 font-semibold text-red-600/90">
                          {issue?.title ?? 'Something went wrong'}
                        </p>
                        <p className="mt-0.5 line-clamp-3 text-[11px] leading-snug opacity-75">
                          {issue?.message}
                        </p>
                        {issue?.suggestReplacePhoto && (
                          <button
                            type="button"
                            onClick={() => openReplaceImage(job.id)}
                            className="mt-1.5 font-mono text-[10px] font-semibold text-[#E04F33] hover:underline"
                          >
                            ⇄ Replace photo
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
