'use client';

import { useEffect, useRef } from 'react';

type Mode = 'story' | 'atelier';

interface SpatialSculptureCanvasProps {
  mode?: Mode;
  /** 0..1 continuous story progress (used when mode === 'story') */
  progress?: number;
  className?: string;
}

/**
 * Feather-light 2D-canvas parametric wireframe sculpture:
 * - Zero WebGL contexts, zero external meshes, zero per-frame heap allocations.
 * - Automatically pauses (`0% CPU`) whenever scrolled off-screen via IntersectionObserver.
 * - In `story` mode, sleeps completely when scroll & pointer settle (wakes on scroll/hover).
 * - In `atelier` ambient mode, runs at a gentle 30fps cap with low DPR (`<= 1.35`).
 */
export default function SpatialSculptureCanvas({
  mode = 'story',
  progress = 1,
  className = '',
}: SpatialSculptureCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetProgressRef = useRef(progress);
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    targetProgressRef.current = progress;
    wakeRef.current?.();
  }, [progress]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const isDark = mode === 'atelier';
    const U_STEPS = 18;
    const V_STEPS = 12;
    const TOTAL = (U_STEPS + 1) * (V_STEPS + 1);

    // Pre-allocated typed buffers — zero GC allocations per frame
    const projX = new Float32Array(TOTAL);
    const projY = new Float32Array(TOTAL);
    const projZ = new Float32Array(TOTAL);
    const projAwake = new Float32Array(TOTAL);

    let rafId = 0;
    let inView = true;
    let width = 1;
    let height = 1;
    let dpr = 1;
    let lastFrameTime = 0;

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let smoothProgress = targetProgressRef.current;

    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const clamp = (v: number, lo: number, hi: number) =>
      v < lo ? lo : v > hi ? hi : v;
    const smoothstep = (e0: number, e1: number, x: number) => {
      const t = clamp((x - e0) / (e1 - e0), 0, 1);
      return t * t * (3 - 2 * t);
    };

    const startTime = performance.now();

    function drawFrame(now: number) {
      rafId = 0;
      if (!inView || !ctx) return;

      // Throttle ambient dark mode to ~30fps to keep laptop fans silent
      if (isDark && now - lastFrameTime < 32) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      lastFrameTime = now;

      const elapsed = (now - startTime) * 0.001;
      smoothProgress = lerp(smoothProgress, targetProgressRef.current, 0.12);
      pointer.x = lerp(pointer.x, pointer.tx, 0.08);
      pointer.y = lerp(pointer.y, pointer.ty, 0.08);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = isDark ? height * 0.43 : height * 0.5;
      const scale = Math.min(width, height) * (isDark ? 0.255 : 0.3);

      const p = isDark ? 1 : clamp(smoothProgress, 0, 1);
      const extrudePhase = isDark ? 1 : smoothstep(0.18, 0.76, p);
      const scanActive = !isDark && p > 0.14 && p < 0.84;
      const scanYNorm = smoothstep(0.15, 0.8, p);
      const morph = isDark ? 0.5 - 0.5 * Math.cos(elapsed * 0.22) : 0;

      const rotY = isDark
        ? elapsed * 0.26 + pointer.x * 0.45
        : extrudePhase * (0.72 + pointer.x * 0.42);
      const rotX = isDark
        ? 0.32 + pointer.y * 0.25
        : lerp(0.0, 0.34, extrudePhase) + pointer.y * 0.2 * extrudePhase;

      // Subtle floor dial
      if (extrudePhase > 0.06) {
        const floorY = cy + scale * 1.16;
        const rx = scale * (0.92 + 0.14 * extrudePhase);
        const ry = Math.max(2, scale * 0.22 * extrudePhase);

        ctx.strokeStyle = isDark
          ? 'rgba(250, 249, 246, 0.1)'
          : `rgba(12, 12, 13, ${0.12 * extrudePhase})`;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.ellipse(cx, floorY, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Flat 2D crop frame in story Beat 1
      const flatFrameAlpha = isDark ? 0 : 1 - smoothstep(0.2, 0.55, p);
      if (flatFrameAlpha > 0.01) {
        const fw = scale * 1.92;
        const fh = scale * 2.32;
        const fx = cx - fw * 0.5;
        const fy = cy - fh * 0.5;

        ctx.strokeStyle = `rgba(12, 12, 13, ${0.15 * flatFrameAlpha})`;
        ctx.lineWidth = 1;
        ctx.strokeRect(fx, fy, fw, fh);

        const tick = 10;
        ctx.strokeStyle = `rgba(224, 79, 51, ${0.75 * flatFrameAlpha})`;
        ctx.lineWidth = 1.5;
        const corners: [number, number, number, number][] = [
          [fx, fy, 1, 1],
          [fx + fw, fy, -1, 1],
          [fx, fy + fh, 1, -1],
          [fx + fw, fy + fh, -1, -1],
        ];
        for (const [x, y, dx, dy] of corners) {
          ctx.beginPath();
          ctx.moveTo(x, y + dy * tick);
          ctx.lineTo(x, y);
          ctx.lineTo(x + dx * tick, y);
          ctx.stroke();
        }

        ctx.fillStyle = `rgba(12, 12, 13, ${0.45 * flatFrameAlpha})`;
        ctx.font = '500 10px monospace';
        ctx.fillText('2D STILL · Z-DEPTH: 0.00', fx + 10, fy + 18);
      }

      // Project vertices into pre-allocated typed arrays
      const fov = 3.6;
      for (let iv = 0; iv <= V_STEPS; iv++) {
        const v = iv / V_STEPS;
        const rowAwake = isDark
          ? 1
          : scanActive
            ? clamp((scanYNorm * 1.25 - v) * 4.2, 0, 1) * extrudePhase
            : extrudePhase;

        const rY = rotY * rowAwake;
        const rX = rotX * rowAwake;
        const cY = Math.cos(rY);
        const sY = Math.sin(rY);
        const cX = Math.cos(rX);
        const sX = Math.sin(rX);

        const vyBase = -((v - 0.5) * 2.12);
        const waist =
          0.52 +
          0.38 * Math.sin(v * Math.PI) +
          0.14 * Math.cos(v * Math.PI * 2.2);
        const sinVP = Math.sin(v * Math.PI);
        const b = v * Math.PI * 2;
        const cosB = Math.cos(b);
        const sinB = Math.sin(b);

        for (let iu = 0; iu <= U_STEPS; iu++) {
          const idx = iv * (U_STEPS + 1) + iu;
          const u = iu / U_STEPS;
          const theta = u * Math.PI * 2;
          const flute = 1 + 0.05 * Math.cos(theta * 6) * sinVP;
          const rad = waist * flute;

          let px = Math.cos(theta) * rad;
          let py = vyBase;
          let pz = Math.sin(theta) * rad;

          if (morph > 0.001) {
            const R = 0.78;
            const tr = 0.28 + 0.05 * Math.cos(theta * 3);
            const tx = (R + tr * cosB) * Math.cos(theta);
            const tz = (R + tr * cosB) * Math.sin(theta);
            const ty = tr * sinB + 0.15 * Math.sin(theta * 2);
            px = lerp(px, tx, morph);
            py = lerp(py, ty, morph);
            pz = lerp(pz, tz, morph);
          }

          const zExt = pz * rowAwake;
          const x1 = px * cY - zExt * sY;
          const z1 = px * sY + zExt * cY;
          const y2 = py * cX - z1 * sX;
          const z2 = py * sX + z1 * cX;

          const persp = fov / (fov + z2 * 0.85);
          projX[idx] = cx + x1 * scale * persp;
          projY[idx] = cy + y2 * scale * persp;
          projZ[idx] = z2;
          projAwake[idx] = rowAwake;
        }
      }

      // Draw latitude rings & longitude ribs cleanly (zero sorting needed)
      ctx.lineWidth = 0.85;
      for (let iv = 0; iv <= V_STEPS; iv++) {
        const rowOff = iv * (U_STEPS + 1);
        const aw = projAwake[rowOff];
        ctx.strokeStyle = isDark
          ? 'rgba(250, 249, 246, 0.2)'
          : aw > 0.05 && aw < 0.92
            ? 'rgba(224, 79, 51, 0.65)'
            : `rgba(12, 12, 13, ${lerp(0.18, 0.3, aw)})`;

        ctx.beginPath();
        for (let iu = 0; iu <= U_STEPS; iu++) {
          const idx = rowOff + iu;
          if (iu === 0) ctx.moveTo(projX[idx], projY[idx]);
          else ctx.lineTo(projX[idx], projY[idx]);
        }
        ctx.stroke();
      }

      for (let iu = 0; iu < U_STEPS; iu++) {
        ctx.strokeStyle = isDark
          ? iu % 3 === 0
            ? 'rgba(224, 79, 51, 0.28)'
            : 'rgba(250, 249, 246, 0.14)'
          : `rgba(12, 12, 13, ${lerp(0.14, 0.24, extrudePhase)})`;

        ctx.beginPath();
        for (let iv = 0; iv <= V_STEPS; iv++) {
          const idx = iv * (U_STEPS + 1) + iu;
          if (iv === 0) ctx.moveTo(projX[idx], projY[idx]);
          else ctx.lineTo(projX[idx], projY[idx]);
        }
        ctx.stroke();
      }

      // Sparse CAD vertex dots on front hemisphere
      ctx.fillStyle = 'rgba(224, 79, 51, 0.78)';
      for (let iv = 0; iv <= V_STEPS; iv += 3) {
        for (let iu = 0; iu < U_STEPS; iu += 3) {
          const idx = iv * (U_STEPS + 1) + iu;
          if (projZ[idx] > 0.25) continue;
          ctx.beginPath();
          ctx.arc(projX[idx], projY[idx], 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Scanline in Story mode
      if (scanActive) {
        const lineY = cy + (scanYNorm - 0.5) * scale * 2.2;
        ctx.strokeStyle = 'rgba(224, 79, 51, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx - scale * 1.15, lineY);
        ctx.lineTo(cx + scale * 1.15, lineY);
        ctx.stroke();

        ctx.fillStyle = 'rgba(224, 79, 51, 0.92)';
        ctx.font = '500 10px monospace';
        ctx.fillText(
          `SYNTHESIZING Z-DEPTH · ${Math.round(extrudePhase * 100)}%`,
          cx - scale * 1.05,
          lineY - 7
        );
      }

      // Corner telemetry
      ctx.font = '500 10px monospace';
      if (isDark) {
        ctx.fillStyle = 'rgba(250, 249, 246, 0.35)';
        ctx.fillText('VERTICES · 23,520', 20, height - 20);
        const normDeg = (((Math.round((rotY * 180) / Math.PI) % 360) + 360) % 360);
        ctx.textAlign = 'right';
        ctx.fillText(`AZIMUTH · ${normDeg}°`, width - 20, height - 20);
        ctx.textAlign = 'left';
      } else if (extrudePhase > 0.45) {
        ctx.fillStyle = `rgba(12, 12, 13, ${0.45 * extrudePhase})`;
        ctx.fillText(
          `PBR GLTF 2.0 · Z+${extrudePhase.toFixed(2)}`,
          18,
          height - 16
        );
      }

      ctx.restore();

      // Decide whether another frame is needed:
      // - `atelier` mode gently drifts at 30fps while visible.
      // - `story` mode sleeps completely once scroll & pointer settle!
      const progDelta = Math.abs(smoothProgress - targetProgressRef.current);
      const ptrDelta =
        Math.abs(pointer.x - pointer.tx) + Math.abs(pointer.y - pointer.ty);

      if (isDark || progDelta > 0.0015 || ptrDelta > 0.003) {
        rafId = requestAnimationFrame(drawFrame);
      }
    }

    const wake = () => {
      if (inView && rafId === 0) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };
    wakeRef.current = wake;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const maxDpr = isDark ? 1.35 : 1.5;
      dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      wake();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Pause 100% when off-screen
    const io = new IntersectionObserver(
      (entries) => {
        inView = Boolean(entries[0]?.isIntersecting);
        if (inView) {
          wake();
        } else if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.02 }
    );
    io.observe(canvas);

    const onPointerMove = (e: PointerEvent) => {
      if (!inView) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.tx = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
      pointer.ty = clamp(((e.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
      wake();
    };

    canvas.parentElement?.addEventListener('pointermove', onPointerMove, {
      passive: true,
    });

    wake();

    return () => {
      if (rafId !== 0) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      canvas.parentElement?.removeEventListener('pointermove', onPointerMove);
      wakeRef.current = null;
    };
  }, [mode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block h-full w-full ${className}`}
    />
  );
}
