import NoahForecastLeague from '@/components/noah-forecast-league';
// 予測リーグ（task 224 の段 2）。お金を賭けない。検索に出るページには入れない。開いていない時・一覧に無い人には、入口が 404 を返し、画面は「まだ開いていません」とだけ出す。
export const metadata = { title: '予測リーグ — Noah', robots: { index: false, follow: false } };
export default function Page() { return <NoahForecastLeague />; }
