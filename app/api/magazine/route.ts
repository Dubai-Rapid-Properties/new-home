import { hasMagazineAccess, MAGAZINE_FILE } from '@/lib/magazineAccess';

/** GET: the full magazine for a browser that has sent the form, else back to the form */
export async function GET(req: Request) {
  return new Response(null, {
    status: 303,
    headers: {
      location: hasMagazineAccess(req) ? MAGAZINE_FILE : '/magazine#full',
      'cache-control': 'private, no-store',
    },
  });
}
