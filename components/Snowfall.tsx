'use client';

import { useEffect, useRef } from 'react';

/*
 * Light snowfall drawn on one canvas over the homepage video, for the holidays.
 * It shows only between SNOW_FROM and SNOW_UNTIL (Dubai time, checked in the
 * visitor's browser, so the static page needs no rebuild to switch it off).
 * Skipped for visitors who ask for reduced motion and on TV browsers, and paused
 * while the hero is off screen or the tab is hidden. It never takes clicks.
 */
const SNOW_FROM = '2026-12-01';
const SNOW_UNTIL = '2027-01-07'; // first day without snow

export function inSeason(now = new Date()) {
  const dubai = new Date(now.getTime() + 4 * 3600_000).toISOString().slice(0, 10);
  return dubai >= SNOW_FROM && dubai < SNOW_UNTIL;
}

type Flake = { x: number; y: number; r: number; speed: number; drift: number; phase: number; alpha: number };

export default function Snowfall({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active || !inSeason()) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (document.documentElement.dataset.tv) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frame = 0;
    let last = 0;

    const make = (y?: number): Flake => {
      const r = 0.8 + Math.random() * 2.4; // bigger flakes fall faster and look closer
      return {
        x: Math.random() * width,
        y: y ?? Math.random() * height,
        r,
        speed: 18 + r * 16 + Math.random() * 10, // px per second
        drift: 8 + Math.random() * 18,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.45 + Math.random() * 0.45,
      };
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // About one flake per 9,000 px²: ~60 on a phone, ~200 on a large desktop.
      const count = Math.min(220, Math.max(40, Math.round((width * height) / 9000)));
      flakes = Array.from({ length: count }, (_, i) => flakes[i] ?? make());
    };

    const draw = (t: number) => {
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
      last = t;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#fff';
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.phase += dt * 0.8;
        const x = f.x + Math.sin(f.phase) * f.drift;
        if (f.y - f.r > height) Object.assign(f, make(-f.r * 2));
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };

    const start = () => {
      if (!frame && !document.hidden) {
        last = 0;
        frame = requestAnimationFrame(draw);
      }
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    resize();
    start();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      ctx.clearRect(0, 0, width, height);
    };
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[15] h-full w-full"
    />
  );
}
