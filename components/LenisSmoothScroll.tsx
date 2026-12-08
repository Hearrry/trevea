'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import type { SmoothScrollMode } from '@/lib/types';

/**
 * Zero-dependency Lenis-physics inertial smooth scrolling controller.
 * - Uses authentic frame-rate-independent exponential damping:
 *     y += (target - y) * (1 - Math.exp(-damp * dt))
 * - Sleeps at 0% CPU the moment momentum settles (`rafId = 0`).
 * - Smartly yields to `<model-viewer>`, modals, `<pre>`, and nested scroll containers.
 * - Live-configurable from Studio Settings (`silky` | `crisp` | `off`).
 */
export default function LenisSmoothScroll() {
  const pathname = usePathname();

  useEffect(() => {
    // Skip on embed iframes or touch-primary devices or reduced-motion
    if (pathname?.startsWith('/embed')) return;
    if (
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      window.matchMedia('(pointer: coarse)').matches
    ) {
      return;
    }

    let mode: SmoothScrollMode = 'silky';
    try {
      const saved = (localStorage.getItem('trevea_smooth_scroll') ?? localStorage.getItem('threedify_smooth_scroll'));
      if (saved === 'silky' || saved === 'crisp' || saved === 'off') {
        mode = saved;
      }
    } catch {
      /* ignore */
    }

    let targetY = window.scrollY;
    let currentY = window.scrollY;
    let rafId = 0;
    let lastTime = 0;
    let isAnimating = false;

    const getMaxScroll = () =>
      Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );

    const hasNestedScrollRoom = (el: Element | null, deltaY: number): boolean => {
      let node: Element | null = el;
      while (node && node !== document.body && node !== document.documentElement) {
        const tag = node.tagName.toLowerCase();
        if (
          tag === 'model-viewer' ||
          tag === 'textarea' ||
          tag === 'select'
        ) {
          return true;
        }
        const style = window.getComputedStyle(node);
        const oy = style.overflowY;
        if (
          (oy === 'auto' || oy === 'scroll' || oy === 'overlay') &&
          node.scrollHeight > node.clientHeight + 1
        ) {
          if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) {
            return true;
          }
          if (deltaY < 0 && node.scrollTop > 0) {
            return true;
          }
          // Even at boundary inside fixed modals/sidebars, keep scroll contained
          if (style.position === 'fixed' || node.hasAttribute('data-lenis-prevent')) {
            return true;
          }
        }
        node = node.parentElement;
      }
      return false;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.064, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;

      const damp = mode === 'crisp' ? 16 : 10.5;
      const factor = 1 - Math.exp(-damp * dt);
      currentY += (targetY - currentY) * factor;

      if (Math.abs(targetY - currentY) < 0.45) {
        currentY = targetY;
        window.scrollTo(0, Math.round(currentY));
        isAnimating = false;
        rafId = 0;
        document.documentElement.style.scrollBehavior = '';
        return;
      }

      window.scrollTo(0, currentY);
      rafId = requestAnimationFrame(tick);
    };

    const onWheel = (e: WheelEvent) => {
      if (mode === 'off' || e.defaultPrevented || e.ctrlKey || e.metaKey) {
        return;
      }
      if (hasNestedScrollRoom(e.target as Element | null, e.deltaY)) {
        return;
      }

      const maxScroll = getMaxScroll();
      if (maxScroll <= 0) return;

      // Sync baseline if user dragged native scrollbar while idle
      if (!isAnimating) {
        currentY = window.scrollY;
        targetY = currentY;
      }

      const deltaMultiplier =
        e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? window.innerHeight : 1;
      const delta = e.deltaY * deltaMultiplier * 0.95;

      targetY = Math.max(0, Math.min(maxScroll, targetY + delta));
      e.preventDefault();

      if (!isAnimating) {
        isAnimating = true;
        document.documentElement.style.scrollBehavior = 'auto';
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onNativeScroll = () => {
      if (!isAnimating) {
        currentY = window.scrollY;
        targetY = currentY;
      }
    };

    const onModeChange = (ev: Event) => {
      const detail = (ev as CustomEvent<SmoothScrollMode>).detail;
      if (detail === 'silky' || detail === 'crisp' || detail === 'off') {
        mode = detail;
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('scroll', onNativeScroll, { passive: true });
    window.addEventListener('trevea-smooth-change', onModeChange);

    return () => {
      if (rafId !== 0) cancelAnimationFrame(rafId);
      document.documentElement.style.scrollBehavior = '';
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('scroll', onNativeScroll);
      window.removeEventListener('trevea-smooth-change', onModeChange);
    };
  }, [pathname]);

  return null;
}
