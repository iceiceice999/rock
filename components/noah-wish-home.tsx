'use client';
import { NoahText } from '@/components/noah-locale';

/**
 * 願いの入口（docs/services/noah-wish.md）。Noah のホームの 1 枚目。
 *
 * 本人の指示（2026-12-04）「自分が欲しいものどうやって取れる？」「甘いもの食べたいなと思ったら甘いものが出てくれ」「考えるだけで、話すだけで」「テキストで打ってもいいし」
 * 「日常を過ごしてるだけで、そういうサジェストがどんどん溜まってって、あとはやるだけ」「いろんな性格を持って出てくる」「たまごっち。」
 *
 * - NoahWishHero: 「なにがほしい？」。話すか書くと、係が名乗り出る。今の時間に合う例、たまった物、うちの係。
 * - NoahWishView: 願いの結果。1 番目の係の答えをその場で出し、ほかの係を横に並べる。
 * - NoahHelperPage: Agent をながめる並びに入る、Noah の小さな Agent の 1 枚。
 * 願いの読み方は lib/noah-wish.ts、その場の答えは lib/noah-wish-instant.ts。どちらも端末の中の計算で、通信しない。
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowRight, Check, ExternalLink, Mic, Square, X } from 'lucide-react';
import type { NoahAgentCard } from '@/lib/noah-agent-cards';
import { NOAH_TEMPER_VIEW, NOAH_STAGE_LABELS, noahCharacterOf, noahStage, noahTemperOf } from '@/lib/noah-character';
import { NOAH_LIFE_LABELS, noahLifeState, noahResting, noahShelfSlots } from '@/lib/noah-life';
import type { LocalSpeechConstructor } from '@/lib/mini-local-speech';
import { noahPinColors } from '@/lib/noah-pin-diagram';
import { noahPinTopic } from '@/lib/noah-pins';
import { noahSpeciesCharacterOf } from '@/lib/noah-species';
import { noahCardHref } from '@/lib/noah-project-view';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import { NOAH_DOORS, noahIsEarnPhrase, noahReadWish, noahWishChips, type NoahHelper, type NoahWishReading } from '@/lib/noah-wish';
import { NOAH_WISH_CAST, noahCastCharacter } from '@/lib/noah-wish-cast';
import { NOAH_INSTANT_IDS, noahInstant, type NoahInstantId } from '@/lib/noah-wish-instant';
import {
  NOAH_WISH_EMPTY, NOAH_WISH_EVE_KEY, NOAH_WISH_STORE_KEY, noahWishCheck, noahWishDemand, noahWishDone, noahWishHabits, noahWishKeep, noahWishLoad, noahWishMet, noahWishOpen, noahWishSave, noahWishUse,
  type NoahWishState,
} from '@/lib/noah-wish-store';
import { noahNeedRemember } from '@/lib/noah-need-store';
import { noahNeedIsSensitive } from '@/lib/noah-need-concepts';
import { evePainTerms } from '@/lib/eve-pain-intake';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { startNoahWishVoice } from '@/lib/noah-wish-voice';
import NoahCharacterTile, { NoahDoorTile, NoahTiger } from './noah-character';
import NoahWishResult from './noah-wish-result';
import EveEarnPlanCard, { useEveEarn } from './eve-earn-plan';
import styles from './noah-wish.module.css';

export function noahWishHref(wish?: string | null, helper?: string | null) {
  const params = new URLSearchParams();
  if (wish) params.set('wish', wish.slice(0, 400));
  if (helper) params.set('helper', helper);
  return params.size ? `/noah?${params}` : '/noah';
}

/** 今の時刻（1 分ごとに新しくする）。サーバーとブラウザで時刻（と時差）が違うので、サーバーでは null（画面が出た後に入る）。 */
let clock: Date | null = null;
const readClock = () => { const now = Date.now(); if (!clock || now - clock.getTime() >= 60_000) clock = new Date(now); return clock; };
const watchClock = (notify: () => void) => { const timer = setInterval(notify, 60_000); return () => clearInterval(timer); };
export function useNoahNow(): Date | null {
  return useSyncExternalStore(watchClock, readClock, () => null);
}

