'use client';

import { useState } from 'react';
import { eveMarketTerms } from '@/lib/eve-market-terms';
import { eveMarketYen, type EveMarketOffer } from '@/lib/eve-market-compare';
import styles from './eve-market-search.module.css';

const fields = [
  ['pay', '報酬'],
  ['cost', '費用・手数料'],
  ['rate', '1通貨単位あたりの円'],
] as const;
const empty: EveMarketOffer = { pay: '', cost: '', rate: '', eligible: false };
const yen = (value: number) => value.toLocaleString('ja-JP') + '円';

function CompareOffers() {
  const [offers, setOffers] = useState([empty, empty]);
  const update = (index: number, patch: Partial<EveMarketOffer>) =>
    setOffers((prev) => prev.map((item, i) => i === index ? { ...item, ...patch } : item));
  const nets = offers.map(eveMarketYen);
  const [a, b] = nets;
  return (
    <>
      <strong>仕事の手取りを比べる（任意）</strong>
      <p>同じ期間の報酬と費用を、仕事ごとに同じ通貨で入力してください。費用がなければ0、日本円なら換算レートは1です。税引き前の概算です。</p>
      <div className={styles.grid}>
        {offers.map((offer, i) => (
          <fieldset key={i}>
            <legend>仕事 {i === 0 ? 'A' : 'B'}</legend>
            {fields.map(([field, label]) => (
              <label key={field}>{label}
                <input type="text" autoComplete="off" inputMode="decimal" value={offer[field]}
                  onChange={(event) => update(i, { [field]: event.target.value })} />
              </label>
            ))}
            <label className={styles.check}>
              <input type="checkbox" checked={offer.eligible}
                onChange={(event) => update(i, { eligible: event.target.checked })} />
              利用条件を確認し、参加できる
            </label>
            {nets[i] !== null ? <strong>手取り {yen(nets[i])}</strong> :
              offer.eligible && <p>3項目に半角または全角の数値を入力してください。換算レートは0より大きい値です。</p>}
          </fieldset>
        ))}
      </div>
      <div aria-live="polite">
        {a !== null && b !== null && (a === b ? '手取りは同額です。' :
          `仕事${a > b ? 'A' : 'B'}の手取りが${yen(Math.abs(a - b))}多い見込みです。`)}
      </div>
    </>
  );
}

export default function EveMarketSearch({ text }: { text: string }) {
  const terms = eveMarketTerms(text);
  return (
    <details className={styles.market}>
      <summary>海外の道具を探す・手取りを比べる</summary>
      <div className={styles.content}>
        {terms.length ? <>
          <p>端末の辞書から選んだ検索語です。リンクを開くと、その語だけで外部サイトを検索します。使う前にライセンスを確認してください。</p>
          {terms.map((term) => (
            <div className={styles.links} key={term.id}>
              {(['ja', 'en', 'zh'] as const).map((language) => {
                const china = language === 'zh';
                const base = china ? 'https://so.gitee.com/?q=' : 'https://github.com/search?type=repositories&q=';
                return (
                  <a key={language} href={base + encodeURIComponent(term[language])}
                    target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
                    <span lang={china ? 'zh-Hans' : language}>{term[language]}</span>
                    <span>{china ? 'Gitee' : 'GitHub'} ↗</span>
                  </a>
                );
              })}
            </div>
          ))}
        </> : <p>「記事執筆」「翻訳」「表の整理」など、辞書にある仕事を入力すると検索語が出ます。</p>}
        <CompareOffers key={text} />
      </div>
    </details>
  );
}
