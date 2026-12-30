'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { Download } from 'lucide-react';
import { magazine } from '@/data/magazine';
import { useEnquiry } from '@/lib/enquiry';
import { DEFAULT_DIAL, normalisePhone, phoneError } from '@/lib/phone';
import PhoneField from '../ui/PhoneField';
import SendError from '../ui/SendError';
import SmartLink from '../ui/SmartLink';
import { EMAIL_PATTERN, inputBase, labelBase } from '../ui/formStyles';

/** Remembers that this browser has the issue, to match the 90-day cookie (lib/magazineAccess.ts) */
const STORE = `drp-magazine:${magazine.issue}`;
const DAYS_90 = 90 * 24 * 60 * 60 * 1000;

const button =
  'inline-flex h-14 w-full items-center justify-center gap-3 bg-orange px-8 text-[11px] font-medium uppercase tracking-eyebrow text-white transition-colors duration-300 hover:bg-orange-600 disabled:opacity-60';

/** Mobile number and email address in return for the full magazine. */
export default function MagazineForm() {
  const id = useId();
  const { sending, failed, send } = useEnquiry();
  const [dial, setDial] = useState(DEFAULT_DIAL);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<{ phone?: string; email?: string }>({});
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    try {
      if (Date.now() - Number(window.localStorage.getItem(STORE)) < DAYS_90) setUnlocked(true);
    } catch {
      /* private mode: the form is simply shown again */
    }
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = {
      phone: phoneError(dial, phone),
      email: EMAIL_PATTERN.test(email.trim()) ? undefined : 'Please enter a valid email address.',
    };
    setErrors(found);
    if (found.phone || found.email) return;
    const sent = await send({
      form: 'magazine',
      email: email.trim(),
      phone: normalisePhone(dial, phone),
      magazine: `${magazine.title}, ${magazine.issue}`,
    });
    if (!sent) return;
    setUnlocked(true);
    try {
      window.localStorage.setItem(STORE, String(Date.now()));
    } catch {
      /* private mode */
    }
  };

  if (unlocked)
    return (
      <div role="status">
        <p className="font-serif text-2xl text-charcoal">Your magazine is ready.</p>
        <p className="mb-7 mt-3 text-[15px] font-light leading-relaxed text-charcoal-muted">
          All {magazine.pageCount} pages, as a PDF ({magazine.pdfSize}).
        </p>
        <a href="/api/magazine" className={button}>
          <Download aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
          Download the magazine
        </a>
      </div>
    );

  return (
    <form onSubmit={submit} noValidate className="space-y-7">
      <PhoneField
        id={`${id}-phone`}
        label="Mobile number"
        dial={dial}
        onDialChange={setDial}
        value={phone}
        onChange={setPhone}
        error={errors.phone}
        errorId={`${id}-phone-error`}
      />
      <div>
        <div className="relative">
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            placeholder=" "
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? `${id}-email-error` : undefined}
            className={`${inputBase} ${errors.email ? 'border-orange' : ''}`}
          />
          <label htmlFor={`${id}-email`} className={labelBase}>
            Email address
          </label>
        </div>
        {errors.email ? (
          <p id={`${id}-email-error`} role="alert" className="mt-3 text-xs text-orange-600">
            {errors.email}
          </p>
        ) : null}
      </div>
      <button type="submit" disabled={sending} className={button}>
        {sending ? 'Sending…' : 'Get the full magazine'}
      </button>
      {failed ? <SendError /> : null}
      <p className="text-xs font-light leading-relaxed text-charcoal-muted">
        Your details go to the D|R|P team, who may contact you. See our{' '}
        <SmartLink href="/privacy" className="underline underline-offset-2 hover:text-orange-700">
          Privacy Policy
        </SmartLink>
        .
      </p>
    </form>
  );
}