const listeners = new Set<() => void>();
let cache: NoahWishState | null = null;
/** このブラウザの保存場所。保存を止めているブラウザでは undefined（その時は、とっておけないだけで、画面は動く）。 */
const storage = () => { try { return window.localStorage; } catch { return undefined; } };
const readStore = () => (cache ??= noahWishLoad(storage()));
function subscribeStore(listener: () => void) {
  listeners.add(listener);
  const other = (event: StorageEvent) => { if (event.key === NOAH_WISH_STORE_KEY || event.key === null) { cache = null; listener(); } };
  window.addEventListener('storage', other);
  return () => { listeners.delete(listener); window.removeEventListener('storage', other); };
}
/** たまった物（このブラウザの中だけ）。 */
export function useNoahWishStore(): [NoahWishState, (change: (state: NoahWishState) => NoahWishState) => void] {
  const state = useSyncExternalStore(subscribeStore, readStore, () => NOAH_WISH_EMPTY);
  const update = useCallback((change: (state: NoahWishState) => NoahWishState) => {
    const next = change(readStore());
    if (next === cache) return;
    cache = next;
    noahWishSave(storage(), next);
    for (const listener of listeners) listener();
  }, []);
  return [state, update];
}

/** 願いの欄に打った途中の字を、欄の外で持つ物。欄が作り直されても（一覧の読み直しなど）、続きから書ける。 */
export type NoahWishDraft = { read: () => string; write: (text: string) => void };
export function newNoahWishDraft(): NoahWishDraft {
  let kept = '';
  return { read: () => kept, write: text => { kept = text; } };
}

/** 言う・書く所。声は、端末の中だけで文字にする。使えないブラウザでは、文字の欄へ移って、キーボードのマイクを使ってもらう。 */
function WishForm({ inputId, question, hint = '甘いもの食べたい', draft, onSubmit }: { inputId?: string; question?: string; hint?: string; draft?: NoahWishDraft; onSubmit: (text: string) => void }) {
  const [text, setTyped] = useState(() => draft?.read() ?? ''), [listening, setListening] = useState(false), [notice, setNotice] = useState('');
  const input = useRef<HTMLInputElement>(null), stop = useRef<(() => void) | null>(null), heard = useRef('');
  /** 部品が消えた後か。消える時に止めた声では、頼まない（聞いた字は、欄の外の置き場 draft に残る）。 */
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; stop.current?.(); }; }, []);
  function setText(value: string) {
    setTyped(value);
    draft?.write(value);
  }
  function send(value: string) {
    const clean = value.trim();
    if (!clean) return;
    setText('');
    onSubmit(clean);
  }
  function submit(event?: { preventDefault(): void }) {
    event?.preventDefault();
    send(text);
  }
  async function speak() {
    if (listening) { stop.current?.(); return; }
    setNotice('');
    const speech = window as unknown as { SpeechRecognition?: LocalSpeechConstructor; webkitSpeechRecognition?: LocalSpeechConstructor };
    try {
      heard.current = '';
      stop.current = await startNoahWishVoice(speech.SpeechRecognition ?? speech.webkitSpeechRecognition, {
        heard: (value) => { heard.current = value; setText(value); },
        ended: (message) => {
          stop.current = null;
          if (gone.current) return;
          setListening(false);
          if (message) { setNotice(message); input.current?.focus(); }
          else send(heard.current);
        },
      });
      // 用意を待つ間に部品が消えていたら、聞き始めずに止める。
      if (gone.current) { stop.current?.(); return; }
      setListening(true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '');
      input.current?.focus();
    }
  }
  return <form className={styles.form} onSubmit={submit} data-listening={listening ? '' : undefined}>
    <div className={styles.field}>
      <input ref={input} id={inputId} type="text" name="wish" value={text} onChange={(event) => setText(event.target.value)} maxLength={400} autoComplete="off" enterKeyHint="go"
        aria-label={question ?? 'ほしい物・やりたい事'} placeholder={listening ? '聞いています…' : question ?? hint} />
      <button type="button" className={styles.mic} onClick={() => void speak()} aria-pressed={listening} aria-label={listening ? '聞くのを止める' : '声で言う'}>
        {listening ? <Square size={18} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
      </button>
      <button type="submit" className={styles.go} disabled={!text.trim()} aria-label="頼む"><ArrowRight size={20} aria-hidden="true" /></button>
    </div>
    {notice && <output className={styles.notice}>{notice}</output>}
  </form>;
}

