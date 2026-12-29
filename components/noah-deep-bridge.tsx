'use client';
import { NoahText, useNoahLocale } from '@/components/noah-locale';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { noahDeepCitation, noahDeepDay, noahDeepDraft, noahDeepRecordKey, noahDeepSpread, noahDeepTag } from '@/lib/noah-deep-cite';
import type { NoahDeepRecord } from '@/lib/noah-deep-connectors';
import { noahDeepOwnAdd, noahDeepOwnLoad, noahDeepOwnSave } from '@/lib/noah-deep-own';
import { NOAH_DEEP_KIND_LABEL, NOAH_DEEP_LADDER, noahDeepOwnDoorUrl, noahDeepPlace, noahDeepPlan, type NoahDeepOwnPlace, type NoahDeepPlace, type NoahDeepPlanRow } from '@/lib/noah-deep-places';
import { noahDeepResultProblems, noahDeepRunner, noahDeepSleep, type NoahDeepPlaceResult, type NoahDeepRunner } from '@/lib/noah-deep-run';
import { NOAH_DEEP_TEXT_MAX, noahDeepPick, noahDeepRead, noahDeepTermOk, type NoahDeepReading, type NoahDeepTerms } from '@/lib/noah-deep-terms';
import {
  NOAH_DEEP_EVE_TEXT, noahDeepAddWord, noahDeepAllDone, noahDeepByLine, noahDeepDoorTags, noahDeepOthers, noahDeepRemoveWord, noahDeepSaveNowUrl, noahDeepSearchHref,
  noahDeepSections, noahDeepStartStates, noahDeepStatusLine, noahDeepSummaryLine, noahDeepUsedLine, type NoahDeepLine, type NoahDeepPlaceState,
} from '@/lib/noah-deep-view';
import { NOAH_BRIDGE_TAG, noahBridgeMessage, noahHandoffTake } from '@/lib/noah-handoff';
import { engineeringEveHref } from '@/lib/noah-engineering-eve';
import styles from './noah-unified.module.css';
import own from './noah-deep-bridge.module.css';

/** Eve の相談の入口（/noah/pain の「Eve に作ってもらう」と同じ行き先。URL には段と言語だけを載せる）。 */
const EVE_CREATE_HREF = engineeringEveHref('create', 'ja');
/** 文を打ってから、探す言葉を作り直すまでの待ち（spec 9 章）。 */
const READ_DELAY_MS = 300;
/** 拡張にたずねてもらう時の打ち切り。 */
const EXTENSION_TIMEOUT_MS = 10_000;
/** 外へのリンクの決まり（新しいタブ。送り元を伝えない）。 */
const OUT = { target: '_blank', rel: 'noopener noreferrer' } as const;

const EMPTY_READING: NoahDeepReading = { text: '', urls: [], candidates: [], terms: { ja: [], latin: [] } };

type Run = { id: number; day: string; terms: NoahDeepTerms; rows: NoahDeepPlanRow[]; states: Record<string, NoahDeepPlaceState> };
type Copied = { kind: 'ok' } | { kind: 'fail'; text: string };
type Wayback = { kind: 'asking' } | { kind: 'found'; url: string; date: string } | { kind: 'none' };

