'use client';

import { useEffect, useRef } from 'react';

/*
 * New Year fireworks drawn on one canvas over the homepage video. Four shells rise
 * and burst into the digits of the year, which glitter, then fall away, while a
 * greeting is written in gold above them; ordinary
 * fireworks go off between and around them, and the cycle repeats.
 * It shows only between SHOW_FROM and SHOW_UNTIL (Dubai time, checked in the
 * visitor's browser, so the static page needs no rebuild to switch it off).
 * Skipped for visitors who ask for reduced motion and on TV browsers, and paused
 * while the hero is off screen or the tab is hidden. It never takes clicks.
 */
const YEAR = '2027';
const GREETING = 'Happy New Year';
const SHOW_FROM = '2026-12-29';
const SHOW_UNTIL = '2027-01-07'; // first day without fireworks

const CYCLE = 13; // seconds from one "2027" to the next
const RISE = 1.1; // a shell's climb
const FORM = 0.9; // sparks flying out to their place in the digit
const HOLD = 5; // the digit staying lit
const FALL = 1.6; // the digit falling and fading
const WRITE_AT = 1.9; // the greeting starts, as the last digit bursts
const WRITE = 1.3; // the greeting being written, left to right

const COLOURS = ['#ffd45c', '#ff8a4c', '#fff1c9', '#ff5d73', '#6fd3ff', '#b79bff'];
const DIGIT_COLOURS = ['#ffd45c', '#ffd45c', '#fff1c9', '#ff9a5c'];

function inSeason(now = new Date()) {
  const dubai = new Date(now.getTime() + 4 * 3600_000).toISOString().slice(0, 10);
  return dubai >= SHOW_FROM && dubai < SHOW_UNTIL;
}

type Point = { x: number; y: number };
type Shell = { x: number; fromY: number; toY: number; age: number; colour: string; scale: number; digit?: Point[] };
type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number; colour: string; weight: number };
/** A spark that belongs to a digit: flies from the burst (ox, oy) to its place (x, y). */
type DigitSpark = Point & { ox: number; oy: number; age: number; phase: number; size: number; colour: string; vx: number };

const between = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

/** A soft round glow in one colour, drawn once and stamped for every spark. */
function makeGlow(colour: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const fill = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  fill.addColorStop(0, '#fff');
  fill.addColorStop(0.18, colour);
  fill.addColorStop(0.4, `${colour}55`);
  fill.addColorStop(1, `${colour}00`);
  g.fillStyle = fill;
  g.fillRect(0, 0, 32, 32);
  return c;
}

/** Gap between neighbouring sparks in a digit. */
const sparkGap = (size: number) => Math.max(3.4, size / 26);

/** The greeting in the heading's typeface, gold with a glow, drawn once. `pad` is room for the glow. */
function makeGreeting(font: string, w: number, h: number, pad: number, dpr: number) {
  const c = document.createElement('canvas');
  c.width = Math.ceil((w + pad * 2) * dpr);
  c.height = Math.ceil((h + pad * 2) * dpr);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const gold = g.createLinearGradient(0, pad, 0, pad + h);
  gold.addColorStop(0, '#fffaf0');
  gold.addColorStop(0.55, '#ffe08a');
  gold.addColorStop(1, '#ffb84d');
  g.fillStyle = gold;
  g.shadowColor = '#ff9a3c';
  for (const blur of [pad, pad * 0.35]) {
    g.shadowBlur = blur * dpr;
    g.fillText(GREETING, pad + w / 2, pad + h / 2);
  }
  return c;
}

