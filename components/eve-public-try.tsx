'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { evePublicTryChoice, evePublicTryDraft, evePublicTryHref, evePublicTrySpec, type EvePublicTryKey } from '@/lib/eve-public-try';
import styles from './noah-engineering-eve.module.css';

type Props = {
  tryKey: EvePublicTryKey;
  currentDraft: string;
  draftWasEdited: boolean;
  onHandoff?: (draft: string) => boolean;
  entryHref?: string;
};

function fixedTryLink(key: EvePublicTryKey) {
  if (typeof window === 'undefined') return evePublicTryHref(key);
  return new URL(evePublicTryHref(key), window.location.origin).toString();
}

function subscribeHydration() {
  return () => undefined;
}

function useHydrationReady() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setMounted(true), 0);
    return () => window.clearTimeout(timer);
  }, []);
  return useSyncExternalStore(subscribeHydration, () => mounted, () => false);
}

function RequestField({ draft, choice }: { draft: string | null; choice: ReturnType<typeof evePublicTryChoice> }) {
  return <div className={styles.publicTryCopyField}>
    <label htmlFor="eve-public-try-request">Eveへ渡す依頼文（必要ならタップして全選択）</label>
    <textarea id="eve-public-try-request" readOnly rows={7} value={draft ?? ''} placeholder="元メモと希望の条件を入れると、ここに依頼文が表示されます。"
      aria-label="Eveへ渡す依頼文" data-eve-copy-fallback onFocus={event => event.currentTarget.select()} />
    <dl className={styles.publicTryRequestMeta}>
      <div><dt>受け取るもの</dt><dd>{choice.receive}</dd></div>
      <div><dt>確かめること</dt><dd>{choice.check}</dd></div>
    </dl>
  </div>;
}

