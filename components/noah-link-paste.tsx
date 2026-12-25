'use client';
/**
 * 「今のリンクをまとめて貼る」（W-eve-link-page-7）。貼った文は、ブラウザーの中で読む（lib/noah-link-paste.ts）。どこにも送らない。
 * 下書きは、「公開する」を押すまで、ページに出さない。別のタブへ移って戻っても消えないよう、このタブの中だけに置く。
 */
import { useId, useState } from 'react';
import { NOAH_LINK_PASTE_LIMIT, noahLinkPasteMerge, readNoahLinkPaste, type NoahLinkPaste } from '@/lib/noah-link-paste';
import { parseNoahProfileLinks, type NoahProfileLink } from '@/lib/noah-profile-links';
import { useNoahLocale } from './noah-locale';
import styles from './noah-link-page-editor.module.css';

const KEY = 'noah-link-paste-draft:';

function savedDraft(ownerScope: string): NoahProfileLink[] {
  try { return parseNoahProfileLinks(JSON.parse(window.sessionStorage.getItem(KEY + ownerScope) ?? '[]')) ?? []; } catch { return []; }
}

export default function NoahLinkPasteBox({ ownerScope, links, save }: {
  ownerScope: string; links: readonly NoahProfileLink[]; save: (links: NoahProfileLink[]) => Promise<boolean>;
}) {
  const { t } = useNoahLocale();
  const ids = useId();
  const [draft, setDraftState] = useState<NoahProfileLink[]>(() => savedDraft(ownerScope));
  const [open, setOpen] = useState(draft.length > 0);
  const [text, setText] = useState('');
  const [read, setRead] = useState<NoahLinkPaste | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  function setDraft(next: NoahProfileLink[]) {
    setDraftState(next);
    try {
      if (next.length) window.sessionStorage.setItem(KEY + ownerScope, JSON.stringify(next));
      else window.sessionStorage.removeItem(KEY + ownerScope);
    } catch { /* 置けない時も、この画面の下書きは残る。 */ }
  }

  async function publish() {
    if (busy) return;
    setError(''); setNotice('');
    const merged = noahLinkPasteMerge(links, draft);
    if (!merged) { setError('リンクは12個までです。下書きから外してください。'); return; }
    setBusy(true);
    try {
      if (await save(merged)) { setDraft([]); setRead(null); setText(''); setNotice('ページに出しました'); }
      else setError('保存できませんでした。');
    } catch { setError('保存できませんでした。'); }
    finally { setBusy(false); }
  }

  return <div className={styles.field}>
    <details className={styles.steps} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{t('今のリンクをまとめて貼る')}</summary>
      <div className={styles.field}>
        <label htmlFor={`${ids}-text`} className={styles.hint}>{t('今のページの、題と住所の並びを貼ってください。この端末の中で読み、「公開する」を押すまでページには出ません。')}</label>
        <textarea id={`${ids}-text`} className={styles.paste} dir="auto" rows={6} value={text} maxLength={NOAH_LINK_PASTE_LIMIT} spellCheck={false}
          placeholder={'Shop\nhttps://example.com/shop'} onChange={event => setText(event.target.value)} />
        <button type="button" className={styles.secondary} disabled={!text.trim() || busy} onClick={() => {
          const result = readNoahLinkPaste(text, [...links, ...draft]);
          setNotice(''); setError(''); setRead(result);
          setDraft([...draft, ...result.added]);
        }}>{t('下書きを作る')}</button>
        <div aria-live="polite">
          {read && read.added.length + read.repeated + read.over.length === 0 && <p className={styles.hint}>{t('リンクを読めませんでした。')}</p>}
          {read && read.repeated > 0 && <p className={styles.hint}>{t('同じ住所は1つにまとめました。')}</p>}
          {read && read.over.length > 0 && <><p className={styles.hint}>{t('リンクは12個までです。次のリンクは入りませんでした。')}</p>
            <ul className={styles.unread}>{read.over.map(link => <li key={link.url} dir="auto">{link.label}</li>)}</ul></>}
          {read && read.unread.length > 0 && <><p className={styles.hint}>{t('次の行は読めませんでした。')}</p>
            <ul className={styles.unread}>{read.unread.map((line, index) => <li key={index} dir="auto">{line}</li>)}</ul></>}
        </div>
        {draft.length > 0 && <>
          <p className={styles.label}>{t('下書き')}</p>
          <ol className={styles.pinned} data-link-draft>{draft.map(link => <li key={link.url}>
            <span><span dir="auto">{link.label}</span><small dir="ltr">{link.url}</small></span>
            <button type="button" className={styles.secondary} disabled={busy} aria-label={`${t('外す')}: ${link.label}`}
              onClick={() => { setNotice(''); setError(''); setDraft(draft.filter(item => item.url !== link.url)); }}>{t('外す')}</button>
          </li>)}</ol>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void publish()}>{t('公開する')}</button>
        </>}
      </div>
    </details>
    <p className={styles.notice} aria-live="polite">{notice && t(notice)}</p>
    {error && <p className={styles.error} role="alert">{t(error)}</p>}
  </div>;
}
