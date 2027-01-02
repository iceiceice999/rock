'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Clapperboard, X } from 'lucide-react';
import type { NoahLocale } from '../lib/noah-i18n-core';
import css from './eve-story.module.css';

const labels: Record<NoahLocale, string> = {
  ja: '漫画・動画を作る', en: 'Comics & video (Japanese)', 'zh-CN': '漫画与视频（日语）',
  ko: '만화와 영상 (일본어)', es: 'Cómic y vídeo (japonés)', ar: 'قصص مصورة وفيديو (باليابانية)',
};

const creatorLabels: Record<NoahLocale, string> = {
  ja: '作品と仕事', en: 'Works & jobs (Japanese)', 'zh-CN': '作品与工作（日语）',
  ko: '작품과 일 (일본어)', es: 'Obras y encargos (japonés)', ar: 'الأعمال والطلبات (باليابانية)',
};

export function EveStoryEntry({ locale, disabled }: { locale: NoahLocale; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<'studio' | 'creator' | null>(null);
  const [Operations, setOperations] = useState<typeof import('./eve-creator-operations').default>();
  const [Editor, setEditor] = useState<typeof import('./eve-story-editor').default>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    const creator = url.searchParams.get('creator') === '1';
    if ((!creator && url.searchParams.get('studio') !== '1') || url.searchParams.get('game') === '1') return;
    const timer = window.setTimeout(() => {
      url.searchParams.delete('studio');
      url.searchParams.delete('creator');
      window.history.replaceState(window.history.state, '', url);
      setOpen(creator ? 'creator' : 'studio');
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!open) return;
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
    let live = true;
    if (open === 'creator') void import('./eve-creator-operations').then(module => {
      if (live) setOperations(() => module.default);
    }).catch(() => { if (live) setFailed(true); });
    else void import('./eve-story-editor').then(module => { if (live) setEditor(() => module.default); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [open]);
  const close = () => dialog.current?.close();
  const View = open === 'creator' ? Operations : Editor;
  return <>
    <button type="button" disabled={disabled} onClick={() => setOpen('studio')}><Clapperboard size={17} aria-hidden="true"/>{labels[locale]}</button>
    <button type="button" disabled={disabled} onClick={() => setOpen('creator')}><BookOpen size={17} aria-hidden="true"/>{creatorLabels[locale]}</button>
    {open && createPortal(<dialog lang="ja" dir="ltr" ref={dialog} aria-label={open === 'creator' ? '作品と仕事' : 'Eveの漫画・動画制作'} className={css.dialog}
      onClose={() => { setOpen(null); setFailed(false); }}>
      {View ? <View close={close} /> : <div className={css.shell}>
        <button type="button" onClick={close}><X size={18}/>閉じる</button>
        <output>{failed ? '制作画面を開けませんでした。接続を確認して、もう一度お試しください。' : '制作画面を準備しています…'}</output>
      </div>}
    </dialog>, document.body)}
  </>;
}
