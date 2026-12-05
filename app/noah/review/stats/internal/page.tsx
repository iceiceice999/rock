/**
 * Agent の種類と利用の集計（審査者だけ。2026-12-04 本人の問い「バックエンドでどの種類のエージェントが何個あってそれが何人に使われてて…」）。
 * 審査者でなければ、app/noah/review/layout.tsx が「見つかりません」にする。集計は lib/noah-stats-server.ts（/api/noah/stats と同じ物）。
 */
import NoahStatsReport from '@/components/noah-stats-report';
import { NoahText } from '@/components/noah-locale';
import { noahStatsServer } from '@/lib/noah-stats-server';
import styles from '@/components/noah-service.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Agentの種類と利用 — Noah', robots: { index: false, follow: false } };

export default async function Page() {
  let report: Awaited<ReturnType<typeof noahStatsServer>> | null = null;
  try { report = await noahStatsServer(); } catch { /* 集計が読めない時は、読めない事を出す。 */ }
  return (
    <main className={styles.page}>
      <p className={styles.eyebrow}><NoahText text="運営だけ" /></p>
      <h1><NoahText text="Agentの種類と利用" /></h1>
      {report ? <NoahStatsReport report={report} /> : <p><NoahText text="集計を読み込めませんでした。少し待ってから開き直してください。" /></p>}
    </main>
  );
}