/** とっておいた願い（あとはやるだけの物・作ってほしい物）。 */
function KeptTray({ state, update, onEve }: { state: NoahWishState; update: ReturnType<typeof useNoahWishStore>[1]; onEve: (text: string) => void }) {
  const [all, setAll] = useState(false);
  const open = noahWishOpen(state), demand = noahWishDemand(state);
  if (open.length + demand.length === 0) return null;
  const shown = all ? open : open.slice(0, 3);
  return <div className={styles.tray}>
    {open.length > 0 && <>
      <h3>あとは、やるだけ <span>{open.length}</span></h3>
      <ul>{shown.map((item) => <li key={item.id}>
        <Link href={noahWishHref(item.text)}>{item.text}</Link>
        <button type="button" onClick={() => update((value) => noahWishDone(value, item.id, true))} aria-label={`「${item.text}」を済みにする`}><Check size={18} aria-hidden="true" /></button>
      </li>)}</ul>
      {open.length > 3 && <button type="button" className={styles.more} onClick={() => setAll((value) => !value)}>{all ? '少なく見る' : `ほか ${open.length - 3} 件`}</button>}
    </>}
    {demand.length > 0 && <>
      <h3>作ってほしい物 <span>{demand.length}</span></h3>
      <ul>{demand.slice(0, all ? undefined : 2).map((item) => <li key={item.id}>
        <span>{item.text}</span>
        <button type="button" data-wide="" onClick={() => onEve(item.text)}>Eve に頼む</button>
      </li>)}</ul>
    </>}
  </div>;
}

/** うちの係（本人が使った、Noah の小さな Agent）。育ちと、眠り。使われない係は、勝手に下がって眠る。使えば起きる。 */
function MyCast({ state, now }: { state: NoahWishState; now: Date }) {
  const used = NOAH_INSTANT_IDS.flatMap((id) => (state.uses[id] ? [{ id, use: state.uses[id], life: noahLifeState(state.uses[id], now.getTime()) }] : []))
    .sort((a, b) => b.use.last - a.use.last);
  if (used.length === 0) return null;
  const awake = used.filter((item) => !noahResting(item.life)), resting = used.filter((item) => noahResting(item.life));
  const member = ({ id, use, life }: typeof used[number], index: number) => <li key={id}>
    <Link href={noahWishHref(null, id)} aria-label={`${NOAH_WISH_CAST[id].name}（${NOAH_STAGE_LABELS[noahStage(use.uses)]}・${NOAH_LIFE_LABELS[life]}）`}>
      <NoahCharacterTile character={noahCastCharacter(id)} motion={NOAH_TEMPER_VIEW[NOAH_WISH_CAST[id].temper].motion} resting={noahResting(life)} size="mini" delay={index * 240} />
      <strong>{NOAH_WISH_CAST[id].name}</strong>
      <small>{life === 'active' ? NOAH_STAGE_LABELS[noahStage(use.uses)] : NOAH_LIFE_LABELS[life]}</small>
    </Link>
  </li>;
  return <div className={styles.cast}>
    <h3>うちの係 <span>{awake.length}</span></h3>
    <ul>{awake.map(member)}</ul>
    {resting.length > 0 && <details><summary>眠っている係 {resting.length}（使うと起きます）</summary><ul>{resting.map(member)}</ul></details>}
  </div>;
}

/** Eve に、願いを渡して開く。 */
function useAskEve() {
  const router = useRouter();
  return useCallback((text: string) => {
    const clean = text.trim().slice(0, 200);
    const signature = [...evePainTerms(clean)].sort((a, b) => b.length - a.length || a.localeCompare(b)).filter((term, index, list) => !list.slice(0, index).some(longer => longer.includes(term))).slice(0, 8).sort();
    void (async () => {
      try {
        const profile = await fetch('/api/noah/profile', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        const scope = profile.ok ? ((await profile.json()) as { ownerScope?: string | null }).ownerScope ?? null : null;
        if (scope && signature.length) await fetch('/api/eve/need-requests', {
          method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope },
          body: JSON.stringify({ signature, brief: clean, sensitive: noahNeedIsSensitive(clean) }),
        });
      } catch { /* Eve画面は開く。送れない時も、入力を失わせない。 */ }
      try { window.sessionStorage.setItem(NOAH_WISH_EVE_KEY, `「${text}」を叶える Agent を作りたいです。`); } catch { /* 渡せない時は、Eve の画面で書いてもらう。 */ }
      router.push('/noah/engineering');
    })();
  }, [router]);
}

