/**
 * POST /api/enquiry — every website form posts here; the enquiry is emailed
 * to DRP through Resend (https://resend.com).
 *
 *   RESEND_API_KEY   required — Resend → API Keys
 *   ENQUIRY_TO       optional, default office@dubairapidproperties.com
 *   ENQUIRY_FROM     optional, default "D|R|P Website <onboarding@resend.dev>".
 *                    The default sender only delivers to the Resend account's
 *                    own address; once dubairapidproperties.com is verified in
 *                    Resend, use e.g. "D|R|P Website <website@dubairapidproperties.com>".
 *
 * Each enquiry is also saved as a lead in the D|R|P portal (Leads), so staff
 * can assign and follow it up there:
 *
 *   PORTAL_API_KEY        the portal's WEBSITE_API_KEY; without it nothing is saved
 *   PORTAL_ENQUIRIES_URL  optional, default https://admin.dubairapidproperties.com/api/public/enquiries
 *
 * A copy also goes to DRP OS (the CRM) as a lead, once the visitor has their
 * answer; a DRP OS failure is only logged, it never touches the email or the
 * visitor's submission. Sent only when Turnstile passed (not when it is off):
 *
 *   DRP_OS_CAPTURE_TOKEN  the same value as WEBSITE_CAPTURE_TOKEN in DRP OS; without it nothing is sent
 *   DRP_OS_CAPTURE_URL    optional, default https://crm.dubairapidproperties.com/api/capture/website
 *
 * Bots are kept out with Cloudflare Turnstile once TURNSTILE_SECRET_KEY is set
 * (Cloudflare → Turnstile); the browser half is lib/turnstile.ts.
 *
 * The visitor sees success when either the email or the portal got the enquiry.
 * Failed steps are retried where that cannot make a duplicate, repeats of the
 * same submission are recognised, and staff are alerted when a step still
 * fails: see lib/enquiryDelivery.ts (ALERT_TO, ALERT_WEBHOOK_URL).
 *
 * The market-report form also emails the report to the visitor (data/marketReport.ts).
 * That email is sent from ENQUIRY_FROM (or REPORT_FROM) and, like every email to a
 * visitor, only reaches them once the sender's domain is verified in Resend.
 *
 * The body is multipart: `data` (the fields as JSON) and an optional `file` (a CV).
 */

export const runtime = 'nodejs';

import { after } from 'next/server';
import { blockedSenders } from '@/data/blockedSenders';
import { marketReport } from '@/data/marketReport';
import { siteUrl } from '@/lib/siteUrl';
import {
  alreadyDelivered,
  cleanSubmissionId,
  markDelivered,
  saveToPortal,
  sendAlert,
  sendEmail,
  type PortalResult,
} from '@/lib/enquiryDelivery';

const TO = process.env.ENQUIRY_TO || 'office@dubairapidproperties.com';
const FROM = process.env.ENQUIRY_FROM || 'D|R|P Website <onboarding@resend.dev>';
/* Overridable for local testing against a mock */
const RESEND_URL = process.env.RESEND_API_URL || 'https://api.resend.com/emails';
const PORTAL_URL = process.env.PORTAL_ENQUIRIES_URL || 'https://admin.dubairapidproperties.com/api/public/enquiries';
const DRP_OS_URL = process.env.DRP_OS_CAPTURE_URL || 'https://crm.dubairapidproperties.com/api/capture/website';

/* Overridable for local testing against a mock */
const TURNSTILE_URL = process.env.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const MAX_DATA = 20_000;
const MAX_FILE = 4 * 1024 * 1024;
const FILE_TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The fields shown first, in this order */
const LEAD = ['form', 'name', 'email', 'phone'];

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "listingRef" → "Listing ref", "book-a-stay" → "Book a stay" */
const humanise = (s: string) => {
  const t = s.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().trim();
  return (t.charAt(0).toUpperCase() + t.slice(1)).replace(/\bdrp\b/gi, 'D|R|P');
};

