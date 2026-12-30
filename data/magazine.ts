/**
 * The D|R|P Edition, the magazine on /magazine.
 *
 *  - Anyone can read the first `previewPages`. `pagesDir` holds one image for each,
 *    01.webp, 02.webp ... (1500px wide), and a small 01-sm.webp ... for the
 *    thumbnails. Never add images of the other pages: all of /public is open.
 *  - The full PDF is for visitors who leave their mobile number and email. Its
 *    address is in lib/magazineAccess.ts, not here: this file reaches the browser.
 *    Keep it under Cloudflare's 25 MB limit per file.
 *  - Neither can live under /magazine/: next.config.mjs redirects those addresses.
 */
export type MagazineStory = { page: number; title: string; note?: string };

export const magazine = {
  title: 'The D|R|P Edition',
  issue: 'Issue 02',
  date: 'January 2027',
  pagesDir: '/images/magazine/issue-02',
  pageCount: 36,
  /** An odd number, so the last two pages open side by side */
  previewPages: 7,
  width: 1500,
  height: 2119,
  pdfSize: '6 MB',
  /** The issue's own contents page */
  contents: [
    {
      section: 'D|R|P',
      stories: [
        { page: 3, title: 'A word from our leadership' },
        { page: 4, title: '2026 at a glance', note: 'Our year in numbers and milestones' },
        { page: 6, title: 'A night with the King', note: 'Cover story: the Shahrukhz award' },
        { page: 8, title: '21 apartments. One deal.', note: 'The deal of the year' },
        { page: 9, title: 'More than a brokerage' },
        { page: 10, title: 'Our CEO in Gulf News', note: 'In the media' },
        { page: 12, title: 'Featured stays with D|R|P' },
      ],
    },
    {
      section: 'Market',
      stories: [
        { page: 16, title: 'After the record, the reset', note: 'Dubai property in 2026' },
        { page: 18, title: '2027: a buyer’s year', note: 'Predictions and five reasons to invest' },
        { page: 20, title: 'Dubai’s new tenancy law', note: 'Regulatory update and market pulse' },
        { page: 22, title: 'One day in Dubai property', note: 'Transactions, 29 December 2026' },
        { page: 24, title: 'Where the opportunity is', note: 'Eight investment hotspots' },
      ],
    },
    {
      section: 'Dubai',
      stories: [
        { page: 14, title: 'A year the UAE kept moving', note: 'The news that shaped 2026' },
        { page: 25, title: 'Seven places to see in 2027' },
        { page: 26, title: 'Your Dubai season planner', note: 'January to March 2027' },
        { page: 27, title: 'Beyond the brochure', note: 'Things to do in Dubai' },
      ],
    },
    {
      section: 'Living',
      stories: [
        { page: 28, title: 'The Property Edit', note: 'Atlantis The Royal, Lamtara 2 and The Palm Tower' },
        { page: 32, title: 'Drive with D|R|P' },
        { page: 33, title: 'Let’s connect' },
      ],
    },
  ] as { section: string; stories: MagazineStory[] }[],
};

export const magazinePage = (page: number, small = false) =>
  `${magazine.pagesDir}/${String(page).padStart(2, '0')}${small ? '-sm' : ''}.webp`;
