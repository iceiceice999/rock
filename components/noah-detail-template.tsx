'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NoahPinMotion, type NoahCoverView } from './noah-art-motion';
import NoahAgentFeedback from './noah-agent-feedback';
import NoahCharacterLine from './noah-character-line';
import { agentCharacterId } from '@/lib/noah-companion';
import { noahAgentSlot } from '@/lib/noah-worn-character';
import { useNoahAppearance } from './noah-appearance';
import { useNoahLocale } from './noah-locale';
import { NoahAdultGate, useNoahAdultAllowed } from './noah-adult';
import { noahAdultCard } from '@/lib/noah-adult';
import { noahTrainingFilm } from '@/lib/noah-theater-films';
import type { NoahPinVideo } from '@/lib/noah-pin-video';
import type { NoahPin } from '@/lib/noah-pin-scene';
import styles from './noah-project-detail.module.css';
import NoahAppIcon from './noah-app-icon';
import NoahUsageGuide, { noahUsageExamples, type NoahUsageCase } from './noah-usage-guide';
import { NOAH_PIN_TOPIC_LABELS, noahPinTopic, type NoahPinTopic } from '@/lib/noah-pins';
import NoahDetailDelivery, { type NoahDeliveryInfo } from './noah-detail-delivery';
import NoahMarketDetail from './noah-market-detail';
import { noahGuideShowsSummary } from '@/lib/noah-detail-guide';
import { noahDetailCoverShown } from '@/lib/noah-detail-plain';
import overview from './noah-detail-overview.module.css';
import NoahDetailTop, { NoahDetailEnd, type NoahDetailTopProps } from './noah-detail-top';
import NoahMarketGlance from './noah-market-glance';
import { noahDetailComments, type NoahDetailDemo, type NoahDetailTopSample } from '@/lib/noah-detail-top';
import type { AgentFeedbackPage } from '@/lib/noah-feedback';
import marketStyles from './noah-market-detail.module.css';

/** 掲載中の詳細の「一番上の箱」の材料（作業票 297。lib/noah-detail-top.ts で作る）。 */
export type NoahDetailTopConfig = Pick<NoahDetailTopProps, 'outcome' | 'doing' | 'outcomeScoped' | 'peers' | 'quality' | 'pain'> & {
  sample: NoahDetailTopSample;
  line: { give: string; get: string } | { text: string } | null;
  demo: NoahDetailDemo | null;
  uses: readonly string[];
  holders: number | null;
  connected: boolean;
  /** 家系図の今の版（「相場とニュース」の 1 行）。 */
  version: number | null;
};

function DetailFeedback({ id, onPage }: { id: string; onPage?: (page: AgentFeedbackPage) => void }) {
  const { t } = useNoahLocale();
  const direct = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(id);
  const [project, setProject] = useState(direct ? id : ''), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (direct) return;
    const controller = new AbortController();
    void fetch(`/api/noah/discover/project?${new URLSearchParams({ family: id })}`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const body = await response.json() as { card?: { feedbackId?: string } };
        if (!response.ok || !/^project-[a-f0-9]{64}$/.test(body.card?.feedbackId || '')) throw Error();
        if (!controller.signal.aborted) setProject(body.card!.feedbackId!);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id, direct]);
  return project ? <NoahAgentFeedback id={project} embedded onPage={onPage} /> : <section className={styles.privateFeedback}>
    <h2>{t('口コミ・評価')}</h2><p>{t(failed ? '評価を読み込めませんでした。' : '読み込んでいます…')}</p>
  </section>;
}

/**
 * Noah の中では頼めない Agent（外で見つかっただけの物。仕様書 251 の 3.6）。
 * sourceHref は配布元の URL（無ければ「配布元を開く」を出さない）。eveHref は Eve の「作る」の相談（engineeringEveHref('create', locale)。Agent の名前や説明を載せない）。
 */
export type NoahDetailUnavailable = { sourceHref?: string | null; eveHref: string };

/**
 * One presentation for catalog, connected and private Agents. Actions stay owned by each caller.
 * 「操作の流れと道具」（「使い方を読む」）は、最初から開いておく。開かないと、この Agent でできる事と使い方の流れが見えないため
 * （本人 2026-11-28「最初からトグル開いてるようにして」）。閉じるのは本人の自由。
 */
