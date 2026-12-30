import PageHero from '@/components/PageHero';
import NewsletterSignup from '@/components/NewsletterSignup';
import MagazineReader from '@/components/magazine/MagazineReader';
import SiteShell from '@/components/layout/SiteShell';
import { magazine } from '@/data/magazine';
import { pageMeta } from '@/lib/seo';

export const metadata = pageMeta({
  title: 'The D|R|P Edition, January 2027 | Dubai Rapid Properties',
  description:
    'Read The D|R|P Edition, Issue 02: 2026 in review, the 2027 Dubai property outlook, the new tenancy law, investment hotspots and featured homes. Preview it online and download it free.',
  path: '/magazine',
});

export default function Page() {
  return (
    <SiteShell>
      <PageHero
        eyebrow={`D|R|P Magazine · ${magazine.issue} · ${magazine.date}`}
        heading="The D|R|P Edition"
        intro="2026 in review and the road into 2027: our people, our city and the market ahead."
        image="/images/office-night.webp"
        imageAlt="The D|R|P office on Palm Jumeirah at night"
      >
        <a
          href="#read"
          className="mt-9 inline-flex h-14 items-center justify-center bg-orange px-10 text-[11px] font-medium uppercase tracking-eyebrow text-white transition-colors duration-300 hover:bg-orange-600"
        >
          Preview the magazine
        </a>
      </PageHero>
      <MagazineReader />
      <section aria-labelledby="magazine-signup" className="section-y bg-ink text-white">
        <div className="container-drp grid gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-7">
            <p className="eyebrow text-orange">Never miss an issue</p>
            <h2 id="magazine-signup" className="heading-display mt-4 text-[clamp(1.8rem,4vw,3rem)]">
              Get the next edition by email
            </h2>
            <p className="mt-5 max-w-xl text-[15px] font-light leading-relaxed text-white/70">
              Leave your email and we will send you the next magazine as soon as it is published, along with new listings
              and market notes.
            </p>
          </div>
          <div className="lg:col-span-5">
            <NewsletterSignup />
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
