'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { noahReadWish } from '@/lib/noah-wish';
import { NOAH_WISH_CAST } from '@/lib/noah-wish-cast';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import type { NoahInstantId } from '@/lib/noah-wish-instant';
import { noahMakeSearchAnswer } from '@/lib/noah-make-on-miss';
import { NOAH_MAKE_ADOPT_PATH, NOAH_MAKE_TYPES_PATH, noahMakeEvidence, noahMakeTypeListRead, noahMakeTypesReuse, type NoahMakeTypeList, type NoahMakeTypesKept } from '@/lib/noah-make-candidates';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { eveMakeHref, eveMakePress } from '@/lib/eve-make-handoff';
import { useEveOneTap } from './eve-one-tap';
import { useNoahLocale } from './noah-locale';
import styles from './noah-pins.module.css';
import unified from './noah-unified.module.css';
import own from './noah-search-empty.module.css';

/**
 * 困りごとの入力欄へ文を渡す鍵（lib/eve-pain-intake.ts の NOAH_PAIN_DRAFT_KEY と同じ値。試験で同じ事を確かめる）。
 * ここで lib/eve-pain-intake.ts を読まないのは、この部品を描くホームの試験の台（tests/fixtures/noah/screen.mjs）が、その lib を持たないため。
 */
const PAIN_DRAFT_KEY = 'noah-pain-draft-v1';
const PAIN_DRAFT_MAX_CHARS = 400;
/** 小さな Agent を出す数。 */
const HELPER_LIMIT = 3;

/**
 * Eve の「作る」の相談の入口（lib/noah-engineering-eve.ts の engineeringEveHref('create', locale) と同じ形。試験で同じ事を確かめる）。
 * URL には段と言語だけを載せ、入れた言葉は載せない。言葉は、願いの入口と同じ鍵（NOAH_WISH_EVE_KEY）で Eve の相談欄に渡す。
 */
export const noahSearchEveHref = (locale: string) => `/noah/engineering?${new URLSearchParams({ step: 'create', lang: locale }).toString()}#eve-compose`;
export const noahSearchPainHref = '/noah/pain';

/** ブラウザの中の保存先に 1 つ書く。書けない時は、渡さずに開くだけ（開いた先で書いてもらう）。 */
export function noahSearchHandOver(key: string, value: string) {
  try { window.sessionStorage.setItem(key, value); } catch { /* 渡せない時は、開いた先で書いてもらう。 */ }
}

/**
 * 確かめた型の一覧（W-eve-search-to-build-3）。検索の言葉を付けずに、まとめて読む（URL にも本文にも、言葉を載せない）。
 * 5 分（候補）は、同じ答えを使い回す。使い回すのは、同じ本人の印（ownerScope）の時だけ。返事の本人が違う時は、使わず、残さない。
 * 読めなかった時も、その間は読み直さない。ただし、本人を確かめられなかった時（401）は残さない（使い始めた後に、すぐ読めるように）。
 * 読めない時は null（今の「待つ」が出る）。
 */
let makeTypes: (NoahMakeTypesKept & { pending?: Promise<NoahMakeTypeList | null> }) | null = null;
function loadMakeTypes(asked: string): Promise<NoahMakeTypeList | null> {
  const at = Date.now();
  if (makeTypes && noahMakeTypesReuse(makeTypes, asked, at)) return makeTypes.pending ?? Promise.resolve(makeTypes.list);
  let keep = true;
  const pending: Promise<NoahMakeTypeList | null> = fetch(NOAH_MAKE_TYPES_PATH, { signal: AbortSignal.timeout(8000) })
    .then(async response => {
      if (!response.ok) { keep = response.status !== 401; return null; }
      const body = await response.json() as { ownerScope?: unknown };
      if (asked && body.ownerScope !== asked) { keep = false; return null; }
      return noahMakeTypeListRead(body);
    }).catch(() => null)
    .then(list => { if (makeTypes?.pending === pending) makeTypes = keep ? { at, asked, list } : null; return list; });
  makeTypes = { at, asked, list: null, pending };
  return pending;
}
/**
 * enabled は、設定（EVE_MAKE_ONE_TAP と EVE_MAKE_READY）が両方開いている時だけ true。閉じている時は、通信しない。
 * ownerScope は、画面が知っている本人の印。null（まだ分からない・使い始めていない）の間は、読まない。
 */
function useNoahMakeTypes(enabled: boolean, ownerScope: string | null | undefined) {
  const [loaded, setLoaded] = useState<{ asked: string; list: NoahMakeTypeList | null } | null>(null);
  const asked = ownerScope ?? '', read = enabled && ownerScope !== null;
  useEffect(() => {
    if (!read) return;
    let active = true;
    void loadMakeTypes(asked).then(list => { if (active) setLoaded({ asked, list }); });
    return () => { active = false; };
  }, [read, asked]);
  return read && loaded?.asked === asked ? loaded.list : null;
}

