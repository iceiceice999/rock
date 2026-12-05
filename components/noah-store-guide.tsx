'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Clipboard, Download, ExternalLink, RefreshCw } from 'lucide-react';
import type { NoahUpload } from '@/lib/noah-agent-store';
import { noahCanGoBack } from '@/lib/noah-back-navigation';
import { noahEngineeringHref } from '@/lib/noah-engineering';
import { engineeringEveHref } from '@/lib/noah-engineering-eve';
import { NOAH_CLAUDE_MCP_URL, noahGuide, type NoahStoreGuideId } from '@/lib/noah-storefront';
import { NoahText, useNoahLocale } from './noah-locale';
import styles from './noah-store-guide.module.css';

function BackToNoah() {
  const { t } = useNoahLocale();
  return <button type="button" className={styles.back} onClick={() => {
    if (noahCanGoBack(window as unknown as Parameters<typeof noahCanGoBack>[0])) window.history.back();
    else window.location.assign('/noah');
  }}><ArrowLeft size={18} aria-hidden="true"/> {t('Noahへ戻る')}</button>;
}

function GuideVideo({ id, title }: { id: Exclude<NoahStoreGuideId, 'claude-mcp'>; title: string }) {
  const guide = noahGuide(id);
  if (!guide.video || !guide.captions) return null;
  return <figure className={styles.video}>
    <video controls playsInline preload="metadata" poster={guide.video.replace(/\.mp4$/, '.jpg')} aria-label={`${title}の説明動画`}>
      <source src={guide.video} type="video/mp4"/>
      <track kind="captions" src={guide.captions} srcLang="ja" label="日本語" default/>
      <a href={guide.video}>説明動画を開く</a>
    </video>
    <figcaption>字幕をオンにできます。動画を再生しなくても、下の手順だけで進められます。</figcaption>
  </figure>;
}

function EveWorkshop() {
  const { locale } = useNoahLocale();
  return <>
    <GuideVideo id="eve-workshop" title="Eve Workshop"/>
    <section><p className={styles.kicker}>入力する願い</p><h2>会議メモから次の仕事を取り出したい</h2>
      <p>誰が使うか、入力する会議メモ、終わりと判断する成果をEveに伝えます。このページを開いただけでは発注されません。</p></section>
    <div className={styles.threeSteps}>
      <section><span>1</span><h3>願いを伝える</h3><p>担当者と期限を抽出し、不明な項目は「確認が必要」と残す、と指定します。</p></section>
      <section><span>2</span><h3>Eveが下書きする</h3><p>入力、返す成果、利用条件を持つAgentの設計案を返します。</p></section>
      <section><span>3</span><h3>人が選ぶ</h3><p>内容を編集・取消できます。「この設計で自分用Agentを作る」を押すまでは保存しません。</p></section>
    </div>
    <Link className={styles.primary} href={engineeringEveHref('create', locale)}>Eveで下書きを始める</Link>
  </>;
}

function ClaudeMcp() {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(NOAH_CLAUDE_MCP_URL); setCopied(true); }
    catch { setCopied(false); }
  }
  return <>
    <section className={styles.verified} aria-labelledby="mcp-address-title">
      <p className={styles.kicker}>公開メタデータで確認済み · 2026-12-05</p>
      <h2 id="mcp-address-title">Claudeに登録するNoah MCPのURL</h2>
      <div className={styles.copyRow}><code>{NOAH_CLAUDE_MCP_URL}</code><button type="button" onClick={() => void copy()}>
        {copied ? <Check size={18}/> : <Clipboard size={18}/>} {copied ? 'コピーしました' : 'コピー'}</button></div>
      <p>URLの公開状態は確認済みです。Claude Desktop、Claude.aiなど個々のクライアントでの追加操作・認可・解除は、使う版で実機確認してください。未確認のクライアントを「接続済み」とは表示しません。</p>
    </section>
    <div className={styles.direction} aria-label="接続の向き"><span>Claude</span><strong>→</strong><span>Noahの公開MCP</span><strong>→</strong><span>許可した読取Tool</span></div>
    <section><h2>接続と確認</h2><ol>
      <li>ClaudeのMCPまたはコネクタ追加画面を開き、上のURLをそのまま登録します。</li>
      <li>表示された提供元、要求される権限、認可先がNoahの説明と一致することを確認します。</li>
      <li>追加後、Claude側のTool一覧でNoahの読取Toolが見えるか確認します。最初は変更を伴わない読取操作を選びます。</li>
      <li>使い終えたら同じクライアントの接続管理から無効化または削除し、Tool一覧から消えたことを確認します。</li>
    </ol></section>
    <aside className={styles.note}><strong>向きを混同しないでください。</strong> これはClaudeがNoahの公開MCPを呼ぶ接続です。Noahから外部サービスを呼ぶ接続とは別です。</aside>
    <a className={styles.primary} href={NOAH_CLAUDE_MCP_URL} target="_blank" rel="noreferrer">公開MCPを確認する <ExternalLink size={17}/></a>
  </>;
}

