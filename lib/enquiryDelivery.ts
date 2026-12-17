/**
 * Getting an enquiry to the portal and the office inbox without losing it or
 * saving it twice. Used by app/api/enquiry/route.ts.
 *
 * - Every submission carries a submissionId, made in the visitor's browser and
 *   kept while they retry the same form, so a second press after a dropped
 *   connection is recognised and not saved again.
 * - The portal save is retried only when it surely did not happen: no
 *   connection, or the portal's gateway answered 429/502/503/504. A slow answer
 *   (timeout) or a 500 may come after the lead was saved, so those are not
 *   retried; the office email is flagged instead, so staff check by hand.
 * - The email is retried on any failure: Resend drops repeats of the same
 *   Idempotency-Key, so a retry never sends a second copy.
 * - When either step fails, an alert goes out (see sendAlert).
 *
 *   ALERT_TO           optional, the inbox for failure alerts; default: no separate
 *                      alert email (the office email itself is flagged)
 *   ALERT_WEBHOOK_URL  optional, a Slack, Google Chat or Teams incoming webhook;
 *                      the only alert that still works when email itself is down
 */

export type PortalResult = 'saved' | 'failed' | 'unknown' | 'off';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRY_DELAYS = [600, 2_000];
const GATEWAY = [429, 502, 503, 504];

/** A submission id the browser sent, if it is a sane one. */
export function cleanSubmissionId(v: unknown): string | null {
  return typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null;
}

/* ---------- Seen submissions (per data centre, one hour) ---------- */

type EdgeCache = { match: (k: string) => Promise<Response | undefined>; put: (k: string, r: Response) => Promise<void> };
const edgeCache = (): EdgeCache | null =>
  (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches?.default ?? null;
const cacheKey = (id: string) => `https://enquiry-dedupe.invalid/${encodeURIComponent(id)}`;
/* Also kept in memory: covers local runs, and a repeat reaching the same Worker */
const recent = new Map<string, number>();

export async function alreadyDelivered(id: string): Promise<boolean> {
  const at = recent.get(id);
  if (at && Date.now() - at < 3_600_000) return true;
  try {
    return Boolean(await edgeCache()?.match(cacheKey(id)));
  } catch {
    return false;
  }
}

export async function markDelivered(id: string) {
  recent.set(id, Date.now());
  if (recent.size > 500) recent.delete(recent.keys().next().value as string);
  try {
    await edgeCache()?.put(cacheKey(id), new Response('1', { headers: { 'Cache-Control': 'max-age=3600' } }));
  } catch {
    /* the in-memory note still stands */
  }
}

/* ---------- Portal ---------- */

export async function saveToPortal(url: string, data: Record<string, unknown>, id: string): Promise<PortalResult> {
  const key = process.env.PORTAL_API_KEY;
  if (!key) return 'off';
  for (let attempt = 0; ; attempt++) {
    let retry = false;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': id },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return 'saved';
      console.error('[enquiry] the portal did not save the lead', res.status, (await res.text()).slice(0, 300));
      if (!GATEWAY.includes(res.status)) return res.status >= 500 ? 'unknown' : 'failed';
      retry = true;
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      console.error('[enquiry] the portal could not be reached', error instanceof Error ? error.message : error);
      /* A timeout may come after the lead was saved: saving again could make a duplicate */
      if (timedOut) return 'unknown';
      retry = true;
    }
    if (!retry || attempt >= RETRY_DELAYS.length) return 'failed';
    await sleep(RETRY_DELAYS[attempt]);
  }
}

/* ---------- Email ---------- */

/** Sends through Resend, retrying failures; true when Resend accepted it. */
export async function sendEmail(url: string, apiKey: string, payload: Record<string, unknown>, id: string): Promise<boolean> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': id },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return true;
      console.error('[enquiry] Resend refused the email', res.status, (await res.text()).slice(0, 300));
      /* A bad request will not get better by asking again */
      if (res.status < 500 && res.status !== 429) return false;
    } catch (error) {
      console.error('[enquiry] Resend could not be reached', error instanceof Error ? error.message : error);
    }
    if (attempt >= RETRY_DELAYS.length) return false;
    await sleep(RETRY_DELAYS[attempt]);
  }
}

/* ---------- Alerts ---------- */

/**
 * Tells staff a step failed: a message to ALERT_WEBHOOK_URL and an email to
 * ALERT_TO, whichever are set. `lead` (contact details) is included only when
 * the enquiry reached neither the portal nor the inbox, so it is not lost.
 */
export async function sendAlert(opts: {
  problem: string;
  id: string;
  form: string;
  firstName: string;
  lead?: Record<string, string>;
  resend?: { url: string; key: string; from: string };
}) {
  const lines = [
    `⚠️ Website enquiry: ${opts.problem}`,
    `Form: ${opts.form} · From: ${opts.firstName} · Submission: ${opts.id}`,
    ...(opts.lead ? Object.entries(opts.lead).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`) : []),
  ];
  const text = lines.join('\n');
  const jobs: Promise<unknown>[] = [];

  const hook = process.env.ALERT_WEBHOOK_URL?.trim();
  if (hook) {
    jobs.push(
      fetch(hook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(5_000),
      })
        .then((r) => !r.ok && console.error('[enquiry] the alert webhook refused the alert', r.status))
        .catch((e) => console.error('[enquiry] the alert webhook could not be reached', e instanceof Error ? e.message : e)),
    );
  }

  const to = process.env.ALERT_TO?.trim();
  if (to && opts.resend) {
    jobs.push(
      sendEmail(
        opts.resend.url,
        opts.resend.key,
        { from: opts.resend.from, to: [to], subject: `[Action needed] Website enquiry: ${opts.problem}`.slice(0, 200), text },
        `alert-${opts.id}`,
      ),
    );
  }

  if (!jobs.length) console.error('[enquiry] ALERT (no ALERT_WEBHOOK_URL or ALERT_TO set):', lines.slice(0, 2).join(' | '));
  await Promise.all(jobs);
}