function NoahUseReadyType({ id, name, ownerScope }: { id: string; name: string; ownerScope: string }) {
  const { t } = useNoahLocale();
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'error' | 'owner' | 'full' | 'browser-full'>('idle');
  useEffect(() => () => request.current?.abort(), []);
  async function adopt() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setStatus('saving');
    try {
      const response = await fetch(NOAH_MAKE_ADOPT_PATH, {
        method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
        body: JSON.stringify({ typeId: id }), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      });
      const body = await response.json() as { id?: unknown; ownerScope?: unknown; error?: unknown };
      if (controller.signal.aborted) return;
      if (response.ok && body.ownerScope === ownerScope && typeof body.id === 'string' &&
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(body.id)) {
        window.location.assign('/noah/engineering?personal=' + encodeURIComponent(body.id));
        return;
      }
      if (body.error === 'owner_changed') setStatus('owner');
      else if (body.error === 'agent_limit') setStatus('full');
      else if (body.error === 'browser_agent_limit') setStatus('browser-full');
      else setStatus('error');
    } catch {
      if (!controller.signal.aborted) setStatus('error');
    } finally { request.current = null; }
  }
  return <>
    <button className={own.helper} type="button" disabled={status === 'saving'} data-noah-make-ready={id} onClick={() => void adopt()}>
      <strong>{name}</strong><span>{t(status === 'saving' ? '準備しています…' : '自分用に保存')}</span>
    </button>
    {status === 'owner' && <p role="alert">{t('アカウントが変わりました。画面を読み直してください。')}</p>}
    {status === 'full' && <p role="alert">{t('自分用 Agent の数が上限に達しているので、作れません。')}</p>}
    {status === 'browser-full' && <p role="alert">{t('今日は、ブラウザだけの保存先からの受付が、Noah 全体の上限に達しました。時間をおいて（日本時間の 9 時を過ぎてから）、また試してください。')}</p>}
    {status === 'error' && <p role="alert">{t('接続を確認して、もう一度お試しください。')}</p>}
  </>;
}

export function NoahSearchMakeOffer({ words, compact = false, ownerScope }: { words: string; compact?: boolean; ownerScope?: string | null }) {
  const { t, locale } = useNoahLocale();
  const { open, ready } = useEveOneTap();
  // 候補を渡す。言葉と型を合わせるのは、この端末の中だけ。一覧が無い時・合う型が無い時は、今までと同じ答えになる。
  const list = useNoahMakeTypes(open && ready === true, ownerScope);
  const evidence = useMemo(() => noahMakeEvidence(words,
    list && !ownerScope ? { ...list, types: list.types.filter(type => !type.adopt) } : list), [words, list, ownerScope]);
  const answer = noahMakeSearchAnswer(words, evidence);
  // 出した型が合わない時も、作る方へ進める（R-eve-search-to-build-05）。押した 1 回が「送って作る」の合図なので、送る事を、押す所のすぐ上に書く。
  const anyway = <>
    <p>{t('この言葉を Eve のクラウドへ送って作ります。')}</p>
    <Link className={styles.recovery} href={eveMakeHref(noahSearchEveHref(locale))} data-noah-make-anyway=""
      onClick={() => { eveMakePress(t('「{query}」に合う Agent を作りたいです。', { query: words })); }}>{t('合わない時は、この Agent を作る')}</Link>
  </>;
  if (answer?.kind === 'ready') {
    const adopt = answer.candidateIds.some(id => evidence.types.get(id)?.adopt);
    return <section className={own.makeOffer} data-noah-make-offer={adopt ? 'type-trial' : 'ready'}>
      <h2 className={own.heading}>{t(adopt ? '試運転できる型' : 'すぐ使える')}</h2>
      <p>{t(adopt ? '例題に通った型を自分用に保存して、試運転できます。' : answer.reason)}</p>
      <ul className={own.helperList}>
        {answer.candidateIds.map((id) => {
          const type = evidence.types.get(id);
          if (!type || (type.adopt && !ownerScope)) return null;
          return <li key={id}>{type.adopt && ownerScope
            ? <NoahUseReadyType key={ownerScope} id={id} name={type.name} ownerScope={ownerScope} />
            : <Link className={own.helper} href={type.href} data-noah-make-ready={id}><strong>{type.name}</strong><span>{t('使う')}</span></Link>}</li>;
        })}
      </ul>
      {anyway}
    </section>;
  }
  const connectType = answer?.kind === 'connect' ? evidence.types.get(answer.candidateId) : undefined;
  if (answer?.kind === 'connect' && connectType) return <section className={own.makeOffer} data-noah-make-offer="connect">
    <h2 className={own.heading}>{t('つなげば使える')}</h2>
    <p>{t(answer.reason)}</p>
    <p>{t('つなぐ物')}: {answer.connections.map(id => connectType.connections.find(item => item.id === id)?.name ?? id).join('、')}</p>
    <Link className={compact ? styles.recovery : unified.primary} href={connectType.href} data-noah-make-connect={connectType.id}>{t('つないで作る')}</Link>
    {anyway}
  </section>;
  if (answer?.kind === 'unavailable') return <section className={own.makeOffer} data-noah-make-offer="unavailable">
    <h2 className={own.heading}>{t('できない')}</h2>
    <p>{t(answer.reason)}</p>
    <Link className={styles.recovery} href="/noah/inbox">{t(answer.alternative)}</Link>
  </section>;
  if (answer?.kind !== 'wait') return null;
  return <section className={own.makeOffer} data-noah-make-offer="wait">
    <h2 className={own.heading}>{t('作るのに少し待つ')}</h2>
    <p>{t(answer.reason)} {t(answer.timeEstimate)}</p>
    {/* 設定 EVE_MAKE_ONE_TAP が開いている時は、押した 1 回が「送って作る」の合図になる。押す前には、言葉をどこへも送らない。 */}
    <p>{t(open ? 'この言葉を Eve のクラウドへ送って作ります。' : 'Eve の相談画面に文を渡します。クラウドへの送信は相談画面で確認できます。')}</p>
    {open ? <Link className={compact ? styles.recovery : unified.primary} href={eveMakeHref(noahSearchEveHref(locale))} data-noah-search-eve="" data-noah-make-one-tap=""
      onClick={() => { eveMakePress(t('「{query}」に合う Agent を作りたいです。', { query: words })); }}>
      {t('この Agent を作る')}
    </Link> : <Link className={compact ? styles.recovery : unified.primary} href={noahSearchEveHref(locale)} data-noah-search-eve=""
      onClick={() => noahSearchHandOver(NOAH_WISH_EVE_KEY, t('「{query}」に合う Agent を作りたいです。', { query: words }))}>
      {t(compact ? 'Eve に作ってもらう' : 'この困りごとを Eve に伝えて、Agent を作る')}
    </Link>}
  </section>;
}

