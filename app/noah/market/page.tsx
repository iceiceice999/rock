import NoahTitleMarket from '@/components/noah-title-market';
// 名義の売り場（task 222 の 2.7）。検索に出るページ（sitemap）には入れない。設定 marketOpen が偽の間は、入口が 404 を返し、画面は「まだ開いていません」とだけ出す。
export const metadata = { title: '名義の売り場 — Noah', robots: { index: false, follow: false } };
export default function Page() { return <NoahTitleMarket />; }
