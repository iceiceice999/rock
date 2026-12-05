import type { Metadata } from 'next';
import { TermsIndexPage } from './terms-page';

export const metadata: Metadata = {
  title: '規約 — Noah',
  description: 'Noahで使う機能ごとの規約。',
};

export default function Page() {
  return <TermsIndexPage />;
}
