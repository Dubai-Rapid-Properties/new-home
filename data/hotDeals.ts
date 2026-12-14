/**
 * ============================================================================
 *  HOT DEALS — listings DRP pins to the top of /properties
 * ============================================================================
 *  Each one shows a "Hot Deal" badge and comes first whatever the sort.
 *
 *  Two kinds:
 *  - hotDealListings: a listing that already comes in from Property Finder or
 *    the admin portal, picked by a match on its details (its slug is set by
 *    the feed, not here). It keeps its own page and photos.
 *  - hotDeals: a hand-made listing, e.g. one with its own landing page. Give
 *    it the slug of its Property Finder listing: it then takes that listing's
 *    place (and keeps its page address) instead of showing twice. A deal with
 *    an `href` links there; the rest open /properties/[slug]. Photos live in
 *    /public/media/<deal>/.
 * ============================================================================
 */

import type { Listing } from './properties';

/**
 * The Wave Crest landing page: a static export of github.com/DRP-dulshan/jebel-ali
 * in public/properties/jebel-ali-villa (scripts/build-jebel-ali-villa.sh).
 * No longer a hot deal on /properties; the page itself still works.
 */
export const WAVE_CREST_URL = '/properties/jebel-ali-villa';

export const hotDeals: Listing[] = [];

/** Synced listings shown as hot deals. */
export const hotDealListings: ((l: Listing) => boolean)[] = [
  /* Exclusive 5-bedroom luxurious Frond villa, Palm Jebel Ali (AED 23.5M) */
  (l) =>
    l.offering === 'buy' &&
    l.type === 'Villa' &&
    l.beds === 5 &&
    l.area === 'Palm Jebel Ali' &&
    /luxurious frond villa/i.test(l.title),
];

/**
 * Synced listings kept off the site: the same Frond villa's older Property
 * Finder listing at AED 24.5M, which the Wave Crest deal used to replace.
 */
export const retiredListings = new Set(['exclusive-5-bedroom-luxurious-frond-villa-2']);