type Generated = { url: string; file: File; agentId: string; brief: string };
function AgentGifMaker() {
  const [agents, setAgents] = useState<NoahUpload[] | null>(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [generated, setGenerated] = useState<Generated | null>(null);
  const [accepted, setAccepted] = useState(false);
  const active = useRef<AbortController | null>(null);
  const generatedUrl = useRef<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/noah/agents', { cache: 'no-store', signal: controller.signal }).then(async response => {
      const body = await response.json() as { agents?: NoahUpload[]; error?: string };
      if (!response.ok || !Array.isArray(body.agents)) throw Error(body.error ?? '自分のAgentを読み込めませんでした。');
      const ready = body.agents.filter(agent => agent.uploadState === 'ready');
      if (!controller.signal.aborted) { setAgents(ready); setSelected(value => ready.some(agent => agent.id === value) ? value : ready[0]?.id ?? ''); }
    }).catch(cause => { if (!controller.signal.aborted) { setAgents([]); setError(cause instanceof Error ? cause.message : '自分のAgentを読み込めませんでした。'); } });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => () => {
    active.current?.abort();
    if (generatedUrl.current) URL.revokeObjectURL(generatedUrl.current);
  }, []);
  const agent = agents?.find(item => item.id === selected);
  const brief = agent ? JSON.stringify([agent.id, agent.manifest.name, agent.manifest.summary, agent.manifestSha256]) : '';
  function choose(id: string) {
    active.current?.abort(); setBusy(false); setSelected(id); setError(''); setAccepted(false);
    setGenerated(old => {
      if (old) URL.revokeObjectURL(old.url);
      generatedUrl.current = null;
      return null;
    });
  }
  async function generate() {
    if (!agent) return;
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    setBusy(true); setError(''); setAccepted(false);
    setGenerated(old => {
      if (old) URL.revokeObjectURL(old.url);
      generatedUrl.current = null;
      return null;
    });
    try {
      const { generateNoahAgentCardVideo } = await import('@/lib/noah-card-video');
      const blob = await generateNoahAgentCardVideo({ id: agent.id, name: agent.manifest.name, summary: agent.manifest.summary, signal: controller.signal });
      if (controller.signal.aborted || brief !== JSON.stringify([agent.id, agent.manifest.name, agent.manifest.summary, agent.manifestSha256])) return;
      const mime = blob.type.split(';')[0].toLowerCase();
      if (!['video/mp4', 'video/webm'].includes(mime)) throw Error(`生成結果の形式 ${mime || '不明'} は保存できません。`);
      const extension = mime === 'video/mp4' ? 'mp4' : 'webm';
      const file = new File([blob], `noah-agent-cover.${extension}`, { type: mime });
      const url = URL.createObjectURL(file);
      generatedUrl.current = url;
      setGenerated({ url, file, agentId: agent.id, brief });
    } catch (cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : '動画を作れませんでした。'); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  return <section className={styles.maker} aria-labelledby="agent-gif-maker">
    <h2 id="agent-gif-maker">自分のAgentから表紙動画を作る</h2>
    {agents === null ? <output>自分のAgentを読み込んでいます…</output> : error && agents.length === 0 ? <div role="alert">{error}<button type="button" onClick={() => setAttempt(value => value + 1)}><NoahText text={"読み直す"} /></button></div> : agents.length === 0 ? <p>作成済みのAgentがまだありません。先にEveで自分用Agentを作成してください。</p> : <>
      <label>対象のAgent<select value={selected} onChange={event => choose(event.target.value)}>{agents.map(item => <option key={item.id} value={item.id}>{item.manifest.name} · {item.id}</option>)}</select></label>
      {agent && <dl><div><dt>対象ID</dt><dd>{agent.id}</dd></div><div><dt>版</dt><dd>{agent.manifest.version}</dd></div><div><dt><NoahText text={"説明"} /></dt><dd>{agent.manifest.summary}</dd></div></dl>}
      <button className={styles.generate} type="button" disabled={!agent || busy} onClick={() => void generate()}>{busy ? '表紙動画を作成中…' : generated ? <><RefreshCw size={17}/> 作り直す</> : '表紙動画を作る'}</button>
    </>}
    {error && agents !== null && agents.length > 0 && <p role="alert">{error} <button type="button" onClick={() => void generate()}><NoahText text={"再試行"} /></button></p>}
    {generated && generated.agentId === selected && generated.brief === brief && <figure className={styles.preview}>
      <video src={generated.url} controls muted playsInline loop aria-label="生成した表紙動画のプレビュー"/>
      <figcaption>出力形式: <code>{generated.file.type}</code> · {(generated.file.size / 1024).toFixed(1)} KiB</figcaption>
      {!accepted ? <button type="button" onClick={() => setAccepted(true)}>この動画を採用する</button> : <output><Check size={17}/> このAgentと版のプレビューを採用しました</output>}
    </figure>}
    {accepted && generated && <div className={styles.makerActions}>
      <a download={generated.file.name} href={generated.url}><Download size={17}/> 動画を保存</a>
      <Link href={noahEngineeringHref('publish', generated.agentId) + '#engineering-work'}>掲載画面で明示的に適用する</Link>
    </div>}
    <p className={styles.small}>生成したファイルはプレビューの段階では公開されません。保存または掲載画面での適用を別の操作として行います。別のAgentを選ぶと古い生成結果は破棄されます。</p>
  </section>;
}