const show = (v: unknown): string => {
  if (v == null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.map(show).join(', ');
  /* A file the form sent (e.g. the CV): its name and size, the file itself is attached */
  if (typeof v === 'object' && typeof (v as { name?: unknown }).name === 'string') {
    const f = v as { name: string; size?: number };
    const size = typeof f.size === 'number' ? ` (${(f.size / 1024 / 1024).toFixed(1)} MB)` : '';
    return `${f.name}${size}, attached to this email`;
  }
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

/** Link to the market report PDF, or null while there is none to send. */
const reportLink = () => {
  const override = process.env.MARKET_REPORT_URL?.trim();
  if (override) return override;
  if (!marketReport.file) return null;
  /* Without NEXT_PUBLIC_SITE_URL the site address is localhost, which no visitor can open */
  const base = /localhost/.test(siteUrl) ? 'https://dubairapidproperties.com' : siteUrl;
  return `${base}${marketReport.file}`;
};

/** The report's own sender: the enquiry sender's address under D|R|P's name. */
const reportFrom = () =>
  process.env.REPORT_FROM || FROM.replace(/^[^<]*(?=<)/, 'Dubai Rapid Properties ');

/** Emails the report link to the visitor. True when Resend accepted it. */
async function sendReport(key: string, to: string, name: string, link: string): Promise<boolean> {
  const first = escape(name.split(/\s+/)[0]);
  const html = `<!doctype html><html><body style="margin:0;background:#f5f3ef;font-family:Arial,sans-serif;color:#1a1a1a">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<p style="letter-spacing:.2em;font-size:12px;color:#f26f3d;margin:0 0 20px">D|R|P &middot; DUBAI RAPID PROPERTIES</p>
<h1 style="font-weight:normal;font-size:26px;margin:0 0 16px">Your ${escape(marketReport.title)}</h1>
<p style="font-size:15px;line-height:1.6">Dear ${first},</p>
<p style="font-size:15px;line-height:1.6">Thank you for your interest. Here is the report you asked for.</p>
<p style="margin:28px 0"><a href="${escape(link)}" style="background:#f26f3d;color:#fff;text-decoration:none;padding:14px 26px;font-size:13px;letter-spacing:.12em">DOWNLOAD THE REPORT</a></p>
<p style="font-size:14px;line-height:1.6;color:#555">If you would like to talk it through, reply to this email, call +971 4 529 4904 or WhatsApp +971 56 777 0272.</p>
<p style="font-size:14px;line-height:1.6;color:#555;margin-top:24px">Dubai Rapid Properties<br>Golden Mile 9, Palm Jumeirah, Dubai</p>
</div></body></html>`;
  const text = `Dear ${name.split(/\s+/)[0]},\n\nThank you for your interest. Here is your ${marketReport.title}:\n${link}\n\nTo talk it through, reply to this email, call +971 4 529 4904 or WhatsApp +971 56 777 0272.\n\nDubai Rapid Properties\nGolden Mile 9, Palm Jumeirah, Dubai`;
  try {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: reportFrom(),
        to: [to],
        reply_to: TO,
        subject: `Your ${marketReport.title}`,
        html,
        text,
      }),
    });
    if (!res.ok) console.error('[enquiry] Resend refused the report email', res.status, (await res.text()).slice(0, 300));
    return res.ok;
  } catch (error) {
    console.error('[enquiry] the report email could not be sent', error instanceof Error ? error.message : error);
    return false;
  }
}

/**
 * Cloudflare's answer on the visitor: "passed" (or the check is off), "failed"
 * (Cloudflare checked and said no: a bot), or "unchecked" (no answer could be
 * had: the visitor's browser blocked Cloudflare's script, the check timed out,
 * or the keys are set up wrong). Every enquiry still arrives, the email's
 * subject marked when it was not passed: Cloudflare cannot tell a bot from
 * keys that do not belong together, and a lost lead costs more than spam.
 */
async function botCheck(req: Request, token: FormDataEntryValue | null): Promise<'passed' | 'failed' | 'unchecked'> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return 'passed';
  if (typeof token !== 'string' || !token || token.length > 2048) return 'unchecked';
  const body = new URLSearchParams({ secret, response: token });
  const ip = req.headers.get('cf-connecting-ip');
  if (ip) body.set('remoteip', ip);
  try {
    const res = await fetch(TURNSTILE_URL, { method: 'POST', body, signal: AbortSignal.timeout(8_000) });
    const answer = (await res.json().catch(() => ({}))) as { success?: boolean; 'error-codes'?: string[] };
    if (res.ok && answer.success === true) return 'passed';
    const codes = answer['error-codes'] ?? [];
    /* The keys, not the visitor: a wrong or missing secret, or a site key the secret does not belong to */
    if (!res.ok || codes.some((c) => /secret|sitekey|internal-error/.test(c))) {
      console.error('[enquiry] Turnstile is set up wrong:', res.status, codes.join(', '));
      return 'unchecked';
    }
    return 'failed';
  } catch (error) {
    /* Turnstile unreachable: let the visitor through rather than lose a real lead */
    console.error('[enquiry] Turnstile could not be reached', error instanceof Error ? error.message : error);
    return 'unchecked';
  }
}

const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status });

