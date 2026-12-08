'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useStudio } from './StudioContext';

/**
 * Shown when the user adds products to the queue while it is paused.
 * Explains in plain language why nothing is starting and offers a one-click fix.
 */
export default function QueuePausedNotice() {
  const { queueNotice, dismissQueueNotice, profile, runQueueAction, products } =
    useStudio();
  const [resuming, setResuming] = useState(false);
  const resumeBtnRef = useRef<HTMLButtonElement>(null);

  const open = Boolean(queueNotice && profile.queue_paused);

  useEffect(() => {
    if (open) setTimeout(() => resumeBtnRef.current?.focus(), 30);
  }, [open, queueNotice?.at]);

  // If the queue gets resumed elsewhere, close automatically
  useEffect(() => {
    if (queueNotice && !profile.queue_paused) dismissQueueNotice();
  }, [queueNotice, profile.queue_paused, dismissQueueNotice]);

  if (!open || !queueNotice) return null;

  const waitingTotal = products.filter((p) => p.status === 'queued').length;
  const n = queueNotice.count;
  const itemWord = n === 1 ? 'product' : 'products';

  async function resume() {
    setResuming(true);
    await runQueueAction({ action: 'resume' });
    setResuming(false);
    dismissQueueNotice();
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-3 backdrop-blur-[3px] sm:items-center sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismissQueueNotice();
      }}
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="queue-paused-title"
        aria-describedby="queue-paused-desc"
        className="w-full max-w-md animate-[noticeIn_.22s_ease-out] rounded-[26px] border border-[var(--st-border)] bg-[var(--st-surface)] p-6 text-[var(--st-ink)] shadow-[0_30px_80px_rgba(0,0,0,0.35)] sm:p-7"
      >
        <style>{`@keyframes noticeIn{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}`}</style>
        <div className="flex items-start gap-3.5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-500/15 text-lg text-amber-600">
            ❚❚
          </span>
          <div className="min-w-0">
            <h2 id="queue-paused-title" className="text-lg font-semibold tracking-tight">
              Your queue is paused
            </h2>
            <p id="queue-paused-desc" className="mt-1.5 text-sm leading-relaxed opacity-75">
              We added <strong>{n} {itemWord}</strong> to your queue, but{' '}
              {n === 1 ? 'it' : 'they'} won’t start turning into 3D until you resume the
              queue. Nothing is lost — {n === 1 ? 'it’s' : 'they’re'} waiting safely in line.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-[var(--st-border)] bg-[var(--st-pedestal)] p-3.5 text-xs leading-relaxed">
          <div className="font-semibold">Why is this happening?</div>
          <p className="mt-1 opacity-70">
            The queue was paused from the sidebar, Queue Center or Settings. While paused,
            new items wait instead of starting. Anything already being built still
            finishes normally.
          </p>
          {waitingTotal > n && (
            <p className="mt-1.5 opacity-70">
              In total, <strong>{waitingTotal}</strong> products are waiting right now.
            </p>
          )}
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={dismissQueueNotice}
            className="rounded-full border border-[var(--st-border)] px-5 py-2.5 text-xs font-medium transition hover:border-[#E04F33]"
          >
            Keep paused
          </button>
          <button
            ref={resumeBtnRef}
            type="button"
            disabled={resuming}
            onClick={resume}
            className="rounded-full bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {resuming ? 'Resuming…' : '▶ Resume queue & start now'}
          </button>
        </div>
        <p className="mt-4 text-center text-[11px] opacity-50">
          You can resume any time from the sidebar or the{' '}
          <Link href="/dashboard/queue" onClick={dismissQueueNotice} className="underline">
            Queue Center
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
