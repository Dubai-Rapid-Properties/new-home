'use client';

/* Plain <img>: the pages are already web-sized, and the reader preloads the next ones by address. */
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, X, ZoomIn } from 'lucide-react';
import { magazine, magazinePage } from '@/data/magazine';
import MagazineForm from './MagazineForm';

const { pageCount, previewPages, width, height } = magazine;

const stories = magazine.contents.flatMap((c) => c.stories).sort((a, b) => a.page - b.page);

/** "Page 7: A night with the King" */
const pageLabel = (page: number) => {
  if (page === 1) return 'Front cover';
  if (page === 2) return 'Page 2: Contents';
  const story = stories.filter((s) => s.page <= page).pop();
  return `Page ${page}${story ? `: ${story.title}` : ''}`;
};

/** The pages open together on a wide screen: the cover alone, the rest as 2-3, 4-5 ... */
const spreadOf = (page: number) => {
  if (page <= 1) return [page];
  const left = page % 2 ? page - 1 : page;
  return left < previewPages ? [left, left + 1] : [left];
};

const roundButton =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 text-white transition-colors duration-300 hover:border-orange hover:text-orange disabled:pointer-events-none disabled:opacity-25';

const showForm = () => document.getElementById('full')?.scrollIntoView({ block: 'start' });

/**
 * The magazine's first pages to turn, two at a time on wide screens and one on
 * phones, with a zoom view, the form for the full issue, and the contents.
 */
