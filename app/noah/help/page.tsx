import SkyHelpPage from '@/app/sky/help/page';
import { NoahHomeGuideEntry } from '@/components/noah-home-guide';
import NoahComputeSharingFaq from '../terms/compute-sharing/faq';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { noahHowToJsonLd, noahJsonLdScript } from '@/lib/noah-structured-data';
import { NOAH_FIRST_STEPS } from '@/lib/noah-help-content';

export const metadata = { title: '使い方・制限 — Noah' };

export default function NoahHelpPage() {
  const jsonLd = noahHowToJsonLd({
    name: 'Noah の使い方',
    url: `${NOAH_PUBLIC_ORIGIN}/noah/help`,
    steps: NOAH_FIRST_STEPS.map(([name, text]) => ({ name, text })),
  });
  return <>
    <SkyHelpPage><NoahHomeGuideEntry /><NoahComputeSharingFaq /></SkyHelpPage>
    {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: noahJsonLdScript(jsonLd) }}/>} 
  </>;
}
