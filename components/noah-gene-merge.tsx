'use client';
/**
 * 「ほかの Agent と合わせる」（W-noah-gene-3。R-noah-gene-02・03）。Agent の詳細の家系図の「親」の近くと、Eve の相談の画面に置く。新しいページは作らない。
 * 流れ: 押す → 相手を 1 つ選ぶ（base が無い時は 2 つ）→ 両方から受け継ぐ物を 1 画面で見る → 「生む」。
 * - 設定 NOAH_GENE_MERGE が閉じている時は、置く側がこの部品を渡さない。押すまで、何も読まない。
 * - 「生む」の番号は、2 つを選んだ時に 1 つ決める。押し直しても同じ番号を送るので、Agent は 1 つ。
 * - 押した物が消える段では、focus を見出し（閉じた時は入口）へ移す。名前は、右から左の言葉でも並びが崩れないように、1 つずつ分ける（bdi）。
 * - 選べない Agent は、押せない形で理由を出す。作者の内部の番号は、入口が返さない。
 */
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import type { NoahGeneBorn, NoahGeneChoice, NoahGenePreview } from '@/lib/noah-gene-api';
import type { NoahGeneUnit } from '@/lib/noah-gene';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-gene-merge.module.css';

type Picked = { key: string; name: string };
type Reply = { ownerScope?: string; error?: string; choices?: NoahGeneChoice[]; baseReason?: string; preview?: NoahGenePreview; birth?: NoahGeneBorn };
const FAILED = '今は合わせられません。少し待ってから、もう一度押してください。';

async function ask(query: Record<string, string>, init?: RequestInit): Promise<Reply> {
  const search = new URLSearchParams(query).toString();
  const response = await fetch(`/api/noah/gene${search ? `?${search}` : ''}`, { cache: 'no-store', ...init });
  const body = await response.json().catch(() => null) as Reply | null;
  if (!response.ok || !body) throw Error(body?.error ?? FAILED);
  return body;
}

function Units({ units }: { units: readonly NoahGeneUnit[] }) {
  return <ul>{units.map((unit, n) => <li key={n}><strong><bdi>{unit.role}</bdi></strong><span><bdi>{unit.output}</bdi></span></li>)}</ul>;
}

