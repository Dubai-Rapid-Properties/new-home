'use client';

import { useCallback, useRef, useState } from 'react';
import { turnstileToken } from './turnstile';
import { trackSent } from './analytics';

export type EnquiryData = Record<string, unknown>;

/**
 * Sends a form's fields (and an optional file, e.g. a CV) to /api/enquiry,
 * which emails them to DRP. Throws when the message could not be sent.
 */
export async function sendEnquiry(data: EnquiryData, file?: File | null, submissionId: string = newId()) {
  const body = new FormData();
  body.append('data', JSON.stringify({ ...data, page: window.location.pathname, submissionId }));
  if (file) body.append('file', file);
  const token = await turnstileToken();
  if (token) body.append('cf-turnstile-response', token);
  const res = await fetch('/api/enquiry', { method: 'POST', body });
  if (!res.ok) throw new Error(`Enquiry failed: ${res.status}`);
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