export default function MagazineReader() {
  const [page, setPage] = useState(1);
  const [wide, setWide] = useState(false);
  const [zoomed, setZoomed] = useState<number | null>(null);
  const reader = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLUListElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const query = window.matchMedia('(min-width: 768px)');
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const open = wide ? spreadOf(page) : [page];
  const first = open[0];
  const last = open[open.length - 1];

  const turn = useCallback(
    (step: 1 | -1) =>
      setPage((p) => {
        const current = wide ? spreadOf(p) : [p];
        const next = step > 0 ? current[current.length - 1] + 1 : current[0] - 1;
        return next < 1 || next > previewPages ? p : next;
      }),
    [wide],
  );

  /* The next pages are fetched ahead, so a turn shows them at once */
  useEffect(() => {
    for (let p = last + 1; p <= Math.min(last + (wide ? 2 : 1), previewPages); p++) new Image().src = magazinePage(p);
  }, [last, wide]);

  /* Keeps the open page's thumbnail in view, moving only the strip (never the window) */
  useEffect(() => {
    const strip = thumbs.current;
    const item = strip?.children[first - 1] as HTMLElement | undefined;
    if (strip && item) strip.scrollTo({ left: item.offsetLeft - (strip.clientWidth - item.clientWidth) / 2 });
  }, [first]);

  useEffect(() => {
    if (zoomed) dialog.current?.showModal();
  }, [zoomed]);

  const goTo = (target: number) => {
    if (target > previewPages) return showForm();
    setPage(target);
    reader.current?.scrollIntoView({ block: 'start' });
    reader.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <section id="read" aria-label={`Preview of ${magazine.title}, ${magazine.issue}`} className="scroll-mt-16 bg-ink py-10 text-white sm:py-14 lg:scroll-mt-[72px]">
        <div className="container-drp">
          <div
            ref={reader}
            tabIndex={-1}
            role="group"
            aria-label="Magazine pages"
            className="scroll-mt-20 outline-none lg:scroll-mt-24"
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') turn(1);
              if (e.key === 'ArrowLeft') turn(-1);
            }}
          >
            <div
              className="flex items-center justify-center gap-4 lg:gap-8"
              onTouchStart={(e) => {
                touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
              }}
              onTouchEnd={(e) => {
                if (!touch.current) return;
                const dx = e.changedTouches[0].clientX - touch.current.x;
                const dy = e.changedTouches[0].clientY - touch.current.y;
                touch.current = null;
                if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1);
              }}
            >
              <button type="button" aria-label="Previous page" disabled={first === 1} onClick={() => turn(-1)} className={`${roundButton} hidden md:flex`}>
                <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
              </button>
              <div className="flex min-w-0 justify-center shadow-2xl">
                {open.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setZoomed(p)}
                    aria-label={`${pageLabel(p)}. Enlarge`}
                    className="group relative min-w-0 cursor-zoom-in"
                  >
                    <img
                      src={magazinePage(p)}
                      alt=""
                      width={width}
                      height={height}
                      className="h-auto max-h-[calc(100svh-13rem)] min-h-0 w-auto max-w-full bg-charcoal object-contain"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-ink/70 text-white transition-opacity duration-300 md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100"
                    >
                      <ZoomIn strokeWidth={1.5} className="h-4 w-4" />
                    </span>
                  </button>
                ))}
              </div>
              <button type="button" aria-label="Next page" disabled={last === previewPages} onClick={() => turn(1)} className={`${roundButton} hidden md:flex`}>
                <ChevronRight aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 flex items-center justify-between gap-4 md:justify-center">
              <button type="button" aria-label="Previous page" disabled={first === 1} onClick={() => turn(-1)} className={`${roundButton} md:hidden`}>
                <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
              </button>
              <p aria-live="polite" className="text-xs font-light tracking-wide text-white/70">
                {first === last ? `Page ${first}` : `Pages ${first}–${last}`} of {pageCount}
                {last === previewPages ? (
                  <button type="button" onClick={showForm} className="ml-3 text-orange underline underline-offset-4 hover:text-white">
                    Get the full magazine
                  </button>
                ) : null}
              </p>
              <button type="button" aria-label="Next page" disabled={last === previewPages} onClick={() => turn(1)} className={`${roundButton} md:hidden`}>
                <ChevronRight aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
              </button>
            </div>
          </div>

          <ul ref={thumbs} aria-label="Preview pages" className="no-scrollbar relative mt-6 flex gap-2 overflow-x-auto py-1">
            {Array.from({ length: previewPages }, (_, i) => i + 1).map((p) => {
              const active = open.includes(p);
              return (
                <li key={p} className="shrink-0">
                  <button
                    type="button"
                    aria-label={pageLabel(p)}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setPage(p)}
                    className={`block border-b-2 pb-1 transition-opacity duration-300 ${active ? 'border-orange' : 'border-transparent opacity-50 hover:opacity-100'}`}
                  >
                    <img src={magazinePage(p, true)} alt="" width={56} height={79} loading="lazy" className="h-[79px] w-14 bg-charcoal" />
                  </button>
                </li>
              );
            })}
            <li className="shrink-0">
              <button
                type="button"
                onClick={showForm}
                className="flex h-[79px] w-24 flex-col items-center justify-center gap-1.5 border border-white/25 text-[11px] text-white/80 transition-colors duration-300 hover:border-orange hover:text-orange"
              >
                <Lock aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
                {pageCount - previewPages} more pages
              </button>
            </li>
          </ul>
        </div>
      </section>

      <section id="full" aria-labelledby="magazine-full" className="section-y scroll-mt-16 bg-white lg:scroll-mt-[72px]">
        <div className="container-drp grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-20">
          <div>
            <p className="eyebrow text-orange">The full magazine</p>
            <h2 id="magazine-full" className="heading-display mt-4 text-[clamp(1.8rem,4vw,3rem)] text-charcoal">
              Read all {pageCount} pages
            </h2>
            <p className="mt-5 max-w-xl text-[15px] font-light leading-relaxed text-charcoal-muted">
              Leave your mobile number and email address, and download the full magazine free: the 2027 market outlook,
              Dubai&rsquo;s new tenancy law, eight investment hotspots, featured homes and more.
            </p>
          </div>
          <div className="border border-line p-6 sm:p-10">
            <MagazineForm />
          </div>
        </div>
      </section>

      <section aria-labelledby="magazine-contents" className="section-y bg-cream">
        <div className="container-drp">
          <div className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow text-orange">
                {magazine.issue} · {magazine.date}
              </p>
              <h2 id="magazine-contents" className="heading-display mt-4 text-[clamp(1.8rem,4vw,3rem)] text-charcoal">
                Inside this edition
              </h2>
            </div>
            <button
              type="button"
              onClick={showForm}
              className="inline-flex h-12 items-center justify-center self-start border border-charcoal/25 px-7 text-[11px] font-medium uppercase tracking-eyebrow text-charcoal transition-colors duration-300 hover:border-orange hover:text-orange-700 sm:self-auto"
            >
              Get the full magazine
            </button>
          </div>
          <div className="mt-12 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            {magazine.contents.map((c) => (
              <div key={c.section}>
                <h3 className="eyebrow text-orange-700">{c.section}</h3>
                <ul className="mt-4 border-t border-charcoal/20">
                  {c.stories.map((s) => (
                    <li key={s.page} className="border-b border-line">
                      <button type="button" onClick={() => goTo(s.page)} className="group flex w-full gap-4 py-3.5 text-left">
                        <span className="w-6 shrink-0 pt-1 text-xs text-orange-700">{String(s.page).padStart(2, '0')}</span>
                        <span>
                          <span className="block font-serif text-lg leading-snug text-charcoal transition-colors duration-300 group-hover:text-orange-700">
                            {s.title}
                            {s.page > previewPages ? (
                              <Lock aria-label="In the full magazine" strokeWidth={1.5} className="ml-2 inline h-3 w-3 text-charcoal-muted" />
                            ) : null}
                          </span>
                          {s.note ? <span className="mt-1 block text-[13px] font-light text-charcoal-muted">{s.note}</span> : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <dialog
        ref={dialog}
        aria-label={zoomed ? pageLabel(zoomed) : undefined}
        onClose={() => setZoomed(null)}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-ink/95 p-0 backdrop:bg-ink/80"
      >
        {zoomed ? (
          <>
            {/* Wider than a phone's screen on purpose, so the small print can be read by scrolling around */}
            <div className="h-full overflow-auto overscroll-contain" onClick={() => dialog.current?.close()}>
              <img
                src={magazinePage(zoomed)}
                alt={pageLabel(zoomed)}
                width={width}
                height={height}
                className="mx-auto h-auto w-[860px] max-w-none cursor-zoom-out lg:w-[1100px]"
              />
            </div>
            <button
              type="button"
              autoFocus
              aria-label="Close"
              onClick={() => dialog.current?.close()}
              className="fixed right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-ink text-white shadow-lg transition-colors duration-300 hover:text-orange"
            >
              <X aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
            </button>
          </>
        ) : null}
      </dialog>
    </>
  );
}
