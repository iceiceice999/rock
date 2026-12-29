'use client';
import { noahProjectHref } from '@/lib/noah-page-routes';
import NoahAgentShare from './noah-agent-share';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { NoahAgentSource } from '@/lib/noah-agent-cards';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import { noahProjectHandoffDraft, type NoahProjectDetail as Detail } from '@/lib/noah-project-view';
import { NOAH_COLLECTION_LABELS } from '@/lib/noah-collection';
import NoahAgentSourceRatings from './noah-agent-source-ratings';
import NoahGuidedDetail from './noah-guided-detail';
import NoahTrainingPlugin from './noah-training-plugin';
import NoahReadyDetail from './noah-ready-detail';
import NoahLoading from './noah-loading';
import NoahCloudAgent from './noah-cloud-agent';
import NoahProviderRunner from './noah-provider-runner';
import { NoahText, useNoahLocale } from './noah-locale';
import styles from './noah-project-detail.module.css';
import { NOAH_PIN_TOPIC_LABELS } from '@/lib/noah-pins';
import { noahTrainingFilm } from '@/lib/noah-theater-films';
import NoahDetailPending from './noah-detail-pending';
import NoahRegistrationStatus from './noah-registration-status';
import NoahLtxMotionGuide from './noah-ltx-motion-guide';
import { NoahProjectShortcut } from './noah-project-shortcuts';
import { announceNoahSpaceScreen } from '@/lib/noah-agent-office';
import { engineeringEveHref } from '@/lib/noah-engineering-eve';

const ltxMotionStudioId = 'project-8beb5a638a6717aa333618033af20726d4457ae9b2e7e29e3e14080ab9fd8517';
const ltxDetailCover = '/noah/assigned-clips/409cf89fdc3caba593cc7aa499156b860';

function ProjectSources({ sources }: { sources: NoahAgentSource[] }) {
  const { t, locale } = useNoahLocale();
  return <section id="ratings" className={styles.provenance} aria-labelledby="project-sources-heading">
    <h2 id="project-sources-heading">{t('掲載元と確認日')}</h2>
    <ul>{sources.map(source => <li key={source.sourceUrl}>
      <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">{t(NOAH_COLLECTION_LABELS[source.source])} <span aria-hidden="true">↗</span></a>
      <time dateTime={new Date(source.observedAt).toISOString()}>{new Intl.DateTimeFormat(locale, {dateStyle:'medium'}).format(source.observedAt)}</time>
    </li>)}</ul>
    <NoahAgentSourceRatings sources={sources} />
  </section>;
}