/** Where the sparks of each digit go, with the year centred on (cx, cy). */
function digitPoints(cx: number, cy: number, size: number): Point[][] {
  const c = document.createElement('canvas');
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const cell = Math.ceil(size * 0.72);
  c.width = cell;
  c.height = Math.ceil(size);
  g.font = `600 ${size}px Arial, Helvetica, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const step = sparkGap(size);
  return [...YEAR].map((char, i) => {
    g.clearRect(0, 0, c.width, c.height);
    g.fillText(char, cell / 2, size / 2);
    const { data } = g.getImageData(0, 0, c.width, c.height);
    const left = cx + (i - YEAR.length / 2) * cell;
    const points: Point[] = [];
    for (let y = step / 2; y < c.height; y += step) {
      for (let x = step / 2; x < c.width; x += step) {
        if (data[(Math.floor(y) * c.width + Math.floor(x)) * 4 + 3] < 128) continue;
        points.push({
          x: left + x + between(-0.2, 0.2) * step,
          y: cy - size / 2 + y + between(-0.2, 0.2) * step,
        });
      }
    }
    return points;
  });
}

export default function Fireworks({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active || !inSeason()) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (document.documentElement.dataset.tv) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const glows = new Map([...COLOURS, ...DIGIT_COLOURS].map((c) => [c, makeGlow(c)]));
    let width = 0;
    let height = 0;
    let area = { left: 0, right: 0, top: 0, bottom: 0 }; // clear of the header and the copy
    let digits: Point[][] = [];
    let dot = 0; // size of a digit's spark, matched to the gap so every screen glows alike
    let greeting: { image: HTMLCanvasElement; x: number; y: number; w: number; h: number; pad: number } | null = null;
    let disposed = false;
    let shells: Shell[] = [];
    let sparks: Spark[] = [];
    let digitSparks: DigitSpark[] = [];
    let clock = 0;
    let launched = 0; // digits sent up in this cycle
    let nextShell = 0;
    let frame = 0;
    let last = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === width && rect.height === height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // The year goes above the heading or, on short screens, beside it: wherever it is larger.
      const top = 76; // below the site header
      const hero = canvas.parentElement;
      const heading = hero?.querySelector('h1');
      const links = hero?.querySelector('nav');
      const headingTop = heading ? heading.getBoundingClientRect().top - rect.top : height / 2;
      const above = { left: 0, right: width, top, bottom: Math.max(headingTop - 16, top + 60) };
      const sizeIn = (a: typeof area) =>
        Math.min((a.bottom - a.top) * 0.8, ((a.right - a.left) * 0.86) / (YEAR.length * 0.72), 300);
      area = above;
      if (heading && links) {
        const text = document.createRange();
        text.selectNodeContents(heading.lastElementChild ?? heading);
        const beside = {
          left: text.getBoundingClientRect().right - rect.left + 24,
          right: width,
          top,
          bottom: links.getBoundingClientRect().top - rect.top - 40,
        };
        if (sizeIn(beside) > sizeIn(above)) area = beside;
      }
      const size = sizeIn(area);
      // The greeting over the digits, the two centred together (digits are 0.72 of their size tall).
      const textSize = size * 0.42;
      const cx = (area.left + area.right) / 2;
      const cy = (area.top + area.bottom) / 2;
      digits = digitPoints(cx, cy + textSize * 0.6, size);
      const family = heading ? getComputedStyle(heading.lastElementChild ?? heading).fontFamily : 'serif';
      greeting = null;
      const writeGreeting = () => {
        const px = (n: number) => `600 ${n}px ${family}`;
        ctx.font = px(100);
        // As wide as the year, unless that makes it too tall.
        const fit = Math.min(textSize, (size * 2.6 * 100) / ctx.measureText(GREETING).width);
        const w = (ctx.measureText(GREETING).width * fit) / 100;
        const h = fit * 1.3;
        const pad = Math.max(8, fit * 0.3);
        const y = cy + textSize * 0.6 - size * 0.36 - fit * 0.84;
        greeting = { image: makeGreeting(px(fit), w, h, pad, dpr), x: cx, y, w, h, pad };
      };
      const loading = width;
      document.fonts
        .load(`600 40px ${family}`, GREETING)
        .catch(() => undefined)
        .then(() => {
          if (!disposed && loading === width) writeGreeting();
        });
      dot = sparkGap(size) * 2.5;
      // Start the show again: anything in the air was aimed at the old size.
      shells = [];
      sparks = [];
      digitSparks = [];
      clock = 0;
      launched = 0;
      nextShell = 0.9;
    };

    const launch = () => {
      // While the year is lit, keep the others to the sides so it stays readable. Where it
      // fills its area (phones, laptops), they are small and go off below it, or above it where there is room.
      const yearLit = clock < RISE + FORM + HOLD;
      const tight = yearLit && area.right - area.left < 900;
      const edge = area.left > 0 && Math.random() < 0.5 ? between(-0.05, 0.08) : between(1.05, 1.4);
      const side = Math.random() < 0.5 ? between(0.04, 0.16) : between(0.84, 0.96);
      shells.push({
        x: area.left + (area.right - area.left) * (yearLit && !tight ? side : between(0.06, 0.94)),
        fromY: height,
        toY: area.top + (area.bottom - area.top) * (tight ? edge : between(0.1, 0.85)),
        age: 0,
        colour: pick(COLOURS),
        scale: tight ? 0.4 : 1,
      });
    };

    const burst = (s: Shell) => {
      if (s.digit) {
        for (const p of s.digit) {
          digitSparks.push({
            ...p,
            ox: s.x,
            oy: s.toY,
            age: 0,
            phase: Math.random() * Math.PI * 2,
            size: between(0.8, 1.25),
            colour: pick(DIGIT_COLOURS),
            vx: between(-14, 14),
          });
        }
        return;
      }
      // Three kinds: a full ball, a ring with a bright core, and a gold willow that hangs and droops.
      const kind = Math.random();
      const willow = kind > 0.75;
      const ring = kind < 0.3;
      const power = Math.min(Math.max(width, 560), 1100) * between(0.34, 0.56) * s.scale;
      const count = width < 640 ? 70 : 130;
      const second = pick(COLOURS);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + between(-0.05, 0.05);
        const core = ring && i % 3 === 0;
        const speed = power * (ring ? (core ? between(0.1, 0.4) : between(0.92, 1)) : Math.sqrt(between(0.05, 1)));
        sparks.push({
          x: s.x,
          y: s.toY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: willow ? between(2, 3) : between(1.3, 2.2),
          colour: willow ? '#ffd45c' : i % 3 ? s.colour : second,
          weight: willow ? 110 : 60,
        });
      }
    };

    const stamp = (colour: string, x: number, y: number, size: number, alpha: number) => {
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.drawImage(glows.get(colour)!, x - size / 2, y - size / 2, size, size);
    };

    const draw = (t: number) => {
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
      last = t;
      clock += dt;
      if (clock >= CYCLE) {
        clock = 0;
        launched = 0;
        nextShell = 0.9;
      }
      while (launched < digits.length && clock >= launched * 0.28) {
        const digit = digits[launched++];
        if (!digit.length) continue;
        const ys = digit.map((p) => p.y);
        shells.push({
          x: digit.reduce((sum, p) => sum + p.x, 0) / digit.length,
          fromY: height,
          toY: (Math.min(...ys) + Math.max(...ys)) / 2,
          age: 0,
          colour: '#ffd45c',
          scale: 1,
          digit,
        });
      }
      // The last seconds of the cycle are left quiet for the next year to rise into.
      if (clock >= nextShell && clock < CYCLE - 1.2) {
        launch();
        const yearLit = clock < RISE + FORM + HOLD;
        if (!yearLit && Math.random() < 0.4) launch(); // often two at once
        nextShell = clock + (yearLit ? between(0.4, 0.75) : between(0.18, 0.42));
      }

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      shells = shells.filter((s) => {
        s.age += dt;
        const y = (age: number) => {
          const p = Math.max(0, Math.min(1, age / RISE));
          return s.fromY + (s.toY - s.fromY) * (1 - (1 - p) ** 2);
        };
        if (s.age >= RISE) {
          burst(s);
          return false;
        }
        for (let i = 0; i < 24; i++) stamp(s.colour, s.x, y(s.age - i * 0.006), 11 - i * 0.35, 0.7 - i * 0.028);
        return true;
      });

      const drag = Math.exp(-1.7 * dt);
      ctx.lineCap = 'round';
      ctx.lineWidth = 2;
      sparks = sparks.filter((s) => {
        s.age += dt;
        if (s.age >= s.life) return false;
        s.vx *= drag;
        s.vy = s.vy * drag + s.weight * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const alpha = (1 - s.age / s.life) ** 1.2;
        ctx.globalAlpha = alpha * 0.7;
        ctx.strokeStyle = s.colour;
        ctx.beginPath();
        ctx.moveTo(s.x - s.vx * 0.16, s.y - s.vy * 0.16);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
        stamp(s.colour, s.x, s.y, 13, alpha);
        return true;
      });

      digitSparks = digitSparks.filter((s) => {
        s.age += dt;
        const falling = s.age - FORM - HOLD;
        if (falling >= FALL) return false;
        const out = 1 - (1 - Math.min(1, s.age / FORM)) ** 4;
        let x = s.ox + (s.x - s.ox) * out;
        let y = s.oy + (s.y - s.oy) * out;
        let alpha = 0.82 + 0.18 * Math.sin(s.age * 6 + s.phase); // a gentle glitter, not a flash
        if (falling > 0) {
          x += s.vx * falling;
          y += 34 * falling * falling;
          alpha *= 1 - falling / FALL;
        }
        stamp(s.colour, x, y, dot * s.size, alpha);
        return true;
      });

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      const written = (clock - WRITE_AT) / WRITE;
      const gone = (clock - RISE - FORM - HOLD) / 1.2;
      if (greeting && written > 0 && gone < 1) {
        const { image, x, y, w, h, pad } = greeting;
        const full = w + pad * 2;
        const shown = full * Math.min(1, written);
        ctx.save();
        ctx.globalAlpha = Math.min(1, 1 - gone);
        ctx.beginPath();
        ctx.rect(x - full / 2, y - h / 2 - pad, shown, h + pad * 2);
        ctx.clip();
        ctx.drawImage(image, x - full / 2, y - h / 2 - pad, full, h + pad * 2);
        ctx.restore();
        if (written < 1) {
          // The sparkler that writes it, shedding a few sparks.
          const tip = { x: x - full / 2 + shown, y: y + Math.sin(written * 28) * h * 0.2 };
          stamp('#fff1c9', tip.x, tip.y, h * 0.8, 1);
          for (let i = 0; i < 2; i++) {
            sparks.push({
              ...tip,
              vx: between(-70, 40),
              vy: between(-70, 50),
              age: 0,
              life: between(0.4, 0.9),
              colour: '#ffd45c',
              weight: 110,
            });
          }
        }
      }
      ctx.globalAlpha = 1;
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
      disposed = true;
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
