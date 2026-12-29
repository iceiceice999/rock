import { NoahPublicStats } from '@/components/noah-stats-report';
import { NoahText } from '@/components/noah-locale';
import styles from '@/components/noah-stats.module.css';
import { noahPublicStatsServer } from '@/lib/noah-stats-server';

export default async function PublicStats() {
  const report = await noahPublicStatsServer().catch(() => null);
  return (
    <details className={styles.panel} open>
      <summary><NoahText text="Agentの種類と利用" /></summary>
      {report ? <NoahPublicStats report={report} /> : <p><NoahText text="集計を読み込めませんでした。少し待ってから開き直してください。" /></p>}
    </details>
  );
}
