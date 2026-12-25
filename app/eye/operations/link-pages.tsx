'use client';
/** リンクのページの市場の数（W-eve-link-page-8）。運営の人でない時・読めない時の案内は、上の「運転」が出すので、ここは何も出さない。 */
import { useEffect, useState } from 'react';
import type { NoahLinkMarketWeek } from '@/lib/noah-link-market';
import styles from '../eye.module.css';

export default function EyeLinkPages() {
  const [state, setState] = useState<{ kind: 'hidden' | 'error' } | { kind: 'ready'; weeks: NoahLinkMarketWeek[] | null }>({ kind: 'hidden' });
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/noah/link-page/market', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (response.status === 401 || response.status === 403) return;
      if (!response.ok) throw Error('market');
      const { weeks } = await response.json() as { weeks: NoahLinkMarketWeek[] | null };
      if (!controller.signal.aborted) setState({ kind: 'ready', weeks });
    }).catch(() => { if (!controller.signal.aborted) setState({ kind: 'error' }); });
    return () => controller.abort();
  }, []);
  if (state.kind === 'hidden') return null;
  return <section className={styles.linkPages} aria-labelledby="eye-link-pages">
    <h2 id="eye-link-pages">リンクのページ</h2>
    {state.kind === 'error' && <p role="alert">数を読み込めませんでした。画面を更新してください。</p>}
    {state.kind === 'ready' && !state.weeks && <p>数は準備中です。</p>}
    {state.kind === 'ready' && state.weeks && <>
      <table>
        <thead><tr><th scope="col">週の始まり</th><th scope="col">作られた</th><th scope="col">外から開かれた</th><th scope="col">Agentが使われた</th></tr></thead>
        <tbody>{state.weeks.map(row => <tr key={row.week}>
          <th scope="row">{row.week.slice(5).replace('-', '/')}</th><td>{row.made}</td><td>{row.opened}</td><td>{row.used ?? '準備中'}</td>
        </tr>)}</tbody>
      </table>
      <p>どれもページの数です。持ち主が自分で開いた分と使った分は入りません。「作られた」は、数え始めた後に初めて名前を決めたページです。</p>
    </>}
  </section>;
}
