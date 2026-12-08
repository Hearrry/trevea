'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Script from 'next/script';
import {
  DEFAULT_VIEWER_CONFIG,
  type ImmersiveBackdrop,
  type ViewerConfig,
} from '@/lib/types';

const MODEL_VIEWER_SRC =
  'https://cdn.jsdelivr.net/npm/@google/model-viewer@4/dist/model-viewer.min.js';

function sendMetric(productId: string | undefined, metric: string) {
  if (!productId) return;
  fetch('/api/embed/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productId, metric }),
  }).catch(() => {});
}

/* ----------------------------- Icons ----------------------------- */

const ExpandIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
  </svg>
);
const CloseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);
const ResetIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);
const RotateIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M21 12c0 2.2-4 4-9 4s-9-1.8-9-4 4-4 9-4c2.6 0 5 .5 6.6 1.3" />
    <path d="m16 6 3 3.3-3.4 2.4" />
  </svg>
);
const PlusIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
const MinusIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <path d="M5 12h14" />
  </svg>
);
const CubeIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
    <path d="m12 2 9 5v10l-9 5-9-5V7z" />
    <path d="m3 7 9 5 9-5M12 12v10" />
  </svg>
);

/* ---------------------- Immersive full-screen ---------------------- */

const BACKDROPS: Record<ImmersiveBackdrop, React.CSSProperties> = {
  blur: {
    background:
      'radial-gradient(ellipse 75% 60% at 50% 40%, rgba(58,58,66,0.50) 0%, rgba(14,14,17,0.66) 60%, rgba(6,6,8,0.80) 100%)',
    backdropFilter: 'blur(26px) saturate(140%)',
    WebkitBackdropFilter: 'blur(26px) saturate(140%)',
  },
  dark: {
    background:
      'radial-gradient(ellipse at 50% 42%, #24242a 0%, #111114 48%, #050506 100%)',
  },
  studio: {
    background:
      'radial-gradient(ellipse 70% 55% at 50% 38%, rgba(255,247,235,0.20) 0%, rgba(255,247,235,0.04) 45%, transparent 70%), linear-gradient(180deg, #1b1a1d 0%, #0b0b0d 100%)',
  },
};

const glassBtn =
  'pointer-events-auto inline-flex h-10 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 text-[12px] font-medium text-white/90 shadow-[0_8px_30px_rgba(0,0,0,0.25)] backdrop-blur-xl transition hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:scale-[0.97]';

