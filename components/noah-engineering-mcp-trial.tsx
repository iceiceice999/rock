'use client';
import { useEffect, useState } from 'react';
import type { NoahReadyConnection } from '@/lib/noah-ready-view';
import NoahAsk from './noah-ask';
import NoahConnectButton from './noah-connect-button';
import NoahDetailDelivery, { noahAgentDelivery } from './noah-detail-delivery';
import { useNoahLocale } from './noah-locale';
import NoahWorkList from './noah-work-list';
import styles from './noah-agent-catalog.module.css';

type Match = { id: string; name: string; connection: NoahReadyConnection | null };
/** その Agent の詳細の返事のうち、「何がどこに届くか」の式が読む所。読めなかった時は null（画面は「まだ分からない」と出す）。 */
type DeliverySource = Parameters<typeof noahAgentDelivery>[0];
type Lookup = { status: 'loading' | 'unlisted' } | { status: 'error'; message: string } | { status: 'ready'; match: Match; source: DeliverySource | null };
/** 詳細の返事を待つ長さ。届かない時は、待たずに「まだ分からない」と出して、試す所を開ける。 */
const DELIVERY_WAIT_MS = 6000;

export default function NoahEngineeringMcpTrial({ id, ownerScope }: { id: string; ownerScope: string }) {
  const { t, locale } = useNoahLocale();
  const [lookup, setLookup] = useState<Lookup>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0), [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch('/api/noah/intake?' + new URLSearchParams({ engineeringAgent: id }), { signal: controller.signal, cache: 'no-store' });
        if (controller.signal.aborted) return;
        if (res.status === 404) { setLookup({ status: 'unlisted' }); return; }
        const data = await res.json() as { ownerScope?: string; match?: Match | null; error?: string };
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error(data.error || '接続できる道具を確認できませんでした。');
        if (data.ownerScope !== ownerScope) throw new Error('アカウントが変わりました。Agentを選び直してください。');
        if (!data.match) { setLookup({ status: 'unlisted' }); return; }
        // つなぐ前に出す「何がどこに届くか」（R-noah-detail-04）は、その Agent の詳細と同じ返事から読む。読めなくても、試す事は止めない。
        // もうつながっている人には出さないので、読まない（待たせない）。
        let source: DeliverySource | null = null;
        if (data.match.connection?.state !== 'connected') try {
          const detail = await fetch('/api/noah/intake?' + new URLSearchParams({ id: data.match.id }), { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(DELIVERY_WAIT_MS)]), cache: 'no-store' });
          const body = await detail.json() as DeliverySource | null;
          if (detail.ok && body?.id === data.match.id) source = body;
        } catch { /* 読めない時は「まだ分からない」と出す。 */ }
        if (controller.signal.aborted) return;
        setLookup({ status: 'ready', match: data.match, source });
      } catch (err) {
        if (!controller.signal.aborted) setLookup({ status: 'error', message: err instanceof Error ? err.message : '接続できる道具を確認できませんでした。' });
      }
    })();
    return () => controller.abort();
  }, [id, ownerScope, attempt]);
  if (lookup.status === 'loading') return <output>Noahで使える道具を確認しています…</output>;
  if (lookup.status === 'error') return <p role="alert">{lookup.message} <button onClick={() => { setLookup({ status: 'loading' }); setAttempt(n => n + 1); }}>確認し直す</button></p>;
  if (lookup.status !== 'ready') return <p>この接続先は、今は接続の確認まで試せます。Noahで入力を送るには、接続先と道具の掲載・確認が必要です。</p>;
  const { match, source } = lookup;
  return <section className={styles.notice} aria-label="MCPの試行">
    <h2>道具に入力して試す</h2>
    <p>{match.name}</p>
    {/* 文は、その Agent の詳細と同じ式から読む。成果は、この画面の下の一覧と、ホームのタイムラインに届く。 */}
    {match.connection?.state !== 'connected' && <NoahDetailDelivery info={noahAgentDelivery(source ?? { id: match.id }, { locale, t })} />}
    <NoahConnectButton agentId={match.id} listed signedIn ownerScope={ownerScope} connection={match.connection} askAs="none"
      onChange={connection => setLookup({ status: 'ready', match: { ...match, connection }, source })} />
    {match.connection?.state === 'connected' && <NoahAsk key={match.connection.id} agentId={match.id} agentName={match.name}
      connectionId={match.connection.id} ownerScope={ownerScope} onUnusable={() => setLookup({ status: 'error', message: '接続が変わりました。最新の状態を確認してください。' })}
      onAsked={() => setRefresh(n => n + 1)} />}
    <div id="noah-agent-work" tabIndex={-1} style={{ scrollMarginTop: 88 }}><NoahWorkList agentId={match.id} agentName={match.name} ownerScope={ownerScope} refresh={refresh} /></div>
  </section>;
}
