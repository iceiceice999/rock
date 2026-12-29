'use client';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Share2, PanelsTopLeft, MessageCircle, Copy } from 'lucide-react';
import { EVE_HOME_HREF } from '@/lib/eve-home-href';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import { useNoahLocale } from './noah-locale';
import styles from './eve-social-actions.module.css';

const link = NOAH_PUBLIC_ORIGIN + EVE_HOME_HREF;
const tools = [
  ['返信案', '次の投稿への返信を、短く丁寧な文で3案書いてください。'],
  ['投稿の推敲', '次の投稿の事実関係を変えずに、読みやすく整えてください。'],
  ['要約', '次の投稿の要点を3つ以内にまとめてください。'],
];

const subscribe = () => () => {};
const inSmallWindow = () => window.location.hash === '#eve-sns' || window.name === 'eve-social-tools';

export default function EveSocialActions({ disabled, onDraft, children }: {
  children?: ReactNode;
  disabled: boolean; onDraft: (instruction: string, choices: string[]) => void;
}) {
  const { t } = useNoahLocale();
  const mini = useSyncExternalStore(subscribe, inSmallWindow, () => false);
  const [expanded, setOpen] = useState<boolean>();
  const open = expanded ?? mini;
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState(false);
  async function share(copyOnly: boolean) {
    setManual(false);
    setNotice('');
    if (!copyOnly && navigator.share) {
      try { await navigator.share({ title: 'Eve', url: link }); return; }
      catch (error) { if (error instanceof Error && error.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(link);
      setNotice(t('エヴァのリンクをコピーしました。会話は含まれません。'));
    } catch { setManual(true); }
  }
  return <div className={styles.wrap}>
    <div className={styles.row}>
      {children}
      <button type="button" aria-expanded={open} aria-controls="eve-social-panel" onClick={() => setOpen(!open)}>
        <MessageCircle size={16} aria-hidden />{t('SNSで使う')}
      </button>
      <button type="button" onClick={() => void share(false)}><Share2 size={16} aria-hidden />{t('エヴァを共有')}</button>
    </div>
    <output>{notice}</output>
    {manual && <input aria-label={t('共有リンク')} readOnly value={link} onFocus={e => e.target.select()} />}
    <div id="eve-social-panel" hidden={!open} className={styles.panel}>
      <p>{t('下の相談欄に投稿を貼り付けて、やりたいことを選んでください。送信前に編集できます。')}</p>
      <div className={styles.row}>
        {tools.map(([label, instruction]) => <button key={label} type="button" disabled={disabled}
          onClick={() => onDraft(t(instruction), tools.map(item => t(item[1])))}>{t(label)}</button>)}
      </div>
      <div className={styles.row}>
        <a href="/noah/engineering?personal=list" target="_blank" rel="noopener">{t('自分のAgentを使う')}</a>
        <a href="/noah/sns" target="_blank" rel="noopener">{t('SNSの接続・自動返信')}</a>
        <a href="/noah/inbox" target="_blank" rel="noopener">{t('受け取り箱')}</a>
      </div>
      <div className={styles.row}>
        {!mini && <button type="button" onClick={() => {
          const popup = window.open(EVE_HOME_HREF + '?eveStart=new#eve-sns', '_blank', 'popup,width=480,height=740');
          if (popup) { popup.name = 'eve-social-tools'; popup.opener = null; }
          else setNotice(t('小窓を開けませんでした。この画面で続けられます。'));
        }}><PanelsTopLeft size={16} aria-hidden />{t('小窓で新規相談')}</button>}
        <button type="button" onClick={() => void share(true)}><Copy size={16} aria-hidden />{t('共有リンクをコピー')}</button>
      </div>
    </div>
  </div>;
}