export default function NoahGeneMerge({ base }: { base?: Picked }) {
  const { t, locale } = useNoahLocale();
  const id = useId(), turn = useRef(0), birthId = useRef<string | null>(null), scope = useRef<string | null>(null);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [query, setQuery] = useState(''), [picked, setPicked] = useState<Picked[]>(base ? [base] : []);
  const [choices, setChoices] = useState<NoahGeneChoice[] | null>(null), [refused, setRefused] = useState(''), [preview, setPreview] = useState<NoahGenePreview | null>(null), [birth, setBirth] = useState<NoahGeneBorn | null>(null);

  const step = !open ? 'closed' : birth ? 'done' : picked.length, shown = useRef(step);
  const heading = useRef<HTMLHeadingElement>(null), entry = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    (step === 'closed' ? entry : heading).current?.focus();
  }, [step]);

  /** 1 つずつ聞く。後から聞いた物だけを、画面に入れる。 */
  async function run(work: () => Promise<() => void>) {
    const mine = ++turn.current;
    setBusy(true); setError('');
    try {
      const done = await work();
      if (mine === turn.current) done();
    } catch (reason) {
      if (mine === turn.current) setError(reason instanceof Error && reason.message && !(reason instanceof TypeError) ? reason.message : FAILED);
    } finally { if (mine === turn.current) setBusy(false); }
  }
  const find = (words: string, held: readonly Picked[]) => run(async () => {
    const reply = await ask({ ...(words.trim() ? { q: words.trim() } : {}), ...(held[0] ? { with: held[0].key } : {}) });
    return () => { scope.current = reply.ownerScope ?? null; setChoices(reply.choices ?? []); setRefused(reply.baseReason ?? ''); };
  });
  const look = (pair: readonly Picked[]) => run(async () => {
    const reply = await ask({ a: pair[0].key, b: pair[1].key });
    return () => { scope.current = reply.ownerScope ?? null; setPreview(reply.preview ?? null); };
  });
  function start() { setOpen(true); void find('', picked); }
  function restart() {
    const first = base ? [base] : [];
    birthId.current = null;
    setPicked(first); setPreview(null); setBirth(null); setChoices(null); setQuery('');
    void find('', first);
  }
  function choose(choice: Picked) {
    const next = [...picked, { key: choice.key, name: choice.name }];
    setPicked(next); setQuery(''); setChoices(null);
    if (next.length < 2) { void find('', next); return; }
    birthId.current = crypto.randomUUID();
    void look(next);
  }
  const give = () => run(async () => {
    const reply = await ask({}, { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope.current ?? '' },
      body: JSON.stringify({ birthId: birthId.current, parents: picked.map((parent) => parent.key), confirm: true }) });
    return () => setBirth(reply.birth ?? null);
  });

  if (!open) return <div className={styles.entry} data-noah-gene-merge=""><button ref={entry} type="button" className={styles.secondary} onClick={start}>{t('ほかの Agent と合わせる')}</button></div>;
  const pair = picked.length === 2;
  return <section className={styles.box} aria-labelledby={id} lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} data-noah-gene-merge="">
    <h4 id={id} ref={heading} tabIndex={-1}>{t('ほかの Agent と合わせる')}</h4>
    {picked.length > 0 && <p className={styles.pair}>{picked.map((parent, n) => <Fragment key={parent.key}>{n > 0 && ' × '}<bdi>{parent.name}</bdi></Fragment>)}</p>}
    {birth ? <output className={styles.done}>
      <p>{t('「{name}」の設計が 1 つできました。親の 2 つは、そのまま残っています。まだ公開していません。', { name: `\u2068${birth.name}\u2069` })}</p>
      <a className={styles.primary} href={birth.href}>{t('設計を開く')}</a>
    </output> : pair ? <>
      {preview && <>
        <p>{t('Eve が、両方から次の物を受け継ぎます。')}</p>
        <div className={styles.parents}>{preview.parents.map((parent) => <div key={parent.key} className={styles.parent}>
          <h5><bdi>{parent.name}</bdi></h5>
          {parent.scope === 'part' && <p className={styles.muted}>{t('使ってよい範囲が分からないので、名前だけを使います。説明やコードは写しません。')}</p>}
          <Units units={parent.units} />
          {parent.resting.length > 0 && <details><summary>{t('今回は使わない物: {count}', { count: parent.resting.length })}</summary><Units units={parent.resting} /></details>}
        </div>)}</div>
        {preview.parents.some((parent) => parent.private) && <p>{t('自分だけの Agent の名前と中身が、新しい設計に入ります。公開する前に、名前と説明を確かめてください。')}</p>}
        <p className={styles.muted}>{t('「生む」を押すと、設計の下書きが 1 つできます。親の Agent は変わりません。')}</p>
      </>}
      <div className={styles.row}>
        {preview ? <button type="button" className={styles.primary} disabled={busy} onClick={() => void give()}>{t('生む')}</button>
          : error && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void look(picked)}>{t('読み直す')}</button>}
        <button type="button" className={styles.secondary} disabled={busy} onClick={restart}>{t('相手を選び直す')}</button>
      </div>
    </> : refused ? <p className={styles.reason}>{t(refused)}</p> : <>
      <p>{t(picked.length ? '相手を 1 つ選んでください。' : '合わせる Agent を 2 つ、1 つずつ選んでください。')}</p>
      <search><form className={styles.row} onSubmit={(event) => { event.preventDefault(); void find(query, picked); }}>
        <label className={styles.field} htmlFor={`${id}-q`}><span>{t('名前で探す')}</span>
          <input id={`${id}-q`} type="search" value={query} maxLength={80} onChange={(event) => setQuery(event.target.value)} /></label>
        <button type="submit" className={styles.secondary} disabled={busy}>{t('探す')}</button>
      </form></search>
      {choices && (choices.length ? <ul className={styles.choices}>{choices.map((choice) => <li key={choice.key}>
        <button type="button" disabled={busy || choice.reason !== null} onClick={() => choose(choice)}>
          <strong><bdi>{choice.name}</bdi></strong>
          {choice.summary && <span className={styles.summary} dir="auto">{choice.summary}</span>}
          {choice.reason && <span className={styles.reason}>{t(choice.reason)}</span>}
        </button>
      </li>)}</ul> : <p className={styles.muted}>{t('見つかりませんでした。別の名前で探してください。')}</p>)}
    </>}
    {busy && <output className={styles.muted}>{t('読み込み中…')}</output>}
    {error && <p className={styles.reason} role="alert">{t(error)}</p>}
    <button type="button" className={styles.close} onClick={() => { turn.current += 1; setBusy(false); setError(''); setOpen(false); }}>{t('閉じる')}</button>
  </section>;
}
