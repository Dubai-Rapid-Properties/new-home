'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  OPEN_CONSENT_EVENT,
  setConsent,
  startIfConsented,
  storedConsent,
  track,
  trackContactClick,
  trackingConfigured,
} from '@/lib/analytics';
import { rememberClickIds } from '@/lib/clickIds';

/** Where on the page a link sits, for the click events: "header", "floating_button", "project_top", … */
function linkLocation(a: HTMLAnchorElement): string {
  if (a.closest('header')) return 'header';
  if (a.closest('footer')) return 'footer';
  if (a.getAttribute('aria-label')?.startsWith('Chat with')) return 'floating_button';
  const area = a.closest<HTMLElement>('[data-cta-area]')?.dataset.ctaArea;
  if (area) return area;
  if (a.closest('form, #enquire')) return 'enquiry_form';
  const section = a.closest('section');
  return section?.getAttribute('aria-label') || section?.getAttribute('aria-labelledby') || 'page';
}

const formId = (form: HTMLFormElement) =>
  form.dataset.formId || form.closest<HTMLElement>('[id]')?.id || form.getAttribute('aria-label') || 'form';

/**
 * Cookie banner, and the page-wide listeners for WhatsApp and call clicks and
 * for the first touch on each form. Renders nothing until a GA4 or Google Ads
 * ID is set (lib/analytics.ts).
 */
export default function Tracking() {
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    if (!trackingConfigured) return;
    setAsk(storedConsent() === null);
    startIfConsented();
    rememberClickIds();

    const reopen = () => setAsk(true);
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a');
      if (!a) return;
      const href = a.getAttribute('href') ?? '';
      if (/^tel:/i.test(href)) trackContactClick('call', linkLocation(a));
      else if (/wa\.me\/|api\.whatsapp\.com|whatsapp:\/\//i.test(href)) trackContactClick('whatsapp', linkLocation(a));
    };
    const started = new WeakSet<HTMLFormElement>();
    const onFocus = (e: FocusEvent) => {
      const form = (e.target as HTMLElement | null)?.closest?.('form');
      if (!form || started.has(form)) return;
      started.add(form);
      track('form_start', { form_id: formId(form) });
    };

    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    document.addEventListener('click', onClick, true);
    document.addEventListener('focusin', onFocus, true);
    return () => {
      window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('focusin', onFocus, true);
    };
  }, []);

  if (!ask) return null;

  const choose = (choice: 'granted' | 'denied') => {
    setConsent(choice);
    rememberClickIds();
    setAsk(false);
  };

  return (
    <div
      /* On phones it sits above the WhatsApp button, so that stays usable */
      role="region"
      aria-label="Cookie choice"
      className="fixed inset-x-3 bottom-[84px] z-[60] border border-line bg-white p-5 shadow-[0_8px_30px_rgba(26,26,26,0.18)] sm:inset-x-auto sm:left-6 sm:bottom-6 sm:max-w-md"
      style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <p className="text-sm leading-relaxed text-charcoal">
        We use cookies from Google to see which pages help visitors and to measure our ads. They are only set if you
        accept.{' '}
        <Link href="/privacy#cookies" className="underline underline-offset-2 hover:text-orange">
          Privacy policy
        </Link>
      </p>
      <div className="mt-4 flex gap-3">
        <button
          type="button"
          onClick={() => choose('granted')}
          className="h-11 flex-1 bg-orange px-5 text-[11px] font-medium uppercase tracking-eyebrow text-white hover:bg-orange-600"
        >
          Accept
        </button>
        <button
          type="button"
          onClick={() => choose('denied')}
          className="h-11 flex-1 border border-charcoal/20 px-5 text-[11px] font-medium uppercase tracking-eyebrow text-charcoal hover:border-charcoal"
        >
          Reject
        </button>
      </div>
    </div>
  );
}

/** "Cookie settings" in the footer: opens the banner again. */
export function CookieSettingsLink({ className }: { className?: string }) {
  if (!trackingConfigured) return null;
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))} className={className}>
      Cookie settings
    </button>
  );
}