/** 端末の写しの置き場へ写す。写せたら true。 */
async function writeClipboard(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** 取得日（端末の時刻帯）。押した時だけ呼ぶ。 */
function today(): string {
  return noahDeepDay(Date.now());
}

/** sessionStorage は、使えない端末では読むだけで例外を投げる事があるので、包んで取る。 */
function sessionStore(): Storage | null {
  try { return window.sessionStorage; } catch { return null; }
}

/** 本人が足した場所の置き場。使えない端末では null。 */
function localStore(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

/** 場所の枠へ飛ぶ。畳んだ節の中なら、開いてから飛ぶ。 */
function showPlace(id: string) {
  const target = document.getElementById(`deep-place-${id}`);
  if (!target) return;
  const box = target.closest('details');
  if (box) box.open = true;
  target.scrollIntoView({ block: 'start' });
  target.focus({ preventScroll: true });
}

/**
 * 奥の入口（task 260）。気になった文から、検索に出ない正規の場所（国会会議録・法令・論文など）の元の資料を、
 * この端末が直接たずねて並べる。言葉は URL・保存先・記録に残さず、Noah の API も呼ばない。
 * 相手から来た文（題・抜粋・名前・番号）は、文字としてだけ出す。リンクは、たずね役が確かめた url だけ。
 */
export default function NoahDeepBridge({ initialText = '' }: { initialText?: string } = {}) {
  const { t } = useNoahLocale();
  const router = useRouter();
  const [text, setText] = useState(() => initialText.slice(0, NOAH_DEEP_TEXT_MAX));
  const [reading, setReading] = useState<NoahDeepReading>(EMPTY_READING);
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [extension, setExtension] = useState(false);
  const [canPaste, setCanPaste] = useState(false);
  const [pasteFailed, setPasteFailed] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [copied, setCopied] = useState<Record<string, Copied>>({});
  const [wayback, setWayback] = useState<Record<string, Wayback>>({});
  const [eveFailed, setEveFailed] = useState(false);
  // 自分の文を書く: 資料を選ばなくても書いて出せる。選んだ資料と本人の文は、この画面の中だけに置く。もう一度探しても、選んだ物は残す。
  const [picked, setPicked] = useState<NoahDeepRecord[]>([]);
  const [ownText, setOwnText] = useState('');
  const [canShare, setCanShare] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  // 自分の場所: 名前と URL の形だけを、この端末に置く。
  const [ownPlaces, setOwnPlaces] = useState<NoahDeepOwnPlace[]>([]);
  const [ownName, setOwnName] = useState('');
  const [ownUrl, setOwnUrl] = useState('');
  const [ownError, setOwnError] = useState('');
  const [ownUnsaved, setOwnUnsaved] = useState(false);
  const runner = useRef<NoahDeepRunner | null>(null);
  const pending = useRef(new Map<string, (result: unknown) => void>());
  const runCount = useRef(0);
  const readText = useRef('');
  const readyAgain = useRef(false);
  const resultHeading = useRef<HTMLHeadingElement | null>(null);

  // The initial anchor jump can stop short while this section is still loading.
  useEffect(() => {
    if (window.location.hash === '#deep') document.getElementById('deep')?.scrollIntoView?.({ block: 'start' });
  }, []);

  const terms = noahDeepPick(reading.candidates, removed, added);
  const others = noahDeepOthers(reading.candidates, terms);
  const hasTerms = terms.ja.length + terms.latin.length > 0;
  const running = run !== null && !noahDeepAllDone(run.states);
  const live = noahDeepSections(noahDeepPlan(terms, { extension }), extension);

  /** 文を読み直す。文が変わったら、本人が外した言葉は忘れ、足した言葉は残す。 */
  const reread = useCallback((value: string): NoahDeepReading => {
    const next = noahDeepRead(value);
    if (next.text !== readText.current) setRemoved([]);
    readText.current = next.text;
    setReading(next);
    return next;
  }, []);

  // 文を打つと、0.3 秒後に探す言葉を作り直す。
  useEffect(() => {
    const timer = window.setTimeout(() => reread(text), READ_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text, reread]);

  // 頁を開いた時: 渡し（sessionStorage）があれば欄に入れる（自動では探さない）。
  // 渡しは読むと消える。開発の時の「effect を 2 回動かす」仕組みでは、1 回目の時計は片付けられて読まず、2 回目だけが読む。
  // 本番（1 回だけ動く）でも同じく 1 回だけ読む。何も無い時は、欄を空に戻さない。
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const got = noahHandoffTake(sessionStore(), 'deep', Date.now());
      if (got) { setText(got); reread(got); }
      setCanPaste(typeof navigator.clipboard?.readText === 'function');
      setCanShare(typeof navigator.share === 'function');
      setOwnPlaces(noahDeepOwnLoad(localStore()) ?? []);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [reread]);

  // 拡張の橋との知らせ。同じ窓・同じ origin の、形の合う物だけを受ける。
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const message = noahBridgeMessage(event.data);
      if (!message) return;
      if (message.type === 'extension') {
        setExtension(true);
        // 橋が頁より後に入った時は、最初の ready を聞き逃している。初めて extension を受けた時だけ、ready を 1 回送り直す
        // （受けるたびに送ると、やり取りが止まらない）。渡しは拡張の側で 1 回しか届かないので、文が 2 回入る事は無い。
        if (!readyAgain.current) { readyAgain.current = true; window.postMessage({ noah: NOAH_BRIDGE_TAG, type: 'ready', kind: 'deep' }, window.location.origin); }
      }
      else if (message.type === 'handoff' && message.kind === 'deep') { setText(message.text); reread(message.text); }
      else if (message.type === 'answer') pending.current.get(message.id)?.(message.result);
    };
    window.addEventListener('message', onMessage);
    window.postMessage({ noah: NOAH_BRIDGE_TAG, type: 'ready', kind: 'deep' }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, [reread]);

  function getRunner(): NoahDeepRunner {
    if (!runner.current) runner.current = noahDeepRunner({ fetch: (input, init) => window.fetch(input, init), now: () => Date.now(), sleep: noahDeepSleep });
    return runner.current;
  }

  /** 拡張にたずねてもらう。10 秒で打ち切る。返った結果は、頁の側で確かめ直す。 */
  function askExtension(runId: number, placeId: string, words: NoahDeepTerms): Promise<NoahDeepPlaceResult> {
    return new Promise((resolve) => {
      const id = `deep-${runId}-${placeId}`;
      const timer = window.setTimeout(() => { pending.current.delete(id); resolve({ place: placeId, state: 'failed', reason: 'timeout' }); }, EXTENSION_TIMEOUT_MS);
      pending.current.set(id, (result) => {
        window.clearTimeout(timer);
        pending.current.delete(id);
        resolve(noahDeepResultProblems(result, placeId).length ? { place: placeId, state: 'failed', reason: 'shape' } : result as NoahDeepPlaceResult);
      });
      window.postMessage({ noah: NOAH_BRIDGE_TAG, type: 'ask', id, place: placeId, terms: { ja: [...words.ja], latin: [...words.latin] } }, window.location.origin);
    });
  }

  function look() {
    if (running) return;
    // 打ってすぐ押した時は、0.3 秒を待たずに今の文で読む。
    let words = terms;
    if (noahDeepRead(text).text !== readText.current) {
      const next = reread(text);
      words = noahDeepPick(next.candidates, [], added);
    }
    if (words.ja.length + words.latin.length === 0) return;
    const id = ++runCount.current;
    const rows = noahDeepSections(noahDeepPlan(words, { extension }), extension).results;
    setRun({ id, day: today(), terms: words, rows, states: noahDeepStartStates(rows) });
    setCopied({});
    requestAnimationFrame(() => resultHeading.current?.focus());
    for (const row of rows) {
      const ask = row.action === 'ask' ? getRunner().ask(row.place.id, words) : row.action === 'ask-extension' ? askExtension(id, row.place.id, words) : null;
      // 場所ごとに、届いた順に画面を変える（全部を待たない）。
      void ask?.then((result) => setRun((current) => current && current.id === id ? { ...current, states: { ...current.states, [row.place.id]: result } } : current));
    }
  }

  async function paste() {
    setPasteFailed(false);
    try {
      const value = (await navigator.clipboard.readText()).slice(0, NOAH_DEEP_TEXT_MAX);
      setText(value);
      reread(value);
    } catch { setPasteFailed(true); }
  }

  function addWord(word: string) {
    const next = noahDeepAddWord({ removed, added }, word);
    if (!next) return false;
    setRemoved(next.removed);
    setAdded(next.added);
    return true;
  }

  function removeWord(word: string) {
    const next = noahDeepRemoveWord({ removed, added }, word);
    setRemoved(next.removed);
    setAdded(next.added);
  }

  async function copy(key: string, value: string) {
    const ok = await writeClipboard(value);
    setCopied((current) => ({ ...current, [key]: ok ? { kind: 'ok' } : { kind: 'fail', text: value } }));
  }

  async function findCopy(url: string) {
    setWayback((current) => ({ ...current, [url]: { kind: 'asking' } }));
    const found = await getRunner().wayback(url);
    setWayback((current) => ({ ...current, [url]: found ? { kind: 'found', ...found } : { kind: 'none' } }));
  }

  async function toEve() {
    setEveFailed(false);
    if (await writeClipboard(NOAH_DEEP_EVE_TEXT)) router.push(EVE_CREATE_HREF);
    else setEveFailed(true);
  }

  /** 書いた文や選んだ資料が変わったら、「写しました」を消す（前の文の事なので）。 */
  function draftChanged() {
    setShareFailed(false);
    setCopied((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== 'draft')));
  }

  function togglePick(record: NoahDeepRecord) {
    const key = noahDeepRecordKey(record);
    setPicked((current) => current.some((item) => noahDeepRecordKey(item) === key) ? current.filter((item) => noahDeepRecordKey(item) !== key) : [...current, record]);
    draftChanged();
  }

  /** 端末の共有の画面を開く。どこへ出すかは、本人がそこで選ぶ。閉じただけの時は何も言わない。 */
  async function shareDraft(value: string) {
    setShareFailed(false);
    try { await navigator.share({ text: value }); } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setShareFailed(true);
    }
  }

  /** 別のタブで足した物を消さないように、置き場を読み直してから変える。置き場が使えない時は、画面の中の一覧を使う。 */
  function changeOwnPlaces(change: (current: NoahDeepOwnPlace[]) => NoahDeepOwnPlace[] | null) {
    const next = change((ownUnsaved ? null : noahDeepOwnLoad(localStore())) ?? ownPlaces);
    if (!next) return;
    setOwnPlaces(next);
    setOwnUnsaved(!noahDeepOwnSave(localStore(), next));
  }

  function addOwnPlace() {
    setOwnError('');
    changeOwnPlaces((current) => {
      const result = noahDeepOwnAdd(current, { name: ownName, url: ownUrl });
      if (!result.ok) { setOwnError(result.reason); return null; }
      setOwnName('');
      setOwnUrl('');
      return result.places;
    });
  }

  const line = (value: NoahDeepLine) => t(value.text, value.values);
  const summary = run ? noahDeepSummaryLine(run.states) : null;
  const termWords = [...terms.ja, ...terms.latin].join(' ');
  const askedKinds = run ? run.rows.filter((row) => (run.states[row.place.id]?.state ?? 'needs-terms') !== 'needs-terms').map((row) => row.place.kind) : [];
  const spread = noahDeepSpread(picked, askedKinds);
  const pickedKeys = new Set(picked.map(noahDeepRecordKey));
  const draftText = noahDeepDraft(ownText, picked, run?.day ?? '');

  return <div>
    <p className={own.lead}><NoahText text="気になった投稿や文を貼ると、その話の元になる資料を、検索に出てこない正規の場所から探します。Noah は、正しいか誤りかを決めません。出どころを並べるだけです。" /></p>
    <div className={styles.groups}>
      <section className={styles.task} aria-label={t('気になった文')}>
        <form className={own.form} onSubmit={(event) => { event.preventDefault(); look(); }}>
          <label className={own.field}>
            <span className={own.label}><NoahText text="気になった文" /></span>
            <textarea value={text} maxLength={NOAH_DEEP_TEXT_MAX} rows={4} placeholder={t('例：少子化対策の財源として、消費税を上げるべきだ')}
              aria-describedby="deep-text-hint"
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); look(); } }} />
          </label>
          <span id="deep-text-hint" className={own.small}><NoahText text="X の投稿、記事の一部、気になる言葉など（2,000 文字まで）" /></span>
          <div className={styles.actions}>
            {canPaste && <button type="button" className={styles.secondary} onClick={() => void paste()}><NoahText text="貼り付ける" /></button>}
            <button type="submit" className={styles.primary} disabled={!hasTerms || running}><NoahText text="奥を見る" /></button>
          </div>
          {pasteFailed && <p role="alert" className={styles.error}><NoahText text="貼り付けられませんでした。欄に直接貼ってください。" /></p>}
          <p className={own.small}><NoahText text="たずねるのは、あなたの端末です。言葉は、Noah のサーバーへ送りません。保存もしません。" /></p>
        </form>
      </section>

      <section className={styles.task} aria-labelledby="deep-terms">
        <h2 id="deep-terms" className={own.h2}><NoahText text="探す言葉" /></h2>
        <p className={own.small}><NoahText text="押すと外せます。足す事もできます。日本語の場所には、日本語の言葉と英字の言葉を、合わせて 3 つまで使います。英語の場所には、英字の言葉だけを使います。" /></p>
        {hasTerms
          ? <ul className={own.chips} aria-live="polite">{[...terms.ja, ...terms.latin].map((word) => <li key={word}>
              <button type="button" className={own.chip} data-picked="true" aria-pressed="true" onClick={() => removeWord(word)}><span>{word}</span><span aria-hidden="true" className={own.chipMark}>×</span></button>
            </li>)}</ul>
          : <p className={own.lead} aria-live="polite"><NoahText text="探す言葉が、まだありません。文を入れるか、言葉を足してください。" /></p>}
        {others.length > 0 && <>
          <h3 className={own.h3}><NoahText text="ほかの候補" /></h3>
          <ul className={own.chips}>{others.map((candidate) => <li key={candidate.text}>
            <button type="button" className={own.chip} aria-pressed="false" onClick={() => addWord(candidate.text)}><span aria-hidden="true" className={own.chipMark}>＋</span><span>{candidate.text}</span></button>
          </li>)}</ul>
        </>}
        <form className={own.add} onSubmit={(event) => { event.preventDefault(); if (addWord(draft)) setDraft(''); }}>
          <label className={own.addField}>
            <span className={own.label}><NoahText text="言葉を足す" /></span>
            <input value={draft} maxLength={40} onChange={(event) => setDraft(event.target.value)} autoComplete="off" aria-describedby="deep-add-hint" />
          </label>
          <button type="submit" className={styles.secondary} disabled={!noahDeepTermOk(draft)}><NoahText text="足す" /></button>
        </form>
        <p id="deep-add-hint" className={own.small}><NoahText text="「がん」「こども」など、ひらがなだけの言葉はここで足せます。" /></p>
      </section>

      {run && <section className={styles.task} aria-labelledby="deep-results">
        <h2 id="deep-results" className={own.h2} ref={resultHeading} tabIndex={-1}><NoahText text="見つかった資料" /></h2>
        <p className={own.summary} aria-live="polite">{summary ? line(summary) : ''}</p>
        <ul className={own.places}>{run.rows.map((row) => {
          const state = run.states[row.place.id] ?? { state: 'needs-terms' as const };
          const used = noahDeepUsedLine(state);
          return <li key={row.place.id} id={`deep-place-${row.place.id}`} tabIndex={-1} className={own.place} data-state={state.state}>
            <PlaceHead place={row.place} />
            <p className={own.status} aria-live="polite" data-state={state.state}>{state.state === 'asking' && <span className={own.dot} aria-hidden="true" />}{line(noahDeepStatusLine(row.place, state))}</p>
            {used && <p className={own.small}>{line(used)}</p>}
            {state.state === 'found' && <ol className={own.records}>{state.records.map((record, index) => {
              const key = `${record.place}:${record.ref}:${index}`;
              return <RecordItem key={key} record={record} place={row.place} day={run.day} copied={copied[key]} onCopy={(value) => void copy(key, value)} picked={pickedKeys.has(noahDeepRecordKey(record))} onPick={() => togglePick(record)} />;
            })}</ol>}
            {state.state === 'failed' && <>
              <a className={own.outLink} href={noahDeepSearchHref(row.place, run.terms)} {...OUT}><NoahText text="その場所で探す" /></a>
              {noahDeepSearchHref(row.place, run.terms) !== row.place.home && <OpenNote />}
            </>}
            <p className={own.small}>{t(row.place.why)}</p>
            <p className={own.small}><NoahText text="作った人: {maker}・確かめた日 {date}" values={{ maker: t(row.place.maker), date: row.place.checkedAt }} /></p>
          </li>;
        })}</ul>
      </section>}

      <section className={styles.task} aria-labelledby="deep-write">
        <h2 id="deep-write" className={own.h2}><NoahText text="自分の文を書く" /></h2>
        <label className={own.field}>
          <span className={own.label}><NoahText text="あなたの文" /></span>
          <textarea value={ownText} rows={4} aria-describedby="deep-write-hint" onChange={(event) => { setOwnText(event.target.value); draftChanged(); }} />
        </label>
        <p id="deep-write-hint" className={own.small}><NoahText text="文は書き換えません。Noah のサーバーへ送らず、保存もしません。出すのは、あなたが押した時だけです。" /></p>
        <h3 className={own.h3}><NoahText text="付ける出どころ" /></h3>
        <p className={own.small}><NoahText text="出どころを付けるかどうかは、あなたが選びます。付けなくても、出せます。" /></p>
        {picked.length > 0 && <ul className={own.records}>{picked.map((record) => <li key={noahDeepRecordKey(record)} className={own.record}>
          <p className={own.meta}>{record.title}</p>
          <p className={own.tagLine}>{noahDeepPlace(record.place)?.name} {record.url}</p>
          <div className={own.row}><button type="button" className={styles.secondary} aria-label={t('{title}を外す', { title: record.title })} onClick={() => togglePick(record)}><NoahText text="外す" /></button></div>
        </li>)}</ul>}
        <div aria-live="polite">{spread.only && <>
          <p className={own.status} data-state="empty">{spread.others.length === 2
            ? t('{kind}だけです。{first}や{second}にも当たれます。', { kind: t(NOAH_DEEP_KIND_LABEL[spread.only]), first: t(NOAH_DEEP_KIND_LABEL[spread.others[0].kind]), second: t(NOAH_DEEP_KIND_LABEL[spread.others[1].kind]) })
            : t('{kind}だけです。', { kind: t(NOAH_DEEP_KIND_LABEL[spread.only]) })}</p>
          <div className={own.row}>{spread.others.map((place) => <button key={place.id} type="button" className={styles.secondary} onClick={() => showPlace(place.id)}><NoahText text="{name}を見る" values={{ name: place.name }} /></button>)}</div>
        </>}</div>
        <div className={styles.actions}>
          {/* 押せないのは、写す物が 1 字も無い時だけ。文の中身や、出どころの有る無しでは止めない（R-noah-deep-05）。 */}
          <button type="button" className={styles.primary} disabled={!draftText} onClick={() => void copy('draft', draftText)}><NoahText text="写す" /></button>
          {canShare && <button type="button" className={styles.secondary} disabled={!draftText} onClick={() => void shareDraft(draftText)}><NoahText text="共有する" /></button>}
        </div>
        {shareFailed && <p role="alert" className={styles.error}><NoahText text="共有の画面を開けませんでした。「写す」を使ってください。" /></p>}
        <CopyNote copied={copied.draft} label="あなたの文" />
      </section>

      <details className={styles.task} open={hasTerms}>
        <summary className={own.placeSummary}><h2 className={own.h2}><NoahText text="その場所で探す" /></h2></summary>
        <p className={own.small}><NoahText text="次の場所は、決まりがあって、この場で結果を出せません。言葉を入れた形で、その場所の検索の頁を開きます。" /></p>
        <ul className={`${own.places} ${own.grid}`}>{live.doors.map((row) => <li key={row.place.id} id={`deep-place-${row.place.id}`} tabIndex={-1} className={own.place}>
          <PlaceHead place={row.place} />
          {noahDeepDoorTags(row.place, extension).length > 0 && <p className={own.tags}>{noahDeepDoorTags(row.place, extension).map((tag) => <span key={tag} className={own.tag}><NoahText text={tag} /></span>)}</p>}
          <p className={own.small}>{t(row.place.why)}</p>
          {row.place.next && <p className={own.small}>{t(row.place.next)}</p>}
          {row.doorUrl
            ? <>
              <a className={own.outLink} href={row.doorUrl} {...OUT}><NoahText text="{name}で探す" values={{ name: row.place.name }} /></a>
              <OpenNote />
            </>
            : hasTerms && <p className={own.status} data-state="needs-terms">{line(noahDeepStatusLine(row.place, { state: 'needs-terms' }))}</p>}
          <p className={own.small}><NoahText text="作った人: {maker}・確かめた日 {date}" values={{ maker: t(row.place.maker), date: row.place.checkedAt }} /></p>
        </li>)}</ul>
      </details>

      <details className={styles.task} open={hasTerms}>
        <summary className={own.placeSummary}><h2 className={own.h2}><NoahText text="入口だけ案内する場所" /></h2></summary>
        <ul className={`${own.places} ${own.grid}`}>{live.guides.map((row) => {
          const key = `guide:${row.place.id}`;
          const done = copied[key];
          return <li key={row.place.id} id={`deep-place-${row.place.id}`} tabIndex={-1} className={own.place}>
            <PlaceHead place={row.place} />
            <p className={own.small}>{t(row.place.why)}</p>
            <div className={own.row}>
              <a className={own.outLink} href={row.place.home} {...OUT}><NoahText text="入口を開く" /></a>
              <button type="button" className={styles.secondary} disabled={!termWords} onClick={() => void copy(key, termWords)}><NoahText text="言葉を写す" /></button>
            </div>
            <CopyNote copied={done} />
          </li>;
        })}</ul>
      </details>

      {reading.urls.length > 0 && <section className={styles.task} aria-labelledby="deep-wayback">
        <h2 id="deep-wayback" className={own.h2}><NoahText text="この頁の、保存された写し" /></h2>
        <p className={own.small}><NoahText text="押すと、この URL が Internet Archive（保存された頁の図書館）に送られます。" /></p>
        <ul className={own.places}>{reading.urls.map((url) => {
          const state = wayback[url];
          return <li key={url} className={own.place}>
            <p className={own.url}>{url}</p>
            <div className={own.row}>
              <button type="button" className={styles.secondary} disabled={state?.kind === 'asking'} onClick={() => void findCopy(url)}>
                <NoahText text={state?.kind === 'asking' ? 'たずねています…' : '保存された写しを探す'} />
              </button>
            </div>
            <div aria-live="polite">
              {state?.kind === 'found' && <>
                <p className={own.status}><NoahText text="{date} の写しがあります。" values={{ date: state.date }} /></p>
                <div className={own.row}><a className={own.outLink} href={state.url} {...OUT}><NoahText text="写しを開く" /></a></div>
              </>}
              {state?.kind === 'none' && <p className={own.status}><NoahText text="保存された写しは、見つかりませんでした。" /></p>}
              {(state?.kind === 'found' || state?.kind === 'none') && <div className={own.row}><a className={own.outLink} href={noahDeepSaveNowUrl(url)} {...OUT}><NoahText text="今の姿を保存する" /></a></div>}
            </div>
          </li>;
        })}</ul>
      </section>}

      <section className={styles.task} aria-labelledby="deep-ladder">
        <h2 id="deep-ladder" className={own.h2}><NoahText text="どこまで届くか" /></h2>
        <ol className={own.ladder}>{NOAH_DEEP_LADDER.map((step) => <li key={step.depth} data-noah={step.noah}>
          <span className={own.depth} aria-hidden="true">{step.depth}</span>
          <span className={own.ladderText}><strong>{t(step.name)}</strong><span>{t(step.note)}</span></span>
        </li>)}</ol>
      </section>

      <section className={styles.task} aria-labelledby="deep-eve">
        <h2 id="deep-eve" className={own.h2}><NoahText text="探したい場所が、ここに無い時" /></h2>
        <h3 className={own.h3}><NoahText text="自分の場所を足す" /></h3>
        <p className={own.small}><NoahText text="その場所の検索の頁の URL を入れます。言葉が入る所を {slot} に替えてください。押した時だけ開きます。Noah は、足した場所へはたずねません。" values={{ slot: '{q}' }} /></p>
        <form className={own.add} onSubmit={(event) => { event.preventDefault(); addOwnPlace(); }}>
          <label className={own.addField}>
            <span className={own.label}><NoahText text="場所の名前" /></span>
            <input value={ownName} autoComplete="off" onChange={(event) => setOwnName(event.target.value)} />
          </label>
          <label className={own.addField}>
            <span className={own.label}><NoahText text="検索の頁の URL" /></span>
            <input value={ownUrl} autoComplete="off" inputMode="url" dir="ltr" placeholder="https://example.org/search?q={q}" aria-invalid={ownError ? true : undefined} onChange={(event) => setOwnUrl(event.target.value)} />
          </label>
          <button type="submit" className={styles.secondary} disabled={!ownName.trim() || !ownUrl.trim()}><NoahText text="場所を足す" /></button>
        </form>
        {ownError && <p role="alert" className={styles.error}>{t(ownError)}</p>}
        {ownUnsaved && <p className={own.small}><output><NoahText text="この端末には保存できません。この画面を開いている間だけ覚えます。" /></output></p>}
        {ownPlaces.length > 0 && <ul className={`${own.places} ${own.grid}`}>{ownPlaces.map((place) => {
          const href = noahDeepOwnDoorUrl(place, terms);
          return <li key={place.door} className={own.place}>
            <h4 className={own.placeName}>{place.name}</h4>
            <p className={own.url}>{place.host}</p>
            <div className={own.row}>
              {href && <a className={own.outLink} href={href} {...OUT}><NoahText text="{name}で探す" values={{ name: place.name }} /></a>}
              <button type="button" className={styles.secondary} aria-label={t('{name}を消す', { name: place.name })} onClick={() => changeOwnPlaces((current) => current.filter((item) => item.door !== place.door))}><NoahText text="消す" /></button>
            </div>
            {href ? <OpenNote /> : <p className={own.small}><NoahText text="探す言葉が要ります。" /></p>}
          </li>;
        })}</ul>}
        <h3 className={own.h3}><NoahText text="Eve に頼む" /></h3>
        <p className={own.small}><NoahText text="Eve に、その場所への接続口を作ってもらえます。" /></p>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={() => void toEve()}><NoahText text="頼む文を写して、Eve を開く" /></button>
        </div>
        {eveFailed && <div className={own.copyFail}>
          <p role="alert" className={styles.error}><NoahText text="写せませんでした。下の文を選んで写してください。" /></p>
          <textarea readOnly value={NOAH_DEEP_EVE_TEXT} rows={2} className={own.copyText} aria-label={t('Eve に写す文')} />
          <Link className={styles.secondary} href={EVE_CREATE_HREF}><NoahText text="Eve を開く" /></Link>
        </div>}
      </section>

      <section className={styles.task} aria-labelledby="deep-rules">
        <h2 id="deep-rules" className={own.h2}><NoahText text="この入口がする事・しない事" /></h2>
        <dl className={own.rules}>
          <div><dt><NoahText text="する事" /></dt><dd><NoahText text="言葉を、場所ごとの探し方に直して、たずねます。資料に、出どころの札（場所・番号・日付）を付けます。" /></dd></div>
          <div><dt><NoahText text="しない事" /></dt><dd><NoahText text="正しいか誤りかを決めません。反応の数で並べ替えません。言葉を残しません。会員だけが読める資料を、集めて公開しません。専用のソフトが要る所（.onion）を巡回しません。" /></dd></div>
        </dl>
        {!extension && <p className={own.small}><NoahText text="PC では、拡張機能（Nöah）を入れると、文を選んで右クリックするだけで、ここへ送れます。" /></p>}
      </section>
    </div>
  </div>;
}

