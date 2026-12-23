/**
 * ============================================================================
 *  BLOCKED SENDERS — website enquiries DRP never wants to see
 * ============================================================================
 *  An enquiry that matches any entry is dropped by app/api/enquiry/route.ts:
 *  the sender sees the usual "thank you", but nothing is emailed, saved in the
 *  portal or sent to DRP OS. Only the Worker log notes it.
 *
 *  - emails:   whole addresses, or a domain written as "@example.com"
 *  - phones:   any format; compared by digits only, ignoring a leading 00
 *  - phrases:  words in the name or message (not case-sensitive); keep them
 *              specific, so no real client is caught
 * ============================================================================
 */

export const blockedSenders = {
  emails: [
    /* RJ Apps / Growth Pages: daily marketing pitches through the contact form (Dec 2026) */
    '@growthpages.ae',
  ],
  phones: ['+971 50 554 0822'],
  phrases: ['growthpages', 'RJ Apps', 'Rukn Al Joudah'],
};
