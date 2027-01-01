'use client';
import { useState } from 'react';
import type { EveCase } from '@/lib/eve-case';
import { eveArticleReview, eveArticleSheet, eveArticleSteps } from '@/lib/eve-article';
import styles from './eve-case.module.css';

const sample = '① 本の絵を押す｜よく使う施設\n② 中央図書館を選ぶ｜開館カレンダー\n③ 開館カレンダーを開く｜年と月\n④ 日付を選ぶ｜開館か休館';
function download(name: string, type: string, content: string) {
  const href = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

export default function EveArticle({ item, disabled }: { item: EveCase; disabled?: boolean }) {
  const [title, setTitle] = useState('');
  const [draft, setDraft] = useState('');
  const { chars, lines, checks } = eveArticleReview(item, draft);
  const { steps, issue } = eveArticleSteps(draft);
  const sheet = eveArticleSheet(title, draft);
  return <details className={styles.note}>
    <summary>記事を点検する・手順書を作る</summary>
    <p>公開してよい自作の文だけを使います。個人情報や依頼者の非公開資料は入れないでください。</p>
    <div className={styles.draft}>
      {!draft && !title && <button type="button" disabled={disabled} onClick={() => {
        setTitle('図書館の休館日を調べる（架空のアプリ）');
        setDraft(sample);
      }}>例で試す</button>}
      <label>手順書の題（32文字まで）
        <input maxLength={32} disabled={disabled} value={title} onChange={e => setTitle(e.target.value)} />
      </label>
      <label>原稿か、操作と結果のメモ
        <textarea rows={7} maxLength={30000} disabled={disabled} value={draft} placeholder="例　日付を選ぶ｜開館か休館" onChange={e => setDraft(e.target.value)} />
      </label>
      <output>本文 {chars.toLocaleString('ja-JP')}字・{lines}行</output>
      <small>行頭に「# 」などがある見出し、空白、空行は除きます。内容の正しさと納品条件は別に確認してください。</small>
      {checks.length > 0 && <ul>{checks.map(c => <li key={c.label}>{c.ok ? '一致' : '要修正'}　{c.label}</li>)}</ul>}
      <button type="button" disabled={disabled || !chars} onClick={() => download('article.txt', 'text/plain', draft)}>原稿を保存</button>
      {issue ? <small>{issue}</small> : <>
        <ol>{steps.map((s, index) => <li key={index}>{s.action} → {s.result}</li>)}</ol>
        {!title.trim() && <small>手順書の題を入れてください。</small>}
        <button type="button" disabled={disabled || !sheet} onClick={() => sheet && download('guide.html', 'text/html', sheet)}>手順書と記入用紙を保存</button>
        <small>保存したファイルをブラウザで開いて、A4で印刷できます。記事にはない操作が必要か、最後に一度試してください。</small>
      </>}
      {(title || draft) && <button type="button" disabled={disabled} onClick={() => { setDraft(''); setTitle(''); }}>試作の入力を消す</button>}
    </div>
  </details>;
}
