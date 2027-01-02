'use client';

import { useCallback, useRef, useState } from 'react';
import { turnstileToken } from './turnstile';
import { trackSent } from './analytics';
import { storedClickIds } from './clickIds';

export type EnquiryData = Record<string, unknown>;

/** What a browser lets a page send as it closes (sendBeacon / keepalive limit) */
const LEAVING_LIMIT = 60_000;

/**
 * Sends a form's fields (and an optional file, e.g. a CV) to /api/enquiry,
 * which emails them to DRP. Throws when the message could not be sent.
 *
 * Nothing goes out until the Turnstile check answers, which can take up to
 * ~28 seconds when the "tick the box" step appears. If the visitor closes the
 * tab, leaves the page or switches app in that time, the enquiry is sent at
 * once, unverified, so it is not lost with the page.
 */
export async function sendEnquiry(data: EnquiryData, file?: File | null, submissionId: string = newId()) {
  /* Click ids from the landing page this visit (with consent); the form's own values win */
  const fields = { ...storedClickIds(), ...data, page: window.location.pathname, submissionId };
  const body = (extra?: EnquiryData, withFile = true) => {
    const form = new FormData();
    form.append('data', JSON.stringify({ ...fields, ...extra }));
    if (file && withFile) form.append('file', file);
    return form;
  };

  const stop = new AbortController();
  const leaving = (e: Event) => {
    if (stop.signal.aborted || (e.type === 'visibilitychange' && document.visibilityState !== 'hidden')) return;
    if (sendWhileLeaving(body, file)) stop.abort();
  };
  window.addEventListener('pagehide', leaving);
  document.addEventListener('visibilitychange', leaving);
  let token: string | null;
  try {
    token = await turnstileToken(stop.signal);
  } finally {
    window.removeEventListener('pagehide', leaving);
    document.removeEventListener('visibilitychange', leaving);
  }
  /* Already on its way: the page may be gone, and the same id is not saved twice */
  if (stop.signal.aborted) return;

  const form = body();
  if (token) form.append('cf-turnstile-response', token);
  const res = await fetch('/api/enquiry', { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Enquiry failed: ${res.status}`);
}

/**
 * Hands the enquiry to the browser to deliver after the page has gone. A CV
 * too big to go this way is left out, and the email says to ask for it.
 */
function sendWhileLeaving(body: (extra?: EnquiryData, withFile?: boolean) => FormData, file?: File | null): boolean {
  if (typeof navigator.sendBeacon !== 'function') return false;
  const fits = !file || file.size < LEAVING_LIMIT - 20_000;
  const form = fits
    ? body()
    : body({ note: `The visitor left the page before their file (${file!.name}) could upload. Ask them to send it again.` }, false);
  try {
    return navigator.sendBeacon('/api/enquiry', form);
  } catch {
    return false;
  }
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * Sending state for a form: `send` resolves true once DRP has the message.
 * One submission id is kept until the form gets through, so pressing send
 * again after an error is not saved twice.
 */
export function useEnquiry() {
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const submissionId = useRef<string | null>(null);

  const send = useCallback(async (data: EnquiryData, file?: File | null) => {
    setSending(true);
    setFailed(false);
    try {
      submissionId.current ??= newId();
      await sendEnquiry(data, file, submissionId.current);
      submissionId.current = null;
      trackSent(String(data.form ?? 'website'));
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setSending(false);
    }
  }, []);

  return { sending, failed, send };
}
