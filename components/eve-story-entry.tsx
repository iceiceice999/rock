'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clapperboard, X } from 'lucide-react';
import type { NoahLocale } from '../lib/noah-i18n-core';
import css from './eve-story.module.css';

const labels: Record<NoahLocale, string> = {
  ja: '漫画・動画を作る', en: 'Comics & video (Japanese)', 'zh-CN': '漫画与视频（日语）',
  ko: '만화와 영상 (일본어)', es: 'Cómic y vídeo (japonés)', ar: 'قصص مصورة وفيديو (باليابانية)',
};

export function EveStoryEntry({ locale, disabled }: { locale: NoahLocale; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [Editor, setEditor] = useState<typeof import('./eve-story-editor').default>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('studio') !== '1' || url.searchParams.get('game') === '1') return;
    const timer = window.setTimeout(() => {
      url.searchParams.delete('studio');
      window.history.replaceState(window.history.state, '', url);
      setOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!open) return;
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
    void import('./eve-story-editor').then(module => setEditor(() => module.default)).catch(() => setFailed(true));
  }, [open]);
  const close = () => dialog.current?.close();
  return <>
    <button type="button" disabled={disabled} onClick={() => setOpen(true)}><Clapperboard size={17} aria-hidden="true"/>{labels[locale]}</button>
    {open && createPortal(<dialog lang="ja" dir="ltr" ref={dialog} aria-label="Eveの漫画・動画制作" className={css.dialog}
      onClose={() => { setOpen(false); setFailed(false); }}>
      {Editor ? <Editor close={close} /> : <div className={css.shell}>
        <button type="button" onClick={close}><X size={18}/>閉じる</button>
        <output>{failed ? '制作画面を開けませんでした。接続を確認して、もう一度お試しください。' : '制作画面を準備しています…'}</output>
      </div>}
    </dialog>, document.body)}
  </>;
}