export default function NoahProjectDetail({ id, firstJob, initialDetail }: { id: string; firstJob?: string; initialDetail?: Detail }) {
  const { t, locale } = useNoahLocale();
  const [detail, setDetail] = useState<Detail | null>(initialDetail ?? null), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const [spaceError, setSpaceError] = useState('');
  const [opening, setOpening] = useState(false), [url, setUrl] = useState(''), [frameLoaded, setFrameLoaded] = useState(false), [slow, setSlow] = useState(false);
  useEffect(() => {
    if (initialDetail && attempt === 0) return;
    const controller = new AbortController();
    void fetch(`/api/noah/discover/project?${new URLSearchParams(firstJob ? { id, firstJob } : { id })}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const body = await response.json() as Detail & { error?: string };
        if (!response.ok) throw Error(body.error || 'Agentを読み込めません。');
        if (!controller.signal.aborted) setDetail(body);
      }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Agentを読み込めません。'); });
    return () => controller.abort();
  }, [id, firstJob, attempt, initialDetail]);
  useEffect(() => {
    if (!url || frameLoaded) return;
    const timer = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(timer);
  }, [url, frameLoaded]);
  useEffect(() => {
    if (url && frameLoaded) return announceNoahSpaceScreen(id);
  }, [id, url, frameLoaded]);
  async function openSpace() {
    if (opening) return;
    setOpening(true); setSpaceError(''); setUrl(''); setSlow(false); setFrameLoaded(false);
    try {
      const response = await fetch(`/api/noah/discover/project?${new URLSearchParams({ id, open: 'space' })}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const body = await response.json() as { url?: string; error?: string };
      if (!response.ok || typeof body.url !== 'string') throw Error(body.error || '利用画面を確認できません。');
      // A second boundary before rendering third-party content. Never navigate the top-level page.
      const target = new URL(body.url);
      if (target.protocol !== 'https:' || !/^[a-z0-9][a-z0-9-]*\.hf\.space$/.test(target.hostname) || target.port || target.username || target.password || target.pathname !== '/' || target.search || target.hash) throw Error('利用画面を確認できません。');
      setUrl(target.href);
    } catch (e) { setSpaceError(e instanceof Error ? e.message : '接続できませんでした。'); }
    finally { setOpening(false); }
  }
  if (firstJob) {
    const job = detail?.firstJob?.id === firstJob ? detail.firstJob : undefined;
    const content = <div className={styles.page}>
      <Link className={styles.back} href="/noah#first-jobs">← {t('目的を選び直す')}</Link>
      {!detail && !error && <NoahLoading label={t('仕事の受付を確認しています…')} />}
      {error && <div className={styles.error} role="alert"><p>{t(error)}</p><button type="button" onClick={() => { setError(''); setAttempt(n => n + 1); }}>{t('読み直す')}</button></div>}
      {detail && (!job ? <p><output>{t('この仕事は現在利用できません。別の目的を選んでください。')}</output></p> : <>
        <dl className={styles.jobFacts} id="noah-project-use" tabIndex={-1}>
          <div><dt>{t('用意するもの')}</dt><dd>{t(job.input)}</dd></div>
          <div><dt>{t('受け取れるもの')}</dt><dd>{t(job.output)}</dd></div>
        </dl>
        {job.operation && detail.connection.kind === 'setup' && <NoahProviderRunner key={id} projectId={id} operation={job.operation}/>}
        {job.id === 'memory' && detail.connection.kind === 'cloud' && detail.connection.profile === 'memory' && <NoahCloudAgent key={id} projectId={id} profile="memory" providerFamilyId={null}/>}
      </>)}
      <Link className={styles.back} href="/noah/saved?tab=results">{t('保存した成果を見る')}</Link>
    </div>;
    return detail && job ? <NoahGuidedDetail id={id} agentNumber={null} mediaId={`${id}:job:${firstJob}`} name={t(job.title)} provider={detail.card.provider}
      meta={<NoahAgentShare kind="project" id={id} name={detail.card.name} summary={detail.card.summary} />}
      delivery={{ destination: 'work', example: t(job.output), connect: true }}
      topic={detail.card.topic} summary={t(job.output)} facts={[t('Noahで利用')]}
      usageCases={[{ title: t(job.title), input: t(job.input), output: t(job.output) }]}
      steps={[t(job.input), t('依頼内容を確認する'), t('結果を確認する')]}
      feedbackId={id}>{content}</NoahGuidedDetail> : content;
  }
  const sourceNotes = detail?.card.sources?.length ? <ProjectSources sources={detail.card.sources} /> : null;
  const trailer = detail && id === noahTrainingFilm.projectId ? <details className={styles.trailer}>
    <summary>{t('使い方を読む')}</summary><ol>{noahTrainingFilm.scenes.map(scene => <li key={scene.caption}>{t(scene.detail)}</li>)}</ol>
  </details> : null;
  if (detail?.connection.kind === 'ready') {
    return <NoahReadyDetail id={detail.connection.familyId} preview={detail.card} feedbackId={detail.card.feedbackId ?? id} internalOnly sourceNotes={sourceNotes} trailer={trailer} mediaId={id} assignedVideo={detail.card.pinVideo?.gif ? detail.card.pinVideo : undefined} />;
  }
  if (!detail) return !error ? <NoahDetailPending href={noahProjectHref(id)} /> : <main className={styles.page}><div role="alert" className={styles.error}><p>{t(error)}</p><button onClick={() => { setError(''); setAttempt(n => n + 1); }}><NoahText text={"読み直す"} /></button></div></main>;
  const training = id === noahTrainingFilm.projectId;
  // 見つかった物（GitHub など）の説明の日本語の 1 行（`data/noah-project-summary-ja.json`。ホームのカードと同じ物）。spec-74: 提供者が書いた元の説明は「自動翻訳 · 原文」で読める。
  // 絵の場面は、カードと同じく元の説明で選び、絵の中の字だけを日本語にする（一覧と詳細で同じ絵）。
  const translated = locale === 'ja' && detail.card.summaryJa && detail.card.summaryJa !== detail.card.summary ? detail.card.summaryJa : null;
  const card = detail.card;
  const ltxMotionStudio = id === ltxMotionStudioId;
  const japanese = locale === 'ja';
  const assignedVideo = card.pinVideo?.gif
    ? ltxMotionStudio
      ? { ...card.pinVideo, url: ltxDetailCover + '.mp4', poster: ltxDetailCover + '.jpg', width: 1280, height: 720 }
      : card.pinVideo
    : undefined;
  const outsideInput = detail.connection.kind === 'space'
    ? t('提供元の利用画面に入れた内容は、そのサービスに送られます。')
    : null;
  const space = !training && detail.connection.kind === 'space' ? detail.connection : null;
  const embeddedSpace = space && <section className={styles.runRoute} id="noah-space-run" aria-labelledby="noah-space-title" tabIndex={-1}>
    <h2 id="noah-space-title">{t('実行する場所')}</h2>
    <p>{t('このページで操作し、Hugging Faceの提供元クラウドで処理します。')}</p>
    <p className={styles.muted}>{space.repository}</p>
    {ltxMotionStudio && <ol>
      <li>{t('写真を選ぶ')}</li><li>{t('動き方を書く')}</li><li>{t('提供元の画面で動画を生成・保存する')}</li>
    </ol>}
    <p className={styles.muted}>{t('この経路の結果は提供元の画面に表示されます。')}</p>
    {opening && <NoahLoading compact label={t('接続先を確認しています…')} />}
    {spaceError && <button type="button" onClick={() => void openSpace()}>{t('再試行')}</button>}
    {url && <button type="button" onClick={() => { setUrl(''); setFrameLoaded(false); setSlow(false); }}>{t('閉じる')}</button>}
    {spaceError && <p role="alert" className={styles.error}>{t(spaceError)}</p>}
    {(spaceError || slow) && <a className={styles.routeLink} href={`https://huggingface.co/spaces/${space.repository}`} target="_blank" rel="noopener noreferrer">{t('Hugging Faceで開く')} ↗</a>}
    {url && <>
      {!frameLoaded && <NoahLoading compact label={t('利用画面を読み込んでいます…')} />}
      {slow && !frameLoaded && <output>{t('起動に時間がかかっています。')}</output>}
      {frameLoaded && <output className={styles.muted}>{t('接続先')}{' · '}{new URL(url).hostname}</output>}
      <iframe className={styles.frame} title={t('{name}の利用画面', { name: card.name })} src={url}
        sandbox="allow-scripts allow-same-origin allow-forms allow-downloads" referrerPolicy="no-referrer"
        onLoad={() => { setFrameLoaded(true); setSlow(false); }} />
    </>}
    <NoahProjectShortcut id={id} name={card.name} />
  </section>;
  return <NoahGuidedDetail id={id} agentNumber={card.id} name={card.pinVideo?.gif ? card.name : card.pin?.title ?? card.name} provider={card.provider} summary={translated ?? card.summary} pin={card.pin}
    meta={<NoahAgentShare kind="project" id={id} name={card.name} summary={translated ?? card.summary} />}
    assignedVideo={assignedVideo}
    guide={ltxMotionStudio ? <NoahLtxMotionGuide japanese={japanese} /> : undefined}
    delivery={!training && detail.connection.kind !== 'setup' ? {
      destination: space ? 'provider' : 'work', connect: !space,
      // 例にしてよいのは、返る物だけ（R-noah-detail-04）。紹介文と、クラウドの枠の説明では代わりをしない。無い時は、画面が「まだ分からない」と出す。
      example: ltxMotionStudio ? t('写真から作った動画') : card.pin?.get,
    } : undefined}
    inlineOperation={embeddedSpace}
    artSummary={translated ? detail.card.summary : undefined} original={translated ? detail.card.summary : undefined}
    intro={!training && detail.connection.kind === 'setup' ? <NoahRegistrationStatus key={id} id={id} /> : undefined}
    // Noah の中で頼めない Agent は、名前のすぐ下にそう書き、配布元と Eve への道を出す（仕様書 251 の 3。Eve へのリンクに Agent の名前は入れない）。
    unavailable={!training && detail.connection.kind === 'setup' ? { sourceHref: card.external ? card.href : null, eveHref: engineeringEveHref('create', locale) } : undefined}
    feedbackId={id} category={detail.card.topic ? `${t('カテゴリ')} · ${t(NOAH_PIN_TOPIC_LABELS[detail.card.topic])}` : undefined}
    topic={card.topic}
    detailsLabel={training ? t('使い方を読む') : undefined}
    facts={[detail.connection.kind === 'cloud' ? t('Noahクラウド') : detail.connection.kind === 'space' ? t('Hugging Faceで実行') : t('提供元の接続条件を確認')]}
    actionNote={training || space ? undefined : t('利用方法と、どこに接続するかをこのページで確認できます。')}
    steps={training || space ? undefined : [t('提供元と利用条件を確認する'), t('対応する利用方法を選ぶ'), t('入力や接続先を確かめて使う')]}
    safety={outsideInput ? [outsideInput] : undefined}
    listingInfo={sourceNotes}
    action={training ? <NoahTrainingPlugin /> : space ? <button className={styles.primary} type="button" aria-controls="noah-space-run" onClick={() => {
      const section = document.getElementById('noah-space-run');
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: 'start' });
      if (!url) void openSpace();
    }}>{t('利用画面を開く')}</button> : undefined}>
      {training ? <ol>{noahTrainingFilm.scenes.map(scene => <li key={scene.caption}>{t(scene.detail)}</li>)}</ol> : <>
        <div id="noah-project-use" tabIndex={-1} className={styles.usage}>
          {detail.connection.kind === 'cloud' ? <NoahCloudAgent key={id} projectId={id} profile={detail.connection.profile} providerFamilyId={detail.connection.providerFamilyId} />
            : space ? <details className={styles.installation}><summary>{t('Noah経由のAPI操作と仕事履歴')}</summary>
              <Link className={styles.routeLink} href="/noah#noah-results">{t('成果のタイムライン')}</Link>
              <NoahProviderRunner key={id} projectId={id}/>
              <Link className={styles.routeLink} href="/noah/activity">{t('Noahの仕事履歴を開く')}</Link>
            </details> : <NoahProviderRunner key={id} projectId={id}/>}
        </div>
      </>}
      {!!detail.card.sources?.length && <p><Link className={styles.back} href={engineeringEveHref('create', locale)} onClick={() => {
        try { window.sessionStorage.setItem(NOAH_WISH_EVE_KEY, noahProjectHandoffDraft(detail)); } catch { /* 保存できない場合も相談欄は開く。 */ }
      }}>{t('Eveで使い方を組み立てる')}</Link></p>}
      {training || detail.connection.kind !== 'setup' || !detail.connection.importHref ? null : <details className={styles.connection}><summary>{t('自分で実行設定を追加する')}</summary>
        <p>{t('通常は「使う」から提供元の接続先を確認できます。自分で接続を追加する場合だけ、取込・設定を開いてください。')}</p>
        <Link className={styles.back} href={detail.connection.importHref}>{t('取込・設定')}</Link>
      </details>}
  </NoahGuidedDetail>;
}