export function NoahWishHero({ compact = false, draft, children }: {
  /** PC の、一覧の中に置く形。 */
  compact?: boolean;
  /** 打った途中の字の置き場所。渡すと、この部品が作り直されても字が残る。 */
  draft?: NoahWishDraft; children?: ReactNode;
}) {
  const router = useRouter(), now = useNoahNow(), askEve = useAskEve();
  const [state, update] = useNoahWishStore();
  const chips = useMemo(() => (now ? [...new Set([...noahWishHabits(state, now), ...noahWishChips(now)])].slice(0, 6) : []), [state, now]);
  const go = (text: string) => router.push(noahWishHref(text));
  return <div className={styles.hero} data-compact={compact ? '' : undefined} data-noah-wish-hero="">
    <div className={styles.heroHead}>
      <NoahTiger />
      <h2 id="noah-wish-title"><NoahText text={"なにが ほしい？"} /></h2>
      <p>話すか、書くだけ。Noah の係が名乗り出ます。</p>
    </div>
    <WishForm inputId="noah-wish-input" draft={draft} onSubmit={go} />
    {chips.length > 0 && <ul className={styles.chips} aria-label="今の時間の例">
      {chips.map((chip) => <li key={chip}><Link href={noahWishHref(chip)}>{chip}</Link></li>)}
    </ul>}
    {now && <KeptTray state={state} update={update} onEve={askEve} />}
    {now && <MyCast state={state} now={now} />}
    {children}
  </div>;
}

type ShelfItem = NoahAgentCard & { section?: 'ran' | 'new' | null; tools?: number | null };
const cardFacts = (card: ShelfItem) => ({ users: card.users, tools: card.tools, oneTap: card.oneTap, section: card.section, run: card.run, external: card.external });