export default function NoahDetailTemplate({ id, name, provider, summary, artSummary, original, action, children, meta, feedbackId,
  icon, overviewTitle, intro, requestForm, detailsLabel, delivery, actionNote, facts, explain,
  cover, pin, assignedVideo, mediaId = id, agentNumber = id, category, privateAgent = false, previewOnly = false,
  breadcrumb, media, documentation, topic, guide, usageCases, listingInfo, exchange, unavailable, market = false, top, marketPhase = 1, dataExport, endAction,
}: { id: string; name: string; provider?: string; summary?: string;
  /** 頭の絵を選ぶ元の説明（一覧のカードと同じ英語の説明）。無ければ summary。絵の中の字は、いつも summary（見せる説明）。 */
  artSummary?: string;
  /** summary が訳の時の、提供者が書いた元の説明。「自動翻訳 · 原文」を開くと読める（spec-74: 提供者の文を、いつでも読めるように）。 */
  original?: string; action?: ReactNode; children?: ReactNode;
  meta?: ReactNode; feedbackId?: string; cover?: NoahCoverView; pin?: NoahPin; assignedVideo?: NoahPinVideo; mediaId?: string;
  /** 一覧のカードと同じ Agent の番号（data-agent-pin-id）。Eye が、変更をこの番号で覚える（R-noah-eye-20）。id と違う時だけ渡す。null は「1 つの Agent の詳細ではない」。 */
  agentNumber?: string | null;
  category?: string; privateAgent?: boolean; previewOnly?: boolean; topic?: NoahPinTopic;
  icon?: ReactNode; overviewTitle?: string; intro?: ReactNode; requestForm?: ReactNode; detailsLabel?: string;
  breadcrumb?: ReactNode; media?: ReactNode; documentation?: ReactNode; guide?: ReactNode; usageCases?: readonly NoahUsageCase[]; listingInfo?: ReactNode;
  /** 「接続」などの主な操作を押すと何が起きるかの 1 行。名前の行のすぐ下に出す（2026-11-28）。 */
  actionNote?: ReactNode;
  delivery?: NoahDeliveryInfo;
  /** 料金・道具の数・利用の数などの札。操作のすぐ下に出す（大手のストアの並び。2026-11-28）。 */
  facts?: ReactNode;
  /** 見ただけでやる事がわかる節（こんな事を頼めます・使い方・安全のために）。依頼の欄の下、詳しい情報の上に出す。 */
  explain?: ReactNode;
  /** 「渡す物 → 返る物」の箱。大きな表紙を出さない時だけ、名前と主操作のすぐ下に出す（仕様書 251 の 3.4）。 */
  exchange?: ReactNode;
  /** Noah の中では頼めない Agent。名前のすぐ下にそう書き、主操作を「配布元を開く」「Eve で似た物を作る」にする（3.6）。 */
  unavailable?: NoahDetailUnavailable;
  /**
   * 掲載中の Agent の詳細を、予測市場の詳細の並びで出す（task 276。components/noah-market-detail.tsx）。
   * 偽の時（掲載していない Agent・自分の Agent・ほかの詳細）は、今までの並びのまま。
   */
  market?: boolean;
  /**
   * 掲載中の Agent の詳細（?view なし）の一番上の箱（作業票 297。components/noah-detail-top.tsx）。渡した時は、題名の行と大きな表紙を出さず、
   * この箱を一番上に置き、口コミの下に「相場とニュース」（components/noah-market-glance.tsx）を置く。渡さない時は、今までの並びのまま。
   */
  top?: NoahDetailTopConfig;
  /** 売り買いの段階（作業票 297）。市場のページ（market）に渡す。 */
  marketPhase?: 1 | 2;
  /** 「この Agent のデータを取りますか」（R-noah-detail-06）。「操作の流れと道具」のすぐ下に置く。 */
  dataExport?: ReactNode;
  /**
   * 詳細の一番下に置く、一番上の箱と同じ接続のボタン（R-noah-detail-08）。掲載中の Agent の並び（top）の時だけ出す。
   * action と同じ部品を、同じ状態で渡す（つながっているかの状態は、呼ぶ側に 1 つ）。渡さない時は、出さない。
   */
  endAction?: ReactNode;
}) {
  const theme = useNoahAppearance(), { t } = useNoahLocale();
  const more = useRef<HTMLDetailsElement>(null);
  // 口コミの入口が返した頁（一番上の箱の「コメント」の数と、「相場とニュース」の 1 行）。読めていない間は null（数を出さない）。
  const [feedbackPage, setFeedbackPage] = useState<AgentFeedbackPage | null>(null);
  // 成人向け・顔の差し替えの Agent は、「18 歳以上です」と答えた人にだけ見せる。自分の Agent は対象外。
  const adultAllowed = useNoahAdultAllowed();
  if (!privateAgent && !adultAllowed && noahAdultCard({ name, summary: [summary, original, artSummary].filter(Boolean).join(' ') })) return <NoahAdultGate />;
  const receipt = delivery && !unavailable && !previewOnly ? <NoahDetailDelivery info={delivery} /> : null;
  // 姿の印は、外枠の番号の印と同じ番号（一覧のカードの番号）。絵は、今までどおり id で選ぶ。
  const face = agentNumber ?? id;
  const detailTopic = topic ?? noahPinTopic(name, artSummary ?? summary ?? '');
  const film = mediaId === noahTrainingFilm.projectId ? noahTrainingFilm : null;
  // 「こんな用途に使えます」の節が掲載の説明をそのまま出す時は、「詳細」で同じ説明をくり返さない（2026-12-11）。原文を開く所は「詳細」に残す（spec-74）。
  // Tool の詳細には別の「こんな事を頼めます」があるため、説明だけの用途節は Noah の中で頼めない掲載に限る。
  const summaryInGuide = (guide === undefined || guide === null) && !previewOnly && Boolean(unavailable) && noahGuideShowsSummary({ cases: usageCases, hasPin: Boolean(pin), summary });
  // 大きな表紙は、動画・図解・作者の表紙がある時だけ（文字の場面は出さない。lib/noah-detail-plain.ts）。
  const coverShown = noahDetailCoverShown({ film: !!film, media: !!media, assignedVideo: !!assignedVideo, cover: !!cover, pin: !!pin });
  // 「こんな用途に使えます」は、用途の例か図解がある時だけ。説明を 1 枚に描くだけの時は、下の「詳細」と同じ文になるので出さない（3.3）。
  const usageExamples = noahUsageExamples(usageCases);
  const usage = guide ?? (!previewOnly && (usageExamples.length > 0 || pin || summaryInGuide) ? <NoahUsageGuide agentId={face} name={name} topic={detailTopic} pin={pin} cases={usageCases} summary={summary} /> : null);
  // NoahUsageGuide renders the published pin only when there are no examples; keep the detail exchange in the examples case.
  const pinInGuide = !previewOnly && (guide === undefined || guide === null) && Boolean(pin) && usageExamples.length === 0;
  const current = action || <button data-eye-lock="consent" className={styles.primary} onClick={() => {
    if (more.current) { more.current.open = true; more.current.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }}>{t('利用条件を見る')}</button>;
  const coverSection = coverShown && <section className={styles.screen} aria-label={film ? t('予告編') : name} data-noah-assigned-detail={assignedVideo && !film ? '' : undefined}
      data-noah-media-detail={media ? '' : undefined} data-noah-market-cover={market ? '' : undefined}>
      {media ?? (film ? <video className={styles.screenVideo} autoPlay loop playsInline muted preload="auto" disablePictureInPicture
        aria-label={t(film.title)} poster={film.poster} src={film.video} />
        : assignedVideo ? <video className={styles.assignedVideo} autoPlay loop muted playsInline preload="auto" disablePictureInPicture poster={assignedVideo.poster} src={assignedVideo.url} aria-label={name} />
        : cover?.type.startsWith('video/') ? <video className={styles.screenVideo} autoPlay loop playsInline muted preload="metadata" disablePictureInPicture src={cover.url} aria-label={name} />
        : <div className={styles.screenArt}><NoahPinMotion id={id} agentId={face} name={name} summary={artSummary ?? summary} caption={summary} cover={cover}
          diagram={pin ? { scene: pin.scene, tone: 0 } : undefined} /></div>)}
    </section>;
  const feedbackSection = feedbackId ? <DetailFeedback key={feedbackId} id={feedbackId} />
    : privateAgent ? <section className={styles.privateFeedback}><h2>{t('口コミ・評価')}</h2><p>{t('自分のAgent')}</p></section> : null;
  // 掲載中の Agent（task 276 の 5.5）: 市場の部分を上に、今の Noah の節を今の順のまま下に、「つなげる」を一番下の帯に置く。
  // 「詳細」の説明文は「市場コンテキスト」へ動かすので、下では出さない（同じ文を 2 回出さない。2026-12-11 の決まり）。
  if (market) return <main className={styles.fullscreenDetail} data-noah-fullscreen-detail data-noah-agent-id={agentNumber ?? undefined} data-noah-market-detail data-theme={theme}>
    {breadcrumb && <div className={styles.detailBreadcrumb}>{breadcrumb}</div>}
    <NoahMarketDetail delivery={receipt} shareProjectId={/^project-[a-f0-9]{64}$/.test(mediaId) ? mediaId : undefined} agentRef={id} name={name} topic={NOAH_PIN_TOPIC_LABELS[detailTopic]} provider={privateAgent ? undefined : provider}
      icon={icon ?? <NoahAppIcon name={name} topic={detailTopic} className={overview.appMark} agentId={face} />}
      meta={<>{pin && <span>{t('Noah の説明')}</span>}{meta}</>}
      context={<>
        {!previewOnly && <NoahCharacterLine characterId={agentCharacterId(id)} slot={noahAgentSlot(id)} />}
        {category && <p className={styles.category}>{category}</p>}
        {overviewTitle && <h3>{overviewTitle}</h3>}
        {pin && !pinInGuide && <p className={styles.pinExchange}><span>{pin.give}</span><span aria-hidden="true">→</span><span>{pin.get}</span></p>}
        {summary && !summaryInGuide && (!receipt || delivery?.example !== summary) && <p className={`${styles.summary} ${styles.templateSummary}`}>{summary}</p>}
        {summary && original && original !== summary && <details className={styles.summarySource}>
          <summary>{t('自動翻訳')} · {t('原文')}</summary><p>{original}</p>
        </details>}
      </>}
      feedback={feedbackSection}
      phase={marketPhase}
      action={unavailable ? <div className={overview.unavailableActions}>
        {unavailable.sourceHref && <a className={styles.primary} href={unavailable.sourceHref} target="_blank" rel="noopener noreferrer nofollow">{t('配布元を開く')}</a>}
        <a className={overview.unavailableAction} href={unavailable.eveHref}>{t('Eve で似た物を作る')}</a>
        {current}
      </div> : current}
      actionNote={actionNote}>
      <div className={`${styles.page} ${styles.compactPage} ${marketStyles.noah}`}>
        {coverSection}
        {unavailable && <p className={overview.unavailable}>{t('Noah の中では、まだ頼めません。配布元で使えます。')}</p>}
        {!coverShown && exchange}
        {facts && <div className={styles.templateFacts}>{facts}</div>}
        {usage}
        {intro}
        {requestForm}
        {explain}
        {children && <details ref={more} className={styles.templateMore} id="noah-detail-more" open>
          <summary>{detailsLabel ?? t('使い方を読む')}</summary><div>{children}</div>
        </details>}
        {dataExport}
        {documentation}
        {listingInfo}
      </div>
    </NoahMarketDetail>
  </main>;
  if (top) {
    const latest = feedbackPage?.comments.find((comment) => !comment.deleted && !comment.parentId) ?? null;
    // 表紙は、今の大きな表紙と同じ選び方（作品・研修の動画・割り当てた動画・作者の動画・図解）。箱の中の小さい枠に入れる。
    const moving = media ?? (film ? <video className={styles.screenVideo} autoPlay loop playsInline muted preload="auto" disablePictureInPicture
        aria-label={t(film.title)} poster={film.poster} src={film.video} />
      : assignedVideo ? <video className={styles.assignedVideo} autoPlay loop muted playsInline preload="auto" disablePictureInPicture poster={assignedVideo.poster} src={assignedVideo.url} aria-label={name} />
      : cover?.type.startsWith('video/') ? <video className={styles.screenVideo} autoPlay loop playsInline muted preload="metadata" disablePictureInPicture src={cover.url} aria-label={name} />
      : null);
    const visual = moving ?? <NoahPinMotion id={id} agentId={face} name={name} summary={artSummary ?? summary} caption={summary} cover={cover}
      diagram={pin ? { scene: pin.scene, tone: 0 } : undefined} />;
    const appIcon = icon ?? <NoahAppIcon name={name} topic={detailTopic} className={overview.appMark} agentId={face} />;
    // a の 80 px の小さい表紙: 動画か作者の絵。無い時は Agent の印（図解は横長なので、80 px の枠では切れる）。
    const thumb = moving ?? (cover ? <NoahPinMotion id={id} agentId={face} name={name} summary={artSummary ?? summary} caption={summary} cover={cover} /> : appIcon);
    // つなげない Agent では、接続のボタンの横に、代わりの入口（配布元を開く・似た物を作る）を出す。一番上と一番下で、同じ物。
    const withAlternatives = (own: ReactNode) => unavailable ? <div className={overview.unavailableActions}>
      {unavailable.sourceHref && <a className={styles.primary} href={unavailable.sourceHref} target="_blank" rel="noopener noreferrer nofollow">{t('配布元を開く')}</a>}
      <a className={overview.unavailableAction} href={unavailable.eveHref}>{t('Eve で似た物を作る')}</a>
      {own}
    </div> : own;
    const mainAction = withAlternatives(current);
    // 掲載中の Agent の並び（R-noah-detail-09。上から）: 一番上の箱（何がどこに届くかを含む）→ 使い方 → 説明（担当のキャラクターの行を含む）
    // → 頼む所 → 操作の流れと道具（データを取るボタンは、ここ）→ 口コミ → 相場とニュース → 掲載の情報 → つなぐボタン。
    return <main className={styles.fullscreenDetail} data-noah-fullscreen-detail data-noah-agent-id={agentNumber ?? undefined} data-noah-detail-glance data-theme={theme}>
      {breadcrumb && <div className={styles.detailBreadcrumb}>{breadcrumb}</div>}
      <div className={`${styles.page} ${styles.compactPage}`} id="noah-project-details" tabIndex={-1}>
        <NoahDetailTop delivery={receipt} sample={top.sample} pain={top.pain} name={name} provider={privateAgent ? undefined : provider}
          meta={<>{pin && <span>{t('Noah の説明')}</span>}{meta}</>}
          icon={appIcon} visual={visual} thumb={thumb}
          line={receipt && top.line && 'text' in top.line && top.line.text === delivery?.example ? null : top.line} demo={top.demo} uses={top.uses} holders={top.holders} comments={noahDetailComments(feedbackPage?.summary)}
          quality={top.quality} action={mainAction} actionNote={actionNote} connected={top.connected}
          outcome={top.outcome} doing={top.doing} outcomeScoped={top.outcomeScoped} peers={top.peers} />
        {unavailable && <p className={overview.unavailable}>{t('Noah の中では、まだ頼めません。配布元で使えます。')}</p>}
        {!coverShown && exchange}
        {facts && <div className={styles.templateFacts}>{facts}</div>}
        {usage}
        <section className={styles.overview} aria-label={t('詳細')}><h2>{overviewTitle ?? t('詳細')}</h2>
          {!previewOnly && <NoahCharacterLine characterId={agentCharacterId(id)} slot={noahAgentSlot(id)} />}
          {category && <p className={styles.category}>{category}</p>}
          {pin && !pinInGuide && <p className={styles.pinExchange}><span>{pin.give}</span><span aria-hidden="true">→</span><span>{pin.get}</span></p>}
          {summary && !summaryInGuide && <p className={`${styles.summary} ${styles.templateSummary}`} title={summary}>{summary}</p>}
          {summary && original && original !== summary && <details className={styles.summarySource}>
            <summary>{t('自動翻訳')} · {t('原文')}</summary><p>{original}</p>
          </details>}
        </section>
        {intro}
        {requestForm}
        {explain}
        {children && <details ref={more} className={styles.templateMore} id="noah-detail-more" open>
          <summary>{detailsLabel ?? t('使い方を読む')}</summary><div>{children}</div>
        </details>}
        {dataExport}
        {documentation}
        <div id="noah-detail-feedback">{feedbackId ? <DetailFeedback key={feedbackId} id={feedbackId} onPage={setFeedbackPage} /> : feedbackSection}</div>
        <NoahMarketGlance agentRef={id} comment={latest ? { content: latest.content, createdAt: latest.createdAt } : null} version={top.version} />
        {listingInfo}
        {endAction && <NoahDetailEnd connected={top.connected} action={withAlternatives(endAction)} />}
      </div>
    </main>;
  }
  return <main className={styles.fullscreenDetail} data-noah-fullscreen-detail data-noah-agent-id={agentNumber ?? undefined} data-theme={theme}>
    {breadcrumb && <div className={styles.detailBreadcrumb}>{breadcrumb}</div>}
    {coverShown && <section className={styles.screen} aria-label={film ? t('予告編') : name} data-noah-assigned-detail={assignedVideo && !film ? '' : undefined}
      data-noah-media-detail={media ? '' : undefined}>
      {media ?? (film ? <video className={styles.screenVideo} autoPlay loop playsInline muted preload="auto" disablePictureInPicture
        aria-label={t(film.title)} poster={film.poster} src={film.video} />
        : assignedVideo ? <video className={styles.assignedVideo} autoPlay loop muted playsInline preload="auto" disablePictureInPicture poster={assignedVideo.poster} src={assignedVideo.url} aria-label={name} />
        : cover?.type.startsWith('video/') ? <video className={styles.screenVideo} autoPlay loop playsInline muted preload="metadata" disablePictureInPicture src={cover.url} aria-label={name} />
        : <div className={styles.screenArt}><NoahPinMotion id={id} agentId={face} name={name} summary={artSummary ?? summary} caption={summary} cover={cover}
          diagram={pin ? { scene: pin.scene, tone: 0 } : undefined} /></div>)}
    </section>}
    <div className={`${styles.page} ${styles.compactPage}`} id="noah-project-details" tabIndex={-1}>
      <header className={styles.identityRow}><div className={styles.templateIdentity}>{icon ?? <NoahAppIcon name={name} topic={detailTopic} className={overview.appMark} agentId={face} />}<div><h1>{name}</h1>{pin && <p className={styles.noahDescription}>{t('Noah の説明')}</p>}{provider && <p>{t('提供:')} {privateAgent ? provider : <a href={`/noah?${new URLSearchParams({ q: provider })}#noah-collection`} title={t('{provider}のAgentを探す', { provider })}>{provider}</a>}</p>}{meta && <div className={styles.templateMeta}>{meta}</div>}</div></div>
        <div data-eye-lock="connect" className={styles.templateAction}>{unavailable ? <div className={overview.unavailableActions}>
          {unavailable.sourceHref && <a className={styles.primary} href={unavailable.sourceHref} target="_blank" rel="noopener noreferrer nofollow">{t('配布元を開く')}</a>}
          <a className={overview.unavailableAction} href={unavailable.eveHref}>{t('Eve で似た物を作る')}</a>
          {current}
        </div> : current}</div>
      </header>
      {receipt}
      {unavailable && <p className={overview.unavailable}>{t('Noah の中では、まだ頼めません。配布元で使えます。')}</p>}
      {actionNote && <p className={styles.actionNote}>{actionNote}</p>}
      {!coverShown && exchange}
      {facts && <div className={styles.templateFacts}>{facts}</div>}
      {usage}
      <section className={styles.overview} aria-label={t('詳細')}><h2>{overviewTitle ?? t('詳細')}</h2>
        {!previewOnly && <NoahCharacterLine characterId={agentCharacterId(id)} slot={noahAgentSlot(id)} />}
        {category && <p className={styles.category}>{category}</p>}
        {pin && !pinInGuide && <p className={styles.pinExchange}><span>{pin.give}</span><span aria-hidden="true">→</span><span>{pin.get}</span></p>}
        {summary && !summaryInGuide && <p className={`${styles.summary} ${styles.templateSummary}`} title={summary}>{summary}</p>}
        {summary && original && original !== summary && <details className={styles.summarySource}>
          <summary>{t('自動翻訳')} · {t('原文')}</summary><p>{original}</p>
        </details>}
      </section>
      {intro}
      {requestForm}
      {explain}
      {children && <details ref={more} className={styles.templateMore} id="noah-detail-more" open>
        <summary>{detailsLabel ?? t('使い方を読む')}</summary><div>{children}</div>
      </details>}
      {documentation}
      {feedbackId ? <DetailFeedback key={feedbackId} id={feedbackId} />
        : privateAgent ? <section className={styles.privateFeedback}><h2>{t('口コミ・評価')}</h2><p>{t('自分のAgent')}</p></section> : null}
      {listingInfo}
    </div>
  </main>;
}