/** 場所の頭: 種類の札（小さい字）・場所の名前・持ち主・何がある所か。 */
function PlaceHead({ place }: { place: NoahDeepPlace }) {
  const { t } = useNoahLocale();
  return <div className={own.placeHead}>
    <span className={own.kind}><NoahText text={NOAH_DEEP_KIND_LABEL[place.kind]} /></span>
    <h3 className={own.placeName}>{place.name}</h3>
    <p className={own.holder}>{place.holder}</p>
    <p className={own.holds}>{t(place.holds)}</p>
  </div>;
}

/** 「検索の頁を開く」ボタンの近くに出す 1 文。言葉を相手の場所の URL に入れて開くので、相手とブラウザの履歴には残る（R-noah-deep-03）。 */
function OpenNote() {
  return <p className={own.small}><NoahText text="探した言葉は、相手の場所と、このブラウザの履歴には残ります。Noah には残りません" /></p>;
}

/** 写した・写せなかった時の文。写せなかった時は、選んで写せる読み取り専用の欄を出す。 */
function CopyNote({ copied, label = '引用として写す' }: { copied: Copied | undefined; label?: string }) {
  const { t } = useNoahLocale();
  if (!copied) return null;
  if (copied.kind === 'ok') return <output className={own.done}><NoahText text="写しました" /></output>;
  return <div className={own.copyFail}>
    <p role="alert" className={styles.error}><NoahText text="写せませんでした。下の文を選んで写してください。" /></p>
    <textarea readOnly value={copied.text} rows={4} className={own.copyText} aria-label={t(label)} onFocus={(event) => event.currentTarget.select()} />
  </div>;
}

