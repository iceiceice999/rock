'use client';
import { useState } from 'react';
import { useNoahLocale } from './noah-locale';
import { EVE_NO_PLAN_RECOVERY_FALLBACK_HREF, EVE_NO_PLAN_RECOVERY_MAX_CHARS } from '@/lib/eve-no-plan-recovery';
import styles from './noah-engineering-eve.module.css';

type Props = {
  initialGoal: string;
  localOnly: boolean;
  disabled?: boolean;
  onRecover: (goal: string) => Promise<void>;
};

/**
 * Recovery stays an explicit, editable handoff. It never treats the failed
 * assistant prose as a plan and never approves or builds anything by itself.
 */
export default function EveNoPlanRecovery({ initialGoal, localOnly, disabled = false, onRecover }: Props) {
  const { t } = useNoahLocale();
  const [goal, setGoal] = useState(initialGoal);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  async function recover() {
    const value = goal.trim();
    if (!value) { setError(t('設計に使う依頼を書いてください。')); return; }
    if (value.length > EVE_NO_PLAN_RECOVERY_MAX_CHARS) { setError(t('依頼は3000文字以内で入力してください。')); return; }
    setWorking(true);
    setError('');
    try { await onRecover(value); }
    catch (reason) { setError(reason instanceof Error ? reason.message : t('安全な設計案を作れませんでした。通常の作成フォームで確認してください。')); }
    finally { setWorking(false); }
  }

  return <section className={styles.fold} data-eve-no-plan-recovery="">
    <h3>{t('この返答には、まだAgentの設計案がありません。')}</h3>
    <p>{t('入力文を確認・編集してから、ボタンを押すと設計案の作成を依頼します。勝手な送信・承認・ビルドはしません。')}</p>
    <label>
      <span>{t('設計に使う入力')}</span>
      <textarea rows={4} maxLength={EVE_NO_PLAN_RECOVERY_MAX_CHARS} value={goal} disabled={disabled || working}
        onChange={event => { setError(''); setGoal(event.target.value); }} />
    </label>
    <p className={styles.note}>{localOnly
      ? t('端末内で検証した設計案をこの会話に保存します。内容を確認し、Buildを使う時は「この端末の中だけで使う」をオフにしてください。')
      : t('検証した設計案を確認できる会話として開きます。Buildは、内容を確認してから別に押してください。')}</p>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    <div className={styles.actions}>
      <button type="button" className={styles.primary} disabled={disabled || working || !goal.trim()} onClick={() => void recover()}>
        {working ? t('設計案を確認中…') : t('入力を確認して設計案を作る')}
      </button>
      <a href={EVE_NO_PLAN_RECOVERY_FALLBACK_HREF}>{t('通常の作成フォームを開く')}</a>
    </div>
    <p className={styles.note}>{t('安全な設計案を作れない場合は、通常の作成フォームで入力・確認してください。ここでは承認・ビルドを行いません。')}</p>
  </section>;
}
