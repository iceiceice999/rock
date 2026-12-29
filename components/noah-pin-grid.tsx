'use client';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MoreHorizontal, Check, Plus, X } from 'lucide-react';
import { NOAH_PIN_TEXT, noahCardOrigin } from '@/lib/noah-pins';
import { noahCardHref, noahProjectHref } from '@/lib/noah-project-view';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import styles from './noah-pins.module.css';
import type { NoahFirstJob } from '@/lib/noah-first-jobs';
import { NoahText, useNoahLocale } from './noah-locale';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import NoahAgentSourceRatings from './noah-agent-source-ratings';
import { NoahAgentPin, NoahAgentPinGrid } from './noah-agent-pin';
import { NOAH_COLLECTION_RUN_LABELS } from '@/lib/noah-collection';
import { NOAH_WISH_CAST, noahCastCharacter } from '@/lib/noah-wish-cast';
import type { NoahInstantId } from '@/lib/noah-wish-instant';
import { NOAH_TEMPER_VIEW } from '@/lib/noah-character';
import NoahCharacterTile from './noah-character';
import { noahBrowserStarted } from '@/lib/noah-browser-start';
import { useNoahBrowserReady } from './noah-browser-ready';

/** Noah の小さな Agent のカードなら、その id（lib/noah-wish-cast-directory.ts）。 */
export function noahInstantOf(card: Pick<NoahAgentCard, 'instant'>): NoahInstantId | null {
  return card.instant && Object.hasOwn(NOAH_WISH_CAST, card.instant) ? card.instant as NoahInstantId : null;
}
/** 小さな Agent の顔（components/noah-wish-home.tsx の NoahHelperPage と同じ部品）。カードの表紙の大きさいっぱいに描く。 */
export function NoahInstantArt({ id }: { id: NoahInstantId }) {
  return <NoahCharacterTile character={noahCastCharacter(id)} motion={NOAH_TEMPER_VIEW[NOAH_WISH_CAST[id].temper].motion} size="page" />;
}

/** グリッドの 1 枚（GET /api/noah/pins の items の 1 件）。 */
export type NoahPinView = NoahAgentCard & { homeVideo?: true };
type BoardView = { id: string; name: string; visibility: 'private' | 'public'; pins: number; revision: number };