/** 棚の Agent を、願いの言葉で探す（GET /api/noah/discover）。出すのは 3 人まで（常連 2 ＋ 新人 1。lib/noah-life.ts）。 */
function useShelf(query: string | null) {
  const [found, setFound] = useState<{ query: string; items: ShelfItem[]; total: number } | null>(null);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    void fetch(`/api/noah/discover?${new URLSearchParams({ q: query, source: '', order: 'hot', cursor: '0' })}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const page = await response.json() as { items?: ShelfItem[]; total?: number };
        if (!response.ok || !Array.isArray(page.items)) throw Error();
        const { shown } = noahShelfSlots(page.items.map((item, index) => ({ id: item.id, proven: item.section === 'ran' || item.users > 0, score: -index })), { regular: 2, rookie: 1 });
        setFound({ query, items: shown.flatMap((id) => page.items!.filter((item) => item.id === id)), total: page.total ?? page.items.length });
      }).catch(() => { if (!controller.signal.aborted) setFound({ query, items: [], total: 0 }); });
    return () => controller.abort();
  }, [query]);
  return found?.query === query ? found : null;
}

const helperId = (helper: NoahHelper) => (helper.kind === 'instant' ? helper.id : helper.kind === 'door' ? `door:${helper.id}:${helper.query}` : helper.kind === 'shelf' ? `shelf:${helper.query}` : helper.kind);

/** 名乗り出た係の 1 枚（横に並べる札）。ぽよんと出る。 */
function HelperCard({ helper, index, text, onEve }: { helper: NoahHelper; index: number; text: string; onEve: () => void }) {
  const style = { '--helper-index': index } as CSSProperties;
  if (helper.kind === 'instant') {
    const member = NOAH_WISH_CAST[helper.id];
    return <li style={style}><Link href={noahWishHref(text, helper.id)} className={styles.helper}>
      <NoahCharacterTile character={noahCastCharacter(helper.id)} motion={NOAH_TEMPER_VIEW[member.temper].motion} delay={index * 320} />
      <strong>{member.name}</strong><small>{member.does}</small>
    </Link></li>;
  }
  if (helper.kind === 'door') {
    const view = NOAH_DOORS[helper.id];
    return <li style={style}><a href={helper.href} target="_blank" rel="noopener noreferrer" className={styles.helper}>
      <NoahDoorTile delay={index * 320} />
      <strong>{view.name}<ExternalLink size={13} aria-hidden="true" /></strong><small>「{helper.query}」を {view.site} で開く</small>
    </a></li>;
  }
  if (helper.kind === 'eve') {
    return <li style={style}><button type="button" className={styles.helper} onClick={onEve}>
      <NoahCharacterTile character={noahCharacterOf('eve')} motion="sway" delay={index * 320} />
      <strong>Eve</strong><small>無ければ、作ります。</small>
    </button></li>;
  }
  if (helper.kind === 'deck') {
    return <li style={style}><Link href="/noah#noah-collection" className={styles.helper}>
      <NoahCharacterTile character={noahCharacterOf('deck')} motion="wave" delay={index * 320} />
      <strong><NoahText text={"Agent をながめる"} /></strong><small>1 枚ずつ、めくって見ます。</small>
    </Link></li>;
  }
  return null;
}

function ShelfCard({ card, index }: { card: ShelfItem; index: number }) {
  const { temper, fact } = noahTemperOf(cardFacts(card));
  const view = NOAH_TEMPER_VIEW[temper];
  const href = noahCardHref(card) ?? noahReadyDetailHref(card.id);
  return <li style={{ '--helper-index': index } as CSSProperties}><Link href={href} className={styles.helper}>
    <NoahCharacterTile character={noahSpeciesCharacterOf(card.id, card.topic ?? noahPinTopic(card.name, card.summary ?? ''))} motion={view.motion} delay={index * 320} />
    <strong>{card.pin?.title ?? card.name}</strong>
    <em title={fact.text.replace('{count}', String(fact.count ?? ''))}>{view.label}</em>
    <small>{card.summaryJa ?? card.summary}</small>
  </Link></li>;
}

export function NoahWishView({ wish, helper }: { wish: string; helper: string | null }) {
  const router = useRouter(), now = useNoahNow(), askEve = useAskEve();
  const [state, update] = useNoahWishStore();
  const forced = (NOAH_INSTANT_IDS as readonly string[]).includes(helper ?? '') ? helper as NoahInstantId : null;
  const plain: NoahWishReading | null = useMemo(() => (now ? noahReadWish(wish, now) : null), [wish, now]);
  // 「稼ぎたい」の時だけ、登録情報でできる事を聞く。閉じている時・読めない時は、今までの棚の検索のまま。
  const earn = useEveEarn(!forced && noahIsEarnPhrase(wish));
  const earnSay = earn.view ? (earn.view.plan.state === 'ready' ? 'ready' : 'start') : undefined;
  const reading: NoahWishReading | null = useMemo(() => (now && earnSay ? noahReadWish(wish, now, { earn: earnSay }) : plain), [wish, now, plain, earnSay]);
  const primary = useMemo<NoahHelper | null>(() => (forced ? { kind: 'instant', id: forced } : reading?.helpers[0] ?? null), [forced, reading]);
  const result = useMemo(() => (now && primary?.kind === 'instant' ? noahInstant(primary.id, wish, now) : null), [primary, wish, now]);
  const shelfQuery = reading?.helpers.find((item) => item.kind === 'shelf')?.query ?? null;
  const shelf = useShelf(shelfQuery);
  const kept = useMemo(() => state.kept.find((item) => item.text === reading?.text), [state, reading]);
  // 棚に係がいれば、「まだ係がいない」願いではない。棚の返事を待ってから、とっておく。
  const settled = !shelfQuery || shelf !== null;
  const unmet = Boolean(reading?.unmet) && settled && (shelf?.items.length ?? 0) === 0;
  const recorded = useRef('');
  useEffect(() => {
    if (!reading || !now || !settled) return;
    const mark = `${reading.text}|${forced ?? ''}`;
    if (recorded.current === mark) return;
    recorded.current = mark;
    update((value) => {
      const next = reading.text ? noahWishKeep(value, { ...reading, unmet }, now) : value;
      return primary?.kind === 'instant' && result && !result.ask ? noahWishUse(next, primary.id, now.getTime()) : next;
    });
    if (reading.keep && reading.text) void noahNeedRemember({ source: 'wish', text: reading.text, at: now.getTime() });
  }, [reading, now, forced, primary, result, settled, unmet, update]);
  // 記録は、稼ぎ方の返事を待たずに先にする（閉じている人の動きを変えない）。後から開いていると分かった時だけ、「作ってほしい物」から外す。
  useEffect(() => {
    if (earnSay && reading?.text) update((value) => noahWishMet(value, reading.text, 'earn'));
  }, [earnSay, reading, settled, update]);
  if (!now || !reading) return <section className={styles.wish} aria-busy="true"><h2 className={styles.said}>「{wish}」</h2></section>;
  const others = reading.helpers.filter((item) => !primary || helperId(item) !== helperId(primary)).filter((item) => item.kind !== 'shelf');
  const member = primary?.kind === 'instant' ? NOAH_WISH_CAST[primary.id] : null;
  const answer = (next: string) => router.push(noahWishHref(result?.ask && wish ? `${wish} ${next}` : next, result?.ask ? forced : null));
  const row = [
    ...others.filter((item) => item.kind !== 'eve').map((item) => ({ helper: item })),
    ...(shelf?.items ?? []).map((card) => ({ card })),
    ...others.filter((item) => item.kind === 'eve').map((item) => ({ helper: item })),
  ];
  const rowCount = row.length;
  return <section className={styles.wish} aria-label="願いの結果">
    <Link href="/noah" className={styles.back}><ArrowLeft size={18} aria-hidden="true" />入口へ</Link>
    {wish && <h2 className={styles.said}>「{reading.text}」</h2>}
    {!forced && reading.say && reading.need && <p className={styles.say}><NoahText text={reading.say} /></p>}
    {reading.note && <p className={styles.note} role="note">{reading.note}</p>}

    {primary?.kind === 'instant' && member && result && <article className={styles.answer} aria-label={member.name}>
      <header>
        <NoahCharacterTile character={noahCastCharacter(primary.id)} motion={NOAH_TEMPER_VIEW[member.temper].motion} size="mini" />
        <div><strong>{member.name}</strong><small>{NOAH_TEMPER_VIEW[member.temper].label}・{result.ask ? '1 つだけ教えてください。' : NOAH_TEMPER_VIEW[member.temper].line}</small></div>
      </header>
      {result.ask
        ? <><p className={styles.question}>{result.ask}</p><WishForm question={result.ask} onSubmit={answer} /></>
        : <NoahWishResult result={result} checks={kept?.checks} onCheck={kept ? (line, on) => update((value) => noahWishCheck(value, kept.id, line, on)) : undefined} />}
    </article>}

    {primary?.kind === 'door' && <article className={styles.answer} aria-label={NOAH_DOORS[primary.id].name}>
      <header><NoahDoorTile size="mini" /><div><strong>{NOAH_DOORS[primary.id].name}</strong><small>外のサービスを開きます。押すまで、何も送りません。</small></div></header>
      <a href={primary.href} target="_blank" rel="noopener noreferrer" className={styles.open}>
        <span>「{primary.query}」を {NOAH_DOORS[primary.id].site} で開く</span><ExternalLink size={18} aria-hidden="true" />
      </a>
    </article>}

    {primary?.kind === 'eve' && <article className={styles.answer} aria-label="Eve">
      <header><NoahCharacterTile character={noahCharacterOf('eve')} motion="sway" size="mini" /><div><strong>Eve</strong><small>話を聞いて、あなたの Agent を作ります。</small></div></header>
      <button type="button" className={styles.open} onClick={() => askEve(reading.text)}><span>Eve に「{reading.text}」を頼む</span><ArrowRight size={18} aria-hidden="true" /></button>
    </article>}

    {primary?.kind === 'earn' && earn.view && <EveEarnPlanCard view={earn.view} onPick={earn.pick} />}

    {primary?.kind === 'deck' && <article className={styles.answer}>
      <Link href="/noah#noah-collection" className={styles.open}><span>Agent を、1 枚ずつめくって見る</span><ArrowDown size={18} aria-hidden="true" /></Link>
    </article>}

    {reading.keep && <article className={styles.answer}><p className={styles.big}><strong>とっておきました</strong><small>入口の「あとは、やるだけ」に入っています。</small></p></article>}

    {primary?.kind === 'shelf' && !settled && <output className={styles.say}>棚を探しています…</output>}
    {primary?.kind === 'shelf' && settled && !unmet && <p className={styles.say}>棚から、{shelf?.items.length} 人が名乗り出ました。</p>}

    {unmet && <article className={styles.answer} data-unmet="">
      <p className={styles.text}>まだ、この願いの係はいません。「作ってほしい物」に入れました。</p>
      <button type="button" className={styles.open} onClick={() => askEve(reading.text)}><span>Eve に作ってもらう</span><ArrowRight size={18} aria-hidden="true" /></button>
    </article>}

    {rowCount > 0 && <section className={styles.helpers} aria-label="名乗り出た係">
      <h3>{primary && primary.kind !== 'shelf' && !unmet ? 'ほかにも、名乗り出ています' : '名乗り出た係'}</h3>
      <ul>
        {/* 並びは、その場で答える係と外の入口 → 棚の Agent → Eve（無ければ作る）。 */}
        {row.map((item, index) => ('card' in item
          ? <ShelfCard key={item.card.id} card={item.card} index={index} />
          : <HelperCard key={helperId(item.helper)} helper={item.helper} index={index} text={reading.text} onEve={() => askEve(reading.text)} />))}
      </ul>
      {shelf && shelf.total > shelf.items.length && shelfQuery && <Link className={styles.all} href={`/noah?${new URLSearchParams({ q: shelfQuery })}#noah-collection`}>
        棚の「{shelfQuery}」を全部見る（{shelf.total.toLocaleString('ja-JP')} 件）
      </Link>}
    </section>}

    <div className={styles.again}>
      <h3>ほかの事を頼む</h3>
      <WishForm hint="ほかに、ほしい物は？" onSubmit={(text) => router.push(noahWishHref(text))} />
    </div>
  </section>;
}

