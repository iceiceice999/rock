'use client';

import { daysSince, day } from './noah-letting-go-types';
import plain from './noah-detail-plain.module.css';
import overview from './noah-detail-overview.module.css';
import shared from './noah-print-queue-recovery.module.css';
import own from './noah-letting-go.module.css';

export const CARD_FIELDS = [
  { key: 'doingNow', label: '今している事', hint: '例: iOS アプリ開発 / avokado の事業' },
  { key: 'livePlans', label: 'まだ生きている計画', hint: '例: 東大文学部の学士入学 / 大学院の出願' },
  { key: 'finished', label: 'もう終わった事', hint: '例: 大学 1 年のサークル選び / 修士（2026 年 3 月修了）' },
  { key: 'people', label: '大事な人', hint: 'その人が写っている・その人からの物は、残す寄りにします' },
  { key: 'letGoExamples', label: '手放してよい物の例', hint: '例: 入らなかったサークルのパンフレット' },
  { key: 'keepExamples', label: '絶対に残す物の例', hint: '例: 研究のデータ / 家族の写真' },
] as const;
/** After this many days the card is shown again before a look (philosophy 8.5). */
export const CARD_STALE_DAYS = 90;

type Props = {
  busy: boolean;
  name: string;
  values: Record<string, string>;
  updatedAt: string | null;
  onName: (value: string) => void;
  onField: (key: string, value: string) => void;
  onSave: () => void;
};

/** 「今のわたし」 (G-3). Kept on this PC only. */
export function LettingGoCard({ busy, name, values, updatedAt, onName, onField, onSave }: Props) {
  const age = daysSince(updatedAt);
  return (
    <section className={plain.section} aria-label="今のわたし">
      <h2>1. 今のわたし</h2>
      <p>「今の人生にいらない」を決めるには、今の人生を知る必要があります。この PC の中にだけ保存します。</p>
      <p className={own.path}>最後に確かめた日: {updatedAt ? day(updatedAt) : 'まだ保存していません'}{age !== null && age >= CARD_STALE_DAYS ? `（${age} 日前）` : ''}</p>
      <label className={own.field}>
        <span>呼び名</span>
        <input value={name} onChange={(event) => onName(event.target.value)} maxLength={40} />
      </label>
      {CARD_FIELDS.map((field) => (
        <label key={field.key} className={own.field}>
          <span>{field.label}（1 行に 1 つ）</span>
          <textarea rows={2} value={values[field.key] ?? ''} placeholder={field.hint} onChange={(event) => onField(field.key, event.target.value)} />
        </label>
      ))}
      <div className={shared.actions}>
        <button type="button" className={`${overview.starterAction} ${shared.secondary}`} disabled={busy} onClick={onSave}>
          「今のわたし」を保存する
        </button>
      </div>
    </section>
  );
}
