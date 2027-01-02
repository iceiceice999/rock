'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Clapperboard, X } from 'lucide-react';
import type { NoahLocale } from '../lib/noah-i18n-core';
import type { StoryAccess } from '../lib/eve-story-cloud';
import type { CreatorDesk } from './eve-creator-desk';
import css from './eve-story.module.css';

const labels: Record<NoahLocale, string> = {
  ja: '漫画・動画を作る', en: 'Comics & video (Japanese)', 'zh-CN': '漫画与视频（日语）',
  ko: '만화와 영상 (일본어)', es: 'Cómic y vídeo (japonés)', ar: 'قصص مصورة وفيديو (باليابانية)',
};

const creatorLabels: Record<NoahLocale, string> = {
  ja: '作品と仕事', en: 'Works & jobs (Japanese)', 'zh-CN': '作品与工作（日语）',
  ko: '작품과 일 (일본어)', es: 'Obras y encargos (japonés)', ar: 'الأعمال والطلبات (باليابانية)',
};

export function storyRequest(text:string) {
  const request = text.trim();
  return request.length <= 280 && /漫画|マンガ|まんが|短編動画|動画|アニメ/.test(request)
    && /(?:作って|つくって|作成して|描いて|書いて|動画にして|漫画にして|制作して|生成して|作りたい|にして)(?:ください|ほしい|くれる)?(?:[。！!、\s]|$)/.test(request);
}

export function EveStoryEntry({ locale, disabled, brief, trigger, access, desk }: {
  desk:CreatorDesk;
  locale: NoahLocale; disabled: boolean; brief?:string; access?:StoryAccess; trigger?: {current:HTMLButtonElement | null};
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<'studio' | 'creator' | null>(null);
  const [Operations, setOperations] = useState<typeof import('./eve-creator-operations').default>();
  const [Editor, setEditor] = useState<typeof import('./eve-story-editor').default>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    const creator = url.searchParams.get('creator') === '1';
    if ((!creator && url.searchParams.get('studio') !== '1') || url.searchParams.get('game') === '1') return;
    if (creator && !desk.ready) return;
    const timer = window.setTimeout(() => {
      url.searchParams.delete('studio');
      url.searchParams.delete('creator');
      window.history.replaceState(window.history.state, '', url);
      setOpen(creator ? 'creator' : 'studio');
    }, 0);
    return () => window.clearTimeout(timer);
  }, [desk.ready]);
  useEffect(() => {
    if (!desk.request || open) return;
    const timer=window.setTimeout(()=>setOpen('creator'),0);
    return ()=>window.clearTimeout(timer);
  }, [desk.request, open]);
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

  return <>
    <button type="button" ref={trigger} disabled={disabled} onClick={() => setOpen('studio')}><Clapperboard size={17} aria-hidden="true"/>{labels[locale]}</button>
    <button type="button" disabled={disabled} onClick={() => setOpen('creator')}><BookOpen size={17} aria-hidden="true"/>{creatorLabels[locale]}{desk.book.draft.title || desk.waiting.length ? ' · '+(desk.waiting.length+Number(!!desk.book.draft.title)) : ''}</button>
    {open && createPortal(<dialog lang="ja" dir="ltr" ref={dialog} aria-label={open === 'creator' ? '作品と仕事' : 'Eveの漫画・動画制作'} className={css.dialog}
      onClose={() => { desk.open(false); setOpen(null); setFailed(false); }}>
      {open==='creator' && Operations && desk.ready ? <Operations key={desk.owner} desk={desk} close={close} /> :
        open==='studio' && Editor ? <Editor capture={desk.ready?desk.capture:undefined} initialBrief={brief} access={access} close={close} /> : <div className={css.shell}>
        <button type="button" onClick={close}><X size={18}/>閉じる</button>
        <output>{failed ? '制作画面を開けませんでした。接続を確認して、もう一度お試しください。' : '制作画面を準備しています…'}</output>
      </div>}
    </dialog>, document.body)}
  </>;
}
