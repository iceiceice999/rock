'use client';
/**
 * Agent の詳細（/noah/ready/agent?id=<系列の ID>）。説明・動く所・料金・送り先を見て、「接続」1 回でつなぐ。つないだ後は、道具を選んで頼む所・仕事の一覧・「切る」。
 * 送り先（入力が送られる host）は、つなぐ前に、必ず出す。説明は、提供者が書いた文のまま、文字として出す。
 * 未サインインの人が「接続」を押した後、サインインから戻った時は、この画面が、同じ操作 ID で続ける（押し直さない）。
 * 仕様: docs/noah/spec-74-one-click-connect.md の 11.4・11.5。
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useNoahLocale } from './noah-locale';
import NoahAgentVisual from './noah-agent-visual';
import NoahDetailTemplate from './noah-detail-template';
import { PhoneCall, ArrowUpRight, PhoneOutgoing } from 'lucide-react';
import { noahDetailGuide } from '@/lib/noah-detail-guide';
import { noahDetailStarter } from '@/lib/noah-detail-starter';
import pageStyles from './noah-detail-overview.module.css';
import NoahAgentShare from './noah-agent-share';
import NoahRentalBox from './noah-rental-box';
import NoahReferralArrival from './noah-referral-arrival';
import NoahDetailPending from './noah-detail-pending';
import { useNoahBrowserReady } from './noah-browser-ready';
import type { NoahPinVideo } from '@/lib/noah-pin-video';
import type { NoahDetailPreview } from '@/lib/noah-detail-preview';
import Link from 'next/link';
import { NOAH_REPORT_CONTACT } from '@/lib/noah-bot-notice';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { NOAH_CONNECT_HANDOFF_MS, NOAH_READY_TEXT, noahBadgeText, noahCheckedText, noahConnectionStateText, noahObservedAgentId, noahPriceText, noahUsersText, type NoahReadyConnection, type NoahReadyItem } from '@/lib/noah-ready-view';
import NoahRegistrationSheet from './noah-registration-sheet';
import NoahAsk from './noah-ask';
import { forgetNoahConnectMenu } from '@/lib/noah-connect-menu';
import NoahWorkList from './noah-work-list';
import NoahConnectButton, { useNoahConnectShare } from './noah-connect-button';
import NoahPassLine from './noah-pass-line';
import type { NoahPass } from '@/lib/noah-pass';
import NoahTrialReport from './noah-trial-report';
import { NoahTitleBox } from './noah-title-market';
import NoahSupportLine from './noah-support-line';
import NoahCabinBox from './noah-cabin-box';
import NoahForecastLeague from './noah-forecast-league';
import marketStyles from './noah-akira-money.module.css';
import NoahPinExtras from './noah-pin-extras';
import NoahDetailPlain, { NoahDetailSafety, type NoahPlainTry } from './noah-detail-plain';
import { NOAH_DETAIL_DEFINITIONS_ID, noahDetailActionNote, noahDetailCoverShown, noahPlainUses } from '@/lib/noah-detail-plain';
import { noahTrainingFilm } from '@/lib/noah-theater-films';
import { NoahExplanationIo, NoahExplanationSection, NoahPackageExplanation, noahExplanationHasIo } from './noah-agent-explanation';
import { noahExplanationWithConnection } from '@/lib/noah-agent-explanation';
import type { NoahExplanation } from '@/lib/noah-agent-explanation';
import type { EveLineageView } from '@/lib/eve-agent-lineage';
import type { NoahLineageCast } from '@/lib/noah-lineage-cast';
import type { NoahAgentShareCard } from '@/lib/noah-agent-card';
import NoahAgentLineage from './noah-agent-lineage';
import { noahDetailDemo, noahDetailDoing, noahDetailHolders, noahDetailOutcome, noahDetailLine, noahDetailQuality, noahDetailStanding, noahDetailTopParam, noahDetailTopSample, noahDetailUses, noahDetailView, noahJstMonth, type NoahDetailNotice, type NoahDetailOutcome } from '@/lib/noah-detail-top';
import type { NoahMarketPhase } from '@/lib/noah-market-phase';
import { standingCodeText } from './noah-standing';
import NoahDetailExport from './noah-detail-export';
import { noahAgentDelivery } from './noah-detail-delivery';
import NoahGeneMerge from './noah-gene-merge';
import NoahAgentData from './noah-agent-data';
import base from './noah-service.module.css';
import styles from './noah-ready.module.css';

export type NoahReadyDetailData = NoahReadyItem & { listed: boolean; website: string | null; connection: NoahReadyConnection | null; ownerScope: string | null; accountSignedIn?: boolean; explanation?: NoahExplanation; summaryJa?: string | null; error?: string;
  /** Cabin の箱を出すか（task 285。NOAH_CABINS=on の時だけ true。無い時は、箱を描かず、入口も読まない）。 */
  cabins?: boolean;
  /** Agent の家系図（指示書 160 の 4.12。/api/noah/intake の詳細の返事。lib/eve-agent-lineage-catalog.ts）。 */
  lineage?: EveLineageView;
  /** 家系図に「ほかの Agent と合わせる」を出すか（NOAH_GENE_MERGE=on で、載せている Agent の時だけ true）。無い時は、何も描かない。 */
  geneMerge?: boolean;
  /** 家系図に出す、種族の顔（本人 2026-12-05。lib/noah-lineage-cast.ts）。 */
  lineageCast?: NoahLineageCast;
  /** その Agent の Pass（枚数と、本人の番号。lib/noah-pass.ts）。載せている Agent だけ。 */
  pass?: NoahPass;
  /** 詳細のデータの書き出しを出すか（NOAH_DETAIL_EXPORT=on で、載せている Agent の時だけ true）。無い時は、節を描かない。 */
  dataExport?: boolean;
  /** 「この Agent のデータ」を引くか（NOAH_OPEN_DATA=on で、載せている Agent の時だけ true）。無い時は、枠を描かず、集計も引かない。 */
  openData?: boolean;
  /** 新しい共有のカード（作業票 400。NOAH_AGENT_CARD=on の時だけある）。 */
  shareCard?: NoahAgentShareCard;
  /** 貸し借りの箱を出すか（作業票 417 の E5。NOAH_AGENT_RENTAL=on の時だけある）。 */
  rental?: boolean;
  /** 紹介リンク（作業票 402）を出してよい Agent（NOAH_REFERRAL_LINK=on の時だけある）。 */
  referralLink?: boolean;
  /** 売り買いの段階（作業票 297。NOAH_MARKET_PHASE）。載せている Agent だけ。無い時は 1（買う所・名義・Cabin・予測リーグを描かない）。 */
  marketPhase?: NoahMarketPhase };
