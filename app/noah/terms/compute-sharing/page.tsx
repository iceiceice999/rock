import type { Metadata } from 'next';
import { ComputeSharingTermsPage } from '../terms-page';

export const metadata: Metadata = {
  title: '計算共有の規約 — Noah',
  description: 'Noahの計算共有に関する規約。',
};

export default function Page() {
  return <ComputeSharingTermsPage />;
}
