'use client';

import { useEffect, useState } from 'react';
import { inSeason } from './Snowfall';

/*
 * A team of five white reindeer, Father Christmas riding the last one, flies
 * across the top of the homepage hero about every 30 seconds, and a Christmas star
 * crosses between their passes, in the same holiday window as the snow. Drawn as inline SVG
 * and moved with CSS transforms only (see .reindeer-* in globals.css).
 * Not shown for reduced motion or on TV browsers, nor while the hero is off screen.
 */
function ReindeerShape() {
  return (
    <g fill="#fff" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
      {/* antlers */}
      <g fill="none" strokeWidth="2.2">
        <path d="M86 16 L81 5 M83.5 10 L77 8 M82 7 L84 1" />
        <path d="M91 16 L94 4 M92.5 10 L99 7 M93.5 6 L91 1" />
      </g>
      {/* legs: front reaching forward, back stretched behind */}
      <g fill="none" strokeWidth="3.6">
        <path d="M72 46 L85 53 L93 50" />
        <path d="M67 49 L78 59 L86 60" />
        <path d="M40 46 L24 52 L15 49" />
        <path d="M44 49 L30 59 L22 61" />
      </g>
      {/* body, neck, head, ear, tail */}
      <ellipse cx="55" cy="41" rx="25" ry="10.5" stroke="none" />
      <path d="M70 37 L80 19 L90 21 L80 42 Z" strokeWidth="1" />
      <ellipse cx="91" cy="20" rx="9.5" ry="5.5" transform="rotate(12 91 20)" stroke="none" />
      <path d="M85 16 L80 12 L87 14 Z" strokeWidth="1" />
      <ellipse cx="30" cy="36" rx="4" ry="2.6" transform="rotate(-25 30 36)" stroke="none" />
      {/* nose */}
      <circle cx="100.5" cy="23" r="2.4" fill="#f0703a" stroke="none" />
    </g>
  );
}

/** Father Christmas sitting on the reindeer's back, one arm reaching forward. */
function Santa() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {/* leg and boot down the reindeer's side */}
      <path d="M52 29 L62 35 L65 41" fill="none" stroke="#c8202a" strokeWidth="7" />
      <ellipse cx="67" cy="42" rx="5" ry="3.2" fill="#1a1a1a" />
      {/* coat */}
      <rect x="43" y="2" width="21" height="28" rx="9" fill="#d42a2a" />
      <rect x="42" y="26" width="23" height="5" rx="2.5" fill="#fff" />
      <rect x="43" y="17" width="21" height="4.5" fill="#1a1a1a" />
      <rect x="51" y="16.5" width="6" height="5.5" rx="1" fill="none" stroke="#e8b84a" strokeWidth="1.6" />
      {/* arm reaching for the antlers, black mitten */}
      <path d="M58 8 L71 14 L79 15" fill="none" stroke="#d42a2a" strokeWidth="5.5" />
      <circle cx="80.5" cy="15" r="3.4" fill="#1a1a1a" />
      {/* face, beard, moustache */}
      <circle cx="56" cy="-6" r="7" fill="#f2c9a5" />
      <path d="M48.5 -6 Q49 9 56 11 Q63 9 63.5 -6 Q56 -1 48.5 -6 Z" fill="#fff" />
      <path d="M52 -3 Q56 -5 60 -3" fill="none" stroke="#fff" strokeWidth="2.4" />
      <circle cx="58.5" cy="-8" r="0.9" fill="#1a1a1a" />
      {/* hat, blown back by the wind, with its white band and bobble */}
      <path d="M49 -10 L63 -10 Q58 -20 45 -25 Q49 -17 49 -10 Z" fill="#d42a2a" />
      <rect x="47.5" y="-12.5" width="17" height="4.5" rx="2.2" fill="#fff" />
      <circle cx="44" cy="-25" r="3.2" fill="#fff" />
    </g>
  );
}

const TEAM = 5; // the last reindeer carries Father Christmas

export default function Reindeer({ active }: { active: boolean }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    setShow(
      inSeason() &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
        !document.documentElement.dataset.tv,
    );
  }, []);

  if (!show || !active) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[38px] z-[15] h-[80px] overflow-hidden [--rd-rise:6px] sm:top-[12%] sm:h-[220px] sm:[--rd-rise:30px]">
      {/* Christmas star with a sparkling tail, crossing between the reindeer's passes */}
      <div className="xmas-star-fly absolute left-0 top-[2px] flex w-max items-center sm:top-[10px]">
        <div className="h-[2px] w-[44px] rounded-full bg-gradient-to-r from-transparent via-[#f5c84c]/50 to-[#ffe7a3] sm:h-[3px] sm:w-[130px]" />
        <svg viewBox="-12 -12 24 24" className="xmas-star-twinkle -ml-1 w-[22px] drop-shadow-[0_0_8px_rgba(255,214,110,0.9)] sm:w-[40px]">
          <path
            d="M0 -10 L2.6 -3.4 L9.5 -3.1 L4.1 1.3 L5.9 8.1 L0 4.2 L-5.9 8.1 L-4.1 1.3 L-9.5 -3.1 L-2.6 -3.4 Z"
            fill="#ffd45c"
            stroke="#fff3c4"
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
          <circle r="2" fill="#fff8e1" />
        </svg>
      </div>

      <div className="reindeer-fly mt-[22px] flex w-max items-end gap-[2px] sm:mt-[70px] sm:gap-1">
        {Array.from({ length: TEAM }, (_, i) => {
          const rider = i === 0; // drawn left to right, so the first is at the back
          return (
            <div
              key={i}
              className="reindeer-bob w-[40px] sm:w-[92px]"
              style={{ animationDelay: `${-0.27 * i}s` }}
            >
              <svg
                viewBox={rider ? '0 -30 120 100' : '0 0 120 70'}
                className="h-auto w-full drop-shadow-[0_0_6px_rgba(255,255,255,0.5)]"
              >
                <ReindeerShape />
                {rider ? <Santa /> : null}
              </svg>
            </div>
          );
        })}
      </div>
    </div>
  );
}