function ImmersiveViewer({
  src,
  poster,
  alt,
  title,
  cfg,
  trackProductId,
  onClose,
}: {
  src: string;
  poster?: string;
  alt: string;
  title?: string;
  cfg: Required<ViewerConfig>;
  trackProductId?: string;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mvRef = useRef<any>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const enteredNativeFs = useRef(false);
  const resetToggle = useRef(false);
  const [visible, setVisible] = useState(false);
  const [autoRotate, setAutoRotate] = useState(cfg.autoRotate);
  const [loaded, setLoaded] = useState(false);
  const [showHint, setShowHint] = useState(true);

  const close = useCallback(() => {
    setVisible(false);
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    window.setTimeout(onClose, 180);
  }, [onClose]);

  // Enter: fade in, lock scroll, try the native Fullscreen API (works inside
  // iframes that allow it), and focus the close button for keyboard users.
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const prevFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const el = rootRef.current as any;
    const req = el?.requestFullscreen || el?.webkitRequestFullscreen;
    if (req) {
      try {
        const p = req.call(el, { navigationUI: 'hide' });
        if (p && typeof p.then === 'function') {
          p.then(() => (enteredNativeFs.current = true)).catch(() => {});
        } else {
          enteredNativeFs.current = true;
        }
      } catch {
        /* overlay-only fallback (e.g. iPhone Safari) */
      }
    }

    const hintTimer = window.setTimeout(() => setShowHint(false), 4200);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(hintTimer);
      document.documentElement.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Esc closes. If the browser consumed Esc to leave native fullscreen, close too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      } else if (e.key === 'r' || e.key === 'R') {
        resetView();
      }
    };
    const onFsChange = () => {
      if (enteredNativeFs.current && !document.fullscreenElement) {
        enteredNativeFs.current = false;
        close();
      }
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [close]);

  useEffect(() => {
    const mv = mvRef.current;
    if (!mv) return;
    const onLoad = () => setLoaded(true);
    const onCamera = (e: any) => {
      if (e?.detail?.source === 'user-interaction') setShowHint(false);
    };
    mv.addEventListener('load', onLoad);
    mv.addEventListener('camera-change', onCamera);
    if (mv.loaded) setLoaded(true);
    return () => {
      mv.removeEventListener('load', onLoad);
      mv.removeEventListener('camera-change', onCamera);
    };
  }, []);

  function resetView() {
    const mv = mvRef.current;
    if (!mv) return;
    // Alternate between two equivalent orbits so repeated resets always apply
    resetToggle.current = !resetToggle.current;
    mv.cameraOrbit = resetToggle.current ? '0deg 75deg 105%' : '0deg 75deg 105.01%';
    mv.cameraTarget = 'auto auto auto';
    mv.fieldOfView = 'auto';
    mv.resetTurntableRotation?.(0);
  }

  function zoom(steps: number) {
    const mv = mvRef.current;
    if (!mv) return;
    if (typeof mv.zoom === 'function') {
      mv.zoom(steps);
      return;
    }
    const orbit = mv.getCameraOrbit?.();
    if (orbit) {
      mv.cameraOrbit = `${orbit.theta}rad ${orbit.phi}rad ${Math.max(
        0.05,
        orbit.radius * (steps > 0 ? 0.82 : 1.22)
      )}m`;
    }
  }

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${title || alt} — full-screen 3D view`}
      data-lenis-prevent
      className="fixed inset-0 z-[2147483000] flex flex-col"
      style={{
        ...(BACKDROPS[cfg.fullscreenBackdrop] || BACKDROPS.blur),
        opacity: visible ? 1 : 0,
        transition: 'opacity 200ms ease',
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {/* Ambient floor glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2"
        style={{
          background:
            'radial-gradient(ellipse 45% 40% at 50% 100%, rgba(255,255,255,0.07), transparent 70%)',
        }}
      />

      {/* Top bar */}
      <div className="pointer-events-none relative z-10 flex items-center justify-between gap-3 p-3 sm:p-5">
        <div className="pointer-events-auto flex min-w-0 items-center gap-2.5 rounded-full border border-white/12 bg-white/[0.08] py-2 pl-3 pr-4 text-white backdrop-blur-xl">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/15">
            <CubeIcon />
          </span>
          <span className="truncate text-[13px] font-medium tracking-tight">
            {title || alt}
          </span>
          <span className="hidden shrink-0 rounded-full bg-white/12 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-white/70 sm:inline">
            360° · 3D
          </span>
        </div>
        <button
          ref={closeBtnRef}
          type="button"
          onClick={close}
          aria-label="Close full-screen view"
          className={`${glassBtn} !h-11 !w-11 !px-0`}
        >
          <CloseIcon />
        </button>
      </div>

      {/* Stage */}
      <div
        className="relative z-0 min-h-0 flex-1"
        style={{
          transform: visible ? 'scale(1)' : 'scale(0.965)',
          transition: 'transform 320ms cubic-bezier(.2,.8,.2,1)',
        }}
      >
        <model-viewer
          ref={mvRef}
          src={src}
          poster={poster}
          alt={alt}
          camera-controls
          touch-action="none"
          interaction-prompt="none"
          {...(autoRotate ? { 'auto-rotate': true, 'auto-rotate-delay': '1200', 'rotation-per-second': '18deg' } : {})}
          {...(cfg.enableAr ? { ar: true, 'ar-modes': 'webxr scene-viewer quick-look' } : {})}
          shadow-intensity={String(Math.max(0.6, cfg.shadowIntensity))}
          shadow-softness="0.9"
          exposure={String(cfg.exposure)}
          environment-image="neutral"
          tone-mapping="aces"
          loading="eager"
          min-camera-orbit="auto auto 5%"
          max-camera-orbit="auto auto 400%"
          style={{ width: '100%', height: '100%', backgroundColor: 'transparent', ['--poster-color' as any]: 'transparent' }}
        >
          {cfg.enableAr && (
            <button
              slot="ar-button"
              type="button"
              onClick={() => sendMetric(trackProductId, 'ar')}
              className="absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full bg-white px-5 py-2.5 text-[12px] font-semibold text-[#0C0C0D] shadow-xl sm:bottom-6 sm:left-auto sm:right-6 sm:translate-x-0"
            >
              View in your space
            </button>
          )}
        </model-viewer>

        {!loaded && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.08] px-4 py-2 text-xs text-white/80 backdrop-blur-xl">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/25 border-t-white" />
              Loading 3D model…
            </div>
          </div>
        )}

        {/* Gesture hint */}
        <div
          className="pointer-events-none absolute inset-x-0 top-3 flex justify-center transition-opacity duration-500"
          style={{ opacity: showHint && loaded ? 1 : 0 }}
        >
          <div className="rounded-full bg-black/40 px-4 py-2 text-[11px] text-white/85 backdrop-blur-md">
            Drag to rotate · Scroll or pinch to zoom · Two fingers to move
          </div>
        </div>
      </div>

      {/* Bottom controls */}
      <div className="pointer-events-none relative z-10 flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/12 bg-black/30 p-1.5 backdrop-blur-xl">
          <button type="button" onClick={() => zoom(-1)} aria-label="Zoom out" className={`${glassBtn} !w-10 !px-0`}>
            <MinusIcon />
          </button>
          <button type="button" onClick={() => zoom(1)} aria-label="Zoom in" className={`${glassBtn} !w-10 !px-0`}>
            <PlusIcon />
          </button>
          <span className="mx-0.5 h-5 w-px bg-white/15" />
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            aria-pressed={autoRotate}
            className={`${glassBtn} ${autoRotate ? '!bg-white !text-[#0C0C0D]' : ''}`}
          >
            <RotateIcon />
            <span className="hidden sm:inline">Auto-spin</span>
          </button>
          <button type="button" onClick={resetView} className={glassBtn} aria-label="Reset view">
            <ResetIcon />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>

      <span className="pointer-events-none absolute bottom-3 right-4 hidden font-mono text-[10px] text-white/35 sm:block">
        Esc to close
      </span>
    </div>
  );
}

/* --------------------------- Inline viewer --------------------------- */

export default function ModelViewer({
  src,
  poster,
  alt = 'Interactive 3D product view',
  title,
  viewerConfig,
  trackProductId,
  allowFullscreen,
}: {
  src: string;
  poster?: string;
  alt?: string;
  /** Shown in the immersive view header (defaults to `alt`). */
  title?: string;
  viewerConfig?: ViewerConfig | null;
  trackProductId?: string;
  /** Override the per-model "Full screen" setting. */
  allowFullscreen?: boolean;
}) {
  const trackedRef = useRef(false);
  const [immersive, setImmersive] = useState(false);
  const [mounted, setMounted] = useState(false);
  const cfg = { ...DEFAULT_VIEWER_CONFIG, ...(viewerConfig || {}) } as Required<ViewerConfig>;
  const fsEnabled = allowFullscreen ?? cfg.enableFullscreen !== false;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!trackProductId || trackedRef.current) return;
    trackedRef.current = true;
    sendMetric(trackProductId, 'view');
  }, [trackProductId]);

  const isDarkBg = /^#(0|1|2)/i.test(cfg.bgColor);

  return (
    <div
      className="group/mv relative h-full w-full"
      style={{
        backgroundColor: cfg.bgColor === 'transparent' ? 'transparent' : cfg.bgColor,
      }}
    >
      <Script type="module" src={MODEL_VIEWER_SRC} strategy="afterInteractive" />
      {/* Only one live 3D renderer at a time: the inline viewer is swapped for its
          poster while the immersive view is open (saves GPU/battery on phones). */}
      {immersive ? (
        poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" aria-hidden className="h-full w-full object-contain opacity-60" />
        ) : null
      ) : (
      <model-viewer
        src={src}
        poster={poster}
        alt={alt}
        camera-controls
        {...(cfg.autoRotate ? { 'auto-rotate': true } : {})}
        {...(cfg.enableAr ? { ar: true, 'ar-modes': 'webxr scene-viewer quick-look' } : {})}
        shadow-intensity={String(cfg.shadowIntensity)}
        exposure={String(cfg.exposure)}
        environment-image="neutral"
        loading="eager"
        style={{ backgroundColor: 'transparent' }}
      >
        {cfg.enableAr && (
          <button
            slot="ar-button"
            onClick={() => sendMetric(trackProductId, 'ar')}
            style={{
              position: 'absolute',
              bottom: '14px',
              right: '14px',
              padding: '8px 14px',
              borderRadius: '999px',
              background: '#0f172a',
              color: '#fff',
              fontSize: '12px',
              fontWeight: 600,
              border: 'none',
              cursor: 'pointer',
            }}
          >
            View in your space (AR)
          </button>
        )}
      </model-viewer>
      )}

      {fsEnabled && !immersive && (
        <button
          type="button"
          onClick={() => setImmersive(true)}
          aria-label="Open full-screen 3D view"
          title="Full screen"
          data-trevea-fullscreen
          className={`absolute right-3 top-3 z-10 inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold shadow-[0_6px_20px_rgba(0,0,0,0.12)] backdrop-blur-md transition hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E04F33]/60 active:scale-95 ${
            isDarkBg
              ? 'border-white/15 bg-white/10 text-white hover:bg-white/20'
              : 'border-black/10 bg-white/85 text-[#0C0C0D] hover:bg-white'
          }`}
        >
          <ExpandIcon />
          <span className="max-w-0 overflow-hidden whitespace-nowrap transition-all duration-300 group-hover/mv:max-w-[80px] sm:max-w-[80px]">
            Full screen
          </span>
        </button>
      )}

      {mounted &&
        immersive &&
        createPortal(
          <ImmersiveViewer
            src={src}
            poster={poster}
            alt={alt}
            title={title}
            cfg={cfg}
            trackProductId={trackProductId}
            onClose={() => setImmersive(false)}
          />,
          document.body
        )}
    </div>
  );
}
