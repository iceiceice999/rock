'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Table2 } from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import { noahReplaceUrl } from '@/lib/noah-back-navigation';

const EveCloudWork = dynamic(() => import('./eve-cloud-work'));

type Open = { chat: string; jobId?: string; request?: string; hidden?: boolean };
const workHash = /^#eve-work(?:=([a-f\d-]{36}))?$/i;

// A question about prices can still go through the regular composer. Only a direct
// comparison request opens the local review, without submitting text or starting work.
function wantsComparison(text: string) {
  return /月額|月払い|料金|価格/.test(text) && /前回|先月|差額|csv/i.test(text) &&
    /比較して|比べて|調べて|差額を.{0,12}(?:出して|返して)|一覧にして/.test(text) &&
    !/どうやって|方法|作り方|[?？]|エージェント|agent/i.test(text);
}

export function useEveCloudWork(chat: { id: string; owner: string } | null, draft: string) {
  const { t } = useNoahLocale();
  const [state, setState] = useState<Open>();
  const button = useRef<HTMLButtonElement>(null);
  const chatId = chat?.id;
  const current = state?.chat === chatId ? state : undefined;
  useEffect(() => {
    if (!chatId) return;
    function reveal() {
      const match = window.location.hash.match(workHash);
      if (chatId && match) setState({ chat: chatId, jobId: match[1] });
    }
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, [chatId]);
  function close() {
    setState(last => last && { ...last, hidden: true });
    if (workHash.test(window.location.hash)) noahReplaceUrl(window.location.pathname + window.location.search);
    button.current?.focus();
  }
  function openForRequest() {
    if (!chatId || !wantsComparison(draft) || (current?.hidden && current.request === draft)) return false;
    if (current && !current.hidden) {
      if (current.request !== draft) return false;
      document.getElementById('eve-work')?.focus();
    } else setState({ chat: chatId, request: draft });
    return true;
  }
  const open = !!current && !current.hidden;
  return {
    openForRequest,
    trigger: <button ref={button} type="button" aria-controls="eve-work" aria-expanded={open} disabled={!chat}
      onClick={() => {
        if (!chat) return;
        if (open) close();
        else setState(current ? { ...current, hidden: false } : { chat: chat.id, request: draft });
      }}>
      <Table2 size={16} aria-hidden />{t('料金を比較')}
    </button>,
    panel: chat && current && <EveCloudWork key={chat.owner + chat.id + (current.jobId ?? '')} owner={chat.owner} chatId={chat.id} open={open}
      request={current.request ?? ''} initialJobId={current.jobId} onClose={close} />,
  };
}
