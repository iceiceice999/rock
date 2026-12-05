import { NoahPublicStats } from '@/components/noah-stats-report';
import { NoahText } from '@/components/noah-locale';
import styles from '@/components/noah-service.module.css';
import { noahPublicStatsServer } from '@/lib/noah-stats-server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Agentの種類と利用 — Noah' };

export default async function Page() {
  const report = await noahPublicStatsServer().catch(() => null);
  return (
    <main className={styles.page}>
      <h1><NoahText text="Agentの種類と利用" /></h1>
      {report ? <NoahPublicStats report={report} /> : <p><NoahText text="集計を読み込めませんでした。少し待ってから開き直してください。" /></p>}
    </main>
  );
}
