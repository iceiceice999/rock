'use client';
import { useRef, useState } from 'react';
import { EVE_CASE_FORM_LABELS, eveCaseAssign, eveCaseDecide, eveCaseFrom, eveCasePasted, eveCaseRequest, type EveCase } from '@/lib/eve-case';
import EveArticle from './eve-article';
import EveMarketSearch from './eve-market-search';
import styles from './eve-case.module.css';

const UNKNOWN = '書いていない';
const yes = (value: boolean | null, on: string, off: string) => value === null ? UNKNOWN : value ? on : off;
const SIZE = { minChars: '文字以上', maxChars: '文字以内', minLines: '行以上', maxLines: '行以内' } as const;
const AI = { allowed: '使ってよい', not_allowed: '使えない', unconfirmed: UNKNOWN } as const;

/** 12 項目。書いていない事は「書いていない」と出す。 */
function rows(c: EveCase): [string, string][] {
  const { wanted, acceptance, money } = c;
  const yen = [...new Set([money.minYen, money.maxYen].filter(value => value !== null))].map(value => `${value.toLocaleString('ja-JP')}円`).join('から');
  return [
    ['締切', c.source.closesOn ?? UNKNOWN],
    ['作る物', wanted.forms.map(form => EVE_CASE_FORM_LABELS[form]).join('、') || UNKNOWN],
    ['数', wanted.count === null ? UNKNOWN : String(wanted.count)],
    ['言葉', wanted.from && wanted.language ? `${wanted.from}から${wanted.language}` : wanted.language ?? UNKNOWN],
    ['もらえる資料', yes(c.given.materials, 'ある', 'ない')],
    ['合格の条件', [...wanted.size.map(need => `${need.count.toLocaleString('ja-JP')}${SIZE[need.kind]}`), ...acceptance.words.map(word => `「${word}」を含む`)].join('、') || UNKNOWN],
    ['修正の回数', acceptance.revisions === null ? UNKNOWN : `${acceptance.revisions}回`],
    ['お金', yen ? `${money.kind === 'hourly' ? '1時間 ' : ''}${yen}` : UNKNOWN],
    ['AIの利用', AI[c.rules.ai]],
    ['権利', c.rules.rights === null ? UNKNOWN : c.rules.rights === 'client' ? '依頼した人' : '作った人'],
    ['納める日', c.deliveryOn ?? UNKNOWN],
    ['あなたがする事', c.ownerSteps.join('、')],
  ];
}

/**
 * 案件ごとの担当を 1 つ決める（lib/eve-case.ts）。貼った募集の文を 12 項目に分け、足りない事と、担当の頼みを出す。
 * 端末の中だけで読む。送らない・保存しない・応募しない。
 */
export default function EveCasePanel({ disabled, onUse }: { disabled?: boolean; onUse: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [read, setRead] = useState<{ item: EveCase; today: string } | null | undefined>();
  const version = useRef(0);
  const [error, setError] = useState('');
  async function loadBrief(file?: File) {
    if (!file) return;
    const request = ++version.current;
    setRead(undefined);
    setText('');
    setError('');
    try {
      if (file.size > 48000 || !/\.(txt|md)$/iu.test(file.name)) throw new Error();
      const raw = await file.text();
      if (request !== version.current) return;
      if (raw.length > 12000 || /[\uFFFD\u0000]/u.test(raw)) throw new Error();
      setText(raw);
      start(raw);
    } catch {
      if (request === version.current) setError('UTF-8のテキストかMarkdownで、12,000文字以内の募集文を選んでください。');
    }
  }
  function start(value: string) {
    const now = Date.now(), posting = eveCasePasted(value);
    // 締切は日本の日付で比べる。
    setRead(posting ? { item: eveCaseFrom(posting, null, now), today: new Date(now + 9 * 3_600_000).toISOString().slice(0, 10) } : null);
  }
  const decision = read && eveCaseDecide(read.item, read.today), assigned = read && eveCaseAssign(read.item);
  return <section className={styles.case} data-eve-case="" aria-label="案件の担当を決める">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>案件の担当を決める</button>
    {open && <>
      <label htmlFor="eve-case-text">公開の募集文を貼るか、ファイルから読み込めます</label>
      <textarea id="eve-case-text" rows={5} maxLength={12_000} value={text} disabled={disabled} placeholder="1行目が題、2行目からが内容"
        onChange={event => { version.current++; setError(''); setText(event.target.value); setRead(undefined); }} />
      <button type="button" disabled={disabled || !text.trim()} onClick={() => start(text)}>この案件を読む</button>
      <input aria-label="募集文を読み込む" type="file" accept=".txt,.md" disabled={disabled} onChange={event => {
        void loadBrief(event.target.files?.[0]);
        event.target.value = '';
      }} />
      {error && <output>{error}</output>}
      {read === null && <output>文が短すぎて読めません。募集の文を、題から貼ってください。</output>}
      {read && decision && <>
        <dl>{rows(read.item).map(([name, value]) => <div key={name}><dt>{name}</dt><dd data-unknown={value === UNKNOWN || undefined}>{value}</dd></div>)}</dl>
        {decision.state === 'refuse' && <div role="alert" className={styles.note}><strong>この案件は受けない方がよいです</strong><ul>{decision.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul></div>}
        {decision.state !== 'refuse' && !!decision.reasons.length && <ul>{decision.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
        {decision.state === 'ask' && <div className={styles.note}><strong>受ける前に、相手に聞く事</strong><ul>{decision.questions.map(question => <li key={question}>{question}</li>)}</ul></div>}
        {decision.state !== 'refuse' && assigned && <>
          <p><strong>{assigned.worker.name}</strong><br />使えるのは、この案件の資料だけ。検査は{assigned.review.by === 'jev' ? 'Jevが、条件を数えて確かめる' : assigned.review.by === 'agent' ? `別のAgent（${assigned.review.name}）` : 'あなた'}。</p>
          <button type="button" disabled={disabled} onClick={() => onUse(eveCaseRequest(read.item))}>この案件の担当Agentを作る</button>
        </>}
        {decision.state !== 'refuse' && assigned && <>
          {read.item.rules.ai === 'allowed' && read.item.wanted.forms.some(form => form === 'article' || form === 'document') &&
            <EveArticle item={read.item} disabled={disabled} />}
          <EveMarketSearch text={text} />
        </>}
        <small>この端末の中で読みました。応募も連絡も、まだしていません。</small>
      </>}
    </>}
  </section>;
}