type Swipe = { id: number; x: number; y: number; horizontal: boolean };
/** 左右のスワイプ（右 = 頼む、左 = 見送る）。上下の動きは、並びのめくりに渡す。 */
function useSwipe(onLeft: () => void, onRight: () => void) {
  const gesture = useRef<Swipe | null>(null);
  const [drag, setDrag] = useState(0);
  return { drag, handlers: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => { if (event.isPrimary && event.pointerType === 'touch') gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: false }; },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const active = gesture.current;
      if (!active || active.id !== event.pointerId) return;
      const dx = event.clientX - active.x, dy = event.clientY - active.y;
      if (!active.horizontal) {
        if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) { gesture.current = null; return; }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        active.horizontal = true;
      }
      setDrag(dx);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const active = gesture.current;
      gesture.current = null; setDrag(0);
      if (!active?.horizontal) return;
      const dx = event.clientX - active.x;
      if (Math.abs(dx) >= 64) (dx < 0 ? onLeft : onRight)();
    },
    onPointerCancel: () => { gesture.current = null; setDrag(0); },
  } };
}

/** Agent をながめる並びの 1 枚：Noah の小さな Agent。 */
export function NoahHelperPage({ id, onSkip }: { id: NoahInstantId; onSkip: () => void }) {
  const router = useRouter();
  const member = NOAH_WISH_CAST[id], character = noahCastCharacter(id), colors = noahPinColors(character.tone);
  const href = noahWishHref(null, id);
  const { drag, handlers } = useSwipe(onSkip, () => router.push(href));
  return <article className={styles.helperPage} data-noah-helper-page={id} aria-label={member.name}
    style={{ '--page-ground': colors.bg1, '--page-ink': colors.mark, '--swipe-offset': `${Math.max(-34, Math.min(drag / 2, 34))}px` } as CSSProperties} {...handlers}>
    <div className={styles.helperFace}>
      <p className={styles.bubble}>{NOAH_TEMPER_VIEW[member.temper].line}</p>
      <NoahCharacterTile character={character} motion={NOAH_TEMPER_VIEW[member.temper].motion} size="page" label={`${member.name}の顔`} />
    </div>
    <div className={styles.helperInfo}>
      <small>Noah の小さな Agent・{NOAH_TEMPER_VIEW[member.temper].label}</small>
      <h2>{member.name}</h2>
      <p>{member.does}</p>
      <Link className={styles.example} href={noahWishHref(member.example, id)}>たとえば「{member.example}」</Link>
      <div className={styles.pageActions}>
        <button type="button" onClick={onSkip}><X size={18} aria-hidden="true" /><NoahText text={"見送る"} /></button>
        <Link href={href} data-primary=""><NoahText text={"頼む"} /><ArrowRight size={18} aria-hidden="true" /></Link>
      </div>
    </div>
  </article>;
}
