'use client';
import { NoahText, useNoahLocale } from '@/components/noah-locale';


import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EVE_PAIN_MAX_CHARS, EVE_PAIN_NONE, NOAH_PAIN_DRAFT_KEY, NOAH_PAIN_DRAFT_MAX_CHARS, evePainCardKey, evePainPlan } from '@/lib/eve-pain-intake';
import { engineeringEveHref } from '@/lib/noah-engineering-eve';
import { noahPainEveHref, noahPainEvePut, noahPainEveTab } from '@/lib/noah-pain-eve-handoff';
import { noahBrowserStarted } from '@/lib/noah-browser-start';
import { useNoahBrowserReady } from './noah-browser-ready';
import { NOAH_BRIDGE_TAG, noahBridgeMessage, noahHandoffTake } from '@/lib/noah-handoff';
import { noahMakeEntryAnswer } from '@/lib/noah-make-entry';
import { eveMakeHref, eveMakePress } from '@/lib/eve-make-handoff';
import { useEveOneTap } from './eve-one-tap';
import { noahPartCapability, type NoahPartCard } from '@/lib/noah-part-cards';
import { NOAH_PAIN_EXAMPLES, noahPlainInputLabel, noahPlainToolLabel } from '@/lib/noah-pain-words';
import { noahReadyDetailHref } from '@/lib/noah-ready-view';
import { noahNeedRemember } from '@/lib/noah-need-store';
import { installMiniLocalSpeech, startMiniLocalSpeech, type LocalSpeechConstructor } from '@/lib/mini-local-speech';
import styles from './noah-unified.module.css';
import own from './noah-pain-entrance.module.css';

const NoahDeepBridge = dynamic(() => import('./noah-deep-bridge'), { loading: () => <output>…</output> });

/** 部品の名前を、人が読む形にする（相手の id の前置きを落とす）。 */
const serverLabel = (card: NoahPartCard) => card.name.replace(/^mcp-registry:/u, '');

type LedgerState = { kind: 'idle' | 'saving' | 'saved' | 'error'; text: string };

/** サーバーが返した epoch（取り消しか消去のたびに 1 増える数）。形が違う時は null。 */
const ledgerEpoch = (body: { epoch?: unknown }) => (Number.isSafeInteger(body.epoch) ? body.epoch as number : null);

/** 記録の枠を出した時の epoch の読み取りを待つ長さ（候補）。切れたら、epoch を付けずに送る。 */
const EPOCH_TIMEOUT_MS = 2_000;

/** Eve に作ってもらう相談の入口（URL には段と言語だけを載せ、困りごとの文は載せない）。 */
const EVE_CREATE_HREF = engineeringEveHref('create', 'ja');
const EVE_CREATE_PAIN_HREF = noahPainEveHref(EVE_CREATE_HREF);

/**
 * 困りごとから選ぶ（task 153）。話した文から、合う部品のカードを選び、「自分でやると 1 回◯分 → この道だと◯分」を出す。
 * 道を出すのは、この端末の中の計算（lib/eve-pain-intake.ts）。頼むのは、道具の画面で本人が押した時だけ。
 * 声は、端末の中で聞き取れる時だけ使う（lib/mini-local-speech.ts。外の音声認識へは送らない）。
 * `openData`: 公開の表の設定（NOAH_OPEN_DATA）が開いているか。頁が渡す。閉じている時は、公開への同意の印を出さず、同意も送らない。
 */