const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];

/**
 * The enquiry as DRP OS reads it. form_key is the website's form name (DRP OS →
 * Admin → Lead capture maps each to a pipeline). The form's other answers ride
 * along (listingRef, project, viewingDate, ...) and are kept on the lead. Campaign
 * tags come from the form, else from the page the visitor sent it from.
 */
function drpOsEnquiry(data: Record<string, unknown>, referer: string | null) {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  let query = new URLSearchParams();
  try {
    if (referer) query = new URL(referer).searchParams;
  } catch {
    /* not a URL: no campaign tags */
  }
  const utm = Object.fromEntries(UTM.map((k) => [k, str(data[k]) || query.get(k) || '']).filter(([, v]) => v));
  const listingRef = str(data.listingRef) || str(data.listing_ref);
  const project = str(data.project);
  return {
    ...data,
    form_key: str(data.form) || 'website',
    name: str(data.name),
    phone: str(data.phone),
    email: str(data.email),
    message: str(data.message),
    page: str(data.page),
    submittedAt: str(data.submittedAt) || new Date().toISOString(),
    ...utm,
    ...(listingRef && { listing_ref: listingRef }),
    ...(project && { project }),
  };
}

/** Posts the enquiry to DRP OS. Never throws: a failure is logged and the enquiry carries on. */
async function sendToDrpOs(enquiry: Record<string, unknown>, token: string) {
  try {
    const res = await fetch(DRP_OS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-drp-token': token },
      body: JSON.stringify(enquiry),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) console.error('[enquiry] DRP OS did not take the lead', res.status, (await res.text()).slice(0, 300));
  } catch (error) {
    console.error('[enquiry] DRP OS could not be reached', error instanceof Error ? error.message : error);
  }
}

const digits = (s: string) => s.replace(/\D/g, '').replace(/^00/, '');

