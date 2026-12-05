import NoahFundReview from '@/components/noah-fund-review';

// Eve のファンド（PAPER。指示書 4.11）。審査者だけ（app/noah/review/layout.tsx と /api/noah/fund の両方で確かめる）。
export const metadata = { title: 'Eve のファンド（PAPER）— Noah', robots: { index: false, follow: false } };
export default function Page() { return <NoahFundReview />; }
