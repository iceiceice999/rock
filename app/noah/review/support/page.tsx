import NoahSupportReview from '@/components/noah-support-review';

// エージェントエンジニアの支援の候補（記録の段。指示書 4.13）。審査者だけ（app/noah/review/layout.tsx と /api/noah/support の両方で確かめる）。
export const metadata = { title: 'エージェントエンジニアの支援の候補 — Noah', robots: { index: false, follow: false } };
export default function Page() { return <NoahSupportReview />; }
