'use client';
import { useEffect, useState } from 'react';
import { eveBuildMessages, evePersonalPlan } from '@/lib/eve-personal-build';
import { mcpBuildResult, type McpChoice, type McpBuild } from '@/lib/eve-model-source';
import type { EveChatPlan } from '@/lib/eve-chat';
import type { NoahAskItem } from '@/lib/noah-ask-view';
import { NoahAskForm } from './noah-ask';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

export function McpBuildReview({ choice, plan, save, disabled, onChanged }: {
  choice: McpChoice; plan: EveChatPlan; save: (askId: string) => void; onChanged: () => void; disabled: boolean;
}) {
  const { t } = useNoahLocale();
  const { connection, owner, host, tool, field } = choice;
  const [askId, setAskId] = useState('');
  const [result, setResult] = useState<McpBuild>();
  const [status, setStatus] = useState<'waiting' | 'retry' | 'failed'>('waiting');
  const [attempt, setAttempt] = useState(0);
  const [confirmed] = useState(() => new Set<string>());
  useEffect(() => {
    if (!askId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = Date.now();
    async function read() {
      try {
        const response = await fetch('/api/noah/ask/' + encodeURIComponent(askId), {
          cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        const ask = await response.json() as NoahAskItem & { ownerScope: string };
        if (controller.signal.aborted) return;
        if (!response.ok || ask.ownerScope !== owner || ask.id !== askId || ask.connectionId !== connection.id ||
            ask.tool !== tool.name || ask.host !== host) throw Error();
        if (ask.state === 'queued' || ask.state === 'running') {
          const age = Date.now() - start;
          if (age > 90000) throw Error();
          timer = setTimeout(read, age < 5000 ? 600 : 2500);
          return;
        }
        const build = mcpBuildResult(ask, askId);
        if (build) setResult(build);
        else setStatus('failed');
      } catch { if (!controller.signal.aborted) setStatus('retry'); }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [askId, attempt, connection.id, owner, host, tool.name]);
  const design = evePersonalPlan(plan);
  if (!design) return <p role="alert">{t('設計案を確認してください。')}</p>;
  if (result) return <div>
    <p>{t('保存する手順を確認してください。')}</p>
    <pre className={styles.mcpResult}>{result.instructions}</pre>
    <button type="button" className={styles.primary} disabled={disabled} onClick={() => save(result.askId)}>{t('この手順で自分用Agentを作る')}</button>
  </div>;
  if (askId) return <div aria-live="polite">
    {status === 'waiting' && <output>{t('MCPからの返答を待っています…')}</output>}
    {status === 'retry' && <button type="button" onClick={() => { setStatus('waiting'); setAttempt(n => n + 1); }}>{t('送信せずに結果を再確認')}</button>}
    {status === 'failed' && <><p>{t('保存できる手順がありません。900文字以内のテキストで依頼してください。')}</p>
      <button type="button" onClick={() => { confirmed.clear(); setAskId(''); setStatus('waiting'); }}>{t('依頼を編集する')}</button></>}
  </div>;
  const input = eveBuildMessages(design).map(m => m.content).join('\n') + '\nReturn only the procedure, within 900 characters.';
  return <div>
    <p className={styles.note}>{t('送信先')} · {host} / {tool.name} · {t('設計案と指示を確認してから依頼してください。')}</p>
    <NoahAskForm connectionId={connection.id} ownerScope={owner} agentId={connection.agentId} agentName={connection.name}
      host={host} tool={{ ...tool, needsConfirm: true }} titled={false} confirmedHere={confirmed}
      starter={{ host, tool: tool.name, field, input, headline: '', summary: '' }}
      onAsked={setAskId} onChanged={onChanged} />
  </div>;
}
