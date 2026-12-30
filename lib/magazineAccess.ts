/**
 * The full magazine, given in return for a mobile number and an email address.
 * SERVER ONLY: import this from app/api alone, or the file's address reaches
 * every visitor's browser.
 *
 * The PDF sits in /public under a random folder name. Sending the form
 * (app/api/enquiry) sets a cookie; GET /api/magazine checks it and opens the
 * file. For a new issue, use a new random folder and token (openssl rand -hex 16).
 */
export const MAGAZINE_FILE = '/magazine-files/4ed69fc567b562971c4f4ed05992cc16/the-drp-edition-issue-02.pdf';

const COOKIE = 'drp_magazine';
const TOKEN = 'fcdfc51e5f438f1dc3c9fec4b0ac820f';

/** Lets the browser download the issue for 90 days */
export const magazineCookie = `${COOKIE}=${TOKEN}; Path=/; Max-Age=${90 * 24 * 60 * 60}; HttpOnly; Secure; SameSite=Lax`;

export const hasMagazineAccess = (req: Request) =>
  (req.headers.get('cookie') ?? '').split(/;\s*/).includes(`${COOKIE}=${TOKEN}`);
