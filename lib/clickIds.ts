'use client';

import { storedConsent } from './analytics';

/** Google and Meta ad click ids, and campaign tags, that DRP OS reads on an enquiry. */
const KEYS = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const STORE = 'drp-click-ids';

/**
 * Keeps the ad click ids from the page a visitor landed on for this visit (sessionStorage, gone when the tab
 * closes), so an enquiry sent from another page still tells DRP OS which ad it came from. Only with cookie
 * consent: without it, only the page the form is sent from is read (by /api/enquiry, as before).
 */
export function rememberClickIds() {
  try {
    if (storedConsent() !== 'granted') return;
    const q = new URLSearchParams(window.location.search);
    const found = Object.fromEntries(KEYS.map((k) => [k, (q.get(k) ?? '').slice(0, 300)]).filter(([, v]) => v));
    if (Object.keys(found).length) window.sessionStorage.setItem(STORE, JSON.stringify(found));
  } catch {
    /* storage blocked: nothing kept */
  }
}

/** The click ids kept for this visit (empty without consent or when none were seen). */
export function storedClickIds(): Record<string, string> {
  try {
    if (storedConsent() !== 'granted') return {};
    const v = JSON.parse(window.sessionStorage.getItem(STORE) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(v).filter(([k, x]) => KEYS.includes(k) && typeof x === 'string' && x)) as Record<string, string>;
  } catch {
    return {};
  }
}
