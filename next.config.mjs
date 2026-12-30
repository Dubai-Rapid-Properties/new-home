import { readFileSync } from 'node:fs';
import { legacyRedirects } from './scripts/legacy-redirects.mjs';

/** D|R|P's own articles (data/ownArticles.json and the portal's, data/imported/articles.json): every other /magazine/ address goes to /news. */
const articleSlugs = ['./data/ownArticles.json', './data/imported/articles.json'].flatMap((file) => {
  try {
    return JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')).map((a) => a.slug);
  } catch {
    return [];
  }
});
const otherMagazinePages = articleSlugs.length ? `/magazine/:slug((?!(?:${articleSlugs.join('|')})$).+)` : '/magazine/:slug+';

/*
 * Built with webpack (`next build --webpack` in package.json), not Turbopack:
 * Turbopack copies the off-plan project data (data/offPlan.ts, well over a
 * thousand projects) into each page's server chunk, which took the Cloudflare
 * Worker past its size limit. Webpack shares one copy.
 */
/** @type {import('next').NextConfig} */
const nextConfig = {
  /*
   * Security headers on every response: HTTPS only (HSTS), no framing by other
   * sites (clickjacking), no MIME sniffing, no full addresses sent to other
   * sites, and no camera, microphone or location for the page.
   */
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  reactStrictMode: true,
  async redirects() {
    return [
      /* The team is now a section of /about */
      { source: '/about/team', destination: '/about#team', permanent: true },
      /* Furnishing packages and why furnishing matters are sections of DRP Furnishing */
      { source: '/furnishings', destination: '/drp-furnishing#packages', permanent: true },
      { source: '/furnishings/why-it-matters', destination: '/drp-furnishing#why-it-matters', permanent: true },
      /* Stays are listed and booked on the Holiday Homes website */
      { source: '/holiday-homes/book-a-stay', destination: 'https://stay.dubairapidproperties.com', permanent: true },
      /* Interior Design is now DRP Furnishing */
      { source: '/interior-design', destination: '/drp-furnishing', permanent: true },
      /* One car fleet page, under the DRP Ecosystem */
      { source: '/car-fleet', destination: '/ecosystem/car-fleet', permanent: true },
      /* The Wave Crest landing page's address on the old WordPress site */
      { source: '/palm-jebelali-villa', destination: '/properties/jebel-ali-villa', permanent: true },
      { source: '/palm-jebelali-villa/:path*', destination: '/properties/jebel-ali-villa', permanent: true },
      /* Magazine addresses that are not one of D|R|P's articles (old links) go to /news. */
      { source: otherMagazinePages, destination: '/news', permanent: false },
      /* Addresses from the old WordPress site */
      ...legacyRedirects(),
    ];
  },
  /*
   * The Wave Crest landing page is a static export in
   * public/properties/jebel-ali-villa (scripts/build-jebel-ali-villa.sh).
   * Its folder URL serves its index.html, ahead of /properties/[slug].
   */
  async rewrites() {
    return {
      beforeFiles: [{ source: '/properties/jebel-ali-villa', destination: '/properties/jebel-ali-villa/index.html' }],
    };
  },
  images: {
    /*
     * Off Vercel (Cloudflare) photos are served as they are: they are already
     * web-sized (about 100 KB), and resizing them through Cloudflare Images
     * would pass its free 5,000 a month and break.
     */
    unoptimized: !process.env.VERCEL,
    /* 85 for the listing gallery's large photos */
    qualities: [75, 85],
    remotePatterns: [
      /* Listing photos uploaded in the D|R|P admin portal (Supabase Storage, public bucket) */
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      /* Listing photos, served by Property Finder (the API may use any of its image hosts) */
      {
        protocol: 'https',
        hostname: '**.propertyfinder.ae',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '**.propertyfinder.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
