import type { Metadata } from 'next';
import NoahInbox from '@/components/noah-inbox';

export const metadata: Metadata = { title: '受け取り箱 — Noah', description: 'スマホやSNSから送った物をNoahで受け取ります。', robots: { index: false } };

export default function NoahInboxPage() {
  return <NoahInbox shortcutUrl={process.env.NOAH_IOS_SHORTCUT_URL ?? ''} />;
}
