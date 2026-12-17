/**
 * Google Analytics 4 and Google Ads conversion tracking, loaded only after the
 * visitor accepts cookies (Google's Consent Mode, "basic": nothing is sent to
 * Google before that). Nothing at all happens until an ID is set at build time:
 *
 *   NEXT_PUBLIC_GA4_ID                     GA4 → Admin → Data streams → Measurement ID (G-…)
 *   NEXT_PUBLIC_GOOGLE_ADS_ID              Google Ads → Tools → Conversions → Tag setup (AW-…)
 *   NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL      the conversion label of "Enquiry sent"
 *   NEXT_PUBLIC_GOOGLE_ADS_WHATSAPP_LABEL  the conversion label of "WhatsApp click"
 *   NEXT_PUBLIC_GOOGLE_ADS_CALL_LABEL      the conversion label of "Call click"
 *
 * Events sent to GA4 (mark generate_lead, whatsapp_click and phone_click as key events):
 *   form_start      a visitor starts filling in a form        { form_id }
 *   form_step       moves to the next step of a multi-step form { form_id, step_number, step_name }
 *   generate_lead   an enquiry got through                    { form_id }
 *   sign_up         a newsletter signup got through           { form_id }
 *   job_application a CV got through (no Ads conversion)      { form_id }
 *   whatsapp_click  a WhatsApp link was clicked               { link_location }
 *   phone_click     a phone number was clicked                { link_location }
 */

const GA4 = process.env.NEXT_PUBLIC_GA4_ID?.trim();
const ADS = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID?.trim();
const LABELS = {
  lead: process.env.NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL?.trim(),
  whatsapp: process.env.NEXT_PUBLIC_GOOGLE_ADS_WHATSAPP_LABEL?.trim(),
  call: process.env.NEXT_PUBLIC_GOOGLE_ADS_CALL_LABEL?.trim(),
};

export const trackingConfigured = Boolean(GA4 || ADS);

export type Consent = 'granted' | 'denied';
const CONSENT_KEY = 'drp-cookie-consent';
/** Fired on window when the visitor asks to change their cookie choice */
export const OPEN_CONSENT_EVENT = 'drp:cookie-settings';

type Gtag = (...args: unknown[]) => void;
type TagWindow = Window & { dataLayer?: unknown[]; gtag?: Gtag };

export function storedConsent(): Consent | null {
  try {
    const v = window.localStorage.getItem(CONSENT_KEY);
    return v === 'granted' || v === 'denied' ? v : null;
  } catch {
    return null;
  }
}

let loaded = false;

function gtag(...args: unknown[]) {
  const w = window as TagWindow;
  w.dataLayer = w.dataLayer || [];
  /* gtag.js reads the arguments object itself, as Google's snippet does */
  // eslint-disable-next-line prefer-rest-params
  w.dataLayer.push(arguments);
}

/** Loads Google's tag, once, and only with consent. */
function loadTags() {
  if (loaded || !trackingConfigured) return;
  loaded = true;
  const w = window as TagWindow;
  w.gtag = gtag;
  const all = { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' };
  gtag('consent', 'default', { ...all });
  gtag('js', new Date());
  if (GA4) gtag('config', GA4);
  if (ADS) gtag('config', ADS);
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent((GA4 || ADS) as string)}`;
  document.head.appendChild(s);
}

/** Records the visitor's choice and acts on it. */
export function setConsent(choice: Consent) {
  try {
    window.localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    /* private mode: the choice lasts this page view */
  }
  if (choice === 'granted') loadTags();
  else if (loaded) {
    gtag('consent', 'update', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'denied',
    });
  }
}

/** Starts tracking on page load when the visitor already said yes. */
export function startIfConsented() {
  if (storedConsent() === 'granted') loadTags();
}

const consented = () => loaded && storedConsent() === 'granted';

export function track(event: string, params: Record<string, unknown> = {}) {
  if (!consented()) return;
  gtag('event', event, params);
}

function conversion(kind: keyof typeof LABELS) {
  const label = LABELS[kind];
  if (!consented() || !ADS || !label) return;
  gtag('event', 'conversion', { send_to: `${ADS}/${label}` });
}

/** An enquiry got through: the GA4 event and, for real leads, the Ads conversion. */
export function trackSent(formId: string) {
  if (formId === 'newsletter') return track('sign_up', { form_id: formId });
  if (formId === 'careers') return track('job_application', { form_id: formId });
  track('generate_lead', { form_id: formId });
  conversion('lead');
}

export function trackContactClick(kind: 'whatsapp' | 'call', location: string) {
  track(kind === 'whatsapp' ? 'whatsapp_click' : 'phone_click', { link_location: location });
  conversion(kind);
}