/** True when the enquiry comes from, or names, a sender in data/blockedSenders.ts. */
function isBlocked(name: string, email: string, phone: string, message: string) {
  const mail = email.toLowerCase();
  if (mail && blockedSenders.emails.some((b) => (b.startsWith('@') ? mail.endsWith(b.toLowerCase()) : mail === b.toLowerCase()))) return true;
  const tel = digits(phone);
  if (tel && blockedSenders.phones.some((b) => digits(b) === tel)) return true;
  const text = `${name}\n${message}`.toLowerCase();
  return blockedSenders.phrases.some((p) => text.includes(p.toLowerCase()));
}

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, 'bad-body');
  }

  const raw = form.get('data');
  if (typeof raw !== 'string' || raw.length > MAX_DATA) return fail(400, 'bad-data');
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw);
  } catch {
    return fail(400, 'bad-data');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(400, 'bad-data');

  /* The same submission again (a second press after a dropped connection): already with DRP */
  const submissionId = cleanSubmissionId(data.submissionId) ?? crypto.randomUUID();
  data.submissionId = submissionId;
  if (await alreadyDelivered(submissionId)) return Response.json({ ok: true });

  const check = await botCheck(req, form.get('cf-turnstile-response'));
  if (check !== 'passed') console.warn(`[enquiry] bot check ${check}: delivered, marked`);

  const email = String(data.email ?? '').trim();
  const phone = String(data.phone ?? '').trim();
  /* The newsletter signup asks for an email address only */
  const emailOnly = data.form === 'newsletter';
  const name = String(data.name ?? '').trim() || (emailOnly ? email : '');
  if (!name || (!EMAIL.test(email) && !(phone && !emailOnly))) return fail(400, 'missing-contact');

  /* A sender DRP has blocked (data/blockedSenders.ts): thanked as usual, sent nowhere */
  if (isBlocked(name, email, phone, String(data.message ?? ''))) {
    console.warn('[enquiry] blocked sender: dropped');
    return Response.json({ ok: true });
  }

  const file = form.get('file');
  const attachments: { filename: string; content: string }[] = [];
  if (file instanceof File && file.size > 0) {
    /* Some browsers send Word files without a type; fall back to the extension */
    const typeOk = FILE_TYPES.includes(file.type) || (!file.type && /\.(pdf|docx?)$/i.test(file.name));
    if (file.size > MAX_FILE || !typeOk) return fail(400, 'bad-file');
    attachments.push({
      filename: file.name.replace(/[^\w.\- ]+/g, '_').slice(0, 120),
      content: Buffer.from(await file.arrayBuffer()).toString('base64'),
    });
  }

  const formName = humanise(String(data.form ?? 'website'));
  /* Shown on the email and the portal's lead, so staff can tell a likely bot */
  if (check !== 'passed') data.botCheck = check === 'failed' ? 'Possible spam (failed the bot check)' : 'Not verified (the bot check could not run)';
  const keys = [...LEAD.filter((k) => k in data), ...Object.keys(data).filter((k) => !LEAD.includes(k))];
  const rows = keys.map((k) => [humanise(k), show(k === 'form' ? formName : data[k])]);

  /* The visitor gets the report itself; the office email below says whether that went out. */
  const link = reportLink();
  const reportKey = process.env.RESEND_API_KEY;
  if (data.form === 'market-report' && link && reportKey && EMAIL.test(email)) {
    rows.push(['Report emailed', (await sendReport(reportKey, email, name, link)) ? 'Yes' : 'No (check the Worker logs)']);
  }

  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1a1a1a">
<h2 style="font-weight:normal;margin:0 0 16px">New website enquiry — ${escape(formName)}</h2>
<table cellpadding="8" style="border-collapse:collapse;font-size:14px">
${rows.map(([k, v]) => `<tr><td style="border-bottom:1px solid #eee;color:#777;vertical-align:top;white-space:nowrap">${escape(k)}</td><td style="border-bottom:1px solid #eee;white-space:pre-wrap">${escape(v)}</td></tr>`).join('\n')}
</table>
${attachments.length ? `<p style="font-size:14px;margin-top:20px">📎 <strong>${escape(attachments[0].filename)}</strong> is attached to this email. On a phone it is at the very end of the message: scroll down and tap it to open.</p>` : ''}
</body></html>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n');

  /*
   * DRP OS gets its copy once the visitor has their answer (Cloudflare keeps the
   * Worker running for it), so it can never delay or fail the submission.
   * Only enquiries that passed Turnstile: none while the check is off.
   */
  const drpOsToken = process.env.DRP_OS_CAPTURE_TOKEN;
  if (drpOsToken && check === 'passed' && process.env.TURNSTILE_SECRET_KEY) {
    const enquiry = drpOsEnquiry(data, req.headers.get('referer'));
    after(() => sendToDrpOs(enquiry, drpOsToken));
  }

  const portal = await saveToPortal(PORTAL_URL, data, submissionId);
  const saved = portal === 'saved';
  const key = process.env.RESEND_API_KEY;
  const firstName = name.split(/\s+/)[0];
  const alert = (problem: string, withLead: boolean) =>
    after(() =>
      sendAlert({
        problem,
        id: submissionId,
        form: formName,
        firstName,
        ...(withLead && { lead: { Name: name, Phone: phone, Email: email, Page: String(data.page ?? '') } }),
        ...(key && { resend: { url: RESEND_URL, key, from: FROM } }),
      }),
    );

  if (!key) {
    console.error('[enquiry] RESEND_API_KEY is not set — enquiry not emailed');
    if (!saved) alert('reached neither the portal nor the inbox (email is not set up)', true);
    return saved ? Response.json({ ok: true }) : fail(503, 'not-configured');
  }

  /* Staff are told on the email itself when the portal does not have the lead */
  const portalNote: Partial<Record<PortalResult, [string, string]>> = {
    failed: ['[Not in portal] ', 'NOT saved in the portal. Please add it by hand.'],
    unknown: ['[Check portal] ', 'The portal did not confirm it saved this lead. Please check before adding it by hand.'],
  };
  const note = portalNote[portal];
  const flagged = note
    ? {
        html: html.replace('<table', `<p style="background:#fdecea;color:#8a1c12;padding:10px 12px;font-size:14px">⚠️ ${escape(note[1])}</p>\n<table`),
        text: `⚠️ ${note[1]}\n\n${text}`,
      }
    : { html, text };

  const emailed = await sendEmail(
    RESEND_URL,
    key,
    {
      from: FROM,
      to: [TO],
      ...(EMAIL.test(email) ? { reply_to: email } : {}),
      subject: `${note ? note[0] : ''}${check === 'failed' ? '[Possible spam] ' : check === 'unchecked' ? '[Unverified] ' : ''}Website enquiry: ${formName} — ${name}`.slice(0, 200),
      ...flagged,
      ...(attachments.length ? { attachments } : {}),
    },
    submissionId,
  );

  if (note) alert(portal === 'failed' ? 'not saved in the portal' : 'the portal did not confirm the save', !emailed);
  if (!emailed) alert(saved ? 'the office email was not sent (the lead is in the portal)' : 'the office email was not sent', !saved);

  if (!emailed && !saved) return fail(502, 'send-failed');
  await markDelivered(submissionId);
  return Response.json({ ok: true });
}