type Detail = NoahReadyDetailData;
// A schematic waveform for the example, independent of calls or audio recordings.
const WAVEFORM = [8, 14, 20, 10, 29, 44, 24, 17, 36, 56, 70, 51, 32, 59, 85, 68, 47, 29, 39, 72, 100, 78, 55, 74, 47, 28, 41, 66, 49, 33, 23, 39, 51, 30, 18, 11, 23, 16, 9, 5];
type Loaded = { state: 'loading' } | { state: 'missing' } | { state: 'error' } | { state: 'ready'; detail: Detail };
const requestTarget = 'noah-agent-request';
const subscribeCheckedDate = () => () => {};
const askIntentKey = (id: string) => `noah-agent-first-request:${id}`;

/**
 * tool: 最初に選んでおく道具（棚のカードから来た時。/noah/ready/agent?tool=…）。from: そのカードの ID（試行の本人の報告を、下に出す）。
 * view: 'market' の時だけ、掲載中の Agent を作業票 276 の並び（市場のページ）で出す。top: 一番上の箱の見本（?top=a|b|c|d。無い時は lib/noah-detail-top.ts の既定）。作業票 297。
 */
export default function NoahReadyDetail({ id, tool = null, from = null, internalOnly = false, sourceNotes, trailer, mediaId, feedbackId, assignedVideo, preview: cardPreview, initialDetail, view = null, top = null, referral = null }: { id: string; tool?: string | null; from?: string | null; internalOnly?: boolean; sourceNotes?: ReactNode; trailer?: ReactNode; mediaId?: string; feedbackId?: string; assignedVideo?: NoahPinVideo; preview?: NoahDetailPreview; initialDetail?: Detail; view?: string | null; top?: string | null; /** 紹介リンクで来た印（住所の r か src=x。形はページが確かめた物）。 */ referral?: { code: string | null; official: boolean } | null }) {
  const {t, locale}=useNoahLocale();
  const browserReady = useNoahBrowserReady();
  // 読んだ詳細は、何回目の読み取りの物かと一緒に持つ（「読み直す」を押したら、届くまでは「読み込み中」）。
  const [result, setResult] = useState<{ attempt: number; loaded: Loaded } | null>(() => initialDetail ? { attempt: 0, loaded: { state: 'ready', detail: initialDetail } } : null), [connection, setConnection] = useState<NoahReadyConnection | null>(initialDetail?.connection ?? null);
  const [cutting, setCutting] = useState(false), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  // 頼むたびに進める数（下の「仕事」が、すぐ読み直す）。
  const [asked, setAsked] = useState(0);
  const connectForm = useId();
  // 接続のボタンは、一番上の箱と、詳細の一番下の 2 か所に置く（R-noah-detail-08）。進んでいる操作と、理由・知らせの文は、この 1 つを分け合う。
  const connectShare = useNoahConnectShare();
  const request = useRef<HTMLDivElement>(null);
  const askIntent = useRef<{ id: string; example: boolean } | null>(null);
  const [exampleConnection, setExampleConnection] = useState<string | null>(null);
  // 「この例で試す」（仕様書 251 の 3.2）で選んだ道具と、入れる値。押しただけでは送らない。n は押した回数（同じ道具の見本を押し直した時も、入力欄を入れ直す）。
  const [tried, setTried] = useState<(NoahPlainTry & { connection: string; n: number }) | null>(null);
  const epoch = useRef(0);
  // 形の違う ID は、問い合わせずに「見つかりません」。
  const valid = id.length >= 3 && id.length <= 400;
  const loaded: Loaded = !valid ? { state: 'missing' } : result?.attempt === attempt ? result.loaded : { state: 'loading' };
  // 確認日は端末の時刻で表示する。サーバーと初回描画では同じ空の値を使う。
  const checked = useSyncExternalStore(
    subscribeCheckedDate,
    () => loaded.state === 'ready' ? noahCheckedText(loaded.detail.checkedAt) : null,
    () => null,
  );
  const connectedId = connection?.state === 'connected' ? connection.id : null;
  const activeAgentId = loaded.state === 'ready' ? loaded.detail.id : null;

  const outcomeAgent = loaded.state === 'ready' && loaded.detail.listed && noahDetailTopParam(top) === 'd' && noahDetailView(view) !== 'market'
    ? loaded.detail.id : null;
  const outcomeScoped = noahObservedAgentId(outcomeAgent);
  const outcomeOwner = loaded.state === 'ready' ? loaded.detail.ownerScope : null;
  const [observation, setObservation] = useState<{ agent: string; owner: string | null; now: number; outcome: NoahDetailOutcome } | null>(null);
  const [standing, setStanding] = useState<{ agent: string; owner: string | null; now: number; notice: NoahDetailNotice | null } | null>(null);
  useEffect(() => {
    if (!outcomeAgent) return;
    const controller = new AbortController();
    const now = Date.now();
    const params = new URLSearchParams({ observedMonth: noahJstMonth(now) });
    if (outcomeScoped) params.set('agent', outcomeAgent);
    void (async () => {
      let outcome: NoahDetailOutcome = { kind: 'unknown' };
      try {
        const response = await fetch(`/api/noah/rewards?${params}`, { cache: 'no-store', signal: controller.signal });
        outcome = noahDetailOutcome({ status: response.status, observation: response.ok ? await response.json() : null });
      } catch { /* 通信に失敗した時も、詳細の残りは描く。 */ }
      if (!controller.signal.aborted) setObservation({ agent: outcomeAgent, owner: outcomeOwner, now, outcome });
    })();
    // 続けて任せるの番号は、本人の自分用 Agent の番号。掲載の番号と同じ時だけ使う（推測で結び付けない）。残すのは、当たった 1 つだけ。
    void fetch('/api/noah/standing', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const notice = response.ok ? noahDetailStanding({ view: await response.json(), ownerScope: outcomeOwner, agentId: outcomeAgent, codeText: standingCodeText, now }) : null;
        if (!controller.signal.aborted) setStanding({ agent: outcomeAgent, owner: outcomeOwner, now, notice });
      })
      .catch(() => { /* 読めない時は、件数だけを出す。 */ });
    return () => controller.abort();
  }, [outcomeAgent, outcomeOwner, outcomeScoped]);

  function focusRequest() {
    request.current?.focus({ preventScroll: true });
    request.current?.scrollIntoView({ block: 'start' });
  }

  function rememberAsk(agentId: string, example: boolean) {
    askIntent.current = { id: agentId, example };
    try {
      // Only the choice of an editorial example crosses sign-in, never input values.
      window.sessionStorage.setItem(askIntentKey(agentId), JSON.stringify({ example, at: Date.now() }));
    } catch { /* The current view can still continue without browser storage. */ }
  }

  useEffect(() => {
    if (!connectedId || !activeAgentId) return;
    const agentId = activeAgentId;
    let example = askIntent.current?.id === agentId ? askIntent.current.example : null;
    if (askIntent.current?.id === agentId) askIntent.current = null;
    try {
      const key = askIntentKey(agentId);
      const saved = JSON.parse(window.sessionStorage.getItem(key) ?? 'null') as { example?: boolean; at?: number } | null;
      window.sessionStorage.removeItem(key);
      if (example === null && typeof saved?.example === 'boolean' && typeof saved.at === 'number' && Date.now() - saved.at < NOAH_CONNECT_HANDOFF_MS) example = saved.example;
    } catch { /* A request can still be opened from the header. */ }
    if (example === null) return;
    if (example) setExampleConnection(connectedId);
    focusRequest();
  }, [connectedId, activeAgentId]);

  useEffect(() => {
    if (!valid || !browserReady) return;
    const current = ++epoch.current;
    const done = (next: Loaded) => { if (current === epoch.current) setResult({ attempt, loaded: next }); };
    void fetch(`/api/noah/intake?${new URLSearchParams({ id }).toString()}`, { cache: 'no-store' }).then(async (response) => {
      const body = await response.json() as Detail;
      if (current !== epoch.current) return;
      if (response.status === 404) { done({ state: 'missing' }); return; }
      if (response.status !== 200 || typeof body.id !== 'string') { done({ state: 'error' }); return; }
      done({ state: 'ready', detail: body });
      setConnection(body.connection ?? null);
    }).catch(() => done({ state: 'error' }));
  }, [id, attempt, valid, browserReady]);

  if (loaded.state === 'loading') return <NoahDetailPending href={`/noah/ready/agent?${new URLSearchParams({ id })}`} card={cardPreview} />;
  if (loaded.state !== 'ready') return <main className={`${base.page} ${styles.page} ${pageStyles.page}`}>
    {loaded.state === 'missing' && <p className={base.empty}>{t(NOAH_READY_TEXT.missing)}</p>}
    {loaded.state === 'error' && <div className={base.empty} role="alert"><p>{t(NOAH_READY_TEXT.unavailable)}</p><button type="button" onClick={() => setAttempt((n) => n + 1)}>{t("読み直す")}</button></div>}
  </main>;

  const { detail } = loaded, hasWorkspace = detail.ownerScope !== null;
  // スマホのカード（noah-swipe-card）と同じ決まり: ブラウザだけの本人でも、その場で接続できる。押せるかどうかを決めるのは API の側。
  const signedIn = hasWorkspace;
  const live = connection && connection.state !== 'disconnected' ? connection : null;
  const guide = noahDetailGuide(detail.id, locale);
  const preview = guide?.examples[0];
  const starter = !from && !tool ? noahDetailStarter(detail.id, detail.host, locale) : null;
  const translated = locale === 'ja' ? detail.summaryJa : null;
  const lead = guide?.summary || starter?.summary || translated || detail.summary;
  const pitch = guide?.headline || starter?.headline;
  const connected = live?.state === 'connected';
  const facts = [noahBadgeText(detail.connect, !signedIn && !live), detail.connect.placeLabel, guide?.priceLabel || noahPriceText(detail.connect.price), noahUsersText(detail.users), detail.tools > 0 ? `道具 ${detail.tools} 個` : null].filter((text): text is string => !!text);

  async function cut(current: NoahReadyConnection) {
    if (cutting) return;
    setCutting(true); setError('');
    try {
      const response = await fetch(`/api/noah/connect/${current.id}`, {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(detail.ownerScope ? { [OWNER_SCOPE_HEADER]: detail.ownerScope } : {}) },
        body: JSON.stringify({ action: 'disconnect', revision: current.revision }),
      });
      const body = await response.json() as { id?: string; state?: string; revision?: number; error?: string; connection?: NoahReadyConnection };
      if (response.status === 200 && typeof body.id === 'string' && typeof body.state === 'string' && typeof body.revision === 'number') {
        setConnection({ id: body.id, state: body.state, revision: body.revision, error: null });
        // 切ると、終わっていない依頼は止まる。仕事の一覧を、読み直す。
        setAsked((n) => n + 1);
        forgetNoahConnectMenu(current.id, detail.ownerScope);
      } else {
        // 版が古かった時は、返ってきた今の接続に合わせる（もう 1 回押せば、切れる）。
        if (body.connection) setConnection(body.connection);
        setError(body.error ?? NOAH_READY_TEXT.offline);
      }
    } catch { setError(NOAH_READY_TEXT.offline); } finally { setCutting(false); }
  }
  /** 道具の一覧が「この接続は使えない」と返した時: 接続の今の状態を読み直す（取り下げなら、理由が出る）。 */
  function refresh(current: NoahReadyConnection) {
    void fetch(`/api/noah/connect/${current.id}`, { cache: 'no-store' }).then(async (response) => {
      const body = await response.json() as { id?: string; state?: string; revision?: number; error?: string };
      if (response.status === 200 && typeof body.id === 'string' && typeof body.state === 'string' && typeof body.revision === 'number') setConnection({ id: body.id, state: body.state, revision: body.revision, error: body.error ?? null });
    }).catch(() => undefined);
  }

  const starterExample = starter && <section className={pageStyles.starter}>
    <h2>{t('依頼例')}</h2>
    <p>{starter.input}</p>
    {connected ? <button type="button" className={pageStyles.starterAction} onClick={() => { setExampleConnection(connectedId); focusRequest(); }}>{t('この例を使う')}</button>
      : detail.listed && !live && <button type="submit" form={connectForm} value="example" className={pageStyles.starterAction}>{t('この例を使う')}</button>}
  </section>;

  // 道具の一覧は「こんな事を頼めます」に 1 回だけ出す（仕様書 251 の 3.3）。「こんな用途に使えます」には、用途の例を別に持つ Agent（guide）の例だけを渡す。
  const usageCases = guide?.examples;
  // 上に人の言葉の一覧がある時は、工程の図と道具の定義（開発者向けの定義）を、最初は閉じておく。一覧が無い Agent では、今のとおり開いておく。
  const plainShown = !guide && noahPlainUses(detail.explanation?.steps).length > 0;
  // 大きな表紙を出さない詳細（文字の場面になる Agent）では、「渡す物 → 返る物」の箱を、名前と主操作のすぐ下へ動かす（3.4）。
  const coverShown = noahDetailCoverShown({ film: (mediaId ?? detail.id) === noahTrainingFilm.projectId, assignedVideo: !!assignedVideo, pin: !!detail.pin });
  const ioMoved = !coverShown && !!detail.explanation && noahExplanationHasIo(noahExplanationWithConnection(detail.explanation, connected));
  // 道具を選び、入力欄に同じ値を入れる（送らない）。つながっていない時は、画面が「接続すると、この例で試せます。」と出す。
  const tryExample = (example: NoahPlainTry) => {
    if (!connectedId) return;
    setExampleConnection(null);
    setTried((old) => ({ ...example, connection: connectedId, n: (old?.n ?? 0) + 1 }));
    focusRequest();
  };
  // 売り買いの段階（作業票 297）。2 の時だけ、名義の箱・Cabin の箱・予測リーグ・市場のページの買う所を描く。
  const phase: NoahMarketPhase = detail.marketPhase === 2 ? 2 : 1;
  const marketPage = detail.listed && noahDetailView(view) === 'market';
  // 一番上の箱の材料（設計書 3.3）。b の材料が無い Agent は a で出す。数は作らない（noahDetailHolders は 1 より小さい時 null）。
  // 紹介文を「返る物」と呼ばない（2026-12-25、R-noah-detail-04）。だから summary は渡さない。
  const demo = noahDetailDemo({ example: guide?.examples[0], starter, pin: detail.pin });
  const steps = detail.explanation?.steps.filter(step => step.id.startsWith('tool:')) ?? [];
  // 「何がどこに届くか」は、ほかの画面（送っていくカード・モデルを選ぶ画面・Eve の試す画面）と同じ式で作る（R-noah-detail-04）。
  // 例にしてよいのは、返る物だけ。カードで道具を選んだ時は、その道具の定義が返す項目だけを見る。
  const delivery = noahAgentDelivery(detail, { tool, connected, locale, t });
  // カードの言葉は日本語だけ。
  const cardWords = locale === 'ja' ? detail.shareCard : undefined;
  const topSample = noahDetailTopSample(noahDetailTopParam(top), { demo });
  const uses = noahDetailUses([...noahPlainUses(detail.explanation?.steps).map((use) => (locale === 'ja' && use.nameJa) || use.name), ...(guide?.examples.map((example) => example.title) ?? [])]);
  const outcome = observation && observation.agent === outcomeAgent && observation.owner === outcomeOwner ? observation.outcome : undefined;
  const notice = standing && standing.agent === outcomeAgent && standing.owner === outcomeOwner ? standing.notice : null;
  const pending = outcome?.kind === 'paid' || outcome?.kind === 'none' ? outcome.pending : null;
  const topConfig = detail.listed && !marketPage ? {
    sample: topSample, line: noahDetailLine({ pin: detail.pin ?? cardWords?.io, summary: lead }), pain: cardWords?.pain ?? null, demo, uses,
    holders: noahDetailHolders({ pass: detail.pass, users: detail.users }), connected, version: detail.lineage?.self.version ?? null,
    // 質の言葉（R-noah-detail-13）は、Noah が確かめた記録（握手の表の段）だけから作る。記録が無い時は、空。
    quality: noahDetailQuality({ level: detail.connect.level, badge: detail.connect.badge }),
    ...(topSample === 'd' ? { outcome, doing: noahDetailDoing({ standing: notice?.fixed ? { ...notice, text: t(notice.text) } : notice, pending, now: standing?.now ?? observation?.now ?? 0 }), outcomeScoped, peers: null } : {}),
  } : undefined;
  const triedStarter = tried && live && tried.connection === live.id && detail.host
    ? { host: detail.host, headline: '', summary: '', input: tried.input, tool: tried.tool, field: tried.field } : null;

  const shownName = assignedVideo ? cardPreview?.name ?? detail.name : detail.pin?.title ?? guide?.name ?? detail.name;
  // 接続のボタン。一番上の箱と、詳細の一番下（R-noah-detail-08）に、同じ部品を、同じ材料で置く。
  // つながっているかの状態（connection）と、進んでいる操作（connectShare）は 1 つ。2 つを同時に押しても、つなぐ操作は 1 回分。
  const askLabel = topConfig?.sample === 'c' ? t('頼む') : t('依頼する');
  const connectProps = { agentId: detail.id, listed: detail.listed, signedIn, ownerScope: detail.ownerScope, connection: live, onChange: setConnection, askAs: 'none' as const,
    packageId: from, initialTool: tool, referral: detail.referralLink ? referral?.code ?? null : null, connectLabel: topConfig?.sample === 'c' ? '開ける' : undefined, share: connectShare };
  const beforeConnect = (example: boolean) => rememberAsk(detail.id, example);
  const passLine = detail.listed && <NoahPassLine pass={detail.pass} connected={live?.pass ?? null} />;

  // 書き出しは 1 つの物。詳細の節と、「この Agent のデータ」の枠のボタンが、同じ物を呼ぶ。
  const dataExport = (compact: boolean) => detail.listed && detail.dataExport && <NoahDetailExport key={`data:${detail.id}`} compact={compact} id={detail.id} ownerScope={detail.ownerScope} name={shownName}
    summary={lead} originalSummary={detail.summary || null} provider={detail.provider || null} version={detail.lineage?.self.version ?? null} steps={steps} />;

  return <NoahDetailTemplate id={detail.id} mediaId={mediaId} name={shownName} provider={detail.provider || undefined}
    assignedVideo={assignedVideo}
    market={marketPage}
    delivery={detail.listed ? delivery : undefined}
    dataExport={dataExport(false)}
    top={topConfig}
    marketPhase={phase}
    usageCases={usageCases}
    pin={detail.pin}
    summary={lead || t('（説明はありません）')} artSummary={detail.summary || undefined} overviewTitle={pitch}
    original={translated && lead === translated ? detail.summary : undefined}
    feedbackId={detail.listed ? feedbackId ?? detail.id : undefined}
    actionNote={detail.listed && !connectShare.capacityAt ? t(noahDetailActionNote({ signedIn, connected, typed: detail.connect.typed, need: detail.connect.need ?? null })) : undefined}
    facts={<ul aria-label={t('つなぎ方')}>{facts.map((text) => <li key={text}>{t(text)}</li>)}</ul>}
    explain={<NoahDetailPlain steps={detail.explanation?.steps} signedIn={signedIn} connected={connected} uses={!guide} onTry={detail.host ? tryExample : undefined} />}
    exchange={ioMoved && detail.explanation ? <div className={pageStyles.exchange}><NoahExplanationIo explanation={detail.explanation} connected={connected} /></div> : undefined}
    detailsLabel={detail.explanation ? t('操作の流れと道具') : undefined}
    icon={guide ? <span className={pageStyles.phoneMark} aria-hidden="true"><PhoneCall size={26} strokeWidth={1.8} /></span> : undefined}
    meta={<>{!marketPage && topSample !== 'd' && (cardPreview && mediaId === cardPreview.id ? <NoahAgentShare kind="project" id={cardPreview.id} name={cardPreview.name} summary={cardPreview.summary} /> : detail.listed && <NoahAgentShare id={detail.id} name={detail.name} summary={lead} card={detail.shareCard} referral={detail.referralLink} />)}{guide ? <a href="#noah-guide-terms">{guide.priceLabel}</a> : <span>{t(noahPriceText(detail.connect.price))}</span>}{detail.host && <span>{t('送信先: {host}',{host:detail.host})}</span>}</>}
    action={<>
      {connected && <a className={styles.primary} href={`#${requestTarget}`} onClick={(event) => { event.preventDefault(); focusRequest(); }}>{askLabel}</a>}
      <NoahConnectButton {...connectProps} resume onboarding={{ formId: starter ? connectForm : undefined, host: detail.host, beforeConnect }} />
      {passLine}
      {detail.listed && detail.referralLink && <NoahReferralArrival key={`referral:${detail.id}`} agentId={detail.id} code={referral?.code ?? null} official={referral?.official ?? false} ownerScope={detail.accountSignedIn === false ? null : detail.ownerScope} />}
    </>}
    // 一番下のボタン（2 つ目）。サインインから戻った時の続きと、待ちの読み直しは、1 つ目だけが行う。
    // つなぐ前の字は「つなぐ」（見出し「この Agent をつなぎますか」への答え）。押した時の動きは、一番上の「接続」と同じ。
    // 「依頼する」のリンクは、頁に 1 つ（一番上の箱）。一番下は、同じ動きのボタン。
    endAction={topConfig ? <>
      {connected && <button type="button" className={styles.primary} onClick={focusRequest}>{askLabel}</button>}
      <NoahConnectButton {...connectProps} connectLabel="つなぐ" second onboarding={{ formId: starter ? `${connectForm}-end` : undefined, host: detail.host, beforeConnect }} />
      {passLine}
    </> : undefined}
    intro={starterExample}
    listingInfo={<>
      <NoahDetailSafety host={detail.host} provider={detail.provider} />
      {sourceNotes}
      {/* 主役は成果なので、つなげるボタンの上には置かない（R-noah-data-commons-08）。 */}
      {detail.listed && detail.openData && <NoahAgentData key={`open-data:${detail.id}`} agentId={detail.id} tool={tool} ownerScope={detail.accountSignedIn ? detail.ownerScope : null} exportButton={dataExport(true)} />}
      <footer className={styles.source}><p>{t(guide ? '登録情報はOfficial MCP Registryの掲載内容です。' : NOAH_READY_TEXT.source)}{NOAH_REPORT_CONTACT && <> <Link href="/noah/learn?guide=help#bot">{t(NOAH_READY_TEXT.report)} →</Link></>}</p></footer>
      {detail.listed && <NoahPinExtras key={`pin:${detail.id}`} item={detail} ownerScope={detail.ownerScope} />}
      {detail.listed && <NoahSupportLine key={`support:${detail.id}`} agentRef={detail.id} />}
      {/* 名義・Cabin・予測リーグは売り買いの仲間なので、第 2 段階だけ（設計書 4.1）。応援は売り買いではないので、今のまま。 */}
      {detail.listed && phase === 2 && <NoahTitleBox key={`title:${detail.id}`} agentRef={detail.id} inlineTrade />}
      {detail.rental && phase === 2 && <NoahRentalBox key={`rental:${detail.id}`} agentRef={detail.id} />}
      {detail.cabins && phase === 2 && <NoahCabinBox key={`cabin:${detail.id}`} familyKey={detail.id} />}
      {detail.listed && signedIn && phase === 2 && <AgentForecast key={detail.id} agentRef={detail.id} />}
    </>}
    requestForm={connected && <div id={requestTarget} ref={request} tabIndex={-1} className={pageStyles.request}>
      <NoahAsk agentId={detail.id} agentName={detail.name} key={`${live.id}:${triedStarter ? tried?.n : 0}`} connectionId={live.id} initialTool={tool} starter={exampleConnection === live.id ? starter : triedStarter} ownerScope={detail.ownerScope} onUnusable={() => refresh(live)} onAsked={() => setAsked((n) => n + 1)} />
    </div>}>
    <article className={pageStyles.overview}>
      {preview && <figure className={pageStyles.memo} aria-label={t('通話メモの見本')}>
        <figcaption><PhoneOutgoing size={19} strokeWidth={1.8} aria-hidden="true" />{t('通話メモの見本')}</figcaption>
        <div className={pageStyles.wave} aria-hidden="true">{WAVEFORM.map((height, i) => <i key={i} style={{ height: height + '%' }} />)}</div>
        <h3>{preview.title}</h3>
        <dl className={pageStyles.sample}>
          <div><dt>{t('依頼例')}</dt><dd>{preview.input}</dd></div>
          <div><dt>{t('返答の例')}</dt><dd>{preview.output}</dd></div>
        </dl>
      </figure>}
      {trailer}
      {guide && <>
        {guide.examples.length > 1 && <section className={pageStyles.block} aria-labelledby="noah-guide-examples">
          <h2 id="noah-guide-examples">{t('ほかの使い方')}</h2>
          <div className={pageStyles.examples}>{guide.examples.slice(1).map(example => <div className={pageStyles.example} key={example.title}>
            <h3>{example.title}</h3>
            <dl><div><dt>{t('依頼例')}</dt><dd>{example.input}</dd></div><div><dt>{t('返答の例')}</dt><dd>{example.output}</dd></div></dl>
          </div>)}</div>
        </section>}
        <section className={pageStyles.block} id="noah-guide-terms" aria-labelledby="noah-guide-terms-title">
          <h2 id="noah-guide-terms-title">{t('準備と料金')}</h2>
          <dl className={pageStyles.requirements}>
            {guide.requirements.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.text}</dd></div>)}
            {detail.connect.badge === 'unverified' && detail.connect.level === 1 && <div><dt>{t('Noahでの確認')}</dt><dd>{t('接続先の応答を確認済みです。Noahでの実通話は未確認です。')}</dd></div>}
          </dl>
          {guide.sources.length > 0 && <div className={pageStyles.links}>{guide.sources.map(source => <a key={source.href} href={source.href} target="_blank" rel="noopener noreferrer nofollow">{source.label}<ArrowUpRight size={15} aria-hidden="true" /></a>)}</div>}
        </section>
      </>}
      {detail.explanation && <details className={pageStyles.definitions} id={NOAH_DETAIL_DEFINITIONS_ID} open={!plainShown || undefined}>
        <summary>{t('開発者向けの定義')}</summary>
        <NoahExplanationSection explanation={detail.explanation} summary="" connected={connected} io={!ioMoved} />
      </details>}
      {from && <NoahPackageExplanation key={from} id={from} familyId={detail.id} tool={tool} />}
      {live?.state!=='connected' && <NoahRegistrationSheet agentId={detail.id}/>}
    </article>

    {/* 仕事（この Agent への依頼と成果）。ブラウザの保存先も含め、本人の成果を出す。 */}
    {hasWorkspace && <div id="noah-agent-work" tabIndex={-1} style={{ scrollMarginTop: 88 }}><NoahWorkList key={`work:${detail.id}`} agentId={detail.id} agentName={detail.name} ownerScope={detail.ownerScope} refresh={asked} /></div>}
    <details className={styles.agentDetails}>
      <summary>{t('Agentの詳細')}</summary>
      {detail.summary && detail.summary !== lead && <p className={styles.description}>{detail.summary}</p>}
      {!guide && <NoahAgentVisual name={detail.name} summary={detail.summary}/>}
      {checked && <p className={styles.quiet}>{t(checked)}</p>}
      {detail.website && <p className={styles.quiet}>{internalOnly ? <span>{t('提供元')}: {detail.website}</span> : <a href={detail.website} target="_blank" rel="noopener noreferrer nofollow">{t("提供者のページ（")}{new URL(detail.website).hostname}）</a>}</p>}
      {marketPage && (cardPreview && mediaId === cardPreview.id
        ? <NoahAgentShare shortcuts kind="project" id={cardPreview.id} name={cardPreview.name} summary={cardPreview.summary} />
        : <NoahAgentShare shortcuts id={detail.id} name={detail.name} summary={lead} card={detail.shareCard} referral={detail.referralLink} />)}
    </details>
    {/* 棚のカードから来た時: 試行の本人の報告と、5 人以上の報告の合計（切り替えが閉の間は、何も出ない）。頼んだ後に、入れられるかを読み直す。 */}
    {from && <NoahTrialReport key={`trial:${from}:${asked}`} packageId={from} />}

    {live && <section className={styles.section} aria-label={t("この接続")}>
      <div className={styles.cut}>
        <p>{t(noahConnectionStateText(live.state))}</p>
        <button type="button" className={styles.secondary} disabled={cutting} onClick={() => void cut(live)}>{cutting ? t("切っています…") : t("切る")}</button>
      </div>
      <p className={styles.quiet}>{t(NOAH_READY_TEXT.cutNote)}</p>
      {error && <p className={styles.reason} role="alert">{t(error)}</p>}
    </section>}

    {/* 家系図（本人 2026-12-03「エージェントのページの下の方に書いて」）。親・この Agent・子・孫と、受け継いだ能力。 */}
    {detail.lineage && <NoahAgentLineage view={detail.lineage} name={detail.name} cast={detail.lineageCast} merge={detail.geneMerge ? <NoahGeneMerge key={detail.id} base={{ key: detail.id, name: detail.name }} /> : undefined} />}

  </NoahDetailTemplate>;
}

function AgentForecast({ agentRef }: { agentRef: string }) {
  const { t } = useNoahLocale();
  const [opened, setOpened] = useState(false);
  return <details className={marketStyles.box} onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}>
    <summary className={marketStyles.secondary}>{t('予測リーグ')}</summary>
    {opened && <NoahForecastLeague agentRef={agentRef} />}
  </details>;
}
