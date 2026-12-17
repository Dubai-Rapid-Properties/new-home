import PageHero from '@/components/PageHero';
import SiteShell from '@/components/layout/SiteShell';
import CtaBand from '@/components/sections/CtaBand';
import FaqList from '@/components/sections/FaqList';
import ImageText from '@/components/sections/ImageText';
import ProcessSteps from '@/components/sections/ProcessSteps';
import StatStrip from '@/components/sections/StatStrip';
import { HOLIDAY_HOMES_URL } from '@/data/external';
import { holidayHomes as page } from '@/data/services';
import { pageMeta } from '@/lib/seo';

export const metadata = pageMeta({
  title: 'Holiday Homes in Dubai: Stays & Owner Management | Dubai Rapid Properties',
  description:
    'Licensed holiday homes in Dubai across Palm Jumeirah, Dubai Marina and Downtown, for guests looking for a home and owners looking for returns.',
  path: '/holiday-homes',
});

export default function Page() {
  return (
    <SiteShell>
      <PageHero {...page.hero} />
      <StatStrip items={page.stats} />
      <ImageText
        {...page.guests}
        imageAlt={page.guests.imageAlt}
        tone="cream"
        link={{ label: 'Book a stay', href: HOLIDAY_HOMES_URL }}
      />
      <ImageText
        {...page.owners}
        imageAlt={page.owners.imageAlt}
        reverse
        link={{ label: 'List your holiday home', href: '/holiday-homes/list-your-property' }}
      />
      <ProcessSteps eyebrow="For Owners" heading="From Keys to Income" steps={page.ownerSteps} tone="dark" />
      <FaqList items={page.faqs} />
      <CtaBand
        eyebrow="Holiday Homes"
        heading="Talk to our holiday homes team"
        button={{ label: 'Get an Earnings Estimate', href: '/holiday-homes/list-your-property' }}
        whatsappText="Hello D|R|P, I would like to know more about D|R|P Holiday Homes."
      />
    </SiteShell>
  );
}
