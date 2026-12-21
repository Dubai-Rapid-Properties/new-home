'use client';

import { useEffect, useState } from 'react';
import { inSeason } from './Snowfall';

/*
 * A small white reindeer that flies across the top of the homepage hero about
 * every 30 seconds, in the same holiday window as the snow. Drawn as inline SVG
 * and moved with CSS transforms only (see .reindeer-* in globals.css).
 * Not shown for reduced motion or on TV browsers, nor while the hero is off screen.
 */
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
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[44px] z-[15] h-[62px] overflow-hidden [--rd-rise:8px] sm:top-[14%] sm:h-[190px] sm:[--rd-rise:30px]">
      <div className="reindeer-fly mt-[14px] w-[56px] sm:mt-[60px] sm:w-[110px]">
        <div className="reindeer-bob">
          <svg viewBox="0 0 120 70" className="h-auto w-full drop-shadow-[0_0_6px_rgba(255,255,255,0.55)]">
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
          </svg>
        </div>
      </div>
    </div>
  );
}