/**
 * 一覧が 0 件の時の画面（docs/noah/spec-250-first-look.md の 3.1）。
 * query は入れた言葉（絞り込みだけで 0 件の時は空）。onClear は「検索条件をクリア」を押した時。
 * ownerScope は、画面が知っている本人の印（確かめた型の一覧を、本人ごとに分けて使い回すため）。まだ分からない時は null。
 * 形（名前と引数）は、呼ぶ側（components/noah-pin-home.tsx）との約束。変えない。
 *
 * 上から: 見出し → その場で答える小さな Agent（日本語の時だけ。0〜3 個）→ 作れるかの案内 → 困りごとから選ぶ → クリアと、すぐ使える Agent。
 * 入れた言葉は、URL に載せない。外へ送らない。渡すのは、本人が押した時に、このタブの中の保存先（sessionStorage）だけ。
 */
export default function NoahSearchEmpty({ query, onClear, ownerScope }: { query: string; onClear?: () => void; ownerScope?: string | null }) {
  const { t, locale } = useNoahLocale();
  const words = query.trim();
  // 願いの入口（/noah?wish=）と同じ読み方で、当たった小さな Agent を、当たりの強い順に 3 つまで。
  const helpers = useMemo<NoahInstantId[]>(() => {
    if (!words || locale !== 'ja') return [];
    const ids: NoahInstantId[] = [];
    for (const helper of noahReadWish(words, new Date()).helpers) if (helper.kind === 'instant' && !ids.includes(helper.id)) ids.push(helper.id);
    return ids.slice(0, HELPER_LIMIT);
  }, [words, locale]);

  return <div className={`${styles.status} ${own.empty}`} data-noah-search-empty="">
    <p className={own.title}>{words ? t('「{query}」に合う Agent は、まだありません。', { query: words }) : t('この条件のAgentはまだありません。')}</p>

    {helpers.length > 0 && <section className={own.helpers} aria-labelledby="noah-search-empty-helpers">
      <h2 id="noah-search-empty-helpers" className={own.heading}>{t('すぐ答えられる小さな Agent')}</h2>
      <ul className={own.helperList}>
        {helpers.map((id) => {
          const cast = NOAH_WISH_CAST[id];
          return <li key={id}>
            <Link className={own.helper} href={`/noah?helper=${id}`} data-noah-helper={id}>
              <strong>{cast.name}</strong>
              <span>{cast.does}</span>
              <small>{`例「${cast.example}」`}</small>
            </Link>
          </li>;
        })}
      </ul>
    </section>}

    {words && <NoahSearchMakeOffer words={words} ownerScope={ownerScope} />}
    <div className={own.actions}>
      <Link className={styles.recovery} href={noahSearchPainHref} data-noah-search-pain=""
        onClick={() => { if (words) noahSearchHandOver(PAIN_DRAFT_KEY, words.slice(0, PAIN_DRAFT_MAX_CHARS)); }}>
        {t('困りごとから選ぶ')}
      </Link>
      {onClear && <button type="button" className={styles.recovery} onClick={onClear}>{t('検索条件をクリア')}</button>}
      <Link className={styles.recovery} href="/noah?collectionSource=noah">{t('すぐ使えるAgentを見る')}</Link>
    </div>
  </div>;
}