export default function NoahPinGrid({ onPickModel, items, signedIn, waitingScope = false, ownerScope, onChange, onHide, jobs, lead, entries, entriesAfter = 0, mobileHome = false, inserts = [], guideCard }: {
  /** ホームの「場所を見る」案内が、1 段目で指すカードの id（lib/noah-home-guide.ts）。 */
  guideCard?: string;
  /** カードの並びの、いちばん前に置く key の付いた 1 つ（仕様書 250 の 2.4 の 2。初めての人への「使い方」のカード）。 */
  onPickModel?: (item: NoahPinView) => void;
  lead?: ReactNode;
  entries?: ReactNode;
  mobileHome?: boolean;
  entriesAfter?: number;
  /** 格子の決まった所（after 枚目のカードの後。entries より前の所だけ）に入れる、key の付いた物（task 126 のパッケージの列など）。同じ所の物は、渡した順に並ぶ。 */
  inserts?: { after: number; node: ReactNode }[];
  jobs?: (NoahFirstJob & { href: string })[];
  items: NoahPinView[]; signedIn: boolean; ownerScope: string | null;
  /** 保存先か本人の印（ownerScope）を、まだ待っている（docs/noah/spec-251-first-result.md の 2.4）。保存と「表示しない」は押せて、印が入ってから送る。 */
  waitingScope?: boolean;
  onChange?: (id: string, savedIn: string[]) => void; onHide?: (id: string) => void;
}) {
  const { t, locale } = useNoahLocale();
  const params = useSearchParams();
  const [saving, setSaving] = useState<NoahPinView | null>(null);
  const cards = items.map((item, index) => {
      const guided = guideCard !== undefined && item.id === guideCard;
      const taskLinks = jobs?.filter(job => new URL(job.href, 'https://avoado.si').searchParams.get('project') === (item.feedbackId ?? item.id));
      const tasks = taskLinks?.map(job => <Link key={job.id} className={styles.taskLink} href={job.href}>{t(job.title)}</Link>);
      const runStatus = item.external ? t('Noahで接続を確認')
        : item.run ? t(NOAH_COLLECTION_RUN_LABELS[item.run]) : item.oneTap ? t('すぐ試せる') : t('接続して使う');
      // ピンのカード（spec-115 の 9・10 章）: 題名だけ（本人の指示 2026-11-25「文章いらない、題名だけ」）。太い題に日本語の題。説明・提供元の行・評価は出さない。
      // ただし、Noah の案内（広告を含む）は、その事をカードに必ず書く（noahCardOrigin）。
      // 絵は、作者の表紙 → ピンの動画 → 図解 → 場面の絵の順（NoahPinMotion）。動画と図解は見えている間繰り返す。図解の色は並びの index 枚目で回す。
      const pin = item.pin, plain = Boolean(pin || item.pinVideo), saved = item.savedIn.length > 0;
      // Noah の小さな Agent（仕様書 251 の 1.2）: 押すと /noah?helper=<id>。表紙は顔。保存する先の系列が無いので、保存と「表示しない」は出さない。
      const instant = noahInstantOf(item);
      if (instant) return <NoahAgentPin key={item.id} id={item.id} name={item.name} topic={item.topic} shape={item.shape} instant guide={guided}
        summary={item.summary} caption={locale === 'ja' ? item.summaryJa ?? undefined : undefined} href={item.href ?? noahCardHref(item) ?? noahReadyDetailHref(item.id)}
        art={<NoahInstantArt id={instant} />} meta={t('登録なし・その場で答えます')} />;
      // Noah の中では頼めない、外で見つかっただけの Agent の札（仕様書 251 の 1.5）。広告の札（notice）と同じく、下の行の最初に字で書く。
      const introduced = item.introduced ? <span title={t('Noah の中では、まだ頼めません。配布元で使えます。')} data-noah-introduced="">{t('紹介のみ')}</span> : null;
      const pick = onPickModel && !item.introduced && !item.marketplace ? () => onPickModel(item) : undefined;
      const lead = introduced && <>{introduced} · </>;
      // 並びが「ランキング」の時の順位（R-noah-home-06）。絵には重ねず、題の下に字で書く。つないだ人がいないカードには無い。
      const rank = item.rank ? <span className={styles.rank} data-noah-rank="">{t('{rank} 位', { rank: item.rank })}</span> : null;
      return <NoahAgentPin key={item.id} id={item.id} name={item.pinVideo ? item.name : pin?.title ?? item.name} topic={item.topic} shape={item.shape} guide={guided}
        summary={item.summary} caption={locale === 'ja' ? item.summaryJa ?? undefined : undefined} onSelect={pick}
        href={pick ? undefined : noahCardHref(item, Object.fromEntries(params)) ?? noahReadyDetailHref(item.id)} plain={plain}
        cover={item.marketplace?.cover}
        diagram={pin ? { scene: pin.scene, tone: index } : undefined} video={item.pinVideo}
        videoTitleJa={locale === 'ja' ? item.pinVideoTitleJa : undefined}
        meta={item.marketplace ? <>{lead}{noahCardOrigin(item)} · {item.marketplace.label}</> : plain ? (item.notice ? <>{lead}{noahCardOrigin(item)}</> : introduced ?? undefined) : <>{lead}{noahCardOrigin(item)} · {runStatus}</>}
        menu={!item.external}
        actions={<>
          {rank}
          {/* 保存と「その他」: PC はマウスを乗せた時（キーで選んだ時）だけ絵の上に。スマホは絵に何も重ねず、カードの右下の「…」から保存と「表示しない」
              （本人の決定 2026-11-25「乗せた時だけ出す」。11-26 にカードを 1 つの並びにした後も、全部のカードで同じ。絵の題に重ねない）。 */}
          {!item.external && <button type="button" className={styles.save} data-saved={saved || undefined} onClick={() => setSaving(item)} aria-label={`${item.name}${t(saved ? 'を保存済み' : 'を保存')}`}>
            {t(saved ? NOAH_PIN_TEXT.saved : NOAH_PIN_TEXT.save)}
          </button>}
          {!item.external && <details className={styles.more}>
            <summary aria-label={t('その他の操作')}><MoreHorizontal size={18} /></summary>
            <div>
              <button type="button" data-touch="" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setSaving(item); }}>{t(saved ? NOAH_PIN_TEXT.saved : NOAH_PIN_TEXT.save)}</button>
              {(signedIn || waitingScope) && onHide && <button type="button" data-hide="" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onHide(item.id); }}>{t(NOAH_PIN_TEXT.hide)}</button>}
            </div>
          </details>}
          {tasks}
          {!plain && <NoahAgentSourceRatings sources={item.sources} detailHref={`${noahProjectHref(item.feedbackId ?? item.id)}#ratings`} />}
        </>} />;
  });
  const insertsAt = (after: number) => inserts.filter(insert => insert.after === after).map(insert => insert.node);
  const front = [...insertsAt(0), ...cards.slice(0, entriesAfter).flatMap((card, index) => [card, ...insertsAt(index + 1)])];
  return <>
    <NoahAgentPinGrid mobileHome={mobileHome}>{lead}{front}{entries}{cards.slice(entriesAfter)}</NoahAgentPinGrid>
    {saving && <NoahSaveSheet pin={saving} signedIn={signedIn} waiting={!signedIn && waitingScope} ownerScope={ownerScope} onClose={() => setSaving(null)} onChange={savedIn => { onChange?.(saving.id, savedIn); setSaving(old => old ? { ...old, savedIn } : old); }} />}
  </>;
}