export default function EvePublicTry({ tryKey, currentDraft, draftWasEdited, onHandoff, entryHref }: Props) {
  const spec = evePublicTrySpec(tryKey);
  const hydrated = useHydrationReady();
  const [choiceId, setChoiceId] = useState(spec.choices[0]?.id ?? '');
  const [input, setInput] = useState(spec.input);
  const [condition, setCondition] = useState(spec.condition);
  const [notice, setNotice] = useState('');
  const [handedOff, setHandedOff] = useState(false);
  const [sampleRequestOpen, setSampleRequestOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const choice = evePublicTryChoice(tryKey, choiceId);
  const draft = evePublicTryDraft(tryKey, input, condition, choice.id);
  const shareLink = fixedTryLink(tryKey);
  const edited = input !== spec.input || condition !== spec.condition;
  const protectedDraft = !handedOff && (!!currentDraft.trim() || draftWasEdited);
  const canHandoff = !!draft && !protectedDraft && !handedOff && !!onHandoff;

  function changed() {
    setHandedOff(false);
    setNotice('');
  }

  function editedFieldChanged() {
    changed();
    setEditOpen(true);
  }

  function handoff() {
    if (!onHandoff) return;
    if (!draft) {
      setNotice('元メモと希望の条件を入力してください。空のままは引き継げません。');
      if (edited) setEditOpen(true); else setSampleRequestOpen(true);
      return;
    }
    if (protectedDraft) {
      setNotice('入力欄にある作業を守るため、上書きしません。');
      return;
    }
    if (onHandoff(draft)) {
      setHandedOff(true);
      setNotice('依頼文をEveの入力欄へ入れました。内容を確認してから送信してください。');
    } else setNotice('入力欄にある作業を守るため、上書きしません。');
  }

  async function copyText(value: string, success: string, failure: string, revealRequest = false) {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      if (revealRequest) { if (edited) setEditOpen(true); else setSampleRequestOpen(true); } else setLinkOpen(true);
      setNotice(failure);
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setNotice(success);
    } catch {
      if (revealRequest) { if (edited) setEditOpen(true); else setSampleRequestOpen(true); } else setLinkOpen(true);
      setNotice(failure);
    }
  }

  return <section className={styles.publicTry} data-eve-public-try={tryKey} aria-labelledby={`eve-public-try-${tryKey}`} aria-busy={!hydrated || undefined}>
    <header>
      <p className={styles.publicTryKicker}>Eveの使い方を一例で見る</p>
      <h2 id={`eve-public-try-${tryKey}`}>{spec.title}</h2>
      <p>{spec.description}</p>
    </header>

    {!hydrated && <output className={styles.publicTryNotice} aria-live="polite">準備中…</output>}

    {edited
      ? <div className={styles.publicTryEdited}>
          <strong>編集した依頼文</strong>
          <RequestField draft={draft} choice={choice} />
        </div>
      : <div className={styles.publicTryResult}>
          <strong>元のメモ</strong>
          <p className={styles.publicTrySource}>{spec.inputPreview}</p>
          <strong>仕上がりの例</strong>
          <p>{choice.example}</p>
          <small className={styles.publicTrySampleNote}>見本です。まだ送信していません</small>
        </div>}

    <fieldset className={styles.publicTryChoices} disabled={!hydrated}>
      <legend>{tryKey === 'work-note' ? '明日、何分使えそう？' : 'どんな操作で遊ぶ？'}</legend>
      <div>
        {spec.choices.map(option => <button key={option.id} type="button" aria-pressed={choice.id === option.id}
          onClick={() => { setChoiceId(option.id); changed(); }}>
          {option.label}
        </button>)}
      </div>
    </fieldset>

    <div className={styles.publicTryActions}>
      {entryHref && <button type="button" className={styles.primary} disabled={!hydrated || !draft} onClick={() => { if (draft) void copyText(draft, '依頼文をコピーしました。Eveの入力欄で確認してから使えます。', 'コピーできませんでした。依頼文を選んでコピーしてください。', true); }}>依頼文をコピー</button>}
      {entryHref
        ? <a href={entryHref} target="_blank" rel="noreferrer">Eveの入力欄で見本を確認</a>
        : <button type="button" className={styles.primary} disabled={!hydrated || !canHandoff} onClick={handoff}>Eveの入力欄へ引き継ぐ</button>}
      {!entryHref && <button type="button" disabled={!hydrated || !draft} onClick={() => { if (draft) void copyText(draft, '依頼文をコピーしました。Eveの入力欄で確認してから使えます。', 'コピーできませんでした。依頼文を選んでコピーしてください。', true); }}>依頼文をコピー</button>}
    </div>
    {entryHref && <p className={styles.note}>このリンクは固定見本だけをEveの入力欄で開きます。ここで編集した本文・条件は含まれないため、編集後は先に依頼文をコピーしてください。</p>}
    {notice && <output className={styles.publicTryNotice} aria-live="polite">{notice}</output>}
    {protectedDraft && !notice && <p className={styles.publicTryProtection}>入力欄に作業中の文があるため、既存の文を守って引き継ぎを止めています。</p>}

    {!edited && <details className={styles.publicTryDetails} open={sampleRequestOpen} onToggle={event => setSampleRequestOpen(event.currentTarget.open)}>
      <summary>Eveへ渡す依頼文を確認する</summary>
      <RequestField draft={draft} choice={choice} />
    </details>}

    <details className={styles.publicTryDetails} open={editOpen} onToggle={event => setEditOpen(event.currentTarget.open)}>
      <summary>自分のメモや希望を変える</summary>
      <div className={styles.publicTryFields}>
        <label>{spec.inputLabel}
          <textarea rows={4} maxLength={1000} readOnly={!hydrated} value={input} onChange={event => { setInput(event.target.value); editedFieldChanged(); }} />
        </label>
        <label>{spec.conditionLabel}
          <textarea rows={3} maxLength={500} readOnly={!hydrated} value={condition} onChange={event => { setCondition(event.target.value); editedFieldChanged(); }} />
        </label>
      </div>
    </details>

    <details className={styles.publicTryDetails} open={linkOpen} onToggle={event => setLinkOpen(event.currentTarget.open)}>
      <summary>見本リンクを再訪する</summary>
      <div className={styles.publicTryLink}>
        <label>編集内容はリンクに含みません
          <input readOnly value={shareLink} aria-label="再訪用の見本リンク" onFocus={event => event.currentTarget.select()} />
        </label>
        <button type="button" disabled={!hydrated} onClick={() => void copyText(shareLink, '見本リンクをコピーしました。編集内容はリンクに含まれません。', 'コピーできませんでした。上のリンクを選んでコピーしてください。')}>見本リンクをコピー</button>
      </div>
    </details>

    <details className={styles.publicTryDetails}>
      <summary>このページで行うこと</summary>
      <p className={styles.note}>固定見本から依頼文を作ります。ここでは送信・実行せず、入力欄へ渡した後に本人が内容を確認して送信します。</p>
    </details>
  </section>;
}
