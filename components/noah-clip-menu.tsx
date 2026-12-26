'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Clock3, ExternalLink, Pause, Pencil, Play, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { NoahText, useNoahLocale } from '@/components/noah-locale';
import { noahDeepDay } from '@/lib/noah-deep-cite';
import {
  NOAH_CLIP_HANDOFF_SLOT, NOAH_CLIP_KEY, NOAH_CLIP_LIMIT, NOAH_CLIP_MINUTES, NOAH_CLIP_REPS_MAX, NOAH_CLIP_SHELVES, noahClipChapters, noahClipEmbedUrl,
  NOAH_CLIP_SHELF_LIMIT, noahClipEdit, noahClipHandoffOwner, noahClipHandoffRead, noahClipId, noahClipImport, noahClipInboxRead, noahClipInboxSync, noahClipUnread, noahClipMenu, noahClipParse, noahClipPlan,
  noahClipPlanShelf, noahClipSeconds, noahClipShelfGuess, noahClipStore, noahClipTime, noahClipVisible,
  type NoahClip, type NoahClipLibrary, type NoahClipStep,
} from '@/lib/noah-clip-menu';
import { NOAH_CLIP_LATER, noahClipArea, noahClipKind, noahClipRecipe, noahClipShopping } from '@/lib/noah-clip-kinds';
import shared from './noah-unified.module.css';
import styles from './noah-clip-menu.module.css';

const OUT = { target: '_blank', rel: 'noopener noreferrer' } as const;
const CHANGED_ELSEWHERE = 'ほかの画面で変わっていたので、変えていません。今の一覧を出しました。';
const EMPTY_LIBRARY: NoahClipLibrary = { version: 1, clips: [], shelves: [...NOAH_CLIP_SHELVES], minutes: 15, done: [], taken: [] };

/** from は、直し始めた時の物。本人が変えた欄だけを保存するために持つ。 */
type Editing = { id: string; from: NoahClip; shelf: string; start: string; end: string; reps: string };
/** 受け取り箱を読めたか。読めて持ち主が分かるまで、受け取り箱から入った物は出さない。 */
type InboxStatus = 'checking' | 'ok' | 'signin' | 'failed';
type Player = { steps: NoahClipStep[]; shelf: string; index: number; remaining: number; playing: boolean; finished: boolean };

function formatSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}` : `${minutes}:${String(rest).padStart(2, '0')}`;
}

function textLimit(value: string, limit: number): string {
  return Array.from(value.replace(/\p{Cc}/gu, ' ').trim()).slice(0, limit).join('');
}

async function readYouTubeTitle(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, {
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) return null;
    const body = await response.json() as { title?: unknown; author_name?: unknown };
    const title = typeof body.title === 'string' ? textLimit(body.title, 180) : '';
    const author = typeof body.author_name === 'string' ? textLimit(body.author_name, 80) : '';
    return title ? (author ? `${title} — ${author}` : title) : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function StartButton({ label, onStart }: { label: string; onStart: () => void }) {
  return <div className={shared.actions}><button type="button" className={shared.primary} onClick={onStart} aria-label={label}><Play size={17} /><NoahText text="始める" /></button></div>;
}

type ShelfProps = { clips: NoahClip[]; name: string; day: string; minutes: number; onStart: (steps: NoahClipStep[], shelf: string) => void };

/** 初めからある棚の名前だけを訳す。本人が付けた名前は変えない。 */
const shelfLabel = (t: (text: string) => string, name: string) => (NOAH_CLIP_SHELVES as readonly string[]).includes(name) ? t(name) : name;

function Unknown() {
  return <span className={styles.badge}><NoahText text="中身は未確認" /></span>;
}

function SourceLink({ href }: { href: string }) {
  return <a className={styles.stepLink} href={href} {...OUT}><ExternalLink size={14} aria-hidden="true" /><NoahText text="元のリンク" /></a>;
}

/** 長さで組む棚（運動・学ぶ・本人が足した棚）。 */
function TimedShelf({ clips, name, day, minutes, onStart }: ShelfProps) {
  const { t } = useNoahLocale();
  const menu = noahClipMenu(clips, { minutes, day, shelf: name });
  return <><h3>{shelfLabel(t, name)}</h3>
    <p className={styles.summary}><NoahText text="今日の {minutes} 分（{used} 本 / 全部で {total} 本）" values={{ total: menu.available, minutes, used: menu.used }} /></p>
    {name === NOAH_CLIP_SHELVES[0] && <p className={styles.help}><NoahText text="体の状態は判断していません。効果の約束もしません。時間と回数は、自分に合わせて変えてください。" /></p>}
    <ol className={styles.steps}>{menu.steps.map((step, index) => <li className={styles.step} key={step.clipId}><span className={styles.stepNumber}>{index + 1}</span><span className={styles.stepTitle}>{step.title}{step.reps && <> · <NoahText text="{count} 回" values={{ count: step.reps }} /></>}{noahClipUnread(step) && <> <Unknown /></>}<SourceLink href={step.url} /></span><span className={styles.stepTime}>{formatSeconds(step.startSec)}–{formatSeconds(step.endSec)} · {formatSeconds(step.seconds)}</span></li>)}</ol>
    {menu.available > menu.used && <p className={styles.help}><NoahText text="あと {count} 本は、今日の長さに入っていません。" values={{ count: menu.available - menu.used }} /></p>}
    {menu.steps.length > 0 && <StartButton label={`${shelfLabel(t, name)}: ${t('始める')}`} onStart={() => onStart(menu.steps, name)} />}</>;
}

/** 料理・場所・あとで見る。題と本人の文に出た事だけを並べる。 */
function PlanShelf({ clips, name, day, onStart }: ShelfProps) {
  const { t } = useNoahLocale();
  const plan = noahClipPlan(clips, { day, shelf: name });
  const cooking = name === '料理', going = name === '場所';
  const shopping = cooking ? noahClipShopping(plan.clips) : [];
  return <><h3>{shelfLabel(t, name)}</h3>
    {cooking && <h4><NoahText text="作る順" /></h4>}{going && <h4><NoahText text="回る順" /></h4>}
    {cooking && <p className={styles.help}><NoahText text="並びは、入れた順です。" /></p>}
    {going && <p className={styles.help}><NoahText text="並びは、入れた順で、同じ地名をまとめています。道のりと営業時間は調べていません。" /></p>}
    <ol className={styles.steps}>{plan.clips.map((clip, index) => {
      const recipe = cooking ? noahClipRecipe(clip) : null, area = going ? noahClipArea(clip) : null;
      return <li className={styles.step} key={clip.id}><span className={styles.stepNumber}>{index + 1}</span><span className={styles.stepTitle}>{clip.title}{area && <> <span className={styles.badge}>{area}</span></>}{(noahClipUnread(clip) || recipe?.from === 'none') && <> <Unknown /></>}
        {recipe && recipe.steps.length > 0 && <ol className={styles.recipeSteps}>{recipe.steps.map((text, at) => <li key={`${at}:${text}`}>{text}</li>)}</ol>}
        {recipe && recipe.steps.length === 0 && <span className={styles.stepNote}><NoahText text="作り方は、元のリンクで確かめてください。" /></span>}
        {recipe?.from === 'none' && <span className={styles.stepNote}><NoahText text="材料が分からないので、買う物は出していません。" /></span>}
        {recipe?.from === 'named' && <span className={styles.stepNote}><NoahText text="材料は、題とメモに名前が出た物だけです。ほかにも要るかもしれません。" /></span>}
        {!cooking && clip.note && <span className={styles.stepNote}>{clip.note}</span>}<SourceLink href={clip.url} /></span></li>;
    })}</ol>
    {shopping.length > 0 && <><h4><NoahText text="買う物" /></h4><ul className={styles.shopping}>{shopping.map((row) => <li key={row.name}><strong>{row.name}</strong><span>{row.uses.map((use) => use.amount ? `${use.amount}（${use.title}）` : use.title).join('・')}</span></li>)}</ul></>}
    {plan.available > plan.clips.length && <p className={styles.help}><NoahText text="ほかの {count} 件は、下の一覧にあります。" values={{ count: plan.available - plan.clips.length }} /></p>}
    {plan.steps.length > 0 && <StartButton label={`${shelfLabel(t, name)}: ${t('始める')}`} onStart={() => onStart(plan.steps, name)} />}</>;
}

/** 機械が分けた棚のままの時だけ、どの言葉で分けたかを出す。 */
function SortedBy({ clip }: { clip: NoahClip }) {
  const { kind, words } = noahClipKind(clip);
  return kind !== clip.shelf || words.length === 0 ? null : <p className={styles.help}><NoahText text="分けた言葉: {words}" values={{ words: words.join('・') }} /></p>;
}

export default function NoahClipMenu() {
  const { t } = useNoahLocale();
  const [library, setLibrary] = useState<NoahClipLibrary>(EMPTY_LIBRARY);
  const [loaded, setLoaded] = useState(false);
  const [today, setToday] = useState('');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [shelf, setShelf] = useState<string>(NOAH_CLIP_SHELVES[0]);
  const [startText, setStartText] = useState('0:00');
  const [endText, setEndText] = useState('');
  const [description, setDescription] = useState('');
  const [newShelf, setNewShelf] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [inboxStatus, setInboxStatus] = useState<InboxStatus>('checking');
  const [inboxOwner, setInboxOwner] = useState('');
  const [unlinked, setUnlinked] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  const playerRef = useRef<Player | null>(null);
  const libraryRef = useRef(library);
  const endsAt = useRef<number | null>(null);
  const syncing = useRef(false);
  /** 端末に保存できなかった後は、画面が持つ物を使い続ける。 */
  const unsaved = useRef(false);

  const chapters = useMemo(() => noahClipChapters(description), [description]);
  const day = today || '1970-01-01';
  const visible = useMemo(() => noahClipVisible(library.clips, inboxStatus === 'ok' && library.owner === inboxOwner), [inboxOwner, inboxStatus, library.clips, library.owner]);
  const shelvesToday = useMemo(() => library.shelves.filter((name) => visible.some((clip) => clip.shelf === name)), [library.shelves, visible]);
  const current = player && !player.finished ? player.steps[player.index] : null;
  const totalRemaining = player && !player.finished ? player.remaining + player.steps.slice(player.index + 1).reduce((total, step) => total + step.seconds, 0) : 0;

  const show = useCallback((next: NoahClipLibrary) => { libraryRef.current = next; setLibrary(next); }, []);
  /** 今の保存。ほかのタブで変えた物を消さないように、変える時はいつも、ここで読み直した物に当てる。 */
  const latestOn = useCallback((onDay: string): NoahClipLibrary => {
    if (unsaved.current) return libraryRef.current;
    try { return noahClipStore.read(window.localStorage.getItem(NOAH_CLIP_KEY), onDay); } catch { return libraryRef.current; }
  }, []);
  const saveOn = useCallback((next: NoahClipLibrary, onDay: string) => {
    const clean = noahClipStore.read(JSON.stringify(next), onDay);
    show(clean);
    try {
      window.localStorage.setItem(NOAH_CLIP_KEY, noahClipStore.write(clean, onDay));
      unsaved.current = false;
    } catch {
      unsaved.current = true;
      setNotice(t('この端末には保存できません。今の画面だけで続けます。'));
    }
  }, [show, t]);
  const persist = useCallback((next: NoahClipLibrary) => saveOn(next, day), [day, saveOn]);

  /** 受け取り箱で選んだ物を、1 回だけ受け取る。 */
  const receiveHandoff = useCallback((onDay: string) => {
    let raw: string | null = null;
    try {
      raw = window.sessionStorage.getItem(NOAH_CLIP_HANDOFF_SLOT);
      window.sessionStorage.removeItem(NOAH_CLIP_HANDOFF_SLOT);
    } catch { return; }
    const items = noahClipHandoffRead(raw);
    if (items.length === 0) return;
    const owner = noahClipHandoffOwner(raw);
    if (!owner) { setError(t('だれの受け取り箱の物か分からないので、入れていません。受け取り箱から、もう一度入れてください。')); return; }
    const result = noahClipImport(latestOn(onDay), items, { owner });
    setNotice([
      t('受け取り箱から {count} 本を入れました。', { count: result.added.length }),
      result.merged > 0 ? t('同じリンクを 1 つにまとめました。') : '',
      result.existing > 0 ? t('{count} 本は、すでに入っています。', { count: result.existing }) : '',
      result.skipped > 0 ? t('{count} 件は、使えるリンクが無いので入れていません。', { count: result.skipped }) : '',
      result.full > 0 ? t('200本までです。使わない動画を外してください。') : '',
    ].filter(Boolean).join(' '));
    saveOn(result.library, onDay);
    // 題が付いていない YouTube だけ、「足す」を押した時と同じ口で題を読む。
    for (const clip of result.library.clips) {
      if (clip.provider !== 'youtube' || !result.untitled.includes(clip.id)) continue;
      void readYouTubeTitle(clip.url).then((title) => {
        if (!title) return;
        const latest = latestOn(onDay);
        saveOn({ ...latest, clips: latest.clips.map((row) => row.id === clip.id && row.title === clip.title
          ? { ...row, title, shelf: row.shelf === NOAH_CLIP_LATER ? noahClipKind({ ...row, title }).kind : row.shelf } : row) }, onDay);
      });
    }
  }, [latestOn, saveOn, t]);

  /** 受け取り箱に入っている物を写す。本人は何も押さない。YouTube の題も、ここでは読みに行かない。 */
  const syncInbox = useCallback(async (onDay: string) => {
    if (syncing.current) return;
    syncing.current = true;
    const read = await noahClipInboxRead((path) => fetch(path, { cache: 'no-store' }));
    syncing.current = false;
    if (read.status !== 'ok') { setInboxStatus(read.status); return; }
    const result = noahClipInboxSync(latestOn(onDay), read.rows, { owner: read.owner, day: onDay });
    saveOn(result.library, onDay);
    setUnlinked(result.unlinked);
    setInboxOwner(read.owner);
    setInboxStatus('ok');
    if (result.full > 0) setNotice(t('200本までです。使わない動画を外してください。'));
  }, [latestOn, saveOn, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const nextDay = noahDeepDay(Date.now());
      setToday(nextDay);
      try {
        show(noahClipStore.read(window.localStorage.getItem(NOAH_CLIP_KEY), nextDay));
      } catch {
        setNotice(t('この端末には保存できません。今の画面だけで続けます。'));
      }
      receiveHandoff(nextDay);
      setLoaded(true);
      void syncInbox(nextDay);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [receiveHandoff, show, syncInbox, t]);

  // ほかのアプリで共有してから、またはほかのタブで変えてから、この画面に戻った時も読み直す。
  useEffect(() => {
    const onReturn = () => {
      if (document.hidden) return;
      const nextDay = noahDeepDay(Date.now());
      setToday(nextDay);
      show(latestOn(nextDay));
      void syncInbox(nextDay);
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, [latestOn, show, syncInbox]);

  const setPlayerState = useCallback((next: Player | null) => {
    playerRef.current = next;
    setPlayer(next);
  }, []);

  const finishPlayer = useCallback((currentPlayer: Player) => {
    endsAt.current = null;
    setPlayerState({ ...currentPlayer, playing: false, remaining: 0, finished: true });
    const latest = latestOn(day);
    const done = [...latest.done.filter((item) => !(item.day === day && item.shelf === currentPlayer.shelf)), { day, shelf: currentPlayer.shelf }];
    persist({ ...latest, done });
  }, [day, latestOn, persist, setPlayerState]);

  const moveNext = useCallback((currentPlayer: Player) => {
    if (currentPlayer.index + 1 >= currentPlayer.steps.length) {
      finishPlayer(currentPlayer);
      return;
    }
    const index = currentPlayer.index + 1;
    const step = currentPlayer.steps[index];
    endsAt.current = Date.now() + step.seconds * 1_000;
    setPlayerState({ ...currentPlayer, index, remaining: step.seconds, playing: true });
  }, [finishPlayer, setPlayerState]);

  useEffect(() => {
    if (!player?.playing) return;
    const tick = () => {
      const currentPlayer = playerRef.current;
      if (!currentPlayer?.playing) return;
      const remaining = Math.max(0, Math.ceil(((endsAt.current ?? Date.now()) - Date.now()) / 1_000));
      if (remaining <= 0) moveNext(currentPlayer);
      else setPlayerState({ ...currentPlayer, remaining });
    };
    const timer = window.setInterval(tick, 250);
    tick();
    return () => window.clearInterval(timer);
  }, [moveNext, player?.index, player?.playing, setPlayerState]);

  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) return;
      const currentPlayer = playerRef.current;
      if (!currentPlayer?.playing) return;
      const remaining = Math.max(0, Math.ceil(((endsAt.current ?? Date.now()) - Date.now()) / 1_000));
      endsAt.current = null;
      setPlayerState({ ...currentPlayer, playing: false, remaining });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [setPlayerState]);

  function addShelf() {
    const name = textLimit(newShelf, 20);
    if (!name) return;
    const latest = latestOn(day);
    if (latest.shelves.includes(name)) { show(latest); setShelf(name); setNewShelf(''); return; }
    if (latest.shelves.length >= NOAH_CLIP_SHELF_LIMIT) { setError(t('棚は {max} 個までです。', { max: NOAH_CLIP_SHELF_LIMIT })); return; }
    persist({ ...latest, shelves: [...latest.shelves, name] });
    setShelf(name); setNewShelf('');
  }

  function chooseUrl(value: string) {
    setUrl(value);
    const parsed = noahClipParse(value.trim());
    if (parsed?.provider === 'youtube') setStartText(formatSeconds(parsed.startSec));
  }

  async function addClip() {
    setError(''); setNotice('');
    const raw = url.trim();
    const parsed = noahClipParse(raw);
    if (!parsed) { setError(t('https の動画 URL を入れてください。')); return; }
    const startSec = startText.trim() ? noahClipTime(startText) : parsed.provider === 'youtube' ? parsed.startSec : 0;
    const endSec = endText.trim() ? noahClipTime(endText) : null;
    if (startSec === null || endSec === null && endText.trim() || endSec !== null && endSec <= startSec) { setError(t('始めと終わりの時刻を確認してください。')); return; }
    if (noahClipSeconds({ startSec, endSec }) === 0) { setError(t('使う所は5秒以上にしてください。')); return; }
    if (latestOn(day).clips.length >= NOAH_CLIP_LIMIT) { setError(t('200本までです。使わない動画を外してください。')); return; }
    setBusy(true);
    let nextTitle = textLimit(title, 180);
    if (parsed.provider === 'youtube') {
      const fetched = await readYouTubeTitle(raw);
      if (!nextTitle) nextTitle = fetched ?? parsed.videoId;
    }
    if (!nextTitle) { setBusy(false); setError(t('題を入れてください。')); return; }
    const id = noahClipId(raw, parsed.provider, parsed.provider === 'youtube' ? parsed.videoId : null, startSec, endSec);
    // 題を読んでいる間に変わった分も、ここで読み直す。
    const latest = latestOn(day);
    if (latest.clips.length >= NOAH_CLIP_LIMIT) { setBusy(false); setError(t('200本までです。使わない動画を外してください。')); return; }
    if (latest.clips.some((clip) => clip.id === id)) { show(latest); setBusy(false); setNotice(t('この動画は、同じ使う所ですでに入っています。')); return; }
    const guessedShelf = noahClipShelfGuess(nextTitle);
    const clipShelf = shelf === NOAH_CLIP_SHELVES[0] && guessedShelf ? guessedShelf : shelf;
    const clip: NoahClip = { id, provider: parsed.provider, videoId: parsed.provider === 'youtube' ? parsed.videoId : null, url: raw, title: nextTitle, shelf: clipShelf, startSec, endSec };
    persist({ ...latest, clips: [...latest.clips, clip] });
    setTitle(''); setUrl(''); setStartText('0:00'); setEndText(''); setDescription(''); setBusy(false); setNotice(t('動画を保存しました。動画そのものは保存しません。'));
  }

  function removeClip(id: string) {
    const latest = latestOn(day);
    if (!latest.clips.some((clip) => clip.id === id)) { show(latest); setNotice(t(CHANGED_ELSEWHERE)); return; }
    persist({ ...latest, clips: latest.clips.filter((clip) => clip.id !== id) });
    if (player) setPlayerState(null);
    setNotice(t('動画を外しました。'));
  }

  function saveEditing() {
    if (!editing) return;
    const startSec = editing.start.trim() ? noahClipTime(editing.start) : 0;
    const endSec = editing.end.trim() ? noahClipTime(editing.end) : null;
    if (startSec === null || endSec === null && editing.end.trim() || endSec !== null && endSec <= startSec) { setError(t('始めと終わりの時刻を確認してください。')); return; }
    if (noahClipSeconds({ startSec, endSec }) === 0) { setError(t('使う所は5秒以上にしてください。')); return; }
    const reps = editing.reps.trim() ? Number(editing.reps) : undefined;
    if (reps !== undefined && (!Number.isInteger(reps) || reps < 1 || reps > NOAH_CLIP_REPS_MAX)) { setError(t('回数は 1 から {max} で入れてください。', { max: NOAH_CLIP_REPS_MAX })); return; }
    const latest = latestOn(day), edited = noahClipEdit(latest, editing.from, { shelf: editing.shelf, startSec, endSec, reps });
    if (edited.status === 'gone') { show(latest); setEditing(null); setError(''); setNotice(t(CHANGED_ELSEWHERE)); return; }
    if (edited.status === 'same') { setError(t('この動画は、同じ使う所ですでに入っています。')); return; }
    persist(edited.library);
    if (player) setPlayerState(null);
    setEditing(null); setError(''); setNotice(t('変えました。'));
  }

  function updateMinutes(value: string) {
    const minutes = Number(value);
    if (!NOAH_CLIP_MINUTES.includes(minutes as (typeof NOAH_CLIP_MINUTES)[number])) return;
    persist({ ...latestOn(day), minutes });
  }

  function startPlayer(steps: NoahClipStep[], shelf: string) {
    if (steps.length === 0) return;
    const first = steps[0];
    endsAt.current = Date.now() + first.seconds * 1_000;
    setPlayerState({ steps, shelf, index: 0, remaining: first.seconds, playing: true, finished: false });
  }

  function pausePlayer() {
    const currentPlayer = playerRef.current;
    if (!currentPlayer?.playing) return;
    const remaining = Math.max(0, Math.ceil(((endsAt.current ?? Date.now()) - Date.now()) / 1_000));
    endsAt.current = null;
    setPlayerState({ ...currentPlayer, playing: false, remaining });
  }

  function resumePlayer() {
    const currentPlayer = playerRef.current;
    if (!currentPlayer || currentPlayer.finished || currentPlayer.remaining <= 0) return;
    endsAt.current = Date.now() + currentPlayer.remaining * 1_000;
    setPlayerState({ ...currentPlayer, playing: true });
  }

  function replayPlayer() {
    const currentPlayer = playerRef.current;
    if (!currentPlayer || currentPlayer.finished) return;
    const step = currentPlayer.steps[currentPlayer.index];
    endsAt.current = Date.now() + step.seconds * 1_000;
    setPlayerState({ ...currentPlayer, remaining: step.seconds, playing: true });
  }

  function chapterSelect(index: number) {
    const chapter = chapters[index];
    if (!chapter) return;
    setStartText(formatSeconds(chapter.startSec));
    setEndText(chapters[index + 1] ? formatSeconds(chapters[index + 1].startSec) : '');
    setNotice(t('章の使う所を選びました。'));
  }

  return <main className={`${shared.page} ${styles.page}`}>
    <Link className={shared.back} href="/noah"><NoahText text="ホームへ戻る" /></Link>
    <header className={shared.heading}><div><h1><NoahText text="保存した動画を、今日の分に組む" /></h1></div></header>
    <p className={styles.lead}><NoahText text="共有した投稿と、貼った URL を、棚に分けて、今日の分に組みます。動画は保存しません。組んだ物は、この端末の中にだけ残します。" /></p>
    {error && <div className={styles.notice} data-tone="error" role="alert"><span>{error}</span><button type="button" className={shared.secondary} onClick={() => setError('')} aria-label={t('閉じる')}><X size={16} /></button></div>}
    {notice && <output className={styles.notice}><span>{notice}</span><button type="button" className={shared.secondary} onClick={() => setNotice('')} aria-label={t('閉じる')}><X size={16} /></button></output>}

    <section className={shared.task} aria-labelledby="clip-menu-title">
      <div className={styles.menuHeader}><div><h2 id="clip-menu-title"><NoahText text="今日の分" /></h2><p className={styles.help}><NoahText text="受け取り箱に共有した物は、選ばなくても、次に開いた時にここへ入ります。" /></p></div><div className={styles.menuControls}><label className={styles.field}><span className={styles.help}><NoahText text="長さ" /></span><select value={library.minutes} disabled={!loaded} onChange={(event) => updateMinutes(event.target.value)}>{NOAH_CLIP_MINUTES.map((minutes) => <option key={minutes} value={minutes}>{t('{minutes} 分', { minutes })}</option>)}</select></label><Link className={shared.secondary} href="/noah/inbox"><NoahText text="受け取り箱" /></Link></div></div>
      {inboxStatus === 'signin' && <p className={styles.help}><NoahText text="サインインすると、受け取り箱の物がここに入ります。" /></p>}
      {inboxStatus === 'failed' && <p className={styles.help} role="alert"><NoahText text="受け取り箱を読めませんでした。受け取り箱から入った物は、読めた時に出します。" /></p>}
      {inboxStatus === 'ok' && unlinked > 0 && <p className={styles.help}><NoahText text="受け取り箱に、https のリンクが無い物が {count} 件あります。受け取り箱で見てください。" values={{ count: unlinked }} /></p>}
      {shelvesToday.length === 0 && <p className={styles.empty}>{inboxStatus === 'checking' ? <NoahText text="受け取り箱を読んでいます。" /> : <NoahText text="まだ動画がありません。下から URL を足すか、受け取り箱に共有してください。" />}</p>}
      {shelvesToday.map((name) => <div className={styles.shelfToday} key={name}>{noahClipPlanShelf(name) ? <PlanShelf clips={visible} name={name} day={day} minutes={library.minutes} onStart={startPlayer} /> : <TimedShelf clips={visible} name={name} day={day} minutes={library.minutes} onStart={startPlayer} />}</div>)}
    </section>

    {player && <section className={`${shared.task} ${styles.player}`} aria-labelledby="clip-player-title"><div className={styles.menuHeader}><div><h2 id="clip-player-title"><NoahText text="再生" /></h2><p className={styles.help} aria-live="polite"><NoahText text="{current} / {total} ・ {shelf}" values={{ current: player.finished ? player.steps.length : player.index + 1, total: player.steps.length, shelf: shelfLabel(t, player.shelf) }} /></p></div><button type="button" className={shared.secondary} onClick={() => setPlayerState(null)}><X size={16} /><NoahText text="閉じる" /></button></div>{player.finished ? <output className={styles.notice}><Check size={17} /><NoahText text="今日の分、おわり" /></output> : current && <><p className={styles.playerStatus}><strong>{current.title}{current.reps && <> · <NoahText text="{count} 回" values={{ count: current.reps }} /></>}</strong><span aria-live="polite"><Clock3 size={16} aria-hidden="true" /> {formatSeconds(player.remaining)} / {formatSeconds(totalRemaining)}</span></p>{current.provider === 'youtube' && noahClipEmbedUrl(current) ? <iframe key={`${current.clipId}:${player.index}`} className={styles.frame} src={noahClipEmbedUrl(current) ?? undefined} referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" title={current.title} /> : <div className={styles.linkPlayer}><p><NoahText text="この動画はリンクで開きます。時間はこの画面で数えます。" /></p><a className={shared.secondary} href={current.url} {...OUT}><ExternalLink size={16} /><NoahText text="開く" /></a></div>}<p className={styles.remaining} aria-live="polite"><NoahText text="全体の残り {seconds}" values={{ seconds: formatSeconds(totalRemaining) }} /></p><div className={styles.playerControls}>{player.playing ? <button type="button" className={shared.secondary} onClick={pausePlayer}><Pause size={16} /><NoahText text="止める" /></button> : <button type="button" className={shared.primary} onClick={resumePlayer}><Play size={16} /><NoahText text="続ける" /></button>}<button type="button" className={shared.secondary} onClick={() => moveNext(player)}><ChevronRight size={16} /><NoahText text="次へ" /></button><button type="button" className={shared.secondary} onClick={replayPlayer}><RotateCcw size={16} /><NoahText text="もう一度" /></button></div><p className={styles.help}><NoahText text="画面を離れると、時計は止まります。" /></p></>}</section>}

    <section className={shared.task} aria-labelledby="clip-add-title">
      <h2 id="clip-add-title"><NoahText text="動画を足す" /></h2>
      <form className={styles.formGrid} onSubmit={(event) => { event.preventDefault(); void addClip(); }}>
        <label className={`${styles.field} ${styles.fieldWide}`}><span className={styles.label}><NoahText text="動画の URL" /></span><input value={url} onChange={(event) => chooseUrl(event.target.value)} placeholder="https://…" inputMode="url" autoComplete="off" /><span className={styles.help}><NoahText text="YouTube は題名を読みます。ほかの https はリンクで開きます。" /></span></label>
        <label className={styles.field}><span className={styles.label}><NoahText text="題" /></span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="読めない時はここに書きます" /></label>
        <label className={styles.field}><span className={styles.label}><NoahText text="棚" /></span><select value={shelf} onChange={(event) => setShelf(event.target.value)}>{library.shelves.map((name) => <option key={name} value={name}>{shelfLabel(t, name)}</option>)}</select><div className={styles.shelfTools}><input className={styles.shelfInput} value={newShelf} onChange={(event) => setNewShelf(event.target.value)} maxLength={20} placeholder="新しい棚" /><button type="button" className={shared.secondary} onClick={addShelf} disabled={!loaded || !newShelf.trim()}><Plus size={16} /><NoahText text="足す" /></button></div></label>
        <div className={styles.field}><span className={styles.label}><NoahText text="使う所（始め・終わり）" /></span><div className={styles.timeFields}><label className={styles.field}><span className={styles.help}><NoahText text="始め" /></span><input value={startText} onChange={(event) => setStartText(event.target.value)} inputMode="numeric" placeholder="0:00" /></label><label className={styles.field}><span className={styles.help}><NoahText text="終わり（空でも可）" /></span><input value={endText} onChange={(event) => setEndText(event.target.value)} inputMode="numeric" placeholder="自動" /></label></div></div>
        <label className={`${styles.field} ${styles.fieldWide}`}><span className={styles.label}><NoahText text="説明から章を選ぶ（任意）" /></span><textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} placeholder={'0:00 はじめ\n1:23 次\n2:45 おわり'} />{chapters.length > 0 ? <ul className={styles.chapters} aria-label={t('章の一覧')}>{chapters.map((chapter, index) => <li key={`${chapter.startSec}:${chapter.label}`}><button type="button" onClick={() => chapterSelect(index)}><span>{chapter.label}</span><span className={styles.chapterTime}>{formatSeconds(chapter.startSec)}<ChevronRight size={15} aria-hidden="true" /></span></button></li>)}</ul> : description.trim() ? <output className={styles.help}><NoahText text="章が見つかりませんでした。始めと終わりを、自分で入れてください。" /></output> : null}</label>
        <div className={`${styles.formActions} ${styles.fieldWide}`}><button type="submit" className={shared.primary} disabled={!loaded || busy}><Plus size={17} /><NoahText text="足す" /></button><span className={styles.help}><NoahText text="外への通信は、YouTube の題名を読む時だけです。" /></span></div>
      </form>
    </section>

    <section className={shared.task} aria-labelledby="clip-library-title">
      <div className={styles.menuHeader}><div><h2 id="clip-library-title"><NoahText text="保存した動画" /></h2><p className={styles.help}>{visible.length} / {NOAH_CLIP_LIMIT} <NoahText text="本" /></p></div></div>
      {visible.length === 0 ? <p className={styles.empty}><NoahText text="まだ動画がありません。上から URL を足してください。" /></p> : <ul className={styles.clipList}>{visible.map((clip) => <li className={styles.clipCard} key={clip.id}><h3>{clip.title}</h3><span className={styles.clipUrl} title={clip.url}>{clip.url}</span><p className={styles.clipMeta}><span className={styles.badge}>{shelfLabel(t, clip.shelf)}</span><span>{clip.provider === 'youtube' ? 'YouTube' : 'リンク'}</span><span>{formatSeconds(clip.startSec)}–{clip.endSec === null ? '自動' : formatSeconds(clip.endSec)}</span>{clip.reps && <span><NoahText text="{count} 回" values={{ count: clip.reps }} /></span>}{noahClipUnread(clip) && <span className={styles.badge}><NoahText text="中身は未確認" /></span>}</p>
        <SortedBy clip={clip} />{clip.note && <p className={styles.help}><NoahText text="メモ" />: {clip.note}</p>}{clip.imageText && <p className={styles.help}><NoahText text="写真から読んだ文" />: {clip.imageText}</p>}
        {editing?.id === clip.id && <form className={styles.editor} onSubmit={(event) => { event.preventDefault(); saveEditing(); }}>
          <label className={styles.field}><span className={styles.help}><NoahText text="棚" /></span><select value={editing.shelf} onChange={(event) => setEditing({ ...editing, shelf: event.target.value })}>{library.shelves.map((name) => <option key={name} value={name}>{shelfLabel(t, name)}</option>)}</select></label>
          <div className={styles.timeFields}><label className={styles.field}><span className={styles.help}><NoahText text="始め" /></span><input value={editing.start} onChange={(event) => setEditing({ ...editing, start: event.target.value })} placeholder="0:00" /></label><label className={styles.field}><span className={styles.help}><NoahText text="終わり（空でも可）" /></span><input value={editing.end} onChange={(event) => setEditing({ ...editing, end: event.target.value })} placeholder={t('自動')} /></label></div>
          <label className={styles.field}><span className={styles.help}><NoahText text="回数（空でも可）" /></span><input value={editing.reps} onChange={(event) => setEditing({ ...editing, reps: event.target.value })} inputMode="numeric" /></label>
          <div className={styles.clipActions}><button type="submit" className={shared.primary}><Check size={16} /><NoahText text="保存" /></button><button type="button" className={shared.secondary} onClick={() => setEditing(null)}><NoahText text="やめる" /></button></div>
        </form>}
        <div className={styles.clipActions}><a className={shared.secondary} href={clip.url} {...OUT}><ExternalLink size={16} /><NoahText text="元のリンク" /></a>{editing?.id !== clip.id && <button type="button" className={shared.secondary} onClick={() => setEditing({ id: clip.id, from: clip, shelf: clip.shelf, start: formatSeconds(clip.startSec), end: clip.endSec === null ? '' : formatSeconds(clip.endSec), reps: clip.reps ? String(clip.reps) : '' })}><Pencil size={16} /><NoahText text="時間と回数を変える" /></button>}<button type="button" className={styles.danger} onClick={() => removeClip(clip.id)}><Trash2 size={16} /><NoahText text="外す" /></button></div></li>)}</ul>}
    </section>

  </main>;
}