/** 保存先を選ぶ画面。本人のボードの一覧（入っている物に印）と、新しいボードを作って保存。 */
export function NoahSaveSheet({ pin, signedIn, waiting = false, ownerScope, onClose, onChange }: { pin: NoahPinView; signedIn: boolean;
  /** 保存先ができる前に押した（docs/noah/spec-251-first-result.md の 2.4）。保存先と本人の印が入るまで「読み込んでいます…」を出し、入ったらボードを読む。 */
  waiting?: boolean; ownerScope: string | null; onClose: () => void; onChange: (savedIn: string[]) => void }) {
  const { t } = useNoahLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [boards, setBoards] = useState<BoardView[] | null>(null), [error, setError] = useState(''), [pending, setPending] = useState(false);
  const [name, setName] = useState(''), [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [savedIn, setSavedIn] = useState(pin.savedIn);
  useEffect(() => { dialog.current?.showModal(); }, []);
  // 保存先ができないまま 15 秒たった時は、待つのをやめて伝える（門の「再試行」で、もう一度作れる）。
  const [unavailable, setUnavailable] = useState(false);
  const browserReady = useNoahBrowserReady();
  useEffect(() => {
    if (!waiting || browserReady) return;
    let stopped = false;
    noahBrowserStarted().catch(() => { if (!stopped) setUnavailable(true); });
    return () => { stopped = true; };
  }, [waiting, browserReady]);
  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;
    void fetch('/api/noah/boards', { cache: 'no-store' }).then(async (response) => {
      const body = await response.json() as { mine?: BoardView[]; error?: string };
      if (stopped) return;
      if (!response.ok || !Array.isArray(body.mine)) { setError(body.error ?? 'ボードを読めません。'); return; }
      setBoards(body.mine);
    }).catch(() => { if (!stopped) setError('ボードを読めません。'); });
    return () => { stopped = true; };
  }, [signedIn]);
  async function send(body: Record<string, unknown>) {
    const response = await fetch('/api/noah/boards', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': ownerScope ?? '' }, body: JSON.stringify(body) });
    const result = await response.json() as { id?: string; error?: string };
    if (!response.ok) throw Error(result.error ?? '保存できません。');
    return result;
  }
  // 押したら先に印と件数を変え、返事を待たない（Linear と同じ。spec-128 の 5 章の 8）。失敗したら元へ戻して伝える。
  // 1つの切り替えが終わるまでは次の切り替えを受けない（ボタンは灰色にしない）。
  const toggling = useRef(false);
  async function toggle(board: BoardView) {
    if (pending || toggling.current) return;
    toggling.current = true; setError('');
    const on = !savedIn.includes(board.id), previous = savedIn, step = on ? 1 : -1;
    const next = on ? [...savedIn, board.id] : savedIn.filter((id) => id !== board.id);
    const count = (change: number) => setBoards((old) => old?.map((row) => (row.id === board.id ? { ...row, pins: row.pins + change } : row)) ?? old);
    setSavedIn(next); onChange(next); count(step);
    try {
      await send({ action: on ? 'save' : 'unsave', boardId: board.id, familyId: pin.id });
    } catch (e) {
      setSavedIn(previous); onChange(previous); count(-step);
      setError(e instanceof Error ? e.message : '保存できません。');
    } finally { toggling.current = false; }
  }
  async function create(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (pending || !name.trim()) return;
    setPending(true); setError('');
    try {
      const made = await send({ action: 'create', name: name.trim(), visibility });
      await send({ action: 'save', boardId: made.id, familyId: pin.id });
      const board: BoardView = { id: made.id!, name: name.trim(), visibility, pins: 1, revision: 2 };
      const next = [...savedIn, board.id];
      setBoards((old) => [board, ...(old ?? [])]); setSavedIn(next); onChange(next); setName('');
    } catch (e) { setError(e instanceof Error ? e.message : '保存できません。'); } finally { setPending(false); }
  }
  return <dialog ref={dialog} className={styles.sheet} onClose={onClose} aria-labelledby="noah-save-title">
    <header><h2 id="noah-save-title">{t(NOAH_PIN_TEXT.saveTo)}</h2><button type="button" onClick={() => dialog.current?.close()} aria-label={t('閉じる')}><X size={20} /></button></header>
    <p className={styles.sheetPin}>{pin.name}</p>
    {!signedIn && waiting ? (unavailable ? <p role="alert" className={styles.error}>{t('保存先を開けませんでした。もう一度お試しください。')}</p> : <p><output>{t(NOAH_PIN_TEXT.more)}</output></p>)
      : !signedIn ? <p><a href={noahEsimAccessHref(typeof window === 'undefined' ? '/noah' : window.location.pathname + window.location.search)}><NoahText text={"eSIMの利用案内"} /></a></p> : <>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {boards === null && !error && <p><output>{t(NOAH_PIN_TEXT.more)}</output></p>}
      {boards && boards.length > 0 && <ul className={styles.boardList}>{boards.map((board) => <li key={board.id}>
        <button type="button" disabled={pending} aria-pressed={savedIn.includes(board.id)} onClick={() => { void toggle(board); }}>
          <span><strong>{board.name}</strong><small>{board.visibility === 'public' ? t('公開') : t('自分だけ')} · {t('{count}件', { count: board.pins })}</small></span>
          {savedIn.includes(board.id) ? <Check size={18} /> : <Plus size={18} />}
        </button>
      </li>)}</ul>}
      <form className={styles.newBoard} onSubmit={(event) => { void create(event); }}>
        <label>{t(NOAH_PIN_TEXT.boardName)}<input value={name} maxLength={40} required placeholder={t('例: 経理の道具')} onChange={(event) => setName(event.target.value)} /></label>
        <label className={styles.check}><input type="checkbox" checked={visibility === 'public'} onChange={(event) => setVisibility(event.target.checked ? 'public' : 'private')} />{t(NOAH_PIN_TEXT.public)}</label>
        <button type="submit" disabled={pending || !name.trim()}>{t(NOAH_PIN_TEXT.create)}</button>
      </form>
    </>}
  </dialog>;
}