export default function NoahPainEntrance({ cards, openData = false }: { cards: NoahPartCard[]; openData?: boolean }) {
  const { locale, t } = useNoahLocale();
  const browserReady = useNoahBrowserReady();
  const { open: oneTap } = useEveOneTap();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [installing, setInstalling] = useState(false);
  const [ledger, setLedger] = useState<LedgerState>({ kind: 'idle', text: '' });
  // 公開への同意の印（W-noah-data-commons-2）。初めは入っていない。困りごとや道を変えたら外す（同意は、その記録だけの物）。
  const [openConsent, setOpenConsent] = useState(false);
  const [copied, setCopied] = useState('');
  // 記録の枠を初めて出した時の epoch（W-noah-data-commons-2、R-noah-data-commons-13）。読めない時は null で、付けずに送る。
  const epoch = useRef<Promise<number | null> | null>(null);
  const speech = useRef<AbortController | null>(null);
  const resultHeading = useRef<HTMLHeadingElement | null>(null);
  // 日本語の人には、日本の道具と、国を問わない道具だけを出す（仕様書 250 の 3.3。スペイン語だけの道具・ほかの国の人向けの道具を外す）。
  const plan = useMemo(() => (asked ? evePainPlan(asked, cards, answer, locale === 'ja' ? { region: 'jp', language: 'ja' } : {}) : null), [asked, answer, cards, locale]);
  // Do not inspect a handoff or calculate this before the person submits and, when needed, declines the existing path.
  const makeAnswer = plan && (!plan.matches.length || plan.declined) ? noahMakeEntryAnswer(asked) : null;
  const others = plan?.chosen ? plan.matches.filter((match) => match.card !== plan.chosen) : [];
  const sorted = useMemo(() => [...cards].sort((a, b) => String(a.pain).localeCompare(String(b.pain), 'ja')), [cards]);
  const details = useRef<HTMLDetailsElement>(null);
  const [research, setResearch] = useState(false);
  useEffect(() => {
    const sync = () => {
      const box = details.current;
      if (!box) return;
      box.open = window.location.hash === '#deep';
      if (box.open) {
        setResearch(true);
        box.scrollIntoView?.({ block: 'start' });
      }
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const readyAgain = useRef(false);

  // 渡し（task 260）: 拡張の「これ不便」などから渡された文は、欄に入れるだけ（自動では道を出さない）。
  // sessionStorage の渡しは読むと消えるので、開発の時の 2 回目の effect では何も無い。その時は欄を空に戻さない。
  // 1 回目の時計は片付けられて読まず、2 回目（本番では 1 回目）だけが読む。
  useEffect(() => {
    const timer = window.setTimeout(() => {
      let storage: Storage | null = null;
      try { storage = window.sessionStorage; } catch { storage = null; }
      // The two sections share one single-use handoff. Only its destination may read it.
      if (window.location.hash === '#deep') return;
      const got = noahHandoffTake(storage, 'pain', Date.now());
      if (got) setText(got.slice(0, EVE_PAIN_MAX_CHARS));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // 拡張の橋との知らせ。同じ窓・同じ origin の、形の合う物だけを受ける。
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const message = noahBridgeMessage(event.data);
      if (message?.type === 'handoff' && message.kind === 'pain') setText(message.text.slice(0, EVE_PAIN_MAX_CHARS));
      // 橋が頁より後に入った時は、最初の ready を聞き逃している。初めて extension を受けた時だけ、ready を 1 回送り直す。
      else if (message?.type === 'extension' && !readyAgain.current) { readyAgain.current = true; window.postMessage({ noah: NOAH_BRIDGE_TAG, type: 'ready', kind: 'pain' }, window.location.origin); }
    };
    window.addEventListener('message', onMessage);
    window.postMessage({ noah: NOAH_BRIDGE_TAG, type: 'ready', kind: 'pain' }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // 記録の枠を初めて出す時に、1 回だけ epoch を読む。押した時に読むと、ほかの画面での取り消しや消去より後の数になり、古い画面だと分からない。
  const canRecord = Boolean(plan?.chosen);
  useEffect(() => {
    if (!canRecord || epoch.current) return;
    epoch.current = (async () => {
      try {
        if (!browserReady) await noahBrowserStarted();
        const response = await fetch('/api/noah/pain-ledger?view=mine', { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(EPOCH_TIMEOUT_MS) });
        return response.ok ? ledgerEpoch((await response.json()) as { epoch?: unknown }) : null;
      } catch { return null; }
    })();
  }, [canRecord, browserReady]);

  // 検索が 0 件の画面（components/noah-search-empty.tsx）から渡された言葉を、開いた時に 1 回だけ入力欄に入れ、読んだら消す。URL には載せない。
  // 読んで消すのは、開いた時のすぐ。入力欄に入れるのは、その後（描き始めの 1 回目はサーバーと同じ空の欄にするため）。
  useEffect(() => {
    let draft = '';
    try {
      draft = (window.sessionStorage.getItem(NOAH_PAIN_DRAFT_KEY) ?? '').slice(0, NOAH_PAIN_DRAFT_MAX_CHARS).trim();
      window.sessionStorage.removeItem(NOAH_PAIN_DRAFT_KEY);
    } catch { /* 渡せない時は、ここで書いてもらう。 */ }
    if (draft) queueMicrotask(() => setText((current) => current || draft));
  }, []);

  /** 選んだ物で道が変わった時は、押したボタンが消えるので、読む所（「道」の見出し）へ移る。 */
  function choose(key: string | null) {
    setAnswer(key);
    setOpenConsent(false);
    setCopied('');
    requestAnimationFrame(() => resultHeading.current?.focus());
  }

  function submit(value = text) {
    const trimmed = value.trim();
    if (!trimmed) return;
    setAsked(trimmed);
    void noahNeedRemember({ source: 'pain-entrance', text: trimmed, at: Date.now() });
    setAnswer(null);
    setOpenConsent(false);
    setLedger({ kind: 'idle', text: '' });
    setCopied('');
  }

  /** Keep the unmatched pain text in a one-shot session handoff for the direct Eve composer. */
  function keepPainForEve() {
    noahPainEvePut(noahPainEveTab(), asked, Date.now());
  }

  /** 困りごとの文を写す（Eve の相談の欄に、本人が貼る）。写せない端末では、自分で選んで写してもらう。 */
  async function copyPain() {
    try { await navigator.clipboard.writeText(asked); setCopied(oneTap ? t('写しました。') : '写しました。Eve の欄に貼ってください。'); }
    catch { setCopied('写せませんでした。上の欄の文を選んで写してください。'); }
  }

  async function toggleVoice() {
    if (listening) { speech.current?.abort(); speech.current = null; setListening(false); return; }
    setVoiceError('');
    const controller = new AbortController();
    speech.current = controller;
    try {
      const browser = window as unknown as { SpeechRecognition?: LocalSpeechConstructor };
      await startMiniLocalSpeech(browser.SpeechRecognition, controller.signal,
        (heard) => setText((current) => `${current}${current && !current.endsWith(' ') ? ' ' : ''}${heard}`.slice(0, EVE_PAIN_MAX_CHARS)),
        (message) => { setVoiceError(message); setListening(false); });
      if (!controller.signal.aborted) setListening(true);
    } catch (reason) {
      setVoiceError(reason instanceof Error ? reason.message : '声の入力を始められません。');
      setListening(false);
    }
  }

  /** 本人が押した時だけ、Chrome に日本語の端末内の聞き取りのデータを入れてもらう（話した音声は外へ出ない）。入ったら、そのまま聞き始める。 */
  async function installVoice() {
    setInstalling(true);
    const result = await installMiniLocalSpeech((window as unknown as { SpeechRecognition?: LocalSpeechConstructor }).SpeechRecognition);
    setInstalling(false);
    if (result === 'installed') { setVoiceError(''); await toggleVoice(); return; }
    setVoiceError(result === 'unsupported' ? 'このブラウザーでは、日本語の音声データを入れられません。文字で書いてください。' : '日本語の音声データを入れられませんでした。通信とブラウザーの設定を確かめて、もう一度押してください。');
  }

  async function record(accepted: boolean) {
    if (!plan?.chosen) return;
    const capability = noahPartCapability(plan.chosen);
    if (!capability) return;
    setLedger({ kind: 'saving', text: '記録しています…' });
    try {
      // 保存先ができてから送る（仕様書 251 の 2。門の外では待ちを解く人がいないので、門の中の時だけ待つ）。
      if (!browserReady) await noahBrowserStarted();
      const profile = await fetch('/api/noah/profile', { headers: { Accept: 'application/json' } });
      const scope = profile.ok ? ((await profile.json()) as { ownerScope?: string | null }).ownerScope ?? null : null;
      if (!scope) { setLedger({ kind: 'error', text: '記録するには、Noah を開き直してから、もう一度押してください。' }); return; }
      const opened = await epoch.current;
      const consent = openData && openConsent;
      const response = await fetch('/api/noah/pain-ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Rock-Owner-Scope': scope },
        body: JSON.stringify({ want: capability.produces, routeKey: evePainCardKey(plan.chosen), accepted, expectedMinor: 0, ...(consent ? { openConsent: true } : {}), ...(typeof opened === 'number' ? { epoch: opened } : {}) }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; stale?: boolean; epoch?: unknown };
      // 消去の後の、古い画面からの送信。記録されていない。手元の epoch は進めない（開き直すまで、この画面からは記録しない）。
      if (response.status === 409 && body.stale === true) { setLedger({ kind: 'error', text: t('この画面は古くなりました。記録していません。開き直してから、もう一度押してください。') }); return; }
      const latest = response.ok ? ledgerEpoch(body) : null;
      if (latest !== null) epoch.current = Promise.resolve(latest);
      // 取り消しの後の、古い画面からの送信。記録はされたが、同意は残っていない。印を外し、足していない事を伝える。
      const consentDropped = consent && latest !== null && latest !== (opened ?? 0);
      if (consentDropped) setOpenConsent(false);
      if (response.ok) void noahNeedRemember({ source: 'noah-outcome', text: asked, at: Date.now(), outcome: { cardKey: evePainCardKey(plan.chosen), result: accepted ? 'solved' : 'not-solved' } });
      setLedger(response.ok
        ? { kind: 'saved', text: `${!openData ? (accepted ? '「消えた」と記録しました。' : '「消えなかった」と記録しました。') : accepted ? '「消えた」と記録しました。同じ困りごとの人に、この道が先に出ます。' : '「消えなかった」と記録しました。この道は、同じ困りごとの人に後で出ます。'}${consentDropped ? t('みんなの表には足していません。足す時は、印を付け直してから、もう一度押してください。') : ''}` }
        : { kind: 'error', text: body.error ?? '記録できませんでした。少し待ってから、もう一度押してください。' });
    } catch {
      setLedger({ kind: 'error', text: '記録できませんでした。通信を確かめてから、もう一度押してください。' });
    }
  }

  // 設定 EVE_MAKE_ONE_TAP が開いている時は、写して貼らせずに、押した 1 回で言葉ごと Eve に渡す（言葉は URL に載せない）。
  const makeNow = <>
    <p className={own.small}>{t('この言葉を Eve のクラウドへ送って作ります。')}</p>
    <Link className={styles.primary} href={eveMakeHref(engineeringEveHref('create', locale))} data-noah-make-one-tap="" onClick={() => { eveMakePress(asked); }}>{t('この Agent を作る')}</Link>
  </>;

  return <main className={styles.page}>
    <Link className={styles.back} href="/noah"><NoahText text="ホームへ戻る" /></Link>
    <header className={styles.heading}><h1><NoahText text={"困りごとから選ぶ"} /></h1></header>
    <p className={own.lead}>困っている事を、話すか書いてください（1 分ほど、{EVE_PAIN_MAX_CHARS.toLocaleString('ja-JP')} 文字まで）。合う道具と、自分でやるより得かどうかを出します。道を出すのはこの端末の中の計算で、頼むのは、道具の画面であなたが押した時だけです。</p>
    <div className={styles.groups}>
      <section className={styles.task} aria-labelledby="pain-input">
        <h2 id="pain-input">困っている事</h2>
        <form className={own.form} onSubmit={(event) => { event.preventDefault(); submit(); }}>
          <label className={own.field}>
            <span className={own.hint}>誰が・いつ・何に困るか。自分でやると 1 回何分か、月に何回か、自分でやりたい事があれば、それも。</span>
            <textarea value={text} maxLength={EVE_PAIN_MAX_CHARS} rows={4} onChange={(event) => setText(event.target.value)}
              placeholder="例：ネットでシャツを買う時、サイズが合うか分からない" />
          </label>
          <div className={own.count} aria-live="polite">{text.length} / {EVE_PAIN_MAX_CHARS}</div>
          <div className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={!text.trim()}>道を出す</button>
            <button type="button" className={styles.secondary} onClick={() => void toggleVoice()} aria-pressed={listening}>{listening ? '声を止める' : '声で入れる'}</button>
          </div>
          {voiceError && <p role="alert" className={styles.error}>{voiceError}</p>}
          {/未準備/u.test(voiceError) && <div className={styles.actions}>
            <button type="button" className={styles.secondary} disabled={installing} onClick={() => void installVoice()}>{installing ? '音声データを入れています…' : '日本語の音声データを入れる'}</button>
          </div>}
          {installing && <output className={own.small}>Chrome が、聞き取りのデータをこの端末に入れています。数分かかることがあります。話した音声は端末の外へ出ません。</output>}
          <p className={own.small}>声は、この端末の中で聞き取れる時だけ使います。録音や、外の音声認識への送信はしません。</p>
        </form>
        <div className={own.examples} aria-label="例">
          {NOAH_PAIN_EXAMPLES.map((example) => <button key={example} type="button" className={own.example} onClick={() => { setText(example); submit(example); }}>{example}</button>)}
        </div>
      </section>

      {plan && <section className={styles.task} aria-labelledby="pain-result" aria-live="polite">
        <h2 id="pain-result" ref={resultHeading} tabIndex={-1}>道</h2>
        {!plan.matches.length && <p className={own.lead}>{makeAnswer?.kind === 'unavailable' ? 'まだ合う道具がありません。この操作には公式の受け口がありません。下の代わりの道を使ってください。' : <>まだ合う道具がありません。言い方を変えてみるか、困りごとを Eve に相談してください{!makeAnswer && <>（<Link href={EVE_CREATE_PAIN_HREF} onClick={keepPainForEve}>Eve に相談する</Link>）</>}。</>}</p>}
        {makeAnswer && <div className={own.makeNotice} data-noah-make-answer={makeAnswer.kind} data-tone={makeAnswer.kind === 'unavailable' ? 'error' : 'warning'}>
          <strong>{t(makeAnswer.kind === 'wait' ? '作るのに少し待つ' : 'できない')}</strong>
          <p>{t(makeAnswer.reason)} {makeAnswer.kind === 'wait' ? t(makeAnswer.timeEstimate) : makeAnswer.kind === 'unavailable' ? t(makeAnswer.alternative) : ''}</p>
          {makeAnswer.kind === 'wait' && !plan.declined && (oneTap ? makeNow : <Link className={styles.primary} href={EVE_CREATE_PAIN_HREF} onClick={keepPainForEve}>{t('Eve に作ってもらう')}</Link>)}
          {makeAnswer.kind === 'unavailable' && <Link className={styles.secondary} href="/noah/inbox">{t(makeAnswer.alternative)}</Link>}
        </div>}
        {plan.declined && <div className={own.declined}>
          <p className={own.lead}>{makeAnswer?.kind === 'unavailable' ? 'この操作には公式の受け口がありません。下の代わりの道を使ってください。' : oneTap ? t('合う道具は、まだ棚にありません。この困りごとは、Eve に作ってもらえます。') : '合う道具は、まだ棚にありません。この困りごとは、Eve に作ってもらう候補にできます。開いた先の Eve の欄に、困りごとの文を貼ってください。'}</p>
          {oneTap && makeAnswer?.kind !== 'unavailable' && makeNow}
          <div className={styles.actions}>
            {!oneTap && makeAnswer?.kind !== 'unavailable' && <Link className={styles.primary} href={EVE_CREATE_PAIN_HREF} onClick={keepPainForEve}>Eve に作ってもらう相談をする</Link>}
            <button type="button" className={styles.secondary} onClick={() => void copyPain()}>困りごとの文を写す</button>
            <button type="button" className={styles.secondary} onClick={() => choose(null)}>候補に戻る</button>
          </div>
          {copied && <output className={own.small}>{copied}</output>}
        </div>}
        {plan.question && <fieldset className={own.question}>
          <legend>{plan.question.text}</legend>
          <p className={own.small}>答えで、使う道具が変わります。</p>
          {plan.question.options.map((option) => <button key={option.key} type="button" className={option.key === EVE_PAIN_NONE ? own.none : own.option} onClick={() => choose(option.key)}>{option.label}</button>)}
        </fieldset>}
        {plan.chosen && <article className={own.route}>
          <p className={own.pain}>{plan.chosen.pain}</p>
          <dl className={own.facts}>
            <div><dt>使う道具</dt><dd>{serverLabel(plan.chosen)}（<span title={plan.chosen.tool}>{noahPlainToolLabel(plan.chosen.tool)}</span>）</dd></div>
            {plan.inputs.length > 0 && <div><dt>入れる物</dt><dd>{plan.inputs.map((name, index) => <span key={name} title={name}>{index > 0 && '・'}{noahPlainInputLabel(name, 'ja')}</span>)}</dd></div>}
            <div><dt>確かめられる点</dt><dd>{plan.chosen.evidence ?? '書かれていません。成果を見て、本人が確かめてください。'}</dd></div>
            <div><dt>本番で動いた日</dt><dd>{plan.chosen.ranAt}</dd></div>
          </dl>
          {plan.verdictLine && <p className={own.verdict} data-mvp={plan.mvp === null ? 'unknown' : String(plan.mvp)}>{plan.verdictLine}</p>}
          {plan.defaulted.map((line) => <p key={line} className={own.small}>{line}</p>)}
          <div className={styles.actions}>
            <Link className={styles.primary} href={noahReadyDetailHref(plan.chosen.server, { tool: plan.chosen.tool })}>この道具の画面を開く</Link>
          </div>
          <p className={own.small}>開いただけでは、何も頼みません。道具の画面で入力を確かめてから、あなたが押した時だけ頼みます。</p>
          <div className={own.ledger}>
            <p>使ってみて、困りごとは消えましたか？</p>
            <div className={styles.actions}>
              <button type="button" className={styles.secondary} disabled={ledger.kind === 'saving'} onClick={() => void record(true)}>消えた</button>
              <button type="button" className={styles.secondary} disabled={ledger.kind === 'saving'} onClick={() => void record(false)}>消えなかった</button>
            </div>
            {openData && <div className={own.consent}>
              <div id="pain-open-consent-note">
                <p className={own.small}>{t('印は付けなくても記録できます。足す時は、次の文を読み、印を付けてから、上の「消えた」か「消えなかった」を押してください。')}</p>
                <p className={own.small}>{t('表に出るのは、困りごとの型・使った道・「消えた」と「消えなかった」の数だけです。同じ型と道に 3 人以上がそろった行だけを、だれでも見られる表に出します。')}</p>
                <p className={own.small}>{t('いつでも、「成果データ」の画面から外せます。ただし、すでに人が書き写した物からは消せません。')}</p>
              </div>
              <label className={own.consentLabel}><input type="checkbox" checked={openConsent} disabled={ledger.kind === 'saving'} aria-describedby="pain-open-consent-note" onChange={(event) => setOpenConsent(event.target.checked)} />{t('名前と文は出さずに、みんなの表に足す')}</label>
              <Link className={own.consentLink} href="/noah/saved?tab=results#noah-open-consent">{t('「成果データ」の画面を開く')}</Link>
            </div>}
            {ledger.kind === 'error' && <p role="alert" className={styles.error}>{ledger.text}</p>}
            {(ledger.kind === 'saved' || ledger.kind === 'saving') && <output className={own.saved}>{ledger.text}</output>}
            <p className={own.small}>記録するのは、困りごとの種類・使った道・消えたかどうかだけです。誰の記録かは、人数を数えるためだけに使い、表には出しません。</p>
          </div>
        </article>}
        {others.length > 0 && <div className={own.others}>
          <h3>ほかの候補</h3>
          <ul>{others.map(({ card }) => <li key={evePainCardKey(card)}><button type="button" className={own.otherButton} onClick={() => choose(evePainCardKey(card))}>{card.pain}</button></li>)}</ul>
        </div>}
      </section>}

      <details id="deep" ref={details} className={own.research} onToggle={event => {
        const expanded = event.currentTarget.open;
        if (expanded) setResearch(true);
        // Fragment only. Keep any draft in memory, even when the section is collapsed.
        if (expanded !== (window.location.hash === '#deep')) {
          window.history.replaceState(window.history.state, '', expanded ? '#deep' : window.location.pathname + window.location.search);
        }
      }}>
        <summary><NoahText text="検索に出ない所から探す" /></summary>
        {research && <NoahDeepBridge initialText={asked || text} />}
      </details>

      <section className={styles.task} aria-labelledby="pain-list">
        <details className={own.list}>
          <summary><h2 id="pain-list">困りごとの一覧（{cards.length}）</h2></summary>
          <p className={own.small}>本番で実際に動いた道具のうち、消す困りごとが書けた物だけです。押すと、その道具の画面を開きます。</p>
          <ul>{sorted.map((card) => <li key={evePainCardKey(card)}><Link href={noahReadyDetailHref(card.server, { tool: card.tool })}>{card.pain}</Link></li>)}</ul>
        </details>
      </section>
    </div>
  </main>;
}