function AgentGif() {
  return <><GuideVideo id="agent-gif" title="Agentの表紙動画を作る"/><AgentGifMaker/></>;
}

const howToSteps = [
  ['困りごとから選ぶ', '/noah/pain', '14の分類から、今の目的に近い入口を選びます。'],
  ['GIFから詳細へ', '/noah#noah-collection', '動く表紙または題名を押し、同じAgentの詳細を開きます。'],
  ['作者・費用・MD図を読む', '/noah#noah-collection', '受け取る物、返る物、作者、費用、工程を確認します。'],
  ['必要な権限を確認して接続', '/noah/manage/connections', '接続先と渡す情報を読み、本人確認と同意を行います。'],
  ['依頼して結果を見る', '/noah/activity', '入力を編集して送信し、実行中から同じ仕事の状態を確認します。'],
  ['保存した場所へ戻る', '/noah/manage/cloud?tab=boards&view=saved', '保存済みのAgentと成果から、同じ対象を開き直します。'],
] as const;
function HowToUse() {
  const { t } = useNoahLocale();
  return <>
    <GuideVideo id="how-to-use-noah" title={t('Noahの利用方法')}/>
    <section><h2><NoahText text={"Agentを探して最初の結果を見る"} /></h2><ol className={styles.chapters}>{howToSteps.map(([title, href, text], index) => <li key={title}><span>{index + 1}</span><div><h3>{t(title)}</h3><p>{t(text)}</p><Link href={href}><NoahText text={"この画面を開く"} /></Link></div></li>)}</ol></section>
    <aside className={styles.note}><strong>{t('失敗したとき')}</strong><p>{t('同じ依頼を自動で送り直しません。実行中の状態と接続先を確認し、入力画面へ戻ってから再試行してください。')}</p><Link href="/noah/activity">{t('実行中を確認する')}</Link></aside>
  </>;
}

export default function NoahStoreGuide({ id }: { id: NoahStoreGuideId }) {
  const guide = noahGuide(id);
  const { locale, t } = useNoahLocale();
  return <main className={styles.guide} lang={locale}>
    <BackToNoah/>
    <header className={styles.header}><p>{t('Noahガイド')}</p><h1>{t(guide.title)}</h1><p>{t(guide.summary)}</p></header>
    <div className={styles.guideBody} lang={id === 'how-to-use-noah' ? undefined : 'ja'} dir={id === 'how-to-use-noah' ? undefined : 'ltr'}>{id === 'eve-workshop' ? <EveWorkshop/> : id === 'claude-mcp' ? <ClaudeMcp/> : id === 'agent-gif' ? <AgentGif/> : <HowToUse/>}</div>
  </main>;
}
