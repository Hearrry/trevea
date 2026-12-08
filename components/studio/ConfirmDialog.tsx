'use client';

import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

/**
 * In-app replacement for `window.confirm()`.
 *
 * Native confirm/alert dialogs are silently suppressed in embedded previews,
 * sandboxed iframes and by some browser settings ("prevent this page from
 * creating additional dialogs") — they return `false` instantly, which makes
 * destructive buttons look broken. This dialog always renders.
 *
 *   const [confirmDialog, askConfirm] = useConfirm();
 *   if (!(await askConfirm({ title: 'Delete 3 products?', destructive: true }))) return;
 *   …
 *   return <>{confirmDialog} …</>;
 */
export function useConfirm(): [ReactElement | null, (opts: ConfirmOptions) => Promise<boolean>] {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const confirmBtn = useRef<HTMLButtonElement>(null);

  const ask = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending({ ...opts, resolve });
      }),
    []
  );

  const close = useCallback(
    (ok: boolean) => {
      setPending((cur) => {
        cur?.resolve(ok);
        return null;
      });
    },
    []
  );

  useEffect(() => {
    if (!pending) return;
    confirmBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        close(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pending, close]);

  const element = pending ? (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close(false);
      }}
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="trevea-confirm-title"
        className="w-full max-w-sm rounded-[22px] border border-[var(--st-border)] bg-[var(--st-surface,#fff)] p-6 text-current shadow-2xl"
      >
        <div className="flex items-start gap-3">
          {pending.destructive && (
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-500">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
              </svg>
            </span>
          )}
          <div className="min-w-0">
            <h2 id="trevea-confirm-title" className="text-base font-semibold leading-snug">
              {pending.title}
            </h2>
            {pending.message && (
              <p className="mt-1.5 text-sm leading-relaxed opacity-70">{pending.message}</p>
            )}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => close(false)}
            className="rounded-full border border-[var(--st-border)] px-4 py-2 text-xs font-medium opacity-80 hover:opacity-100"
          >
            {pending.cancelLabel || 'Cancel'}
          </button>
          <button
            ref={confirmBtn}
            type="button"
            data-testid="confirm-dialog-ok"
            onClick={() => close(true)}
            className={`rounded-full px-4 py-2 text-xs font-semibold text-white ${
              pending.destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-[#E04F33] hover:bg-[#c84127]'
            }`}
          >
            {pending.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return [element, ask];
}
