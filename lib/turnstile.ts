/**
 * Cloudflare Turnstile, the free CAPTCHA that keeps bots out of the forms.
 * It stays off until NEXT_PUBLIC_TURNSTILE_SITE_KEY is set at build time, and
 * the server only checks the answer once TURNSTILE_SECRET_KEY is set (see
 * app/api/enquiry/route.ts). Most visitors never see a thing: the check runs
 * in the background when they press send, and a "Verify you are human" box
 * appears only for visitors Cloudflare is unsure about.
 *
 * The box appears in the form itself, just below the send button, so the
 * visitor sees it where they are looking. If the check cannot start (an ad
 * blocker, a strict network, Cloudflare down), the enquiry is sent without it
 * after QUIET_WAIT and arrives marked unverified, rather than leaving the
 * visitor staring at "Sending…". The same happens when the box is showing and
 * nobody ticks it within SOLVE_WAIT.
 */

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
/** How long to wait for a token, or for the box to appear, before sending unverified */
export const QUIET_WAIT = 8_000;
/** Once the box is showing, time for the visitor to tick it before the enquiry goes unverified */
export const SOLVE_WAIT = 20_000;

type Turnstile = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

let loading: Promise<Turnstile | null> | undefined;

function load(): Promise<Turnstile | null> {
  const ready = () => (window as unknown as { turnstile?: Turnstile }).turnstile ?? null;
  loading ??= new Promise((resolve) => {
    if (ready()) return resolve(ready());
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve(ready());
    script.onerror = () => {
      loading = undefined;
      resolve(null);
    };
    document.head.appendChild(script);
  });
  return loading;
}

/* The button (or form) the visitor last sent, so the box can sit next to it */
let lastSubmit: { el: HTMLElement; at: number } | undefined;

if (typeof window !== 'undefined' && SITE_KEY) {
  document.addEventListener(
    'submit',
    (e) => {
      const el = ((e as SubmitEvent).submitter as HTMLElement | null) ?? (e.target as HTMLElement);
      lastSubmit = { el, at: Date.now() };
    },
    true,
  );
  /* Fetch Cloudflare's script as soon as someone starts a form, not when they press send */
  document.addEventListener(
    'focusin',
    (e) => {
      if ((e.target as HTMLElement | null)?.closest?.('form')) void load();
    },
    { capture: true, once: true },
  );
}

/** Puts the box's holder in the form, right under the row with the send button. */
function placeHost(host: HTMLElement) {
  const el = lastSubmit && Date.now() - lastSubmit.at < 5_000 && lastSubmit.el.isConnected ? lastSubmit.el : null;
  const form = el?.closest('form');
  if (!el || !form) {
    /* No form to sit in: centred at the foot of the screen, above everything */
    host.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483000;';
    document.body.appendChild(host);
    return;
  }
  let row: HTMLElement = el;
  while (row.parentElement && row.parentElement !== form) row = row.parentElement;
  /* Takes no room until Cloudflare asks for the box to be ticked */
  host.style.cssText = 'margin-top:0;';
  if (row === form) form.appendChild(host);
  else row.after(host);
}

/**
 * A fresh token for one submission, or null when the check is off, could not
 * run, or `signal` was aborted (the enquiry has been sent another way).
 */
export async function turnstileToken(signal?: AbortSignal): Promise<string | null> {
  if (!SITE_KEY || typeof window === 'undefined') return null;
  const started = Date.now();
  const turnstile = await Promise.race([
    load(),
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), QUIET_WAIT)),
    new Promise<null>((resolve) => signal?.addEventListener('abort', () => resolve(null), { once: true })),
  ]);
  if (!turnstile || signal?.aborted) return null;

  return new Promise((resolve) => {
    const host = document.createElement('div');
    host.setAttribute('data-turnstile-host', '');
    const note = document.createElement('p');
    note.textContent = 'One last step: tick the box below to send.';
    note.style.cssText = 'display:none;margin:0 0 8px;font-size:13px;line-height:1.5;color:#555;';
    const box = document.createElement('div');
    host.append(note, box);
    placeHost(host);

    let id: string | undefined;
    let finished = false;
    const done = (token: string | null) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      try {
        if (id) turnstile.remove(id);
      } catch {
        /* already gone */
      }
      host.remove();
      resolve(token);
    };
    /* Whatever time the script took to load counts towards the quiet wait */
    let timer = window.setTimeout(() => done(null), Math.max(1_000, QUIET_WAIT - (Date.now() - started)));
    signal?.addEventListener('abort', () => done(null), { once: true });

    try {
      id = turnstile.render(box, {
        sitekey: SITE_KEY,
        /* Invisible unless Cloudflare wants the box ticked */
        appearance: 'interaction-only',
        callback: (token: string) => done(token),
        'before-interactive-callback': () => {
          /* The box is up: give the visitor time, and make sure they can see it */
          window.clearTimeout(timer);
          timer = window.setTimeout(() => done(null), SOLVE_WAIT);
          if (host.style.position !== 'fixed') {
            host.style.marginTop = '16px';
            note.style.display = 'block';
          }
          host.scrollIntoView({ block: 'center', behavior: 'smooth' });
        },
        'error-callback': () => done(null),
        'expired-callback': () => done(null),
        'timeout-callback': () => done(null),
        'unsupported-callback': () => done(null),
      });
    } catch {
      done(null);
    }
  });
}