/** 資料 1 件。題は元の頁へのリンク（たずね役が確かめた url だけ）。相手の文は、文字としてだけ出す。 */
function RecordItem({ record, place, day, copied, onCopy, picked, onPick }: { record: NoahDeepRecord; place: NoahDeepPlace; day: string; copied: Copied | undefined; onCopy: (value: string) => void; picked: boolean; onPick: () => void }) {
  const { t } = useNoahLocale();
  const by = noahDeepByLine(record.by);
  const meta = [by && t(by.text, by.values), record.where, record.date].filter((item): item is string => typeof item === 'string' && item.length > 0);
  const source = noahDeepPlace(record.place) ?? place;
  return <li className={own.record}>
    <a className={own.recordTitle} href={record.url} {...OUT}>{record.title}</a>
    {meta.length > 0 && <p className={own.meta}>{meta.join('・')}</p>}
    {record.excerpt && <p className={own.excerpt}>{record.excerpt}</p>}
    <p className={own.tagLine}>{noahDeepTag(record, source, day)}</p>
    <div className={own.row}>
      <button type="button" className={styles.secondary} onClick={() => onCopy(noahDeepCitation(record, source, day))}><NoahText text="引用として写す" /></button>
      <button type="button" className={styles.secondary} aria-pressed={picked} onClick={onPick}><NoahText text={picked ? '選んだ資料から外す' : 'この資料を使う'} /></button>
    </div>
    <CopyNote copied={copied} />
  </li>;
}
