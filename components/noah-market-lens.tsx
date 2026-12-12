'use client';

import { useEffect, useRef, useState } from 'react';
import { evaluateMarketLens, marketLensPresets, readMarketLensRules, type IncomeMonth, type LensRule, type LensRules } from '@/lib/noah-market-lens';
import styles from './noah-agent-market-chart.module.css';

const rulesKey = 'noah.market.lens.v1';
const presetKey = 'noah.market.lens.selection.v1';
const number = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 });

export default function NoahMarketLens({ months, lastClosedMonth }: { months: readonly IncomeMonth[]; lastClosedMonth?: string }) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<string>('income');
  const [custom, setCustom] = useState<LensRules | null>(null);
  const rules = marketLensPresets.find(({ key }) => key === preset)?.rules ?? custom ?? marketLensPresets[0].rules;
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      if (disclosure.current) setOpen(disclosure.current.open);
      try {
        const saved = readMarketLensRules(window.localStorage.getItem(rulesKey));
        const selected = window.localStorage.getItem(presetKey);
        if (saved) setCustom(saved);
        if ((selected === 'custom' && saved) || (selected && marketLensPresets.some(({ key }) => key === selected))) setPreset(selected);
      } catch { /* ストレージが使えない環境では、この画面だけに設定を保持する。 */ }
    });
    return () => { active = false; };
  }, []);

  function choose(next: LensRules, key: string) {
    if (key === 'custom') setCustom(next);
    setPreset(key);
    try {
      if (key === 'custom') window.localStorage.setItem(rulesKey, JSON.stringify(next));
      window.localStorage.setItem(presetKey, key);
    } catch { /* 同上。 */ }
  }

  function edit(key: keyof LensRules, change: Partial<LensRule>) {
    choose({ ...rules, [key]: { ...rules[key], ...change } }, 'custom');
  }

  const result = evaluateMarketLens(months, lastClosedMonth, rules);
  return <details ref={disclosure} className={styles.lens} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>自分の視点で評価</summary>
    {open && <>
      <label className={styles.lensSelect}>評価する視点
        <select value={preset} onChange={(event) => {
          const next = marketLensPresets.find(({ key }) => key === event.target.value);
          if (next) choose(next.rules, next.key);
          else if (event.target.value === 'custom') choose(custom ?? rules, 'custom');
        }}>
          {marketLensPresets.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
          <option value="custom">自分の条件</option>
        </select>
      </label>
      <p className={styles.note}>選んだ条件はこのブラウザ内の評価に使います。下振れの視点では減少の兆候を確認できます。</p>
      <p className={styles.note} aria-live="polite">
        {result.total === 0 ? '重みを設定すると条件を判定できます。'
          : result.known === result.total ? `条件との一致 ${result.met} / ${result.total}（重み込み）`
            : `判定できた重み ${result.known} / ${result.total}。未確認の指標があります。`}
        {lastClosedMonth && `　対象期間の末月 ${lastClosedMonth}`}
      </p>
      <div className={styles.lensRows}>
        {result.rows.map(({ key, label, explanation, unit, value, met, rule }) => <fieldset key={key}>
          <legend>{label}</legend>
          <p className={styles.note}>{explanation}</p>
          <p className={styles.lensValue}>{value === null ? '未確認' : `${number.format(value)} ${unit}`}
            {rule.weight > 0 && met !== null && <span>{met ? '条件に一致' : '条件に届かず'}</span>}
          </p>
          <div className={styles.lensInputs}>
            <label>条件値<input aria-label={`${label}の条件値`} key={`${preset}:${rule.target}`} type="number" step="1" min={-1000000000} max={1000000000} defaultValue={rule.target}
              onBlur={(event) => {
                const target = event.currentTarget.valueAsNumber;
                if (Number.isSafeInteger(target) && Math.abs(target) <= 1_000_000_000) {
                  if (target !== rule.target) edit(key, { target });
                } else {
                  event.currentTarget.value = String(rule.target);
                }
              }} /></label>
            <label>方向<select aria-label={`${label}の条件方向`} value={rule.direction}
              onChange={(event) => edit(key, { direction: event.target.value === 'max' ? 'max' : 'min' })}>
              <option value="min">以上</option><option value="max">以下</option>
            </select></label>
            <label>重み<select aria-label={`${label}の重み`} value={rule.weight}
              onChange={(event) => edit(key, { weight: event.target.value === '2' ? 2 : event.target.value === '1' ? 1 : 0 })}>
              <option value="0">評価外</option><option value="1">標準</option><option value="2">重視</option>
            </select></label>
          </div>
        </fieldset>)}
      </div>
    </>}
  </details>;
}
