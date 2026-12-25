'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { RewardView, RewardWeights } from '@/lib/noah-reward-lens';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import styles from './noah-blueprint-levels.module.css';

type RewardSet = { id: string; name: string; weights: RewardWeights; revision: number };
type Reply = { open: true; selected: RewardSet; sets: RewardSet[]; presets: RewardSet[]; ownerScope: string; ranked: { id: string; label: string; scores: Partial<Record<RewardView, number | null>> }[] };
type RewardResponse = Reply | { open?: false; error?: string };
const LABEL: Record<RewardView, string> = {
  no_touch: '本人が触る回数', fast_first_yen: '最初の入金までの工程', already_connected: 'つないだAgent', registered: '済んだ登録',
  average_take: '平均の受け取り', low_cost: '計算量の少なさ', steady: 'くり返し', safe_terms: '売り場の決まり',
};

export default function NoahRewardLens() {
  const [view, setView] = useState<Reply>();
  const [id, setId] = useState('');
  const [parent, setParent] = useState('');
  const [name, setName] = useState('');
  const [weights, setWeights] = useState<RewardWeights>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/noah/reward-lens', { cache: 'no-store', signal: controller.signal })
      .then(async response => await response.json() as RewardResponse).then(data => {
        if (controller.signal.aborted || !data.open) return;
        setView(data);
        setId(data.selected.id);
        setName(data.selected.name);
        setWeights(data.selected.weights);
      })
      .catch(() => { if (!controller.signal.aborted) setError('見方の組を読み込めませんでした。'); });
    return () => controller.abort();
  }, []);

  function pick(set?: RewardSet) {
    setId(set?.id ?? '');
    setName(set?.name ?? '');
    setWeights(set?.weights ?? {});
  }

  async function submit(action: 'save' | 'use' | 'combine' | 'remove') {
    if (!view || busy) return;
    setBusy(true);
    setError('');
    const selected = [...view.sets, ...view.presets].find(set => set.id === id);
    const revision = selected?.revision ?? 0;
    const body = action === 'save' ? { action, id: revision ? id : '', revision, name, weights }
      : action === 'combine' ? { action, parentA: id, parentB: parent, name }
      : { action, id, revision };
    try {
      const response = await fetch('/api/noah/reward-lens', {
        method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope }, body: JSON.stringify(body),
      });
      const next = await response.json() as RewardResponse;
      if (!response.ok || !next.open || next.ownerScope !== view.ownerScope) {
        setError(!next.open && next.error ? next.error : '組を変更できませんでした。');
        return;
      }
      setView(next);
      pick(next.selected);
    } catch { setError('組を変更できませんでした。'); }
    finally { setBusy(false); }
  }

  if (!view) return error ? <output>{error}</output> : null;
  const sets = [...view.presets, ...view.sets];
  const measured = (Object.keys(LABEL) as RewardView[]).filter(key => view.ranked.some(item => item.scores[key] != null));
  return <section className={`${styles.notes} ${styles.rewardLens}`} aria-labelledby="reward-lens-title">
    <h2 id="reward-lens-title">Dove が取りに行く順</h2>
    <p><output>使用中の組は「{view.selected.name}」です。実績はまだ数えていません。</output></p>
    <fieldset className={styles.rewardFields} disabled={busy}>
      <legend>見方の組</legend>
      <label>組を選ぶ <select value={id} onChange={event => pick(sets.find(set => set.id === event.target.value))}>
        <option value="">新しい組</option>
        {sets.map(set => <option key={set.id} value={set.id}>{set.name}</option>)}
      </select></label>
      <div><label>組の名前 <input value={name} maxLength={40} onChange={event => setName(event.target.value)} /></label></div>
      {measured.map(key => <div key={key}><label>{LABEL[key]} {weights[key] ?? 0} <input type="range" min={0} max={5} step={1} value={weights[key] ?? 0} onChange={event => setWeights({ ...weights, [key]: Number(event.target.value) })} /></label></div>)}
      <div className={styles.rewardActions}>
      <button type="button" disabled={!name.trim()} onClick={() => void submit('save')}>組を保存する</button>
      <button type="button" disabled={!id} onClick={() => void submit('use')}>この組で取りに行く</button>
      <button type="button" disabled={!view.sets.some(set => set.id === id)} onClick={() => void submit('remove')}>組を削除する</button>
      </div>
      <div><label>合わせる組 <select value={parent} onChange={event => setParent(event.target.value)}>
        <option value="">選ぶ</option>
        {sets.filter(set => set.id !== id).map(set => <option key={set.id} value={set.id}>{set.name}</option>)}
      </select></label>
      <button type="button" disabled={!id || !parent || id === parent || !name.trim()} onClick={() => void submit('combine')}>2つの組を合わせる</button></div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <ol className={styles.rewardRanks}>{view.ranked.map(item => <li key={item.id}>
      <Link href={`/noah/review/business?id=${encodeURIComponent(item.id)}`}>{item.label}</Link>
      <dl>{measured.map(key => <div key={key}><dt>{LABEL[key]}</dt><dd>{item.scores[key] == null ? '未計測' : item.scores[key]?.toFixed(2)}</dd></div>)}</dl>
      {(item.scores.no_touch ?? 1) < 1 && <Link href="/noah/engineering#eve-compose">Eve で作る</Link>}
    </li>)}</ol>
  </section>;
}
