'use client';
import { ENGINE_SPONSORED_WORD } from '@/lib/eve-engine-reason';
import { EVE_STEP_CANDIDATE_TEXT, EVE_STEP_TOGETHER_TEXT, evePlanStepEngines, eveWebStepCandidates } from '@/lib/eve-step-engine';
import { EVE_USAGE_TEXTS, eveDesignProbed, eveDesignUsage, eveDesignUsageRows, eveUsageLine } from '@/lib/eve-design-usage';
import { EVE_SHELF_PENDING_TEXT, EVE_SHELF_SPONSOR_TEXT, type EveShelfNotice } from '@/lib/eve-shelf-notice';
import { eveCloudModelName } from './eve-role-table';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

/**
 * 設計案の手順 1 つずつに、仕事の種類・モデル・理由を出す（W-eve-engine-router-4・7）。
 * 今の Web は、作った Agent の手順をまとめて 1 回で動かす。だから、出すモデルは「実行」のモデル 1 つで、その事も文で言う。
 * owner は、本人が選んだ実行のモデル（役割表か、試運転で選んだ物）。無い時は、自動の選び方の結果を出す。
 * shelf は、作る時に棚から選ぶ設定が開いている時の知らせ。owner が無ければ、モデルはまだ決まっていないので、言い切らない。
 */
export function EveStepEngines({ plan, owner, shelf }: { plan: { steps?: unknown }; owner?: string; shelf?: EveShelfNotice }) {
  const { t } = useNoahLocale();
  const rows = evePlanStepEngines(plan, { candidates: eveWebStepCandidates, owner });
  if (!rows.length) return null;
  const pending = !!shelf && !owner;
  return <div className={styles.stepEngines} data-eve-step-engines="">
    <strong>{t('手順ごとの仕事の種類とモデル')}</strong>
    {rows.map(row => <p key={row.index} className={styles.note} data-eve-step-engine={row.work ?? 'unknown'}>
      {row.index + 1}. {row.workLabel && <>{t('仕事の種類')}: {t(row.workLabel)}{' · '}</>}{t('モデル')}: {pending && row.engine.model ? t(EVE_SHELF_PENDING_TEXT, { model: eveCloudModelName(row.engine.model) }) : <>
        {row.engine.model ? eveCloudModelName(row.engine.model) : t('選べるモデルがありません')}
        {row.engine.sponsored && <> <span data-eve-sponsored="">{t(ENGINE_SPONSORED_WORD)}</span></>}
        {' · '}{t(row.engine.reason.text, row.engine.reason.values)}
      </>}
      {row.candidate && <>{' · '}{t(EVE_STEP_CANDIDATE_TEXT)}</>}
    </p>)}
    <small className={styles.note}>{t(EVE_STEP_TOGETHER_TEXT)}</small>
    {pending && shelf?.sponsor && <small className={styles.note} data-eve-shelf-sponsor="">{t(EVE_SHELF_SPONSOR_TEXT)}</small>}
  </div>;
}

/** 設計の結果の下の 1 行: 使った計算と、全部を一番大きいモデルでやった時の見込み（W-eve-engine-router-6）。記録が無い時は、何も出さない。 */
export function EveDesignUsageLine({ messages, designId }: { messages: unknown; designId: string }) {
  const { t } = useNoahLocale();
  const line = eveUsageLine(eveDesignUsage(eveDesignUsageRows(messages, designId), undefined, eveDesignProbed(messages, designId)));
  if (!line) return null;
  return <small className={styles.note} data-eve-usage="">
    {t(line.text, line.values)} {t(EVE_USAGE_TEXTS.outside)}{line.uncounted > 0 && <> {t(EVE_USAGE_TEXTS.uncounted, { n: line.uncounted })}</>}
  </small>;
}
