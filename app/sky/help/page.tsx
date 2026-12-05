import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import SkyServiceHelp from '@/components/sky-service-help';

export const metadata: Metadata = {
  title: '使い方とデータの扱い — smis',
  description: 'smisの利用方法、接続状態、成果の保存、対応環境と既知の制限。',
};

export default function SkyHelpPage({ children }: { children?: ReactNode } = {}) {
  return <SkyServiceHelp>{children}</SkyServiceHelp>;
}
