import SkyHelpPage from '@/app/sky/help/page';
import NoahComputeSharingFaq from '../terms/compute-sharing/faq';

export const metadata = { title: '使い方・制限 — Noah' };

export default function NoahHelpPage() {
  return <SkyHelpPage><NoahComputeSharingFaq /></SkyHelpPage>;
}
