import SkyServiceHelp from '@/components/sky-service-help';
import { NoahHomeGuideEntry } from '@/components/noah-home-guide';
import NoahComputeSharingFaq from '../terms/compute-sharing/faq';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { noahHowToJsonLd, noahJsonLdScript } from '@/lib/noah-structured-data';
import { NOAH_FIRST_STEPS } from '@/lib/noah-help-content';

export default function NoahHelp() {
  const jsonLd = noahHowToJsonLd({
    name: 'Noah の使い方',
    url: `${NOAH_PUBLIC_ORIGIN}/noah/learn?guide=help`,
    steps: NOAH_FIRST_STEPS.map(([name, text]) => ({ name, text })),
  });
  return <>
    <SkyServiceHelp embedded><NoahHomeGuideEntry /><NoahComputeSharingFaq /></SkyServiceHelp>
    {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: noahJsonLdScript(jsonLd) }}/>}
  </>;
}
