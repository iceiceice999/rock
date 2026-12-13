'use client';
import { useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { eveManualModel } from '@/lib/eve-personal-build';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

export function LocalModelTrial({ owner, digest }: { owner: string; digest: string }) {
  const { t } = useNoahLocale();
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState('');
  const [pending, setPending] = useState<AbortController>();
  useEffect(() => () => pending?.abort(), [pending]);
  async function run() {
    if (pending || !text.trim()) return;
    const request = new AbortController();
    setPending(request);
    setAnswer('');
    try {
      const response = await fetch('/__noah/models/trial', {
        method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner },
        body: JSON.stringify({ model: eveManualModel, digest, prompt: text.trim() }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(65000)]),
      });
      const data = await response.json() as { ownerScope?: string; answer?: string };
      if (!response.ok || data.ownerScope !== owner || !data.answer) throw Error();
      if (!request.signal.aborted) setAnswer(data.answer);
    } catch {
      if (!request.signal.aborted) setAnswer(t('返答を確認できません。このMacの接続とモデルの準備状態を確認してください。'));
    } finally { setPending(undefined); }
  }
  return <div className={styles.modelConfirm}>
    <small>{t('試す文章はこのMacだけで処理します。会話には保存しません。')}</small>
    <textarea rows={2} aria-label={t('試す文章')} placeholder={t('短い文章を入力')} maxLength={200} value={text}
      disabled={!!pending} onChange={event => { setText(event.target.value); setAnswer(''); }} />
    {pending ? <button type="button" onClick={() => pending.abort()}>{t('停止')}</button> :
      <button type="button" disabled={!text.trim()} onClick={() => void run()}>{t('このMacで試す')}</button>}
    <output className={styles.mcpResult}>{pending ? t('生成中…') : answer}</output>
  </div>;
}
