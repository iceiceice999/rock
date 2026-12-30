'use client';
/** Agent の成長（作業票 202）。使われた記録だけで増える。使った人が 5 人より少ない間は、入口が growth を返さないので、何も出ない。 */
import type { NoahAgentGrowth as Growth, NoahGrowthBar } from '@/lib/noah-agent-growth';
import { useNoahLocale } from './noah-locale';
import styles from './noah-agent-growth.module.css';

const MEDALS = ['', '銅のメダル', '銀のメダル', '金のメダル'];
export default function NoahAgentGrowth({ growth }: { growth?: Growth | null }) {
  const { t } = useNoahLocale();
  if (!growth) return null;
  const bars: [string, NoahGrowthBar, string][] = [
    ['たしかさ', growth.sure, '{of} 回のうち {value} 回、最後まで動きました'],
    ['つづく力', growth.lasting, '使った {of} 人のうち {value} 人が、30 日のうちにまた使いました'],
    ['よかったと言う人', growth.liked, '使った {of} 人のうち {value} 人が、王冠を付けました'],
  ];
  const worn = [growth.medal > 0 && t(MEDALS[growth.medal]), growth.scarf > 0 && t('えりまき {scarf} 段', { scarf: growth.scarf })].filter(Boolean).join('・');
  return <details className={styles.growth} data-noah-growth>
    <summary>
      <span>{t('成長')}</span>
      <strong>{t('レベル {level}', { level: growth.level })}</strong>
      <small>{growth.left === null ? t('一番上のレベルです') : t('あと {left} 回で、レベル {next}', { left: growth.left, next: growth.level + 1 })}</small>
    </summary>
    <dl>
      {bars.map(([label, bar, text]) => <div key={label}>
        <dt>{t(label)}</dt>
        <dd>
          <span className={styles.track} aria-hidden="true"><span style={{ inlineSize: `${bar.score}%` }} /></span>
          {t(text, { of: bar.of, value: bar.value })}
        </dd>
      </div>)}
      <div><dt>{t('飾り')}</dt><dd>{worn || t('まだありません。メダルは王冠を付けた人の数で、えりまきはまた使った人の割合で付きます。')}</dd></div>
    </dl>
    <p>{t('数えるのは、Noah で最後まで動いたと確かめた回だけです。仕事の中身の合格ではありません。回数や人数が少ない間は、棒を短めに出します。はやさ・費用・手間は、まだ記録がありません。')}</p>
  </details>;
}
