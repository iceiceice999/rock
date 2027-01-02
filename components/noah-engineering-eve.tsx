'use client';
/* oxlint-disable next/no-html-link-for-pages -- Draft navigation keeps the editor's native lifecycle. */
import { EveActionGap } from './eve-action-gap';
import { EveVoiceConversation } from './eve-voice-conversation';
import EveEleven from './eve-eleven';
import { useCreatorDesk } from './eve-creator-desk';
import { EveStoryEntry, storyRequest } from './eve-story-entry';
import { EveGameEntry } from './eve-game';
import { PcDialog } from './eve-pc';
import { askPc, pcAutoChoice, pcContext, pcName, PcDisconnected, resumeAutoPc, type PcAutoChoice, type PcLink } from '@/lib/eve-pc';
import { eveBrowserSelected } from '@/lib/eve-in-browser';
import EveSocialActions from './eve-social-actions';
import { NOAH_DISCOVER_HREF } from '@/lib/noah-page-routes';
import { EVE_VOICE_HREF, EVE_VOICE_LAUNCH_KEY, eveVoiceLaunch } from '@/lib/eve-home-href';
import { useEffect, useRef, useState } from 'react';
import { useEveWebModels } from './noah-eve-web-models';
import { webModelName } from '@/lib/eve-browser-session';
import { hasPersonalMarks } from '@/lib/eve-rules';
import { useSearchParams } from 'next/navigation';
import { AudioLines, MessageCircle, FolderOpen, Bot, ListChecks, Newspaper, FilePenLine, SlidersHorizontal, History, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, Plus, Download, Mic, Square } from 'lucide-react';
import { engineeringEveDraft, engineeringStarters, type EngineeringStarter } from '@/lib/noah-engineering-eve';
import { eveChatFromSearch, eveChatHref, eveChatToOpen, noahPushUrl, noahReplaceUrl } from '@/lib/noah-back-navigation';
import { evePublicTryFromSearch } from '@/lib/eve-public-try';
import type { NoahEngineeringStep } from '@/lib/noah-engineering';
import type { NoahLocale } from '@/lib/noah-i18n';
import { OWNER_SCOPE_HEADER, readOwnerScope } from '@/lib/owner-intent';
import { LocalModelTrial } from './noah-local-model-trial';
import { NOAH_UNFILTERED_CONSENT, NOAH_UNFILTERED_NOTICE, noahModel } from '@/lib/noah-model-catalog.mjs';
import { eveManualModel, eveCloudBuildModels, eveLocalBuildModels, evePersonalBuildId, evePersonalReviewPlan, isEveCloudBuildModel, isEveLocalBuildModel, readEveDeviceBuild, readEveExportPlan, type EveBuildModel, type EveCloudBuildModel, type EveLocalBuildModel } from '@/lib/eve-personal-build';
import { NOAH_HAND_LEDGER, isHandName } from '@/lib/noah-hands';
import { eveChatContext, eveChatWorkload, parseEveChatReply, type EveChatReply, validEveMessages, evePlanDraft, eveCandidateHref, type EveChatCandidate, type EveChatPlan } from '@/lib/eve-chat';
import { planEveActionAgent, trialEveActionAgent, adoptEveActionAgent, discardEveActionAgent, restoreEveActionAgent, type EveActionPreview } from '@/lib/eve-action-agent';
import { eveDesignModel, eveDesignModelSavable, eveDesignModelsWith, eveLocalStore, newEveChat, type EveRoleModels, type EveLocalChat, type EveLocalSummary, type EveLocalMessage } from '@/lib/eve-chat-local';
import type { startEveDictation } from '@/lib/eve-dictation';
import { eveWhisperSttProvider } from '@/lib/eve-stt-provider';
import { EveWhisper, voiceEdit } from '@/lib/eve-whisper';
import { EVE_AUTO_LANGUAGE, eveSpokenLanguage } from '@/lib/eve-voice-language';
import { EVE_CONTEXT_KEY, eveVoiceContext, voicePassage } from '@/lib/eve-voice-context';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import { noahNeedRemember } from '@/lib/noah-need-store';
import { useNoahLocale } from './noah-locale';
import { useNoahSurface } from './noah-surface-context';
import { McpPicker, type Directory } from './noah-mcp-picker';
import { McpBuildReview } from './noah-mcp-build';
import { generationChoices, timelineVisit, timelineVisitKey, modelDirectory, type McpChoice } from '@/lib/eve-model-source';
import { useEveCloudWork } from './eve-cloud-work-entry';
import { EveTrial, EveReactions, trialText } from './eve-studio';
import EveSourcedDraftView from './eve-sourced-draft';
import EveNoPlanRecovery from './eve-no-plan-recovery';
import { useEveOneTap } from './eve-one-tap';
import EveOneTapProgress from './eve-one-tap-progress';
import { EvePainAdviceNote, useEvePainAdvice } from './eve-pain-advice';
import NoahGeneMerge from './noah-gene-merge';
import { EVE_MAKE_MARK, EVE_MAKE_MAX_CHARS, eveMakePut, eveMakeTab, eveMakeTake } from '@/lib/eve-make-handoff';
import { NOAH_PAIN_EVE_MARK, noahPainEveApply, noahPainEveTab, noahPainEveTake, noahPainEveTarget } from '@/lib/noah-pain-eve-handoff';
import { NOAH_IN_PLACE_MAKE_PARAM, noahInPlaceMakeAsk } from '@/lib/noah-in-place-make';
import { EVE_ONE_TAP_REMAKES, eveOneTapCloudReason, eveOneTapNeedText, eveOneTapRequest, eveOneTapTrialInput, type EveOneTapView } from '@/lib/eve-one-tap';
import { JEV_TRIAL_ACCEPTANCE_MAX, jevTrialJoin, jevTrialKeep, jevTrialNeeds, jevTrialVerdict, type JevTrialNeed } from '@/lib/jev-trial';
import { EVE_MAKE_BEAT_MS, EVE_MAKE_CLOSED_NOTE, eveMakeHeld, eveMakeHold, eveMakeLocks, eveMakeRunBack, eveMakeRunClear, eveMakeRunClosed, eveMakeRunDevice, eveMakeRunDrop, eveMakeRunElsewhere, eveMakeRunOf, eveMakeRunPut, eveMakeRunRead, type EveMakeRun } from '@/lib/eve-make-run';
import EveRoleTable, { eveCloudModelName } from './eve-role-table';
import { eveWebStepCandidates } from '@/lib/eve-step-engine';
import { readEveShelfNotice, type EveShelfNotice } from '@/lib/eve-shelf-notice';
import { EveDesignUsageLine, EveStepEngines } from './eve-design-engines';
import { eveBuildUsage, eveDesignTurnUsage, eveUsageAdd, type EveUsageRow } from '@/lib/eve-design-usage';
import EveParticipantRun from './eve-participant-run';
import EveWorkChoices from './eve-work-choices';
import { EveAskChoice, EveBuildMark } from './eve-ask-choice';
import EveCasePanel from './eve-case';
import EveInvent from './eve-invent';
import EveThread from './eve-thread';
import NoahEveFigure from './noah-eve-figure';
import { eveThreadShape } from '@/lib/eve-thread';
import { neuronsOutError, NoahNeuronSlap, NoahNeuronsLeft, NoahNeuronsOutText, useNoahNeuronGate } from './noah-neurons-out';
import { EveEarnInChat, EveEarnWorks } from './eve-earn-plan';
import { noahIsEarnPhrase } from '@/lib/noah-wish';
import wish from './noah-wish.module.css';
import { EveBrowserWork } from './eve-browser-work';
import { EveInBrowserSwitch, useEveInBrowser } from './eve-in-browser';
import EveTelegramLink from './eve-telegram-link';
import EvePublicTry from './eve-public-try';
import styles from './noah-engineering-eve.module.css';
import { eveNoPlanGoal } from '@/lib/eve-no-plan-recovery';

const eventTime = () => Date.now();
const TAP_TOO_LONG = '前の合格条件と新しい合格条件を合わせると長すぎて、保存できません。';
const designTextLimit = 3000;
const buildModelNames: Record<EveBuildModel, string> = {
  '@cf/qwen/qwen3.8-27b': 'Qwen 3.8 27B',
  '@cf/openai/gpt-oss-20b': 'GPT-OSS 20B',
  '@cf/openai/gpt-oss-120b': 'GPT-OSS 120B',
  'qwen2.5:1.5b': 'Qwen 2.5 1.5B',
  'qwen3:4b': 'Qwen 3 4B',
  [eveManualModel]: 'Huihui Qwen3 4B · 無検閲',
};
const workloadNames = { extract: '情報の抽出', classify: '分類', synthesize: '情報の統合', plan: '計画', reformat: '形を整える工程' };
const isDeviceHost = () => ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

function voicePreference(key: string, fallback: string) {
  try { return window.localStorage?.getItem(key) ?? fallback; } catch { return fallback; }
}
function requestSignal(signal: AbortSignal, ms: number) {
  const timeout = AbortSignal.timeout(ms);
  if (AbortSignal.any) return AbortSignal.any([signal, timeout]);
  if (signal.aborted) return signal;
  const request = new AbortController();
  for (const source of [signal, timeout]) {
    source.addEventListener('abort', () => request.abort(source.reason), { once: true, signal: request.signal });
  }
  return request.signal;
}

type DeviceModel = {
  id: EveLocalBuildModel; digest: string; bytes: number; license: string;
  sourceAvailable: boolean; prepared: boolean; state: string; unfiltered?: boolean; consented?: boolean; message?: string;
};
const usable = (model: DeviceModel) => model.prepared && model.state === 'ready' && (model.id !== eveManualModel || model.consented === true);
const working = (model: DeviceModel) => ['preparing', 'removing'].includes(model.state);

function AgentPlanDetails({ plan }: { plan: EveChatPlan }) {
  const { t } = useNoahLocale();
  return <>
    <dl>
      <dt>{t('入力')}</dt><dd>{plan.input}</dd>
      <dt>{t('進め方')}</dt><dd>{plan.steps.map((step, i) => <div key={i}>{step.role} → {step.output}</div>)}</dd>
      <dt>{t('受け取る成果')}</dt><dd>{plan.outcome}</dd>
      <dt>{t('自分用Agentに依頼した後の受取先')}</dt>
      <dd><a href="/noah#noah-results">{t('Noahホームの成果のタイムライン')}</a></dd>
      <dt>{t('試すときの合格条件')}</dt><dd>{plan.acceptance}</dd>
    </dl>
    <p className={styles.note}>{t('接続は準備です。依頼すると1回動きます。自動実行は別途設定が必要です。')}</p>
  </>;
}

function downloadJson(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Keep both fields outside the transcript, including on failure and on the next cloud turn.
function LocalAgentDesign({ owner, model, disabled }: { owner: string; model: DeviceModel; disabled: boolean }) {
  const { t } = useNoahLocale();
  const [goal, setGoal] = useState('');
  const [result, setResult] = useState<EveChatReply>();
  const [failed, setFailed] = useState(false);
  const [running, setRunning] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);
  function stop() {
    active.current?.abort(); active.current = null; setRunning(false);
  }
  async function design() {
    if (!isDeviceHost() || disabled || active.current || !goal.trim() || goal.length > 1200 || model.id !== eveManualModel || !usable(model)) return;
    const request = new AbortController();
    active.current = request;
    setRunning(true); setFailed(false); setResult(undefined);
    try {
      const response = await fetch('/__noah/models/design-agent', {
        method: 'POST', redirect: 'error', mode: 'same-origin',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner },
        body: JSON.stringify({ model: model.id, digest: model.digest, prompt: goal.trim() }),
        signal: requestSignal(request.signal, 155000),
      });
      const data = await response.json() as { ownerScope?: string };
      const reply = parseEveChatReply(data, []);
      if (!response.ok || data?.ownerScope !== owner || !reply || reply.plan?.hands) throw Error();
      if (active.current === request) setResult(reply);
    } catch {
      if (active.current === request) setFailed(true);
    } finally {
      if (active.current === request) { active.current = null; setRunning(false); }
    }
  }
  return <details className={styles.fold} onToggle={event => { if (!event.currentTarget.open) stop(); }}>
    <summary>{t('このMacだけで設計する')} · Huihui Qwen3 4B</summary>
    <div className={styles.composer}>
      <label htmlFor="eve-local-goal">{t('このMacで設計する目的')}</label>
      <small>{t('この欄の文章だけをHuihuiに渡します。目的と設計案は会話に保存せず、クラウドにも送りません。')}</small>
      <textarea id="eve-local-goal" value={goal} disabled={running} maxLength={1200} rows={3}
        placeholder={t('例：会議メモから担当者と期限の一覧を作りたい')}
        onChange={event => { setGoal(event.target.value); setFailed(false); setResult(undefined); }} />
      {running ? <button type="button" onClick={stop}>{t('止める')}</button> :
        <button type="button" disabled={disabled || !goal.trim()} onClick={() => void design()}>{t('Huihuiで設計する')}</button>}
      {failed && <p role="alert">{t('このMacで設計案を受け取れませんでした。クラウドには送っていません。')}</p>}
      {result && <div className={styles.plan} aria-live="polite">
        <p>{result.reply}</p>
        {result.plan && <>
          <h3>{result.plan.name}</h3><p>{result.plan.summary}</p>
          <AgentPlanDetails plan={result.plan} />
          <button type="button" onClick={() => downloadJson('eve-agent-design.json', { messages: [{ role: 'assistant', plan: result.plan }] })}>
            <Download size={17} aria-hidden="true" />{t('設計案を書き出す（JSON）')}
          </button>
          <small>{t('「設計を読み込む」からこのファイルを開くと、ビルド前に確認できます。')}</small>
        </>}
      </div>}
    </div>
  </details>;
}

type Choice = EveBuildModel | McpChoice;
const choiceLabel = (value: Choice) => typeof value === 'string' ? buildModelNames[value] : value.host + ' · ' + value.tool.name;

function BuildModelPicker({ openTimeline, id, selected, directory, device, cloudReady, disabled, onChange, compact = false, extras }: {
  openTimeline: () => void; id: string; selected?: Choice; directory: Directory; device: {
    models: DeviceModel[]; pending: boolean; error: string; refresh: () => void; prepare: (model: DeviceModel) => void;
  }; cloudReady: boolean; disabled: boolean;
  onChange: (model?: Choice) => void; compact?: boolean; extras?: React.ReactNode;
}) {
  const { t } = useNoahLocale();
  const [connect, setConnect] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [confirm, setConfirm] = useState<DeviceModel>();
  const back = useRef<HTMLButtonElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  function switchView(next: boolean) {
    setConfirm(undefined); setAgreed(false);
    setConnect(next);
    if (next) device.refresh();
    requestAnimationFrame(() => (next ? back : add).current?.focus());
  }
  const menuId = 'eve-build-model-' + id;
  const automatic = t('自動選択（おすすめ）');
  function choose(model?: Choice) {
    setMenuOpen(false);
    setConnect(false);
    if (typeof model === 'object') directory.remember(model);
    onChange(model);
    document.getElementById?.(menuId)?.hidePopover();
    document.getElementById?.(menuId + '-trigger')?.focus();
  }
  function option(model: EveBuildModel | undefined, available: boolean, detail?: string) {
    return <button key={model ?? 'automatic'} type="button" className={styles.modelOption}
      aria-pressed={selected === model} disabled={disabled || !available} onClick={() => choose(model)}>
      <span>{model ? choiceLabel(model) : automatic}{detail && <small>{detail}</small>}</span>
      {selected === model && <Check size={17} aria-hidden="true" />}
    </button>;
  }
  function localOption(id: EveLocalBuildModel) {
    const model = device.models.find(item => item.id === id);
    const manual = id === eveManualModel;
    if (manual && connect && (!model || usable(model))) return <div key={id}>
      {option(id, !!model, model ? t('準備完了 · ビルドに使う') : t('約2.33 GiB · Mac版のNoahが必要です'))}
      {model && <LocalModelTrial key={directory.owner} owner={directory.owner} digest={model.digest} />}
    </div>;
    if (model && usable(model)) return option(id, true, manual ? t('手動選択のみ') : connect ? t('準備完了') : undefined);
    if (!connect) return null;
    if (!model) return option(id, false, t('Mac版のNoahが必要です'));
    if (working(model)) return <div key={id}>
      {option(id, false, model.state === 'preparing' ? t('準備中…') : t('削除中…'))}</div>;
    const size = (model.bytes / 1024 ** 3).toFixed(2) + ' GiB';
    const expanded = confirm?.id === id && confirm.digest === model.digest;
    return <div key={id}>
      <button type="button" className={styles.modelOption} disabled={disabled || device.pending}
        aria-expanded={expanded} onClick={() => { setAgreed(false); setConfirm(expanded ? undefined : model); }}>
        <span>{buildModelNames[id]}<small>{model.sourceAvailable ? t('このMacに取得済み') : size} · {model.license}</small></span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {expanded && <div className={styles.modelConfirm}>
        <small>{model.sourceAvailable ? t('このMacにあるモデルを使います。') : t('このMacにモデルをダウンロードします。') + ' ' + size}</small>
        {model.state === 'failed' && <small role="alert">{model.message || t('準備できませんでした。')}</small>}
        {manual && !model.consented && <>
          <ul>{NOAH_UNFILTERED_NOTICE.map(line => <li key={line}>{t(line)}</li>)}</ul>
          <label data-eye-lock="consent"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /> {t('注意を読み、同意します')}</label>
        </>}
        <button type="button" disabled={disabled || device.pending || (manual && !model.consented && !agreed)} onClick={() => device.prepare(model)}>
          {model.sourceAvailable ? t('このMacで準備する') : t('ダウンロードして準備')}
        </button>
      </div>}
    </div>;
  }
  return <div className={compact ? styles.composerModel : styles.buildModel}>
    <span className={compact ? styles.srOnly : undefined} id={menuId + '-label'}>{t('ビルド用LLM')}</span>
    <button type="button" id={menuId + '-trigger'} className={styles.modelTrigger}
      aria-labelledby={menuId + '-label ' + menuId + '-choice'} popoverTarget={menuId} disabled={disabled}>
      {compact && <Plus size={20} aria-hidden="true" />}
      <span className={compact ? styles.srOnly : undefined} id={menuId + '-choice'}>{selected ? choiceLabel(selected) : automatic}</span>
      {!compact && <ChevronDown size={17} aria-hidden="true" />}
    </button>
    <div id={menuId} popover="auto" className={styles.modelPanel}
      onBeforeToggle={event => { setMenuOpen(event.newState === 'open');
        if (event.newState === 'closed') { setConnect(false); setConfirm(undefined); setAgreed(false); } }}>
      {!connect && extras}
      {connect ? <button type="button" ref={back} className={styles.modelBack} onClick={() => switchView(false)}>
        <ArrowLeft size={18} aria-hidden="true" />{t('モデル選択に戻る')}
      </button> : option(undefined, true, t('例題に通った最小のモデルを使う'))}
      {connect && <section className={styles.modelGroup}>
        <div className={styles.modelProvider}>{t('このMac限定')} <small>{t('手動選択のみ')}</small></div>
        {localOption(eveManualModel)}
      </section>}
      {connect && <McpPicker key={directory.owner} directory={directory} choose={choose} />}
      {!connect && typeof selected === 'object' && <button type="button" className={styles.modelOption} aria-pressed="true" onClick={() => switchView(true)}>
        <span>{choiceLabel(selected)}<small>MCP</small></span><Check size={17} /></button>}
      <section className={styles.modelGroup} aria-labelledby={menuId + '-cloud'}>
        <div className={styles.modelProvider} id={menuId + '-cloud'}>OpenAI <small>Cloudflare Workers AI</small></div>
        {eveCloudBuildModels.map(model => option(model, cloudReady, cloudReady ? (connect ? t('設定なしで使えます') : model === eveCloudBuildModels[0] ? t('Fast · 軽量モデルを指定') : t('Quality · 大きいモデルを指定')) : t('現在は利用できません')))}
      </section>
      {(connect || device.models.some(usable)) && <section className={styles.modelGroup} aria-labelledby={menuId + '-mac'}>
        <div className={styles.modelProvider} id={menuId + '-mac'}>Qwen <small>Ollama</small></div>
        {eveLocalBuildModels.filter(id => !connect || id !== eveManualModel).map(localOption)}
        {connect && <output className={styles.modelHint}>
          {device.error || (device.models.some(working) ? t('準備が終わるとここで選べます。') : t('このMacで利用するモデルです。'))}
          {device.error && <button type="button" onClick={device.refresh}>{t('状態を再確認')}</button>}
        </output>}
      </section>}
      {!connect && menuOpen && !disabled && directory.owner &&
        <McpPicker key={directory.owner} directory={directory} choose={choose} connectedOnly />}
      {!connect && <button ref={add} type="button" className={styles.modelConnect} disabled={disabled} onClick={openTimeline}>
        <Plus size={18} aria-hidden="true" />{t('モデルを繋ぐ')}
      </button>}
      {!connect && <button type="button" className={styles.modelBack} onClick={() => switchView(true)}>
        {t('このMac・MCPの設定')}<small>Local · Custom</small>
      </button>}
    </div>
  </div>;
}

function VoiceCountdown() {
  const [seconds, setSeconds] = useState(30);
  useEffect(() => {
    const end = Date.now() + 30000;
    const interval = setInterval(() => setSeconds(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 500);
    return () => clearInterval(interval);
  }, []);
  return <span className={styles.countdown} role="timer">0:{String(seconds).padStart(2, '0')}</span>;
}

const starterIcons = [ListChecks, Newspaper, FilePenLine];
const starterTitles = ['会議を整理', 'ニュース要約', '原稿を編集'];
const examples = ['会議メモから担当者別のタスクを作りたい', '毎朝ニュースを集めて短くまとめたい', '原稿の出典を整理して、記事の無料版を作りたい'];
export default function NoahEngineeringEve({ stage = 'create', draftLocale, emptyDraft = false, buildHome = false, starter, onExistingAgent }: {
  stage?: NoahEngineeringStep; draftLocale?: NoahLocale; emptyDraft?: boolean; buildHome?: boolean; starter?: EngineeringStarter;
  onExistingAgent?: (input: string, file?: File) => void;
}) {
  const { locale, t } = useNoahLocale();
  // 会話ごとに履歴の1段を持たせる（spec-128）。戻ると前の会話、さらに戻るとEveの前の画面へ戻る。
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const urlChat = eveChatFromSearch(search);
  const urlPublicTry = evePublicTryFromSearch(search);
  // The normal startup adds an internal eveChat parameter to the URL. Keep a
  // public try card that was opened with its fixed key, but never accept a
  // private/chat-bearing URL as a public entry on its own.
  const [publicTry, setPublicTry] = useState(urlPublicTry);
  const tryParam = searchParams.get('try');
  useEffect(() => {
    // oxlint-disable-next-line react/react-compiler -- Preserve the fixed public key across the internal eveChat URL rewrite.
    setPublicTry(current => urlPublicTry ?? (tryParam === current ? current : null));
  }, [tryParam, urlPublicTry]);
  const [chat, setChat] = useState<EveLocalChat | null>(null);
  const [connection, setConnection] = useState<PcLink>();
  const [startupPc, setStartupPc] = useState<(PcAutoChoice & { chatId: string })>();
  const pc = connection?.owner === chat?.owner ? connection : undefined;
  const [pcWindow, setPcWindow] = useState<{ id: string; intent?: 'resume' | 'send'; review?: ReturnType<typeof pcContext> }>();
  const [pcWaiting, setPcWaiting] = useState(false);
  const inside = useEveInBrowser();
  const [localWorkBusy, setLocalWorkBusy] = useState(false);
  const [localExtracting, setLocalExtracting] = useState(false);
  const localBlocked = localWorkBusy || localExtracting;
  const browserLocal = inside.state === 'on';
  const browserBlocksCloud = !inside.allowsCloud();
  const pcStop = useRef<AbortController | null>(null);
  useEffect(() => () => pcStop.current?.abort(), []);
  const [chats, setChats] = useState<EveLocalSummary[]>([]);
  const [editedDraft, setDraft] = useState<string | null>(null);
  const [painHandoff, setPainHandoff] = useState<string | null>(null);
  const [painHandoffNotice, setPainHandoffNotice] = useState('');
  const draft = editedDraft ?? (starter ? engineeringStarters[starter] : emptyDraft ? '' : engineeringEveDraft(stage, draftLocale ?? locale));
  const cloudWork = useEveCloudWork(buildHome && !browserBlocksCloud ? chat : null, browserBlocksCloud ? "" : draft);
  const neurons = useNoahNeuronGate();
  const [workBusy, setBusy] = useState(false), [telegramBusy, setTelegramBusy] = useState(false);
  const busy = workBusy || telegramBusy;
  const [error, setError] = useState(''), [storageError, setStorageError] = useState('');
  // Local-only action-agent previews. The owner is kept beside the preview so a
  // tab/account switch can never expose or mutate a previous owner's recipe.
  const [actionAgent, setActionAgent] = useState<{ owner: string; chatId: string; preview: EveActionPreview } | null>(null);
  const [importOpen, setImportOpen] = useState(false), [designText, setDesignText] = useState('');
  const [voiceState, setVoiceState] = useState<'idle' | 'starting' | 'listening' | 'finishing' | 'installing'>('idle');
  const [liveChat, setLiveChat] = useState('');
  const [voiceNotice, setVoiceNotice] = useState('');
  const [voiceProgress, setVoiceProgress] = useState<number | null>(null);
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [inputId, setInputId] = useState('');
  const [levels, setLevels] = useState<number[]>([]);
  const [useContext, setUseContext] = useState(false);
  const [review, setReview] = useState<{ original: string; candidate?: string; edited?: ReturnType<typeof voiceEdit>; notice: string }>();
  const reviewing = useRef<AbortController | null>(null);
  const [shortcutCopied, setShortcutCopied] = useState(false);
  const [quickVoice, setQuickVoice] = useState(false);
  const [voiceOptions, setVoiceOptions] = useState(false);
  const pendingVoiceLaunch = useRef(false);
  useEffect(() => {
    const enabled = voicePreference(EVE_VOICE_LAUNCH_KEY, '') === 'on';
    let active = true;
    void Promise.resolve().then(() => { if (active) setQuickVoice(enabled); });
    const entry = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    const url = new URL(window.location.href);
    pendingVoiceLaunch.current = enabled && !document.hidden && window.top === window.self &&
      eveVoiceLaunch(url.pathname + url.search + url.hash, entry?.type ?? '', !!document.referrer);
    if (!enabled && url.search === '?eveVoice=1') { void Promise.resolve().then(() => { if (active) { setUseContext(voicePreference(EVE_CONTEXT_KEY, 'off') === 'on'); setVoiceOptions(true); } }); }
    const expiry = window.setTimeout(() => { pendingVoiceLaunch.current = false; }, 10000);
    const discard = () => { if (document.hidden) pendingVoiceLaunch.current = false; };
    document.addEventListener('visibilitychange', discard);
    return () => {
      active = false;
      window.clearTimeout(expiry);
      document.removeEventListener('visibilitychange', discard);
    };
  }, []);

  const [voiceReload, setVoiceReload] = useState(false);
  const whisper = useRef<EveWhisper | null>(null);
  const voiceSession = useRef<AbortController | null>(null);
  const voiceCursor = useRef<number | null>(null);
  const stopVoice = useRef<(() => void) | null>(null);
  const question = useRef<HTMLTextAreaElement>(null);
  const [buildModels, setBuildModels] = useState<Record<string, Choice | undefined>>({});
  const [trialPending,setTrialBusy]=useState(false);
  // 1 回押しで作る流れ（設定 EVE_MAKE_ONE_TAP。閉じている時は tap はずっと null で、下の動きは今までと同じ）。
  const oneTap = useEveOneTap();
  const [tap, setTap] = useState<EveOneTapView | null>(null);
  const [tapWords, setTapWords] = useState('');
  const tapTicket = useRef<ReturnType<typeof eveMakeTake> | undefined>(undefined);
  const tapAsked = useRef<Promise<string | null> | null>(null);
  const tapWork = useRef<{ designId: string; plan: EveChatPlan; agentId?: string; jobId?: string } | null>(null);
  /** この流れを始めた会話。別の会話に替わったら、何も送らずに終える。 */
  const tapChat = useRef<string | null>(null);
  /** 前に読めた合格条件。作り直しで、ゆるめられないように持つ。 */
  const tapNeeds = useRef<JevTrialNeed[]>([]);
  /** 最後に送った言葉（やり直しに使う）と、押した 1 回の承諾を使ったか。 */
  const tapSent = useRef(''), tapFirst = useRef(''), tapConsented = useRef(false);
  const tapRunning = useRef(false);
  const tapStop = useRef<AbortController | null>(null);
  /** この画面（タブ）の印と、会話ごとに 1 つの鍵を開ける関数。同じ会話を、2 つの画面で同時に作らないため。 */
  const tapTab = useRef(''), tapHold = useRef<(() => void) | null>(null);
  /** 作っている番の控え（W-eve-search-to-build-9）。押した時刻・この画面で動いた番の会話（無い時は空）・今の進み具合・次に開いた時に続きから見せる控え。 */
  const tapSince = useRef(0), tapShown = useRef(''), tapView = useRef<EveOneTapView | null>(null);
  /** 本人を待った時間（Eve の質問に答えるまで など）の合計と、今待っている時の始まり。「長く作っている」の時間に数えない。 */
  const tapWaited = useRef(0), tapWaitAt = useRef(0);
  /** tapStart は、押した時刻に、本人を待った時間を足した物。 */
  const [tapStart, setTapStart] = useState(0), [tapBack, setTapBack] = useState<EveMakeRun | null>(null);
  /** 端末の控え（1 つだけ）が、この画面の番の物か。別の会話の番に置き換えられた時は false。 */
  const [tapKept, setTapKept] = useState(true);
  /** 開き直して結果を読むだけの時。落ちていても、開いただけでは作り直しを送らない。 */
  const tapBackOnly = useRef(false);
  /** 今の下書き（待っている間に本人が書いた文を、自動の送信が消さないため）。 */
  const draftNow = useRef(draft);
  useEffect(() => { draftNow.current = draft; }, [draft]);
  /** ほかの画面が作っている間。この画面は、会話を保存しない（会話の版が進むと、作っている画面が設計を保存できずに止まる）。 */
  const madeElsewhere = tap?.state === 'other';
  const trialBusy = trialPending || tap?.state === 'running' || madeElsewhere;
  const [testing, setTesting] = useState<string>();
  const [reviewed, setReviewed] = useState<string>();
  const [runModels,setRunModels] = useState<Record<string, EveCloudBuildModel | undefined>>({});
  // 作る時に、実行のモデルを棚から選ぶ設定（EVE_SHELF_SELECT）が開いているか。閉じている時は undefined。
  const [shelf, setShelf] = useState<EveShelfNotice>();
  const latest = chat?.messages.findLast(message=>message.plan);
  // 作る前に、困りごとが消えた道がもうあるかを 1 回だけ見る（W-noah-data-commons-5）。引けない時は、何も出ない。
  const painAdvice = useEvePainAdvice(browserBlocksCloud ? undefined : chat?.messages, inside.allowsCloud);
  // 「稼ぎたい」の一言の下に、登録情報でできる事を出す。同じ一言が何回あっても、一番新しい 1 つだけ。
  const earnPhrase = chat?.messages.findLast(message => message.role === 'user' && noahIsEarnPhrase(message.content))?.id;
  const [conversationModels, setConversationModels] = useState<Record<string, Choice | undefined>>({});
  const conversationModel = !chat ? undefined : Object.hasOwn(conversationModels, chat.id) ? conversationModels[chat.id] : chat.models?.build;
  const runModelFor = (id: string) => Object.hasOwn(runModels, id) ? runModels[id] : chat?.models?.run;
  // 設計案ごとの選択は、この頁で選んだ物 → 会話と一緒に保存した物 → 会話の選択、の順に読む（W-eve-engine-router-4）。
  const modelForDesign = (id: string) => Object.hasOwn(buildModels, id) ? buildModels[id] : eveDesignModel(chat, id) ?? conversationModel;
  const [localInventory, setLocalInventory] = useState<{ owner: string; models: DeviceModel[] }>();
  const [revision, refresh] = useState(0);
  const [deviceError, setDeviceError] = useState('');
  const [preparing, setPreparing] = useState(false);
  const ownerScope = chat?.owner;
  const creator = useCreatorDesk(ownerScope);
  const setSupportOwner = useNoahSurface()?.setSupportOwner;
  useEffect(() => {
    if (!setSupportOwner || !ownerScope) return;
    setSupportOwner(ownerScope);
    return () => setSupportOwner(undefined);
  }, [setSupportOwner, ownerScope]);
  const webModels = useEveWebModels(ownerScope);
  const webChoice = !chat?.pcModel && !chat?.assist && !chat?.models?.design && !latest && webModels.select(draft.trim());
  const [loadDirectory] = useState(() => modelDirectory());
  const [recent, remember] = useState<McpChoice>();
  const directory = { owner: ownerScope ?? '', load: loadDirectory, remember,
    recent: recent?.owner === ownerScope ? recent : undefined };
  const device = {
    models: localInventory?.owner === ownerScope ? localInventory?.models ?? [] : [],
    pending: preparing, error: deviceError === 'offline' ? t('このMacのモデル管理に接続できません。') : deviceError,
    refresh: () => { setDeviceError(''); refresh(n => n + 1); },
    async prepare(model: DeviceModel) {
      if (!ownerScope || !isDeviceHost() || preparing || !device.models.includes(model) || working(model)) return;
      setPreparing(true);
      setDeviceError('');
      try {
        const response = await fetch('/__noah/models', {
          method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
          body: JSON.stringify({ action: 'prepare', model: model.id, digest: model.digest, accepted: true, ...(model.id === eveManualModel ? { consent: NOAH_UNFILTERED_CONSENT } : {}) }),
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok || (await response.json() as { ownerScope?: string }).ownerScope !== ownerScope) throw Error();
      } catch {
        setDeviceError(t('準備の受付を確認できません。状態を再確認してください。'));
      } finally {
        setPreparing(false);
        refresh(n => n + 1);
      }
    },
  };
  useEffect(() => {
    if (!ownerScope || !isDeviceHost()) return;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refreshModels() {
      clearTimeout(timer);
      controller?.abort();
      const request = new AbortController();
      controller = request;
      void fetch('/__noah/models?view=picker', { cache: 'no-store', signal: requestSignal(request.signal, 5000) }).then(async response => {
        if (!response.ok) throw Error();
        const data = await response.json() as { ownerScope?: string; models?: DeviceModel[] };
        if (request.signal.aborted) return;
        if (!data.ownerScope || data.ownerScope !== ownerScope || !Array.isArray(data.models)) throw Error();
        const models = data.models.filter(model => isEveLocalBuildModel(model.id) &&
          (model.id === eveManualModel ? model.unfiltered === true && model.digest === noahModel(eveManualModel)?.digest : !model.unfiltered) &&
          /^[a-f0-9]{64}$/.test(model.digest) && Number.isSafeInteger(model.bytes) && model.bytes > 0);
        setLocalInventory({ owner: data.ownerScope, models });
        setDeviceError(previous => previous === 'offline' ? '' : previous);
        if (models.some(working)) timer = setTimeout(refreshModels, 2000);
      }).catch(() => {
        if (request.signal.aborted) return;
        setLocalInventory(undefined);
        setDeviceError('offline');
      });
    }
    refreshModels();
    window.addEventListener('focus', refreshModels);
    return () => {
      clearTimeout(timer);
      controller?.abort();
      window.removeEventListener('focus', refreshModels);
    };
  }, [ownerScope, revision]);

  const [buildingId, setBuildingId] = useState<string | null>(null);
  /** 「2 つの Agent を合わせる」（NOAH_GENE_MERGE）。閉じている間は、何も描かない。 */
  const [geneOpen, setGeneOpen] = useState(false);
  const [cloudAvailable, setReady] = useState<boolean>(), [confirmation, setConfirmation] = useState(false);
  const ready = cloudAvailable === true;
  const composerReady = !localBlocked && !!chat && (browserLocal || (!browserBlocksCloud && (ready || !!webChoice || !!chat.pcModel)));
  const composerRefusal = browserBlocksCloud ? null : neurons.refusal;
  const [pendingTools, setPendingTools] = useState<{ chat: string; design?: string; tools: McpChoice[] }>();
  const editedWhileOpening = useRef(false);
  const current = useRef<EveLocalChat | null>(null), sending = useRef(false);
  const store = useRef<ReturnType<typeof eveLocalStore> | null>(null);
  const importFile = useRef<HTMLInputElement>(null);
  const importedDesign = useRef<{ chatId: string; messageId: string } | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const revisions = useRef(new Map<string, number>());
  const pending = useRef<{ id: string; assist?: boolean; consult?: boolean; model?: EveCloudBuildModel; messages: ReturnType<typeof eveChatContext> } | null>(null);
  const mounted = useRef(true);
  function applyChoice(chatId: string, design: string | undefined, choice: Choice) {
    if (current.current?.id !== chatId) return;
    if (typeof choice === 'object') remember(choice);
    if (design) setBuildModels(old => ({ ...old, [design]: choice }));
    else setConversationModels(old => ({ ...old, [chatId]: choice }));
    setPendingTools(undefined);
  }
  async function openTimeline(design?: string) {
    const active = current.current;
    if (!active || busy || madeElsewhere || storageError) return;
    setBusy(true);
    try {
      if (!await persist({ ...active, draft }) || current.current?.id !== active.id || !mounted.current) return;
      const token = crypto.randomUUID();
      const available = [...(ready ? eveCloudBuildModels : []), ...device.models.filter(usable).map(m => m.id)]
        .map(id => ({ id, label: buildModelNames[id], provider: isEveCloudBuildModel(id) ? 'OpenAI · Cloudflare Workers AI' : 'Qwen · Ollama' }));
      window.sessionStorage.setItem(timelineVisitKey, JSON.stringify({ token, owner: active.owner, chat: active.id,
        design, available, expires: eventTime() + 30 * 60 * 1000 }));
      window.location.assign('/noah?q=LLM&evePick=' + token + '#timeline-llm');
    } catch { setError(t('モデル選択を開けません。ブラウザーの保存設定を確認してください。')); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    // A pain result may hand off only to this direct composer path. Read and remove
    // the one-shot session ticket now, but wait for the person to choose whether to
    // put it in the editable field; this path never submits it automatically.
    const painStorage = noahPainEveTab();
    const painTarget = noahPainEveTarget(window.location, painStorage);
    if (painTarget) {
      const words = noahPainEveTake(painStorage, eventTime());
      if (words) void Promise.resolve().then(() => { if (!controller.signal.aborted) setPainHandoff(words); });
    }
    const improve=new URLSearchParams(window.location.search).get('improve');
    const freshEntry = !!improve || new URLSearchParams(window.location.search).get('eveStart') === 'new';
    // 願いの入口（components/noah-wish-home.tsx）から渡された言葉。新しい会話の下書きにする。入れた後で消す。
    let wish: string | null = null;
    // 札は、開いた時にすぐ読んで消す。自動で進めるのは、URL の印と、期限の中の札が両方ある時だけ。
    const marks = new URLSearchParams(window.location.search);
    if (oneTap.open && tapTicket.current === undefined) {
      const ticket = eveMakeTake(eveMakeTab(), eventTime());
      tapTicket.current = ticket && { ...ticket, live: ticket.live && marks.get(EVE_MAKE_MARK) === '1' };
    }
    const fromExtension = oneTap.open && !tapTicket.current ? marks.get(NOAH_IN_PLACE_MAKE_PARAM) : null;
    // 札は消えた。開けずに読み直した時も言葉が残るように、下書きの置き場へ移しておく（ここからは自動で送らない）。
    if (oneTap.open && tapTicket.current) { try { window.sessionStorage.setItem(NOAH_WISH_EVE_KEY, tapTicket.current.words); } catch { /* 欄にだけ残す。 */ } }
    try { wish = freshEntry ? null : window.sessionStorage.getItem(NOAH_WISH_EVE_KEY)?.slice(0, oneTap.open ? EVE_MAKE_MAX_CHARS : 500) || null; } catch { /* 渡せない時は、ここで書いてもらう。 */ }
    let early = false;
    (async () => {
      if (fromExtension) {
        // 言葉は URL に無い。設定にある、ただ 1 つの拡張にだけ聞く。
        const runtime = (globalThis as { chrome?: { runtime?: Parameters<typeof noahInPlaceMakeAsk>[0] } }).chrome?.runtime;
        const words = await (tapAsked.current ??= noahInPlaceMakeAsk(runtime, oneTap.extensionId, fromExtension));
        if (controller.signal.aborted) return;
        if (words && !tapTicket.current && eveMakePut(eveMakeTab(), words, fromExtension, eventTime())) tapTicket.current = eveMakeTake(eveMakeTab(), eventTime());
        // 拡張の札も、もう消えた。同じように、言葉だけを残しておく。
        if (words) { try { window.sessionStorage.setItem(NOAH_WISH_EVE_KEY, words); } catch { /* 欄にだけ残す。 */ } tapTicket.current ??= { token: fromExtension, words, live: false }; }
      }
      const ticket = tapTicket.current ?? null;
      // 札は消えたので、クラウドにつながらない時も、言葉は欄に残す。
      if (ticket) { wish = ticket.words; setDraft(ticket.words); }
      // 押してから 1 秒以内（候補）に最初の工程を出す。つながるのを待たずに、進み具合を先に見せる（始められない時は、下で消す）。
      early = !!ticket?.live && !starter && !eveChatFromSearch(window.location.search);
      if (early) setTap({ done: 0, state: 'running', remakes: 0 });
      const response = await fetch('/api/noah/eve-chat', { cache: 'no-store', signal: requestSignal(controller.signal, 15000) });
      const status = await response.json() as { ownerScope: string; available: boolean; gene?: boolean; shelf?: unknown };
      if (!response.ok || !readOwnerScope(status.ownerScope)) throw new Error('Eveに接続できません。接続を確認して画面を読み直してください。');
      if (controller.signal.aborted) return;
      setShelf(readEveShelfNotice(status.shelf));
      store.current = eveLocalStore();
      let saved: EveLocalSummary[] = [];
      try { saved = await store.current.list(status.ownerScope); }
      catch { setStorageError('このブラウザーでは会話を保存できません。保存を許可してから画面を読み直してください。'); }
      if (controller.signal.aborted) return;
      // The account menu is an entrance to a new design consultation. It uses a
      // one-shot query so a normal /noah/engineering visit can still resume the
      // newest local conversation, and an explicit eveChat can still reopen it.
      const wanted = eveChatFromSearch(window.location.search);
      const found = wanted ? await store.current.get(status.ownerScope, wanted) : null;
      const recent = !freshEntry && saved[0] ? await store.current.get(status.ownerScope, saved[0].id) : null;
      if (controller.signal.aborted) return;
      // An explicit starter opens a separate conversation, or resumes its own local edits.
      const resume = !wish && recent && !editedWhileOpening.current && (!starter || recent.starter === starter) ? recent : null;
      let initial: EveLocalChat = found ?? (wanted ? null : resume) ?? {
        ...newEveChat(status.ownerScope), ...(wanted ? { id: wanted } : {}), starter,
        ...(starter === 'work-planner' ? { assist: true } : {}),
      };
      const ordinary = 'indexedDB' in window && !wish && !starter && !improve && !ticket && !initial.assist &&
        !marks.has('eveSelection') && !marks.has('eveVoice') && !eveBrowserSelected();
      const choice = ordinary ? await pcAutoChoice(status.ownerScope).catch(() => {
        if (!controller.signal.aborted && !initial.pcModel) {
          setStorageError('PCの接続先を確認できません。ブラウザの保存設定を確認して画面を読み直してください。');
        }
        return undefined;
      }) : undefined;
      if (controller.signal.aborted) return;
      // Keep the PC as the destination even when it is offline. Sending still needs a review.
      if (choice) initial = { ...initial, pcModel: choice.model };
      setStartupPc(choice && { ...choice, chatId: initial.id });
      setActionAgent(null); current.current = initial; setChat(initial); setChats(saved);
      revisions.current.set(initial.id, initial.revision);
      if (!editedWhileOpening.current && (found || (!wanted && resume))) setDraft(initial.draft);
      if (wish && !found && !editedWhileOpening.current) {
        setDraft(wish);
        try { window.sessionStorage.removeItem(NOAH_WISH_EVE_KEY); } catch { /* 次に開いた時にも入るだけ。 */ }
        if (ticket?.live && !wanted && !starter && status.available === true) { early = false; setTapWords(ticket.words); }
      }
      if (early) { early = false; setTap(null); }
      // 作る途中で閉じた番が、この会話にあれば、続きから見せる。新しい札で来た時は、札が先。
      if (oneTap.open) {
        const run = eveMakeRunRead(eveMakeRunDevice());
        // 違う本人が開いた時は、前の人の控えを、この端末に残さない（合格条件の語に、会社や人の名前が入る事がある）。
        if (run && run.owner !== status.ownerScope) eveMakeRunClear(eveMakeRunDevice());
        else if (run && !ticket && status.available === true && run.chat === initial.id) setTapBack(run);
      }
      tapTicket.current = null;
      const canonical = new URL(window.location.href);
      const token = canonical.searchParams.get('eveSelection');
      canonical.searchParams.delete('eveSelection');
      canonical.searchParams.delete('eveStart');
      canonical.searchParams.delete('eveVoice');
      canonical.searchParams.delete('improve');
      if (painTarget) canonical.searchParams.delete(NOAH_PAIN_EVE_MARK);
      if (oneTap.open) { canonical.searchParams.delete(EVE_MAKE_MARK); canonical.searchParams.delete(NOAH_IN_PLACE_MAKE_PARAM); }
      noahReplaceUrl(eveChatHref(canonical.href, initial.id));
      setReady(status.available === true);
      setGeneOpen(status.gene === true);
      if (!status.available) setError('Eveのクラウドは準備中です。');
      else if (fromExtension && !ticket) setError('拡張から言葉を受け取れませんでした。ここに書いてください。');
      // 押して来たのに札が無い（保存を止めたブラウザーなど）。黙って空の欄にしない。
      else if (oneTap.open && !ticket && !wish && !wanted && marks.get(EVE_MAKE_MARK) === '1') setError('言葉を受け取れませんでした。ここに書いてください。');
      if (improve && !wanted && !token && !editedWhileOpening.current) {
        setBusy(true);
        try {
          const response=await fetch('/api/noah/personal-agents?'+new URLSearchParams({id:improve}),{cache:'no-store',signal:requestSignal(controller.signal, 15000)});
          const data=await response.json() as {ownerScope?:string;agent?:{id:string}};
          if(controller.signal.aborted)return;
          const plan=evePersonalReviewPlan(data.agent);
          if(!response.ok||data.ownerScope!==status.ownerScope||data.agent?.id!==improve||!plan)throw Error('元の設計を確認できませんでした。');
          const messageId=crypto.randomUUID();
          await persist({...initial,title:plan.name,messages:[{id:messageId,role:'assistant',content:'改善用に設計をコピーしました。元のAgentは残ります。',plan}]});
        }finally{if(!controller.signal.aborted)setBusy(false);}
        return;
      }
      if (!token) return;
      setBusy(true);
      try {
        const visit = timelineVisit(token, window.sessionStorage);
        if (!found || !visit?.selection || visit.owner !== status.ownerScope || visit.chat !== found.id ||
            (visit.design && !found.messages.some(m => m.id === visit.design && m.plan))) throw Error();
        window.sessionStorage.removeItem(timelineVisitKey);
        const { selection, design } = visit;
        if ('model' in selection) {
          const model = selection.model;
          if (!visit.available.some(row => row.id === model)) throw Error();
          if (isEveCloudBuildModel(model) ? !status.available : !isEveLocalBuildModel(model) || !isDeviceHost()) throw Error();
          if (isEveCloudBuildModel(model) || isEveLocalBuildModel(model)) applyChoice(found.id, design, model);
          return;
        }
        const owner = found.owner;
        const list = await loadDirectory(owner, undefined, true);
        const connection = list.connections?.find(c => c.id === selection.connectionId && c.state === 'connected');
        if (!connection || controller.signal.aborted) throw Error();
        const data = await loadDirectory(owner, connection);
        if (controller.signal.aborted || current.current?.id !== found.id) return;
        const tools = generationChoices(owner, connection, data);
        if (tools.length === 1) applyChoice(found.id, design, tools[0]);
        else setPendingTools({ chat: found.id, design, tools });
      } catch {
        if (!controller.signal.aborted) {
          setPendingTools({ chat: initial.id, tools: [] });
          setError('選んだモデルを確認できません。モデルを選び直してください。');
        }
      } finally { if (!controller.signal.aborted) setBusy(false); }
    })().catch(() => { if (!controller.signal.aborted) { if (early) setTap(null); setReady(value => value ?? false); setError('Eveに接続できません。接続を確認して画面を読み直してください。'); } });
    return () => { mounted.current = false; controller.abort(); };
  }, [starter, loadDirectory, oneTap.open, oneTap.extensionId]);
  useEffect(() => {
    if (!startupPc || inside.state === 'checking') return;
    const controller = new AbortController();
    const { signal } = controller;
    const finish = () => { if (!signal.aborted) setStartupPc(undefined); };
    const stillSelected = () => current.current?.id === startupPc.chatId && current.current.owner === startupPc.owner &&
      current.current.pcModel === startupPc.model && !current.current.assist;
    const start = () => {
      if (document.hidden || signal.aborted) return;
      document.removeEventListener('visibilitychange', start);
      void resumeAutoPc(startupPc, signal).then(link => {
        if (link && !signal.aborted && stillSelected()) setConnection(link);
      }).catch(() => { /* Leave the manual reconnect button available. */ }).finally(finish);
    };
    if (pc || pcWindow || inside.state !== 'off' || busy || tap || tapBack || !stillSelected()) void Promise.resolve().then(finish);
    else if (document.hidden) document.addEventListener('visibilitychange', start);
    else start();
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', start);
    };
  }, [startupPc, chat?.id, chat?.owner, chat?.pcModel, chat?.assist, inside.state, pc, pcWindow, busy, tap, tapBack]);
  const resumedDesign = useRef('');
  useEffect(() => {
    const hash = window.location.hash;
    const id = chat?.messages.find(message => message.plan && hash === '#eve-imported-' + message.id)?.id;
    if (!id || resumedDesign.current === id) return;
    resumedDesign.current = id;
    document.getElementById('eve-imported-' + id)?.focus();
  }, [chat]);
  function editDraft(value: string) {
    if (reviewing.current || review) clearReview();
    if (!current.current) editedWhileOpening.current = true;
    setDraft(value);
  }
  function applyPainHandoff() {
    if (!painHandoff) return;
    const result = noahPainEveApply(draft, painHandoff);
    if (!result.applied) {
      setPainHandoffNotice('入力欄には既に文があるため、上書きしませんでした。');
      question.current?.focus();
      return;
    }
    editDraft(result.value);
    setPainHandoff(null);
    setPainHandoffNotice('入力欄に入れました。内容を確かめてから、送信してください。');
    requestAnimationFrame(() => question.current?.focus());
  }
  async function persist(value: EveLocalChat) {
    if (current.current?.id !== value.id || current.current?.owner !== value.owner) setActionAgent(null);
    current.current = value; setChat(value);
    const task = queue.current.then(async () => {
      if (!store.current) throw new Error('端末の保存先を開けません。');
      const saved = await store.current.save({ ...value, revision: revisions.current.get(value.id) ?? value.revision });
      revisions.current.set(value.id, saved.revision);
      if (!mounted.current) return;
      setChats(items => [saved, ...items.filter(item => item.id !== saved.id)]);
      if (current.current?.id === value.id) { current.current = { ...current.current, revision: saved.revision }; setChat(current.current); }
    });
    queue.current = task.catch(() => {});
    try { await task; return true; }
    catch (err) { setStorageError(err instanceof Error ? err.message : '会話を端末へ保存できません。書き出して保管してください。'); return false; }
  }
  /**
   * 設計案の「記録」と「選んだモデル」だけの保存。会話の文は変えないので、失敗しても画面を止めない（storageError を立てない）。
   * 端末に今ある会話を読み直し、そこへ同じ変更を足す。別のタブが先に保存していても、その発言は残る。
   * 保存できなかった分は、この画面には残り、次に会話を保存する時に一緒に残る。
   */
  async function persistAside(change: (chat: EveLocalChat) => EveLocalChat) {
    const active = current.current;
    if (!active) return;
    const next = change(active);
    if (next === active) return;
    if (current.current?.id !== next.id || current.current?.owner !== next.owner) setActionAgent(null);
    current.current = next; setChat(next);
    const task = queue.current.then(() => store.current?.amend(active.owner, active.id, change));
    queue.current = task.catch(() => {});
    await queue.current;
  }
  // 設計案ごとに選んだモデルを、会話と一緒に保存する（W-eve-engine-router-4）。読み直しても、設計案ごとに別々の選択が残る。
  // 保存するのは通常版のモデルだけ。無検閲のモデルか MCP の道具を選んだ時と、自動選択へ戻した時は、保存してある選択を消す。
  useEffect(() => {
    const active = current.current;
    if (!active) return;
    // 変わった選択だけを足す。別のタブで選んだ、ほかの設計案の選択は変えない。
    const changed = Object.entries(buildModels).filter(([id, choice]) => active.messages.some(message => message.id === id && message.plan)
      && eveDesignModel(active, id) !== (eveDesignModelSavable(choice) ? choice : undefined));
    if (changed.length) void persistAside(chat => ({ ...chat, designModels: changed.reduce((models, [id, choice]) => eveDesignModelsWith(models, id, choice), chat.designModels) }));
  }, [buildModels]);
  /** 使った計算の記録（数だけ）を、その設計案に足す（W-eve-engine-router-6）。同じ番号の記録は 1 回分。設計案がもう無い時は、何もしない。 */
  async function noteUsage(designId: string, row: EveUsageRow | null) {
    if (!row) return;
    await persistAside(chat => chat.messages.some(message => message.id === designId && message.plan)
      ? { ...chat, messages: chat.messages.map(message => message.id === designId ? { ...message, usage: eveUsageAdd(message.usage, row) } : message) } : chat);
  }
  /** 自動のビルドを送った印を、その設計案に付ける。印がある設計案では、見込みとの差を出さない。 */
  function noteProbed(designId: string) {
    return persistAside(chat => chat.messages.some(message => message.id === designId && message.plan && !message.probed)
      ? { ...chat, messages: chat.messages.map(message => message.id === designId ? { ...message, probed: true } : message) } : chat);
  }
  function chooseRoles(models: EveRoleModels) {
    const active = current.current;
    if (!active || sending.current || busy || trialBusy || confirmation || storageError) return;
    // The table is the newest choice for this conversation, so older per-design choices give way to it.
    const designs = new Set(active.messages.map(message => message.id));
    const keep = <T,>(old: Record<string, T>) => Object.fromEntries(Object.entries(old).filter(([id]) => !designs.has(id)));
    if (models.build !== active.models?.build || !models.build) {
      setBuildModels(keep);
      setConversationModels(old => Object.fromEntries(Object.entries(old).filter(([id]) => id !== active.id)));
    }
    if (models.run !== active.models?.run) setRunModels(keep);
    // 役割表で手順づくりを替えた時は、この会話の設計案ごとの選択（保存した分も）を、表の選択に合わせる。
    const { designModels, ...rest } = active;
    void persist({ ...rest, draft, models, ...(models.build !== active.models?.build || !models.build ? {} : { designModels }) });
  }
  function openExisting(file?: File) {
    if (!inside.allowsCloud()) return;
    try { onExistingAgent?.(draft, file); }
    catch (error) { setError(error instanceof Error ? error.message : '既存Agentを読み込めませんでした。'); }
  }

  /** The action-agent planner is deliberately local. A storage failure only
   * removes this optional preview; it never blocks ordinary Eve consultation. */
  function actionStore(): Storage | null {
    try { return typeof window === 'undefined' ? null : window.localStorage; }
    catch { return null; }
  }
  function planLocalActionAgent(text: string, owner: string) {
    const store = actionStore();
    // Keep the distinction between "not an action goal" and "action storage
    // unavailable". The latter must become a local blocked preview, never a
    // fall-through that sends the pasted input to cloud Eve.
    const inert = {
      getItem() { throw Error('action_storage_unavailable'); },
      setItem() { throw Error('action_storage_unavailable'); },
      removeItem() { throw Error('action_storage_unavailable'); },
    } as unknown as Storage;
    try { return planEveActionAgent(text, owner, store ?? inert); }
    catch { return null; }
  }
  function actionAgentCopy() {
    const output = actionAgent?.preview.output;
    if (!output || typeof navigator === 'undefined' || !navigator.clipboard) { setError('出力をコピーできません。'); return; }
    void navigator.clipboard.writeText(output).then(() => setError('')).catch(() => setError('出力をコピーできません。'));
  }
  function actionAgentDownload() {
    const preview = actionAgent?.preview;
    const output = preview?.output;
    if (!output || typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') { setError('出力を保存できません。'); return; }
    try {
      const format = preview.outputFormat ?? 'list';
      const extension = format === 'table' ? 'md' : format === 'list' ? 'txt' : format;
      const mime = format === 'json' ? 'application/json;charset=utf-8'
        : format === 'table' ? 'text/markdown;charset=utf-8'
        : format === 'list' ? 'text/plain;charset=utf-8' : 'text/csv;charset=utf-8';
      const url = URL.createObjectURL(new Blob([output], { type: mime }));
      const link = document.createElement('a'); link.href = url; link.download = 'eve-action-output.' + extension; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('出力を保存できません。'); }
  }
  function actionAgentTrial() {
    const active = actionAgent;
    if (!active || active.owner !== ownerScope || active.chatId !== chat?.id) return;
    try { setActionAgent({ owner: active.owner, chatId: active.chatId, preview: trialEveActionAgent(active.preview) }); }
    catch { setError('Agentの試運転を確認できませんでした。'); }
  }
  function actionAgentAdopt() {
    const active = actionAgent;
    if (!active || active.owner !== ownerScope || active.chatId !== chat?.id || active.preview.status !== 'ready') return;
    const store = actionStore();
    if (!store) { setError('保存設定を確認できないため、Agentを保存できません。'); return; }
    try { setActionAgent({ owner: active.owner, chatId: active.chatId, preview: adoptEveActionAgent(active.preview, active.owner, store) }); }
    catch { setError('Agentを保存できませんでした。保存設定を確認してください。'); }
  }
  function actionAgentRestore() {
    const active = actionAgent, store = actionStore();
    if (!active || !store || active.owner !== ownerScope || active.chatId !== chat?.id) return;
    try { setActionAgent({ ...active, preview: restoreEveActionAgent(active.preview, active.owner, store) }); }
    catch { setError('保存されていた版を確認できません。現在の版は変更していません。'); }
  }
  function actionAgentDiscard() {
    const active = actionAgent;
    if (!active || active.owner !== ownerScope || active.chatId !== chat?.id) return;
    const store = actionStore();
    if (!store) { setError('保存設定を確認できないため、Agentを削除できません。'); return; }
    try { discardEveActionAgent(active.preview, active.owner, store); setActionAgent(null); }
    catch { setError('保存したAgentを削除できませんでした。保存設定を確認してください。'); }
  }

  /** auto は、1 回押しで作る流れが送る言葉。押した 1 回が、送る事の承諾になる（押す所のすぐ上に、送る事を書いてある）。 */
  async function send(confirmed = false, auto?: { text: string; consent: boolean }, spoken?: string, voiceDesign?: boolean): Promise<{ message?: EveLocalMessage; error?: Error; confirm?: true } | undefined> {
    if ((trialBusy && auto === undefined) || sending.current || !current.current || storageError) return;
    // 自動の送信は、始めた会話の中だけ。読み込みなどで会話が替わっていたら、何も送らない。
    if (auto && current.current.id !== tapChat.current) return;
    const draftText = spoken ?? auto?.text ?? draft;
    if (!confirmed && (!draftText.trim() || draftText.length > 3000 || current.current.messages.length >= 100)) return;
    const starting = current.current;
    // This is evaluated before the cloud/browser guards. A recognized action
    // goal is handled locally and its pasted input never enters chat history or
    // the later cloud context. A null result leaves the ordinary flow intact.
    const external = spoken === undefined && !auto && !confirmed && !starting.assist && !starting.models?.design &&
      !starting.messages.some(item => item.plan) && webModels.select(draftText.trim());
    const localAction = !confirmed && auto === undefined && spoken === undefined && !voiceDesign && !starting.assist && !external;
    if (localAction) {
      setActionAgent(null);
      const preview = planLocalActionAgent(draftText, starting.owner);
      if (preview) {
        setActionAgent({ owner: starting.owner, chatId: starting.id, preview });
        // A blocked goal stays visible for editing; recognized safe goals use
        // only the preview and never post the original text to any service.
        if (preview.status === 'blocked') setDraft(draftText);
        else setDraft('');
        return;
      }
    }
    if (!inside.allowsCloud()) return;
    // ニューロンが足りない時は、送らずに跳ね返す。書いた文は、入力欄に残る。1 回押しの流れでは、理由を流れに返し、そこで止める。
    if (!external && !ready) return;
    if (external && hasPersonalMarks(draftText) && !window.confirm(t('個人情報や鍵が含まれていないか確認してください。今回の文だけを送ります。') + '\n' + external.name)) return;
    if (!external && neurons.stop(auto ? 'tap' : 'send')) {
      if (!auto && pending.current) setDraft(draft || pending.current.messages.at(-1)?.content || '');
      pending.current = null; setError(''); setConfirmation(false);
      return auto ? { error: neuronsOutError() } : undefined;
    }
    sending.current = true; setBusy(true); setError(''); neurons.clear();
    try {
      if (!confirmed) {
        void noahNeedRemember({ source: 'eve-talk', text: draftText.trim(), at: eventTime() });
        const message: EveLocalMessage = { id: crypto.randomUUID(), role: 'user', content: draftText.trim() };
        const next = { ...starting, title: starting.messages.length ? starting.title : draftText.trim().slice(0, 40), draft: spoken !== undefined ? draft : auto ? keptDraft(auto.text) : '', messages: [...starting.messages, message] };
        if (external) message.webModel = external.name;
        if (!await persist(next)) return;
        if (external) {
          // No prior turns, instructions from an Agent, attachments or tool definitions cross this boundary.
          const sameTurn = () => mounted.current && current.current?.owner === starting.owner &&
            current.current.id === starting.id && current.current.messages.at(-1)?.id === message.id;
          if (!sameTurn()) return;
          try {
            const answer = await external.ask(sameTurn);
            if (!sameTurn()) return;
            const reply: EveLocalMessage = { id: crypto.randomUUID(), role:'assistant', content:answer.reply, webModel:answer.model };
            await persist({ ...next, messages:[...next.messages, reply] });
            setDraft('');
            return {message:reply};
          } catch {
            if (sameTurn()) {
              setDraft(draftText);
              setError(external.name + ' ' + t('から返答を受け取れませんでした。ほかのモデルには再送していません。'));
            }
            return;
          }
        }
        pending.current = { id: crypto.randomUUID(), ...((voiceDesign ?? starting.assist) ? { assist: true } : auto === undefined ? { consult: true } : {}), ...(starting.models?.design ? { model: starting.models.design } : {}), messages: eveChatContext(next.messages.filter(item => !item.webModel).map(item => ({ role: item.role, content: item.plan ? JSON.stringify({ reply: item.content, plan: item.plan }) : item.content }))) };
        // 設計案の書き方の頼みは、送る文にだけ付ける。会話の記録と画面には、本人の言葉だけを残す。
        if (auto !== undefined || voiceDesign) {
          const turns = pending.current.messages;
          turns[turns.length - 1].content = eveOneTapRequest(draftText.trim(), locale);
          pending.current.messages = eveChatContext(turns);
        }
        // 自動の送信は、待つ間に本人が書いた文を消さない。消すのは、いま送った文と同じ時だけ。
        if (auto) putDraft(keptDraft(auto.text)); else if (spoken === undefined) setDraft('');
      }
      if (!pending.current || !inside.allowsCloud() || current.current?.id !== starting.id || current.current.owner !== starting.owner) return;
      const response = await fetch('/api/noah/eve-chat', { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: starting.owner }, body: JSON.stringify({ ...pending.current, confirm: confirmed || !!auto?.consent }), signal: AbortSignal.timeout(60000) });
      const result = await response.json() as { error?: string; confirmationRequired?: boolean; ownerScope?: string; reply: string; plan: EveChatPlan | null; candidates: EveChatCandidate[]; plannedHands?: string[] };
      if (!mounted.current || current.current?.id !== starting.id || current.current.owner !== starting.owner) return;
      if (result.confirmationRequired) { setConfirmation(true); return { confirm: true }; }
      setConfirmation(false);
      if (!response.ok) throw Object.assign(new Error(result.error || '返答を受け取れませんでした。'), { status: response.status });
      if (result.ownerScope !== starting.owner || typeof result.reply !== 'string') throw new Error('利用者が変わりました。画面を読み直してください。');
      const message: EveLocalMessage = { id: crypto.randomUUID(), role: 'assistant', content: result.reply, plan: result.plan, candidates: result.candidates, ...(Array.isArray(result.plannedHands) && result.plannedHands.length ? { plannedHands: result.plannedHands } : {}) };
      // この返事で使った計算（モデル・入れた字の数・出た字の数）。数えられない時は、何も付けない。
      const turn = pending.current && eveDesignTurnUsage({ id: message.id, model: pending.current.model, assist: pending.current.assist, consult: pending.current.consult, messages: pending.current.messages, candidates: result.candidates, reply: result.reply, plan: result.plan });
      if (turn) message.usage = [turn];
      const kept = await persist({ ...current.current!, ...(auto ? { draft: draftNow.current } : {}), messages: [...current.current!.messages, message] });
      pending.current = null;
      // 設計を会話に残せない時（ほかの画面が会話を先に進めた時など）は、その設計から Agent を作らない。
      if (auto && !kept) return { error: new Error('会話をこの端末に保存できなかったので、ここで止めました。画面を読み直してください。') };
      return { message };
    } catch (err) {
      const reason = err instanceof Error && err.name !== 'TimeoutError' ? err.message : '返答を受け取れませんでした。もう一度送信できます。';
      if (!neurons.refused(auto ? 'tap' : 'send', reason) && auto === undefined) setError(reason);
      // Keep the question in history and restore it for editing; a retry gets a new admission ID.
      if (auto === undefined && spoken === undefined) setDraft(starting.draft || pending.current?.messages.at(-1)?.content || draft);
      pending.current = null; setConfirmation(false);
      return { error: err instanceof Error ? err : undefined };
    } finally { sending.current = false; if (mounted.current) setBusy(false); }
  }
  /** 1 回押しで作る流れ。始めるのは、札で来た時・本人が答えた時・本人が「続き」を押した時だけ。同時に 2 つ走らせない。 */
  async function runTap(work: () => Promise<void>) {
    if (!inside.allowsCloud() || tapRunning.current || !oneTap.open || !current.current) return;
    const { id: chatId, owner } = current.current;
    tapRunning.current = true; tapTab.current ||= Math.random().toString(36).slice(2) || '0';
    try {
      // ほかの画面が同じ会話を作っている時・先に進めた時は、ここでは作らない（同じ頼みで Agent を 2 つ作らない）。
      const moved = await tapMoved(owner, chatId), hold = await eveMakeHold(eveMakeLocks(), chatId);
      if (typeof hold === 'function') tapHold.current = hold;
      if (!mounted.current || !inside.allowsCloud() || current.current?.id !== chatId) return;
      if (moved || hold === 'busy' || (hold === null && eveMakeRunElsewhere(eveMakeRunRead(eveMakeRunDevice()), chatId, tapTab.current, eventTime()))) return yieldTap();
      const kept = eveMakeRunRead(eveMakeRunDevice());
      if (kept?.owner === owner && kept.chat === chatId) eveMakeRunPut(eveMakeRunDevice(), { ...kept, tab: tapTab.current, beat: eventTime() });
      tapChat.current = chatId; tapShown.current = chatId;
      if (!tapSince.current) tapSince.current = eventTime();
      await work();
    } finally { tapRunning.current = false; tapHold.current?.(); tapHold.current = null; }
  }
  /** この画面が見ている会話より、端末に保存された会話が先に進んでいるか（ほかの画面が書いた）。 */
  async function tapMoved(owner: string, id: string) {
    await queue.current;
    const saved = await store.current?.get(owner, id).catch(() => null);
    return !!saved && saved.revision !== (revisions.current.get(id) ?? saved.revision);
  }
  /** ほかの画面が、今この会話を作っているか。鍵が使える端末では、鍵で決める（閉じた画面の鍵は、すぐ開く）。 */
  async function tapElsewhere(id: string) {
    return await eveMakeHeld(eveMakeLocks(), id) ?? eveMakeRunElsewhere(eveMakeRunRead(eveMakeRunDevice()), id, tapTab.current, eventTime());
  }
  /** ほかの画面に任せる。この画面では何も送らず、控えも変えない。 */
  function yieldTap(done = tapView.current?.done ?? 0, remakes = tapView.current?.remakes ?? 0) {
    tapStop.current?.abort(); tapShown.current = ''; tapChat.current = null; tapWork.current = null;
    if (tapView.current?.state === 'confirm') { pending.current = null; setConfirmation(false); }
    setTap({ done, remakes, state: 'other' });
  }
  /** 作っている番の控えを、この端末に書く（言葉は入れない）。終わった番・本人がやめた番は、消す。別の会話の番の控えは、消さない。 */
  function keepRun(view: EveOneTapView | null = tapView.current) {
    if (!oneTap.open) return;
    const work = tapWork.current;
    const design = work ? current.current?.messages.find(message => message.id === work.designId)?.plan : undefined;
    const run = eveMakeRunOf(view, { owner: current.current?.owner, chat: tapChat.current, startedAt: tapSince.current, waited: tapWaited.current, waitAt: tapWaitAt.current, tab: tapTab.current, beat: eventTime(), designId: work?.designId, agentId: work?.agentId, jobId: work?.jobId,
      acceptance: work?.plan.acceptance, designAcceptance: design?.acceptance, needs: tapNeeds.current });
    if (run) eveMakeRunPut(eveMakeRunDevice(), run);
    else if (tapShown.current && (!view || view.done >= 4)) eveMakeRunDrop(eveMakeRunDevice(), tapShown.current);
    seeKept();
  }
  /** 端末の控えが、今この画面で作っている番の物かを見る。違う時は、「次に開くと続きから」と言わない。 */
  function seeKept() { setTapKept(tapChat.current !== null && eveMakeRunRead(eveMakeRunDevice())?.chat === tapChat.current); }
  useEffect(() => {
    if (tap && tapSince.current) {
      const at = eventTime();
      if (tap.state !== 'running') tapWaitAt.current ||= at;
      else if (tapWaitAt.current) { tapWaited.current += Math.max(0, at - tapWaitAt.current); tapWaitAt.current = 0; }
      setTapStart(tapSince.current + tapWaited.current);
    }
    tapView.current = tap; keepRun(tap);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- 進み具合が変わった時だけ書く。ほかの値は、その時の物を読む。
  }, [tap]);
  // 作っている間は、数秒ごとに「生きている時刻」を控えに書く。画面を閉じる時・作るのが終わった時は、消す。
  const tapState = tap?.state;
  useEffect(() => {
    if (tapState !== 'running') return;
    const mine = () => { const run = eveMakeRunRead(eveMakeRunDevice()); return run && run.tab === tapTab.current && run.chat === tapChat.current ? run : null; };
    const timer = setInterval(() => { const run = mine(); if (run) eveMakeRunPut(eveMakeRunDevice(), { ...run, waitAt: undefined, beat: eventTime() }); seeKept(); }, EVE_MAKE_BEAT_MS);
    const leave = () => { const run = mine(); if (run) eveMakeRunPut(eveMakeRunDevice(), { ...run, waitAt: eventTime(), beat: undefined }); };
    window.addEventListener('pagehide', leave);
    return () => { clearInterval(timer); window.removeEventListener('pagehide', leave); leave(); };
  }, [tapState]);
  // ほかの画面が作っている間は、同じ間隔で見に行く。その画面が終わった・閉じた時は、続きをこの画面で見せる。
  useEffect(() => {
    if (tapState !== 'other') return;
    let over = false, looking = false;
    const look = async () => {
      const active = current.current;
      if (looking || !active || tapRunning.current) return;
      looking = true;
      try {
        if (await tapElsewhere(active.id)) return;
        const saved = await store.current?.get(active.owner, active.id).catch(() => null);
        if (over || !mounted.current || current.current?.id !== active.id) return;
        // 会話は、ほかの画面が書いた新しい物を読み直す。書きかけの下書きは、画面の側に残る。
        if (saved) { revisions.current.set(saved.id, saved.revision); current.current = saved; setChat(saved); }
        const run = eveMakeRunRead(eveMakeRunDevice()), seen = tapView.current;
        tapView.current = null;
        if (!(run?.owner === active.owner && run.chat === active.id && resumeTap(run))) setTap({ done: seen?.done ?? 0, remakes: seen?.remakes ?? 0, state: 'ended' });
      } finally { looking = false; }
    };
    const timer = setInterval(() => void look(), EVE_MAKE_BEAT_MS);
    return () => { over = true; clearInterval(timer); };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- 「ほかの画面」になった時に 1 回だけ始める。ほかの値は、見に行く時の物を読む。
  }, [tapState]);
  /** 24 時間（候補）たってもできない時は、理由を出して、番を閉じる。 */
  function closeRun(view: Pick<EveOneTapView, 'done' | 'remakes'>) {
    tapStop.current?.abort(); if (current.current) eveMakeRunDrop(eveMakeRunDevice(), current.current.id);
    tapChat.current = null; tapWork.current = null; tapShown.current = '';
    setTap({ done: view.done, remakes: view.remakes, state: 'stopped', note: EVE_MAKE_CLOSED_NOTE });
  }
  /** 作る途中で閉じた番を、次に開いた時に、同じ番号で続きから見せる。言葉や設計を、開いただけで送り直さない。見せる続きが無い時は false。 */
  function resumeTap(saved: EveMakeRun): boolean {
    const active = current.current;
    if (!active || tapRunning.current || tapView.current || active.id !== saved.chat) return false;
    const design = saved.designId ? active.messages.find(message => message.id === saved.designId && message.plan) : undefined;
    const run: EveMakeRun = design ? saved : { ...saved, designId: undefined, agentId: undefined, jobId: undefined };
    const back = eveMakeRunBack(run, eventTime());
    if (back.kind === 'closed') { closeRun(back.view); return true; }
    const sent = active.messages.findLast(message => message.role === 'user')?.content ?? '';
    // 送り直す言葉が、端末の会話に無い時は、続きが無い。控えを片付ける。
    if (back.view.next === 'send' && !sent.trim()) { eveMakeRunDrop(eveMakeRunDevice(), active.id); return false; }
    tapShown.current = active.id; tapSince.current = run.startedAt; tapWaited.current = run.waited ?? 0; tapWaitAt.current = back.kind === 'read' ? 0 : run.waitAt ?? run.beat ?? 0;
    tapChat.current = active.id; tapNeeds.current = [...run.needs]; tapConsented.current = true; tapSent.current = sent;
    // 作り直しの頼みを除いた、本人の最後の言葉（止まった時に、欄へ戻す）。
    tapFirst.current = active.messages.findLast(message => message.role === 'user' && !remakeAsk(message.content))?.content ?? '';
    tapWork.current = design?.plan ? { designId: design.id, plan: run.acceptance ? { ...design.plan, acceptance: run.acceptance } : design.plan, agentId: run.agentId, jobId: run.jobId } : null;
    // 試した回の番号がある時は、新しく試さずに、その回の結果を読む（クラウドで続いていた作業）。
    if (back.kind === 'read') { tapBackOnly.current = true; void runTap(() => tapTry(run.remakes)); }
    else setTap(back.view);
    return true;
  }
  const tapHere = () => mounted.current && tapChat.current !== null && current.current?.id === tapChat.current;
  /** 会話を替える時に、裏の流れも止める。 */
  function endTap() { tapStop.current?.abort(); tapChat.current = null; tapWork.current = null; tapNeeds.current = []; tapFirst.current = ''; tapSince.current = 0; tapWaited.current = 0; tapWaitAt.current = 0; tapBackOnly.current = false; setTapStart(0); setTap(null); }
  function putDraft(value: string) { draftNow.current = value; setDraft(value); }
  function keptDraft(sent: string) { return draftNow.current.trim() === sent.trim() ? '' : draftNow.current; }
  function haltTap(done: number, remakes: number, error: Error | undefined, next: EveOneTapView['next']) {
    if (!tapHere()) return;
    const full = (error as { status?: number } | undefined)?.status === 429;
    // 言葉を欄に残す。本人が書いた文がある時は、触らない。
    if ((full || next === 'send') && !draftNow.current.trim()) {
      const words = remakeAsk(tapSent.current) ? tapFirst.current : tapSent.current;
      if (words) { putDraft(words); void persist({ ...current.current!, draft: words }); }
    }
    setTap({ done, remakes, next, state: full ? 'full' : 'stopped',
      note: error && error.name !== 'TimeoutError' ? eveOneTapCloudReason(error.message) : '返答を受け取れませんでした。もう一度送信できます。' });
  }
  async function tapTurn(words: string, remakes: number) {
    setTap({ done: 0, state: 'running', remakes });
    // 承諾は、押した 1 回の、最初の送信だけ。2 回目からは、毎回の確認を選んだ人には、送る前に確かめる。
    const consent = !tapConsented.current;
    tapConsented.current = true; tapSent.current = words;
    // 本人の言葉だけを覚える（作り直しの頼みは、本人の言葉ではない）。止まった時に、欄へ戻す。
    if (!remakeAsk(words)) tapFirst.current ||= words;
    await tapDesigned(await send(false, { text: words, consent }), remakes);
  }
  async function tapDesigned(result: Awaited<ReturnType<typeof send>>, remakes: number) {
    if (!tapHere()) return;
    if (result?.confirm) return setTap({ done: 0, state: 'confirm', remakes });
    if (!result?.message) return haltTap(0, remakes, result?.error, 'send');
    const { id, plan } = result.message;
    if (!plan) return setTap({ done: 1, state: 'ask', remakes });
    // 作り直した設計は、前に読めた合格条件を残した形で作る（後からサーバーの Jev が見る時も、前の条件で判定される）。
    tapWork.current = { designId: id, plan: tapNeeds.current.length ? { ...plan, acceptance: jevTrialKeep(plan.acceptance, tapNeeds.current) } : plan };
    // 前の条件と合わせると、設計として保存できない長さになる時。作る口は必ず断るので、押す前に理由を出し、短くまとめ直す方へ進める。
    if (tapWork.current.plan.acceptance.length > JEV_TRIAL_ACCEPTANCE_MAX)
      return setTap({ done: 2, remakes, state: 'stopped', next: 'remake', note: TAP_TOO_LONG });
    // 設計は、もうできている。先に段と控えを進める（次の行で待つ間に画面を閉じても、開いた時に設計を送り直さず、同じ設計から続ける）。
    setTap({ done: 2, state: 'running', remakes });
    // 消えた道の知らせを、作り始める前に出す。長くて 2 秒で、押されなければそのまま作る。
    // 待つ間も、送信中と同じ鍵を掛ける。空けておくと、「下書きに保存」などの 1 押しが sending を取り、続きの作る所が止まる。
    sending.current = true; setBusy(true);
    try { await painAdvice.ask(current.current!.messages, id); }
    finally { sending.current = false; if (mounted.current) setBusy(false); }
    await tapBuild(remakes);
  }
  async function tapBuild(remakes: number) {
    const work = tapWork.current;
    if (!work || !tapHere()) return;
    setTap({ done: 2, state: 'running', remakes });
    const built = await buildAgent(work.designId, work.plan, undefined, true);
    if (!tapHere()) return;
    if (!built?.id) return haltTap(2, remakes, built?.error, 'build');
    work.agentId = built.id;
    await tapTry(remakes);
  }
  async function tapTry(remakes: number) {
    const work = tapWork.current, owner = current.current?.owner;
    if (!work?.agentId || !owner || !tapHere()) return;
    // 試すのも、クラウドの計算。結果の読み直し（jobId がある時）は、新しく計算しないので止めない。
    if (!work.jobId && neurons.stop('tap')) return haltTap(3, remakes, neuronsOutError(), 'trial');
    neurons.clear();
    setTap({ done: 3, state: 'running', remakes });
    const stop = tapStop.current = new AbortController();
    try {
      // 作った Agent そのものを、設計案の入力例で 1 回試す。
      const text = await trialText({ owner, who: { personalAgentId: work.agentId }, signal: stop.signal, jobId: work.jobId,
        prompt: eveOneTapTrialInput(work.plan), onJob: id => { work.jobId = id; keepRun({ done: 3, state: 'running', remakes }); },
        // クラウドが受け付けた後だけ、「閉じても大丈夫です」と言える。
        onStarted: () => { if (tapHere() && !stop.signal.aborted) setTap({ done: 3, state: 'running', remakes, cloud: true }); } });
      if (!tapHere() || stop.signal.aborted) return;
      // 合否を決めるのは Jev。作った Eve は、自分で合格にしない。前に読めた条件も一緒に見る（作り直しで、ゆるめられない）。
      const result = jevTrialVerdict(work.plan.acceptance, text, tapNeeds.current);
      if (result.verdict === 'pass') {
        // 「試験に通った」の印を付けてから開く。印は、サーバーが結果をもう一度見て付ける。
        const passed = await markPassed(work.agentId, work.plan, work.jobId);
        if (!tapHere() || stop.signal.aborted) return;
        if (!passed?.id) return haltTap(3, remakes, passed?.error, 'trial');
        setTap({ done: 4, state: 'running', remakes, made: work.agentId });
        window.location.assign('/noah/engineering?personal=' + encodeURIComponent(work.agentId));
        return;
      }
      tapNeeds.current = jevTrialJoin(tapNeeds.current, jevTrialNeeds(work.plan.acceptance) ?? []);
      const missing = result.verdict === 'fail' ? result.missing : undefined;
      if (remakes < EVE_ONE_TAP_REMAKES && !tapBackOnly.current) return await tapTurn(remakeWords(missing), remakes + 1);
      setTap({ done: 3, state: 'stopped', remakes, missing, next: 'remake',
        note: missing ? '試した結果が、合格条件に届きませんでした。' : '合格条件を、機械で確かめられませんでした。' });
    } catch (err) {
      if (!tapHere() || stop.signal.aborted) return;
      const status = (err as { status?: number })?.status ?? 0;
      if (status >= 400 && status < 500) work.jobId = undefined;
      if (err instanceof Error) neurons.refused('tap', err.message);
      haltTap(3, remakes, err instanceof Error ? err : undefined, 'trial');
    }
  }
  /** 作り直しの頼み（下の 2 つの関数が作る文）か。本人の言葉と見分けて、下書きには本人の言葉だけを戻す。 */
  const remakeAsk = (text: string) => ['試した結果が、合格条件に届きませんでした。', '合格条件を、機械で確かめられませんでした。', TAP_TOO_LONG].some(line => text.startsWith(t(line)));
  function remakeWords(missing?: readonly JevTrialNeed[]) {
    return (missing ? [t('試した結果が、合格条件に届きませんでした。'), ...missing.map(need => t(...eveOneTapNeedText(need))), t('出力を直してください。合格条件は変えません。')]
      : [t('合格条件を、機械で確かめられませんでした。'), t('合格条件の中身は変えずに、機械で確かめられる形で書いてください。')]).join('\n');
  }
  /** 合わせた合格条件が長すぎて止まっているか（開き直した後でも分かるように、文ではなく、設計の長さで見る）。 */
  const tapLong = () => (tapWork.current?.plan.acceptance.length ?? 0) > JEV_TRIAL_ACCEPTANCE_MAX;
  function longWords() {
    return [t(TAP_TOO_LONG), ...tapNeeds.current.map(need => '・' + t(...eveOneTapNeedText(need, 'want'))), t('上の条件を全部残し、足す条件を減らして、合格条件を 300 文字以内で書いてください。')].join('\n');
  }
  function tapNext() {
    if (!tap?.next || busy || storageError) return;
    if (tapSince.current && eveMakeRunClosed(tapSince.current, eventTime())) return closeRun(tap);
    tapBackOnly.current = false;
    const { next, remakes, missing } = tap;
    void runTap(() => next === 'build' ? tapBuild(remakes) : next === 'trial' ? tapTry(remakes) : tapTurn(next === 'send' ? tapSent.current : tapLong() ? longWords() : remakeWords(missing), remakes));
  }
  /** 毎回の確認を選んだ人が、送る前の確かめで「確認して送信」を押した時。 */
  function confirmSend() {
    if (tap?.state !== 'confirm') { void send(true); return; }
    const { remakes } = tap;
    void runTap(async () => {
      setTap({ done: 0, state: 'running', remakes });
      await tapDesigned(await send(true, { text: tapSent.current, consent: true }), remakes);
    });
  }
  function editAgain() {
    const text = tap?.state === 'confirm' ? tapSent.current : pending.current?.messages.at(-1)?.content ?? '';
    if (tap?.state === 'confirm') { if (!draft.trim()) setDraft(text); endTap(); } else setDraft(text);
    pending.current = null; setConfirmation(false);
  }
  function clearReview() {
    reviewing.current?.abort(); reviewing.current = null;
    setReview(undefined);
  }
  function cancelVoice() {
    clearReview();
    voiceSession.current?.abort();
    voiceSession.current = stopVoice.current = null;
    voiceCursor.current = null;
    setVoiceState('idle'); setVoiceNotice(''); setVoiceProgress(null); setVoiceOptions(false); setVoiceReload(false);
  }
  async function sendToPc(review: ReturnType<typeof pcContext>, spoken?: { chat: EveLocalChat; text: string }) {
    setPcWindow(undefined);
    const start = current.current;
    const text = (spoken?.text ?? draft).trim();
    if (!start?.pcModel || !pc || pc.owner !== start.owner || !pc.models.includes(start.pcModel) ||
        sending.current || busy || !text || start.id !== (spoken?.chat.id ?? pcWindow?.id) ||
        JSON.stringify(pcContext(start, text)) !== JSON.stringify(review)) return;
    if (spoken && (spoken.chat.owner !== start.owner || spoken.chat.pcModel !== start.pcModel ||
        !inside.allowsCloud() || eveBrowserSelected() || liveDisabled || confirmation)) return;
    sending.current = true;
    const controller = new AbortController();
    pcStop.current = controller;
    setPcWaiting(true);
    setBusy(true);
    setError('');
    try {
      if (!await persist({ ...start, draft })) return;
      const stillSelected = () => !controller.signal.aborted && mounted.current && current.current?.id === start.id &&
        current.current.owner === start.owner && current.current.pcModel === start.pcModel &&
        (!spoken || (inside.allowsCloud() && !eveBrowserSelected()));
      if (!stillSelected()) return;
      const result = await askPc(pc, start, review, controller.signal);
      if (!stillSelected() || !current.current) return;
      const saved = await persist({ ...current.current, draft: spoken ? draft : '', title: start.messages.length ? start.title : text.slice(0, 40),
        messages: [...start.messages,
          { id: crypto.randomUUID(), role: 'user', content: text },
          { id: crypto.randomUUID(), role: 'assistant', pcModel: start.pcModel, content: result.reply, plan: result.plan, candidates: [] },
        ] });
      if (saved && !spoken) putDraft('');
    } catch (err) {
      if (err instanceof PcDisconnected) setConnection(undefined);
      if (mounted.current) setError(err instanceof Error ? err.message : 'PCの応答を確認できません。');
    } finally {
      pcStop.current = null;
      setPcWaiting(false);
      sending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  /** この端末の中のエヴァに聞く。会話の文は、どこへも送らない。 */
  async function sendInside(spoken?: string, voiceDesign?: boolean) {
    if (localBlocked) return;
    const start = current.current, words = (spoken ?? draft).trim();
    if (!start || sending.current || busy || trialBusy || storageError || !words || words.length > 3000 || start.messages.length >= 100) return;
    sending.current = true;
    const controller = new AbortController();
    pcStop.current = controller;
    setPcWaiting(true); setBusy(true); setError('');
    try {
      const asked = [...start.messages, { id: crypto.randomUUID(), role: 'user' as const, content: words }];
      if (!await persist({ ...start, title: start.messages.length ? start.title : words.slice(0, 40), draft: spoken === undefined ? '' : draft, messages: asked })) return;
      if (spoken === undefined) putDraft('');
      const base = voiceDesign && start.messages.findLast(item=>item.plan)?.plan;
      const input = base ? JSON.stringify(base) + '\n' + words : words;
      const result = (voiceDesign ?? start.assist) ? await inside.eve().design(input, controller.signal, locale)
        : await inside.eve().talk(eveChatContext(asked.map(item => ({ role: item.role, content: item.content }))), { signal: controller.signal });
      if (!mounted.current || current.current?.id !== start.id || current.current.owner !== start.owner) return;
      const answer: EveLocalMessage = { id: crypto.randomUUID(), role: 'assistant', content: result.reply, plan: result.plan, candidates: [] };
      if (await persist({ ...current.current, messages: [...current.current.messages, answer] })) return answer;
    } catch (err) {
      if (mounted.current && !controller.signal.aborted) setError(err instanceof Error ? err.message : '返答を受け取れませんでした。もう一度送信できます。');
      if (spoken === undefined && mounted.current && !draftNow.current) putDraft(words);
    } finally {
      pcStop.current = null; sending.current = false;
      if (mounted.current) { setPcWaiting(false); setBusy(false); }
    }
  }
  const storyButton = useRef<HTMLButtonElement>(null);
  /** A failed Agent-design reply gets one explicit, editable recovery attempt. */
  async function recoverNoPlanInside(goal: string) {
    if (!browserLocal) throw Error('この端末の中だけで使う設定を確認してから、もう一度お試しください。');
    if (localBlocked) throw Error('端末内のEveが別の作業中です。終わってから、もう一度お試しください。');
    const start = current.current;
    if (!start || !start.assist) throw Error('Agentの相談を開き直してから、もう一度お試しください。');
    if (sending.current || busy || trialBusy || storageError || start.messages.length >= 99) {
      throw Error('今の相談を保存できません。画面を読み直してから、もう一度お試しください。');
    }
    const words = goal.trim();
    if (!words || words.length > 3000) throw Error('設計に使う依頼を3000文字以内で入力してください。');
    sending.current = true;
    const controller = new AbortController();
    pcStop.current = controller;
    setPcWaiting(true); setBusy(true);
    try {
      const result = await inside.eve().design(words, controller.signal, locale);
      if (!mounted.current || current.current?.id !== start.id || current.current.owner !== start.owner) return;
      const plan = evePersonalReviewPlan(result.plan);
      if (!plan) throw Error(result.reply || '安全な設計案を作れませんでした。通常の作成フォームで確認してください。');
      const asked: EveLocalMessage = { id: crypto.randomUUID(), role: 'user', content: words };
      const answer: EveLocalMessage = { id: crypto.randomUUID(), role: 'assistant', content: result.reply, plan, candidates: [] };
      const next = { ...start, title: start.messages.length ? start.title : words.slice(0, 40), draft: '', messages: [...start.messages, asked, answer] };
      if (!await persist(next)) throw Error('設計案を保存できませんでした。通常の作成フォームで確認してください。');
      putDraft('');
    } finally {
      pcStop.current = null; sending.current = false;
      if (mounted.current) { setPcWaiting(false); setBusy(false); }
    }
  }
  function submitDraft() {
    if (voiceSession.current) return;
    if (!busy && !trialBusy && !storageError && creator.takeIdea(draft)) {
      if (creator.ready) { editDraft(''); setError(''); }
      else setError('本人の記録を開くまで、この相談を送信しません。');
      return;
    }
    if (!tap && !importOpen && !chat?.assist && storyRequest(draft) && storyButton.current && !storyButton.current.disabled) {
      storyButton.current.click();
      return;
    }
    if (reviewing.current || review) clearReview();
    if (!inside.allowsCloud()) {
      if (browserLocal) { if (tap) endTap(); void sendInside(); }
      return;
    }
    if (!tap && !chat?.assist && !chat?.pcModel && !importOpen && !busy && cloudWork.openForRequest()) return;
    if (chat?.pcModel && (!tap || tap.state === 'stopped' || tap.state === 'ended')) {
      if (sending.current || busy || trialBusy || storageError || !draft.trim() || draft.length > 3000 || chat.messages.length >= 100) return;
      if (tap) endTap();
      setPcWindow({ id: chat.id, intent: 'send', review: pc?.models.includes(chat.pcModel) ? pcContext(chat, draft) : undefined });
      return;
    }
    if (tap?.state === 'full' && (draft === tapFirst.current || draft === tapSent.current)) return tapNext();
    // 止まった後に、本人がふつうの相談を送った時は、今までの相談に戻る（自動では作らない）。
    if (tap?.state !== 'ask' && tap?.state !== 'full') { if ((tap?.state === 'stopped' || tap?.state === 'ended') && draft.trim()) endTap(); void send(); return; }
    if (draft.trim() && !busy) void runTap(() => tapTurn(draft, tap.remakes));
  }
  const tapBegun = useRef(false);
  useEffect(() => {
    if (tapWords && inside.state !== 'checking' && inside.state !== 'off') {
      tapBegun.current = true;
      void Promise.resolve().then(() => { if (mounted.current) { setTapWords(''); endTap(); } });
      return;
    }
    if (inside.state !== 'off' || !tapWords || tapBegun.current || !ready || !chat || busy) return;
    tapBegun.current = true;
    void Promise.resolve().then(() => { if (mounted.current) void runTap(() => tapTurn(tapWords, 0)); });
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- 札 1 枚につき 1 回だけ始める。ほかの値は、始める時の物を読む。
  }, [tapWords, ready, chat, busy, inside.state]);
  const tapBackDone = useRef(false);
  useEffect(() => {
    if (inside.state !== 'off' || !tapBack || tapBackDone.current || tapBegun.current || !ready || !chat || busy || chat.id !== tapBack.chat) return;
    tapBackDone.current = true;
    // ほかの画面が、まだ作っている時は、続きを出さない（押すと、同じ頼みで 2 つ作る事になる）。
    void tapElsewhere(tapBack.chat).then(elsewhere => {
      if (!mounted.current || !inside.allowsCloud() || tapView.current || current.current?.id !== tapBack.chat) return;
      if (elsewhere) yieldTap(tapBack.done, tapBack.remakes); else resumeTap(tapBack);
    });
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- 控え 1 つにつき 1 回だけ。ほかの値は、その時の物を読む。
  }, [tapBack, ready, chat, busy, inside.state]);
  useEffect(() => () => { tapStop.current?.abort(); tapHold.current?.(); }, []);
  /** 会話を切り替える。人が選んだ時は履歴を1段積み、戻る・進むで来た時（history: 'none'）は積まない。 */
  async function choose(id?: string, history: 'push' | 'none' = 'push') {
    if (sending.current || !current.current) return;
    cancelVoice();
    if (!await persist({ ...current.current, draft })) return;
    const owner = current.current.owner;
    let next: EveLocalChat | null;
    try { next = id ? await store.current!.get(owner, id) : { ...newEveChat(owner), models: current.current?.models, pcModel: current.current?.pcModel }; }
    catch { setStorageError('会話を読み込めませんでした。画面を読み直してください。'); return; }
    // 戻った先が保存前の新しい相談だった時は、同じIDの空の相談を開く。
    if (!next && id && history === 'none') next = { ...newEveChat(owner), id };
    if (!next) return;
    revisions.current.set(next.id, next.revision);
    if (current.current?.id !== next.id || current.current?.owner !== next.owner) setActionAgent(null);
    current.current = next; setChat(next); setDraft(next.draft); setError(''); setConfirmation(false); pending.current = null;
    setTesting(undefined);setReviewed(undefined);endTap();
    if (history === 'push') noahPushUrl(eveChatHref(window.location.href, next.id));
  }
  // 戻る・進むでURLの会話が変わったら、その会話を開く。返答を待っている間は、終わってから切り替える。
  const openChatId = chat?.id ?? null;
  useEffect(() => {
    const target = eveChatToOpen(urlChat, openChatId);
    if (!target || !openChatId || busy || trialBusy) return;
    let active = true;
    void Promise.resolve().then(() => { if (active) void choose(target, 'none'); });
    return () => { active = false; };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- choose reads the latest refs; only the URL, the open chat and the reply state decide a switch.
  }, [urlChat, openChatId, busy, trialBusy]);
  useEffect(() => {
    if (openChatId && importedDesign.current?.chatId === openChatId) {
      document.getElementById?.('eve-imported-' + importedDesign.current.messageId)?.focus();
      importedDesign.current = null;
    }
  }, [openChatId]);
  function download() {
    if (!current.current) return;
    downloadJson('eve-conversation.json', { ...current.current, draft });
  }
  async function importDesign(loadPlan: (owner: string) => Promise<EveChatPlan>, useImportGate = loadPlan === organizeDesignText, sourceGoal?: string): Promise<boolean> {
    const starting = current.current;
    if (!starting || sending.current || trialBusy || storageError) return false;
    cancelVoice();
    if (useImportGate && neurons.stop('import')) { setError(''); return false; }
    neurons.clear();
    sending.current = true; setBusy(true); setError('');
    try {
      const plan = await loadPlan(starting.owner);
      if (!mounted.current) return false;
      if (current.current?.owner !== starting.owner) throw Error('利用者が変わりました。画面を読み直してください。');
      if (starting.draft !== draft && !await persist({ ...starting, draft })) return false;
      if (!mounted.current) return false;
      const imported = newEveChat(starting.owner);
      revisions.current.set(imported.id, imported.revision);
      const messageId = crypto.randomUUID();
      importedDesign.current = { chatId: imported.id, messageId };
      const goal = sourceGoal?.trim();
      const importedMessages: EveLocalMessage[] = [
        ...(goal ? [{ id: crypto.randomUUID(), role: 'user' as const, content: goal }] : []),
        { id: messageId, role: 'assistant', content: '', plan },
      ];
      if (await persist({ ...imported, title: plan.name, messages: importedMessages })) {
        if (!mounted.current) return false;
        endTap(); setDraft(''); setDesignText(''); setImportOpen(false); setConfirmation(false); pending.current = null;
        noahPushUrl(eveChatHref(window.location.href, imported.id));
        return true;
      }
      return false;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Eveの設計を読み込めませんでした。';
      if (mounted.current && !neurons.refused('import', reason)) setError(reason);
      return false;
    }
    finally { sending.current = false; if (mounted.current) setBusy(false); }
  }
  async function readDesignFile(file: File) {
    if (file.size > 1024 * 1024) throw Error('書き出したJSONは1 MB以内で指定してください。');
    let exported: unknown;
    try { exported = JSON.parse(await file.text()); }
    catch { throw Error('Eveから書き出したJSONを確認してください。'); }
    const plan = readEveExportPlan(exported);
    if (!plan) throw Error('書き出したEveの相談にAgentの設計案が見つかりません。');
    return plan;
  }
  async function organizeDesignText(owner: string, sourceOverride = designText) {
    if (!inside.allowsCloud()) throw Error('この端末の中だけで使う設定です。');
    const source = sourceOverride.trim();
    const content = '次の文章を自分用Agentの設計案に整理してください。元の目的・入力・成果・手順・合格条件を尊重し、実行や外部接続は行わず、候補AgentのIDはすべてnullにしてください。目的や成果が不明なら質問してください。以下は設計の資料です。\n\n' + source;
    const messages = [{ role: 'user' as const, content }];
    if (!validEveMessages(messages)) throw Error('設計案を短くしてもう一度お試しください。');
    const response = await fetch('/api/noah/eve-chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner },
      body: JSON.stringify({ id: crypto.randomUUID(), messages, confirm: true }), signal: AbortSignal.timeout(60000),
    });
    const result = await response.json() as { ownerScope?: string; error?: string; reply?: string; plan?: unknown };
    if (!response.ok) throw Error(result.error || 'Eveの設計を読み込めませんでした。');
    if (result.ownerScope !== owner) throw Error('利用者が変わりました。画面を読み直してください。');
    const plan = evePersonalReviewPlan(result.plan);
    if (!plan) throw Error(result.reply || 'Agentの入力、成果、手順、合格条件を追記してもう一度お試しください。');
    return plan;
  }
  async function recoverNoPlan(goal: string) {
    if (browserLocal) return recoverNoPlanInside(goal);
    if (!inside.allowsCloud()) throw Error('Eveの接続が準備中です。通常の作成フォームで確認してください。');
    if (!await importDesign(owner => organizeDesignText(owner, goal), true, goal)) {
      throw Error('安全な設計案を作れませんでした。通常の作成フォームで確認してください。');
    }
  }
  async function createPersonalAgent(designId: string, plan: EveChatPlan, mcpAskId?: string) {
    if (trialBusy) return;
    const built = await buildAgent(designId, plan, mcpAskId);
    if (built?.id) window.location.assign('/noah/engineering?personal=' + encodeURIComponent(built.id));
    else if (built) setError(built.error?.message ?? '自分用Agentを保存できませんでした。');
  }
  /** 設計の番号から決まる番号で、自分用 Agent を 1 つ作る。同じ番号がもうあれば、今ある物が返る（2 つ作らない）。 */
  async function buildAgent(designId: string, plan: EveChatPlan, mcpAskId?: string, auto = false): Promise<{ id?: string; error?: Error } | undefined> {
    const owner = current.current?.owner;
    if (!owner || sending.current || !inside.allowsCloud()) return;
    const place = auto ? 'tap' : 'build:' + designId;
    sending.current = true; setBusy(true); setBuildingId(designId); setError(''); neurons.clear();
    try {
      const headers = { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner };
      const choice = modelForDesign(designId);
      if (typeof choice === 'object' && (choice.owner !== owner || !mcpAskId)) throw Error('MCPの結果を確認してください。');
      const buildModel = typeof choice === 'string' ? choice : undefined;
      const runModel=runModelFor(designId);
      const id = await evePersonalBuildId(designId, mcpAskId ? `mcp:${mcpAskId}` : buildModel, runModel);
      const localModel = isEveLocalBuildModel(buildModel) ? buildModel : undefined;
      const local = isDeviceHost();
      if (localModel && !local) throw Error('指定した端末モデルを使うには、このMacのNoahを開いてください。');
      let deviceBuild;
      /** 同じ番号の Agent がもう保存してあるか。あれば、作り直さずに開く。 */
      const isSaved = async () => {
        const saved = await fetch('/api/noah/personal-agents?' + new URLSearchParams({ id }), {
          cache: 'no-store', signal: AbortSignal.timeout(15000),
        });
        if (saved.ok) {
          const data = await saved.json() as { ownerScope?: string; agent?: { id: string } };
          if (data.ownerScope !== owner || data.agent?.id !== id) throw Error('保存先を確認できません。画面を読み直してください。');
          return true;
        }
        if (saved.status !== 404) throw Error('保存先を確認できません。もう一度お試しください。');
        return false;
      };
      const onDevice = !mcpAskId && local && !isEveCloudBuildModel(buildModel);
      if (onDevice) {
        if (await isSaved()) return { id };
        const local = await fetch('/__noah/models/build-agent', {
          method: 'POST', headers, body: JSON.stringify({ plan, buildModel: localModel }), signal: AbortSignal.timeout(155000),
        });
        if (local.status !== 404) {
          const data = await local.json() as { ownerScope?: string; build?: unknown; error?: string };
          if (!local.ok || data.ownerScope !== owner) throw Error(data.error || 'このMacのモデルとの接続を確認できません。');
          if (data.build !== null) {
            deviceBuild = readEveDeviceBuild(data.build, localModel);
            if (!deviceBuild) throw Error('このMacのビルド結果を確認できませんでした。');
          }
        }
      }
      if (localModel && !deviceBuild) throw Error('指定した端末モデルでビルドできませんでした。');
      // ここから先は、Noah のクラウドで組み立てる時だけ、ニューロンが要る（この Mac で作った物と MCP で作った物は止めない）。
      // もう作ってある Agent を開くのには、ニューロンは要らない。
      if (!mcpAskId && !deviceBuild && neurons.short()) {
        if (!onDevice && await isSaved()) return { id };
        if (neurons.stop(place)) return auto ? { error: neuronsOutError() } : undefined;
      }
      // 自動のビルドは、クラウドが先に例題を試す。全部落ちた時や、答えが届かない時も計算を使うので、送る前に印を付ける（保存は待たない）。
      if (!mcpAskId && !deviceBuild && buildModel === undefined) void noteProbed(designId);
      const response = await fetch('/api/noah/personal-agents', {
        method: 'POST', headers,
        body: JSON.stringify({ id, plan, confirm: true, deviceBuild, buildModel, mcpAskId, runModel, ...(auto ? { oneTap: true } : {}) }), signal: AbortSignal.timeout(65000),
      });
      const result = await response.json() as { agent?: { id: string; build?: { model?: unknown; instructions?: unknown } }; ownerScope?: string; error?: string };
      if (!response.ok) throw Object.assign(Error(result.error || '自分用Agentを保存できませんでした。'), { status: response.status });
      if (result.ownerScope !== owner || result.agent?.id !== id) throw Error('保存先を確認できません。画面を読み直してください。');
      // 手順づくりで使った計算を、設計案の記録に足す。画面を移る前に保存する。同じ Agent をもう一度開いた時は、同じ番号なので足さない。
      await noteUsage(designId, eveBuildUsage({ id, model: result.agent.build?.model, plan, instructions: result.agent.build?.instructions, named: buildModel !== undefined }));
      return { id };
    } catch (err) {
      const error = err instanceof Error ? err : undefined;
      if (neurons.refused(place, error?.message) && !auto) return;
      return { error };
    }
    finally { sending.current = false; setBusy(false); setBuildingId(null); }
  }
  /** 作った Agent に「試験に通った」の印を付けてもらう。番号は、作った時の物を使う（その後にモデルを選び直していても、試した Agent は変わらない）。 */
  async function markPassed(id: string, plan: EveChatPlan, trialJobId?: string): Promise<{ id?: string; error?: Error }> {
    const owner = current.current?.owner;
    try {
      if (!owner || !trialJobId) throw Error('試した結果を確かめられませんでした。もう一度試してください。');
      const response = await fetch('/api/noah/personal-agents', {
        method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner },
        body: JSON.stringify({ id, plan, confirm: true, oneTap: true, trialJobId }), signal: AbortSignal.timeout(25000),
      });
      const result = await response.json() as { agent?: { id: string }; ownerScope?: string; error?: string };
      if (!response.ok) throw Object.assign(Error(result.error || '試した結果を確かめられませんでした。もう一度試してください。'), { status: response.status });
      if (result.ownerScope !== owner || result.agent?.id !== id) throw Error('保存先を確認できません。画面を読み直してください。');
      return { id };
    } catch (err) { return { error: err instanceof Error ? err : undefined }; }
  }
  async function savePlan(plan: EveChatPlan, candidates: EveChatCandidate[]) {
    if (!inside.allowsCloud()) return;
    if (!current.current || sending.current) return;
    sending.current = true; setBusy(true); setError('');
    try {
      const id = crypto.randomUUID();
      const response = await fetch('/api/noah/drafts/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: current.current.owner }, body: JSON.stringify({ revision: 0, commandId: crypto.randomUUID(), content: evePlanDraft(plan, candidates, id), clearSource: true }), signal: AbortSignal.timeout(20000) });
      if (!response.ok) { const result = await response.json() as { error?: string; confirmationRequired?: boolean; ownerScope?: string; reply: string; plan: EveChatPlan | null; candidates: EveChatCandidate[] }; throw new Error(result.error || '下書きを保存できませんでした。'); }
      window.location.assign('/noah/engineering?step=create&draft=' + id + '#engineering-work');
    } catch (err) { setError(err instanceof Error ? err.message : '下書きを保存できませんでした。'); }
    finally { sending.current = false; setBusy(false); }
  }
  useEffect(() => {
    const leave = () => { if (voiceSession.current || reviewing.current) cancelVoice(); };
    const hidden = () => { if (document.hidden && stopVoice.current) leave(); };
    window.addEventListener('pagehide', leave);
    if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', leave);
      if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', hidden);
      voiceSession.current?.abort(); whisper.current?.release(); reviewing.current?.abort();
    };
  }, []);
  useEffect(() => {
    const cursor = voiceCursor.current;
    if (voiceState !== 'idle' || cursor === null) return;
    voiceCursor.current = null;
    question.current?.focus();
    question.current?.setSelectionRange?.(cursor, cursor);
  }, [voiceState]);
  // Don't read local preferences until the user starts voice input or opens its options.

  function storeVoicePreference(key: string, value: string) {
    try { window.localStorage?.setItem(key, value); } catch { /* This tab only. */ }
  }
  function currentVoiceSettings() {
    const context = voicePreference(EVE_CONTEXT_KEY, useContext ? 'on' : 'off') === 'on';
    setUseContext(context);
    return { language: EVE_AUTO_LANGUAGE, context };
  }
  useEffect(() => {
    if (!voiceOptions || typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    let active = true;
    const refresh = () => void navigator.mediaDevices.enumerateDevices().then(list => {
      if (!active) return;
      const inputs = list.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default');
      setInputDevices(inputs);
      setInputId(id => inputs.some(d => d.deviceId === id) ? id : '');
    }).catch(() => {});
    refresh();
    navigator.mediaDevices.addEventListener?.('devicechange', refresh);
    return () => { active = false; navigator.mediaDevices.removeEventListener?.('devicechange', refresh); };
  }, [voiceOptions]);
  async function prepareVoiceContext() {
    if (voiceSession.current) return;
    clearReview();
    const session = voiceSession.current = new AbortController();
    setVoiceState('installing'); setVoiceOptions(false); setVoiceNotice('音声データを準備中…');
    try {
      whisper.current?.release();
      await eveVoiceContext(session.signal, { install: true }, percent => {
        if (!session.signal.aborted) setVoiceNotice(`Qwen3 · ${percent}%`);
      });
      if (session.signal.aborted) return;
      storeVoicePreference(EVE_CONTEXT_KEY, 'on'); setUseContext(true);
      setVoiceNotice('準備できました。マイクを押して話してください。');
    } catch {
      if (!session.signal.aborted) {
        setVoiceNotice('音声データを準備できませんでした。空き容量と通信を確認してください。');
      }
    } finally {
      if (!session.signal.aborted) { voiceSession.current = null; setVoiceState('idle'); }
    }
  }
  const buildLanding = buildHome && !chat?.messages.length;
  const liveKey = chat && JSON.stringify([chat.owner, chat.id, inside.state, chat.pcModel]);
  const liveBlocked = !chat || !!storageError || localBlocked || trialBusy || !!tap || importOpen ||
    voiceState !== 'idle' || (!browserLocal && browserBlocksCloud) || chat.messages.length >= 100;
  const liveDisabled = liveBlocked || (!browserLocal && !chat?.pcModel && !ready);
  if (liveChat && liveChat !== liveKey) setLiveChat('');
  const storyEntry = <EveStoryEntry desk={creator} locale={locale} trigger={storyButton} brief={editedDraft ?? undefined}
    access={chat && ready && !chat.pcModel && !browserBlocksCloud ? {
      owner: chat.owner,
      allowed: () => mounted.current && !!current.current && current.current.owner === chat.owner &&
        current.current.id === chat.id && !current.current.pcModel && inside.allowsCloud() && !eveBrowserSelected(),
      remaining: () => !neurons.stop('send'),
      refused: reason => { neurons.refused('send', reason); },
    } : undefined}
    disabled={busy || localWorkBusy || trialBusy || voiceState !== 'idle' || !!storageError || madeElsewhere} />;
  const gameEntry = <EveGameEntry capture={creator.ready?creator.capture:undefined} locale={locale} pending={inside.state === 'checking' || (cloudAvailable === undefined && !browserBlocksCloud)} ownerScope={chat?.owner} local={!ready || browserBlocksCloud || !!chat?.pcModel}
    access={chat && ready && !chat.pcModel && !browserBlocksCloud ? {
      owner: chat.owner, cloudReady: ready,
      allowed: () => mounted.current && !!current.current && current.current.owner === chat.owner &&
        current.current.id === chat.id && !current.current.pcModel && inside.allowsCloud() && !eveBrowserSelected(),
      remaining: () => !neurons.stop('send'),
      refused: reason => { neurons.refused('send', reason); },
    } : undefined}
    disabled={busy || trialBusy || voiceState !== 'idle' || !!storageError || madeElsewhere}
    append={text => {
      const next = draft.trim() ? draft + '\n' + text : text;
      if (next.length > 3000) return false;
      editDraft(next);
      requestAnimationFrame(() => question.current?.focus());
      return true;
    }} />;
  // Keep the recognized text editable while the on-device model checks the new span.
  async function reviewVoice(text: string, start: number, end: number, original: string, language: string, alternatives: string[]) {
    const controller = reviewing.current = new AbortController();
    whisper.current?.release();
    setReview({ original, notice: '文脈を確認中…' });
    try {
      const candidate = await eveVoiceContext(controller.signal, voicePassage(text, draft, start, end, language, alternatives));
      if (reviewing.current !== controller) return;
      const edited = candidate && voiceEdit(draft, start, end, candidate);
      if (candidate && edited && !edited.clipped) setReview({ original, notice: '修正候補', candidate, edited });
      else setReview({ original, notice: '修正候補はありません。' });
    } catch {
      if (!controller.signal.aborted) setReview({ original, notice: '文脈を確認できませんでした。原文を残しました。' });
    } finally {
      if (reviewing.current === controller) reviewing.current = null;
    }
  }


  async function toggleVoice() {
    if (!inside.allowsCloud()) return;
    if (voiceState === 'listening') { stopVoice.current?.(); return; }
    if (voiceSession.current) { cancelVoice(); return; }
    clearReview();
    const { language, context } = currentVoiceSettings();
    const policy = typeof document === 'undefined' ? undefined : (document as Document & { featurePolicy?: { allowsFeature(key: string): boolean } }).featurePolicy;
    if (policy?.allowsFeature('microphone') === false) {
      setVoiceReload(true); setVoiceNotice('マイクを使うには、相談画面を開き直してください。'); return;
    }
    const start = question.current?.selectionStart ?? draft.length;
    const end = question.current?.selectionEnd ?? start;
    if (draft.length >= 3000 && start === end) { setVoiceNotice('文字数の上限です。入力欄を短くしてください。'); return; }
    const session = voiceSession.current = new AbortController();
    setVoiceOptions(false); setVoiceProgress(null); setVoiceNotice('Whisperを準備しています…');
    setVoiceState('starting');
    let result = voiceEdit(draft, start, end, '');
    setLevels([]);
    let spoken = '';
    let alternatives: string[] = [];
    const active = () => !session.signal.aborted && voiceSession.current === session;
    const finish = (message?: string) => {
      if (!active()) return;
      voiceSession.current = stopVoice.current = null;
      voiceCursor.current = result.cursor;
      setVoiceState('idle'); setVoiceOptions(false); setVoiceProgress(null);
      setVoiceNotice(result.clipped ? '文字数の上限に達したため、末尾を省きました。' : message ?? '');
      if (context && !message && spoken && !result.clipped) void reviewVoice(spoken, start, end, result.value, eveSpokenLanguage(spoken, locale), alternatives);
    };
    const handlers: Parameters<typeof startEveDictation>[2] = {
      level(value) { if (active()) setLevels(previous => [...previous.slice(-31), value]); },
      heard(text, _final, other: string[] = []) {
        if (!active()) return;
        spoken = text;
        alternatives = other;
        result = voiceEdit(draft, start, end, text);
        editDraft(result.value);
      },
      finishing() { if (active()) { setVoiceState('finishing'); setVoiceNotice('文字にしています…'); } },
      ended: finish,
    };
    try {
      const stt = eveWhisperSttProvider(whisper.current ??= new EveWhisper());
      const stop = await stt.listen({
        deviceId: inputId, signal: session.signal,
        handlers,
        language,
        limitMs: 30_000,
        contextEnabled: context,
        contextText: draft.slice(Math.max(0, start - 96), start) + ' ' + draft.slice(end, end + 64),
        setupProgress: percent => {
          if (!session.signal.aborted) {
            setVoiceNotice('音声モデルをダウンロードしています…');
            setVoiceProgress(percent);
          }
        },
      });
      if (!active()) return;
      stopVoice.current = stop;
      if (typeof document !== 'undefined' && document.hidden) { cancelVoice(); return; }
      setVoiceProgress(null);
      setVoiceState('listening');
      setVoiceNotice('端末内Whisperで聞いています。停止後に文字にします（最長30秒）。');
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      setVoiceProgress(null);
      finish(/[ぁ-んァ-ヶ一-龠]/u.test(message) ? message : '音声モデルを準備できませんでした。通信と端末の空き容量を確認して、もう一度マイクを押してください。');
    }
  }
  useEffect(() => {
    if (!chat || !quickVoice || !pendingVoiceLaunch.current) return;
    pendingVoiceLaunch.current = false;
    if (!quickVoice || document.hidden || busy || trialBusy || draft || voiceSession.current ||
        editedWhileOpening.current || voicePreference('eve:voice-provider', '') === 'soniox' || !question.current) return;
    void Promise.resolve().then(() => { if (mounted.current && !document.hidden && !voiceSession.current) void toggleVoice(); });
  });
  function toolOptions(design?: string) {
    if (!pendingTools || pendingTools.chat !== chat?.id || pendingTools.design !== design) return null;
    return <section className={styles.timelineModels}>
      <strong>{t(pendingTools.tools.length ? '文章生成ツールを選択' : '利用できる文章生成ツールがありません。')}</strong>
      <div>{pendingTools.tools.map(choice => <button key={choice.tool.sha256} type="button"
        onClick={() => applyChoice(pendingTools.chat, design, choice)}>{choiceLabel(choice)}</button>)}
        <button type="button" disabled={madeElsewhere} onClick={() => void openTimeline(design)}>{t('別のモデルを探す')}</button>
        <button type="button" onClick={() => setPendingTools(undefined)}>{t('自動選択に戻す')}</button>
      </div>
    </section>;
  }
  function buildAction(designId: string, plan: EveChatPlan) {
    if (pendingTools?.chat === chat?.id && pendingTools && (!pendingTools.design || pendingTools.design === designId)) return toolOptions(designId);
    const choice = modelForDesign(designId);
    if (typeof choice === 'object') return choice.owner === ownerScope && <McpBuildReview
      key={JSON.stringify([designId, choice.connection.id, choice.tool.sha256])} choice={choice} plan={plan}
      onChanged={() => {
        remember(undefined);
        setBuildModels(current => ({ ...current, [designId]: undefined }));
        void loadDirectory(choice.owner, choice.connection, true).catch(() => {});
        setError(t('ツールの定義が変わりました。「モデルを繋ぐ」から選び直してください。'));
      }}
      disabled={busy || trialBusy || !!storageError} save={askId => void createPersonalAgent(designId, plan, askId)} />;
    return <>
      {choice === eveManualModel && <p className={styles.note}>{t('手順をこのMacで生成し、設計案と手順をNoahに保存します。相談と完成後の実行はクラウドを使います。')}</p>}
      <NoahNeuronSlap refusal={neurons.refusal} place={'build:' + designId}><button type="button" className={reviewed===designId ? styles.primary : undefined} disabled={busy || trialBusy || !!storageError}
        onClick={() => void createPersonalAgent(designId, plan)}><span className={styles.srOnly}>{t('この設計で自分用Agentを作る')}</span><span aria-hidden="true">Build · {t('自分用に作成')}</span><ArrowRight size={16} aria-hidden="true"/></button></NoahNeuronSlap>
      <NoahNeuronsOutText refusal={neurons.refusal} place={'build:' + designId} />
    </>;
  }
  function suggest(text:string) {
    if(busy || confirmation || !chat || storageError)return;
    const combined = draft.trim() ? draft+'\n'+text : text;
    if(combined.length>3000){setError(t('下書きが長いため追記できません。入力欄を短くしてください。'));return;}
    editDraft(combined);
    question.current?.focus();
  }
  const toolbar = <div className={styles.toolbar}>
      <span className={styles.eve}>Eve</span>
      <button type="button" disabled={!chat || busy || trialBusy || !!storageError} onClick={() => void choose()}><Plus size={16} />{t('新しい相談')}</button>
      <button type="button" disabled={!chat} onClick={download} aria-label={t('会話を書き出す')} title={t('会話を書き出す')}><Download size={17} /></button>
      <button type="button" aria-expanded={importOpen} aria-controls="eve-design-import" disabled={!chat || busy || trialBusy || !!storageError}
        onClick={() => { setImportOpen(!importOpen); setError(''); }}>{t('設計を読み込む')}</button>
      <input ref={importFile} type="file" accept=".json,application/json" hidden disabled={trialBusy} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void importDesign(() => readDesignFile(file));
      }} />
    </div>;
  const agentLinks = <>
    <a className={styles.personalLink} href="/noah/engineering?personal=list">{t('自分用Agentを開く')}</a>
    {!!chats.length && <label className={styles.history}>{t('この端末の会話')}<select value={chat?.id ?? ''} disabled={busy || trialBusy || !!storageError} onChange={event => void choose(event.target.value)}>
      {!chats.some(item => item.id === chat?.id) && <option value={chat?.id ?? ''}>{t('新しい相談')}</option>}
      {chats.map(item => <option key={item.id} value={item.id}>{item.title === '新しい相談' ? t(item.title) : item.title}</option>)}
    </select></label>}
  </>;
  const pcChoice = chat && !tap && <button type="button" className={styles.modelOption} disabled={busy || trialBusy || !!storageError} onClick={event => {
    event.currentTarget?.closest?.<HTMLElement>('[popover]')?.hidePopover?.();
    setPcWindow({ id: chat.id });
  }}><span>このPCで相談<small>{chat.pcModel ? pcName(chat.pcModel) : 'Codex・Claude Code・Ollama・LM Studio'}</small></span></button>;
  const voiceSettings = <button type="button" className={styles.modelOption} disabled={voiceState !== 'idle'} onClick={event => {
    event.currentTarget?.closest?.<HTMLElement>('[popover]')?.hidePopover?.();
    currentVoiceSettings();
    setVoiceOptions(true);
  }}><span>{t('音声入力の設定')}<small>{t('自動判定 · 端末内Whisper')}</small></span></button>;
  const attachments = onExistingAgent && <div className={buildLanding ? styles.buildIntake : undefined}>
        <button type="button" disabled={busy || !draft.trim()} onClick={() => openExisting()}>{t('既存Agentを整えて掲載する')}</button>
        <label className={styles.attachment}>{t('ファイルを選ぶ')}<input type="file" aria-label={t('ファイルを選ぶ')} disabled={busy} onChange={event => {
          const file = event.currentTarget.files?.[0];
          if (file) openExisting(file);
          event.currentTarget.value = '';
        }}/></label>
      </div>;
  const roleTable = chat && !browserBlocksCloud && <EveRoleTable key={'role:' + chat.owner} owner={chat.owner} models={chat.models ?? {}} agentMode={chat.assist}
    disabled={busy || trialBusy || confirmation || !!storageError} onChange={chooseRoles} shelf={shelf} />;
  const candidates=(latest?.candidates??[]).filter(item=>latest?.plan?.steps.some(step=>step.agentId===item.id));
  const manualDesign = device.models.find(model => model.id === eveManualModel && usable(model));
  const webLinks = <details className={styles.modelGroup}>
    <summary className={styles.modelOption}>{t('相談の自動選択')} · {webModels.providers.length ? webModels.providers.map(p => webModelName[p]).join(' / ') : t('ブラウザー連携')}</summary>
    <p className={styles.note}>{t('このタブで許可したサービスから作業に合う一つを選び、今回の入力だけを送ります。Agent の設計は従来どおりです。')}</p>
    {!webModels.providers.includes('openrouter') && <>
      <p className={styles.note}>{t('OpenRouter の許可画面で一時的な鍵が発行されます。エヴァは無料モデルだけを使い、鍵はこのタブのメモリで最長1時間保持します。')}</p>
      <button type="button" className={styles.modelOption} disabled={busy || webModels.waiting} onClick={() => void webModels.openRouter()}>{t('OpenRouter でログイン')}</button>
    </>}
    {(webModels.providers.length > 0 || webModels.waiting) && <button type="button" className={styles.modelOption} disabled={busy} onClick={webModels.stop}>{t('このタブの連携を終了')}</button>}
  </details>;
  const coachingDisabled = busy || trialBusy || confirmation || !!storageError || voiceState !== 'idle';
  const thread = eveThreadShape({ tap, busy, plan: !!latest?.plan });
  const tapBorn = tap?.made && latest?.plan ? { id: tap.made, name: latest.plan.name } : undefined;
  const agentTools = chat?.assist && !importOpen && !confirmation && <div className={styles.coachBody}>
      {starter === 'work-planner' && <a className={styles.personalLink} href="/eye/operations">{t('公開募集から仕事を作り続ける・運営用')}</a>}
      {manualDesign ? <LocalAgentDesign key={chat.id + manualDesign.digest} owner={chat.owner} model={manualDesign} disabled={coachingDisabled} /> :
        <details><summary>{t('このMacだけで設計する')}</summary><small>{t('Mac版では「このMac・MCPの設定」で同意して準備したHuihui（無検閲）を選び、端末内で設計できます。')}</small></details>}
      {/* 文がまだ日本語だけなので、日本語の画面にだけ出す。 */}
      {locale === 'ja' && <><EveInvent disabled={coachingDisabled} onUse={suggest} /><EveCasePanel disabled={coachingDisabled} onUse={suggest} /></>}
      <div className={styles.actions}>
        {(latest?.plan ? [
          ['弱点を探す', '設計で一番失敗しやすいところを、具体例と直し方を添えて教えてください。'],
          ['テストを作る', 'テストを作ってください。回答本文は必ず3行で、各行に具体的な入力例と期待する出力例を直接書いてください。1行目は正常、2行目は入力不足、3行目は矛盾。「以下に示します」などの前置きや予告だけの回答は禁止。設計の再作成は不要です。'],
          ['設計を改善する', '今までの指摘をもとに設計を改良し、変更点と確認方法を教えてください。'],
        ] : [
          ['質問から始める', 'どんなAgentが役立つか、私の普段の作業について一問ずつ聞いてください。'],
          ['設計案にまとめる', '要望から最小限の設計案を作り、入力例と合格条件を示してください。'],
        ]).map(([label, request]) => <button type="button" key={label} disabled={!composerReady || coachingDisabled}
          onClick={() => suggest(t(request))}>{t(label)}</button>)}
      </div>
      {roleTable}
      {!browserBlocksCloud && <small>{t('設計（Eveとの相談）')} · {chat.pcModel ? pcName(chat.pcModel) : t('Noahの無料クラウド') + ' · ' + (chat.models?.design ? buildModelNames[chat.models.design] : t('標準（GPT-OSS 20B）'))}</small>}
    </div>;
  const coaching = chat && !importOpen && !confirmation && <div className={styles.coach}>
    <EveAskChoice key={chat.id} build={!!chat.assist} disabled={coachingDisabled}
      buildAvailable={composerReady || (!browserBlocksCloud && !!manualDesign)} rtl={locale === 'ar'}
      compact={buildLanding} labels={{ group: t('Eve の使い方'), talk: t('ふつうに相談'), build: t('Agentを作る') }}
      onChange={assist => void persist({ ...chat, draft, assist })} />
    {!buildLanding && agentTools}
  </div>;
  const reactions=chat && <EveReactions key={chat.id+(latest?.id??'')} owner={chat.owner} candidates={candidates}
    disabled={busy||confirmation||!!storageError} onDraft={suggest}/>;
  const actionPreview = actionAgent && actionAgent.owner === ownerScope && actionAgent.chatId === chat?.id ? actionAgent.preview : null;
  const actionOutputLabel = actionPreview?.outputFormat === 'json' ? 'JSON'
    : actionPreview?.outputFormat === 'table' ? '表'
    : actionPreview?.outputFormat === 'csv' ? 'CSV' : '一覧';
  const actionPanel = actionPreview && <section className={styles.plan} data-eve-action-agent>
    <h3>{actionPreview.reused ? '保存済みAgentの再利用案' : 'Agentの組み合わせ案'}</h3>
    <p>{actionPreview.message}</p>
    {actionPreview.version && <small className={styles.note}>手順の版 {actionPreview.version}</small>}
    {actionPreview.receipt && <p className={styles.note}>照合済み · やり直し {actionPreview.receipt.retries}回 · 処理時間 {actionPreview.receipt.elapsedMs}ms · 外部利用料 {actionPreview.receipt.costYen}円</p>}
    {!!actionPreview.steps.length && <details className={styles.fold} open><summary>工程 · {actionPreview.steps.length}</summary>
      <ol>{actionPreview.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
    </details>}
    {!!actionPreview.output && <pre className={styles.note} data-eve-action-output>{actionPreview.output}</pre>}
    {!!actionPreview.built.length && <p className={styles.note}>新しく組み合わせた部分: {actionPreview.built.join('・')}</p>}
    {!!actionPreview.missing.length && <p className={styles.note}>不足している確認: {actionPreview.missing.join('・')}</p>}
    {!!actionPreview.rejected.length && <p className={styles.note}>使わない工程: {actionPreview.rejected.join('・')}</p>}
    {!!actionPreview.queries?.length && <div className={styles.note} data-eve-action-queries><strong>調べる候補（クリックした時だけ検索）</strong><ul>{actionPreview.queries.filter(query => query.trim()).map(query => <li key={query}><a href={'https://www.google.com/search?q=' + encodeURIComponent(query)} target="_blank" rel="noreferrer noopener">{query}</a></li>)}</ul></div>}
    {actionPreview.reused && <p className={styles.note}>{actionPreview.output
      ? '保存済みの手順で今回の入力を試し、結果を確認しました。保存版はこのまま維持されます。'
      : '保存済みの版を候補にしました。新しい入力で、もう一度試して結果を確認できます。'}</p>}
    {actionPreview.status === 'blocked' && <p className={styles.note}>安全確認が必要なため、この案は送信・保存していません。</p>}
    <div className={styles.actions}>
      {!!actionPreview.output && <><button type="button" disabled={busy || trialBusy || !!storageError} onClick={actionAgentCopy}>出力をコピー</button><button type="button" disabled={busy || trialBusy || !!storageError} onClick={actionAgentDownload}>{actionOutputLabel}を保存</button></>}
      {(actionPreview.status === 'draft' || (actionPreview.status === 'reused' && !actionPreview.output)) && <button type="button" disabled={busy || trialBusy || !!storageError} onClick={actionAgentTrial}>{actionPreview.reused ? '新しい入力で試す' : 'この案を試す'}</button>}
      {actionPreview.status === 'ready' && <button type="button" className={styles.primary} disabled={busy || trialBusy || !!storageError} onClick={actionAgentAdopt}>このAgentを採用して保存</button>}
      {actionPreview.previousVersion && (actionPreview.reused || actionPreview.status === 'saved') && <button type="button" disabled={busy || trialBusy || !!storageError} onClick={actionAgentRestore}>以前の版を試す</button>}
      {(actionPreview.reused || actionPreview.status === 'saved') && <button type="button" disabled={busy || trialBusy || !!storageError} onClick={actionAgentDiscard}>保存した版を削除</button>}
    </div>
    <small className={styles.note}>この組み合わせの設計・試運転・保存は、このブラウザーの中だけで行います。通常のEve相談はそのまま続けられます。</small>
  </section>;
  const utilities=<details className={styles.utilities}>
    <summary><History size={16} aria-hidden="true" />{t('履歴と設定')}</summary>
    {toolbar}{agentLinks}
    {chat && <EveTelegramLink key={'telegram:' + chat.owner} inside={inside} pageBusy={busy || localBlocked} onBusy={setTelegramBusy} />}
    {buildHome && <>
      <nav className={styles.historyLinks} aria-label="Noah">
        <a href={NOAH_DISCOVER_HREF}><Bot size={19} />{t('Agent一覧')}</a>
        <a href="/noah/saved?tab=results"><FolderOpen size={19} />{t('届いた物')}</a>
      </nav>
      <section className={styles.recent}>
        <h2>{t('この端末の会話')}</h2>
        {chats.filter(item => item.title && item.title !== '新しい相談').slice(0, 7).map(item =>
          <button key={item.id} type="button" aria-current={item.id === chat?.id ? 'page' : undefined} disabled={coachingDisabled}
            onClick={() => void choose(item.id)}>
            <MessageCircle size={16} aria-hidden="true" /><span>{item.title}</span>
          </button>)}
        {!chats.some(item => item.title && item.title !== '新しい相談') && <small>{locale === 'ja' ? '相談の履歴がここに残ります。' : t('履歴はこの端末に保存・返答はクラウドで生成')}</small>}
      </section>
    </>}
    {buildLanding && reactions}
    {buildLanding && !chat?.assist ? roleTable : null}
    {geneOpen && <NoahGeneMerge />}
    <a href="/noah/contests">{t('コンテストを見る')}</a>
    <a href="https://github.com/iceiceice999/rock/blob/main/codex/tasks/322-avokado-adoption.md#使い方" target="_blank" rel="noreferrer" data-eve-workshop>{t('制作・読み上げ・学習・事前確認の開き方（端末の中だけで使えます）')}</a>
  </details>;
  return <section id="eve-compose" className={styles.consultation} data-eve-build-home={buildLanding ? '' : undefined} aria-label="Eve">
    {!buildLanding && <div className={styles.studioBar}>
      <strong>Eve</strong>
      {latest && <button type="button" onClick={()=>document.getElementById('eve-imported-'+latest.id)?.focus()}>{t('最新の設計へ')}</button>}
      {utilities}
    </div>}
    {buildLanding && importOpen && utilities}
    {importOpen && !browserBlocksCloud && <form id="eve-design-import" className={styles.composer + " " + styles.importDesign} onSubmit={event => {
      event.preventDefault();
      if (ready && designText.trim() && designText.length <= designTextLimit) void importDesign(organizeDesignText);
    }}>
      <label htmlFor="eve-design-text">{t('設計案を貼り付ける')}</label>
      <textarea id="eve-design-text" rows={5} maxLength={designTextLimit} value={designText} disabled={busy} aria-describedby="eve-design-help"
        placeholder={t('Agentに渡すもの、作ってほしい成果、手順など')} onChange={event => setDesignText(event.target.value)} />
      <p id="eve-design-help" className={styles.note}>{t('文章をNoahの無料クラウドに送って設計案に整理します。設計案はビルド前に確認できます。')}</p>
      {error && <p role="alert" className={styles.error}>{t(error)}</p>}
      <NoahNeuronsOutText refusal={neurons.refusal} place="import" />
      <div>
        <NoahNeuronSlap refusal={neurons.refusal} place="import"><button className={styles.primary} type="submit" disabled={!ready || busy || trialBusy || !!storageError || !designText.trim()}>{t('設計案に整理する')}</button></NoahNeuronSlap>
        <button type="button" disabled={busy || trialBusy || !!storageError} onClick={() => importFile.current?.click()}>{t('書き出したJSONを選ぶ')}</button>
      </div>
    </form>}
    {publicTry && <EvePublicTry key={publicTry} tryKey={publicTry} currentDraft={draft} draftWasEdited={editedDraft !== null}
      onHandoff={value => {
        if (storageError || draft.trim() || editedDraft !== null) return false;
        editDraft(value);
        requestAnimationFrame(() => question.current?.focus());
        return true;
      }} />}
    {!buildLanding && !latest && reactions}
    {buildLanding && <div className={`${wish.heroHead} ${styles.buildHead}`}>
      <span className={styles.eveStage} data-eve-listening={voiceState === 'listening' ? '' : undefined}><NoahEveFigure label="Eve" /><EveThread shape={thread} moving={busy} /><span className={styles.voiceMotion} aria-hidden="true" /></span>
      <h1 aria-live="polite">{voiceState === 'listening' ? t('聞いています') : chat?.assist ? 'どんなAgentを作る？' : 'what do u want'}</h1>
      <p hidden={voiceState === 'listening'}>{locale === 'ja' ? (chat?.assist ? '任せたい仕事を、いつもの言葉で教えてください。' : '書いても、話しても。Eveに相談してみよう。') : t(chat?.assist ? '作りたい物を書くと、Eveが設計して、一緒に仕上げます。' : '聞けば、その場で答えます。作りたい時は「Agentを作る」を選びます。')}</p>
    </div>}
    {!buildLanding && !chat?.messages.length && <div className={styles.intro}>
      <h2>{t('どんなAgentを作りますか？')}</h2>
      <p>{t('いつも手間がかかることを一つ教えてください。何を渡し、何を受け取りたいかを一緒に決めます。')}</p>
    </div>}
    <div className={styles.messages} aria-label={t('Eveとの会話')}>
      {actionPanel}
      {chat?.messages.map((message, at) => <article key={message.id} className={message.role === 'user' ? styles.user : styles.answer}>
        <strong>{message.role === 'user' ? t('あなた') : message.pcModel ? 'Eve · ' + pcName(message.pcModel) : 'Eve'}</strong>{message.role === 'assistant' && message.webModel && <small> · {message.webModel}</small>}<p>{message.content}</p>
        {message.role === 'assistant' && !message.plan && !!message.content && <details className={styles.fold}><summary>{t('この文を外へ出す')}</summary>
          <EveSourcedDraftView answer={message.content} handed={chat.messages.slice(0, at).filter(item => item.role === 'user').map(item => item.content).join('\n')} />
        </details>}
        {message.role === 'assistant' && !message.plan && chat.assist && <EveNoPlanRecovery initialGoal={eveNoPlanGoal(chat.messages, at)} localOnly={browserLocal}
          disabled={busy || trialBusy || !!storageError} onRecover={recoverNoPlan} />}
        {message.plan && <div className={styles.plan} data-eve-proposal>
          <h3 id={'eve-imported-' + message.id} tabIndex={-1}>{message.plan.name}</h3><p>{message.plan.summary}</p>
          {/* 1 回押しで作っている間は、進み方の印を 1 組だけにする（R-eve-search-to-build-10）。下の 4 つの印（聞く・確かめ方・部品・作って試す）が出ている間は、ここの並びを出さない。 */}
          {!tap && <div className={styles.stages} aria-label={t('開発の流れ')}>
            {['相談','設計','接続','テスト','Build','稼働'].map((stageName,index)=><span key={stageName}
              aria-current={index===(reviewed===message.id||buildingId===message.id?4:testing===message.id?3:message.plan?.steps.some(s=>s.agentId)?2:1)?'step':undefined}>{t(stageName)}</span>)}
          </div>}
          <p className={styles.next}>{t(reviewed===message.id?'次は、採用したモデルで自分用Agentを作りましょう。': testing===message.id?
            '入力例を確認して、出力が合格条件に合うか試しましょう。':message.plan.steps.some(s=>s.agentId)?
            '接続候補を確認しましょう。文章だけなら先に試せます。':'まず入力例で試し、期待どおりか確認しましょう。')}</p>
          <details className={styles.fold} open={!!chat.assist && latest?.id === message.id}><summary>{t('設計の詳細と合格条件')}</summary>
          <AgentPlanDetails plan={message.plan} />
          <p className={styles.note}>{t('自分用Agentは、この設計を使って文章の整理や計画の下書きを作ります。実行先はNoahの無料クラウドです。外部サービスを使う工程には別途接続が必要です。')}</p>
          </details>
          {!!message.plan.hands?.length && <p data-eve-hands="">{t('この Agent が持つ手')}: {message.plan.hands.filter(isHandName).map(h=>`${t(NOAH_HAND_LEDGER[h].label)}（${t(NOAH_HAND_LEDGER[h].summary)}）`).join(' ')}</p>}
          {!!message.plan.hands?.length && Object.values(NOAH_HAND_LEDGER).some(h=>h.status==='planned') && <p data-eve-hands-planned="">{t('予定（まだ使えません）')}: {Object.values(NOAH_HAND_LEDGER).filter(h=>h.status==='planned').map(h=>t(h.label)).join('・')}</p>}
          {!!message.plannedHands?.length && <p data-eve-planned-hands="">{t('予定の手（まだつながっていないので、この設計には入れていません）')}: {message.plannedHands.filter(isHandName).map(h=>t(NOAH_HAND_LEDGER[h].label)).join('・')}</p>}
          <details className={styles.fold}><summary>{t('工程と接続先')} · {message.plan.steps.length}</summary>
          <ol>{message.plan.steps.map((step, i) => <li key={i}><strong>{step.role}</strong><p>{step.output}</p>
            {step.agentId ? <a href={eveCandidateHref(step.agentId)}>{message.candidates?.find(item => item.id === step.agentId)?.name ?? t('候補のAgentを確認')}</a> : <span>{t('新しく開発する部分')}</span>}
          </li>)}</ol>
          {/* 棚は、本人がビルド用のモデルを選んだ時は使わない（lib/noah-personal-agents.ts）。その時は、今の標準のまま。 */}
          <EveStepEngines plan={message.plan} owner={runModelFor(message.id)} shelf={modelForDesign(message.id) ? undefined : shelf} />
          <p className={styles.note}>{t('設計案です。Agent同士の接続や動作は、まだ確認していません。')}</p>
          <button type="button" disabled={busy} onClick={()=>suggest('「'+message.plan!.name+'」の入力元と必要な接続先を確認し、未接続でも試せる工程を提案してください。')}>{t('必要な接続をEveに相談')}</button>
          </details>
          {!browserBlocksCloud && <>
          <BuildModelPicker openTimeline={() => void openTimeline(message.id)} id={message.id} selected={modelForDesign(message.id)} directory={directory} device={device} cloudReady={ready}
            disabled={busy || trialBusy || !!storageError} onChange={model => { setPendingTools(undefined); setBuildModels(current => ({ ...current, [message.id]: model })); }} />
          {/* 標準候補は、クラウドが自動のビルドで先に例題を試すモデル（services/noah-cloud-agents/eve-chat.mjs と同じ並びの先頭）。 */}
          {chat.assist && !modelForDesign(message.id) && !isDeviceHost() && <div className={styles.note}>
            {t('手順づくり')} · {t('自動選択')} · {t(workloadNames[eveChatWorkload(message.plan)])} · {t('標準候補')} {eveCloudModelName(eveWebStepCandidates(eveChatWorkload(message.plan))[0]?.model ?? '')}
          </div>}
          <small className={styles.note}>{t('実行先')} · {runModelFor(message.id) ? buildModelNames[runModelFor(message.id)!] : t('無料クラウド（標準）')}</small>
          {testing===message.id && <EveTrial onPending={setTrialBusy} key={message.id} owner={chat.owner} plan={message.plan} selected={runModelFor(message.id)}
            disabled={busy||!!storageError||confirmation} onSelect={model=>setRunModels(old=>({...old,[message.id]:model}))}
            onDraft={suggest} onReview={ok=>setReviewed(ok?message.id:undefined)} onUsage={row=>void noteUsage(message.id,row)}/>}
          <EvePainAdviceNote route={painAdvice.routeFor(message.id)} />
          {ownerScope === chat.owner && !madeElsewhere && <EveActionGap key={chat.owner + ':' + chat.id + ':' + message.id}
            plan={message.plan} owner={chat.owner} disabled={busy || trialBusy || !!storageError || confirmation}
            allowed={() => current.current?.owner === chat.owner && current.current.id === chat.id && inside.allowsCloud()} />}
          <div className={styles.actions}>
            <button type="button" className={testing!==message.id && reviewed!==message.id ? styles.primary : undefined} aria-expanded={testing===message.id} disabled={busy||trialBusy} onClick={()=>setTesting(testing===message.id?undefined:message.id)}>{t(testing===message.id?'試運転を閉じる':'試してみる')}</button>
            {buildAction(message.id, message.plan)}
          </div>
          {latest?.id===message.id && reactions}
          {buildingId === message.id && <output className={styles.note}>{t('EveがAgentをビルド中…')}</output>}
          <details className={styles.fold}><summary>{t('端末で試す・掲載用に保存')}</summary>
          <EveParticipantRun key={message.participantRequestId ?? message.id} plan={message.plan} candidates={message.candidates ?? []} owner={chat.owner} requestId={message.participantRequestId ?? message.id}
            newRunDisabled={madeElsewhere} onNewRun={() => {
              const active = current.current;
              if (!active || active.id !== chat.id || active.owner !== chat.owner || madeElsewhere || storageError) return;
              const participantRequestId = crypto.randomUUID();
              void persist({ ...active, messages: active.messages.map(item => item.id === message.id ? { ...item, participantRequestId } : item) });
            }} />
          <button type="button" disabled={busy} onClick={() => void savePlan(message.plan!, message.candidates ?? [])}>{t('設計案をNoahの下書きに保存')}</button>
          <p className={styles.note}>{t('この設計案だけをクラウドに保存し、コード・接続先の設定へ進みます。会話履歴は送りません。')}</p>
          </details>
          <EveDesignUsageLine messages={chat.messages} designId={message.id} />
          </>}
        </div>}
        {message.id === earnPhrase && <EveEarnInChat sendId={message.id} />}
        {message.id === earnPhrase && creator.ready && <EveEarnWorks openWorks={()=>creator.open()} />}
      </article>)}
    </div>
    {tap && <span className={styles.eveStage}><EveThread shape={thread} moving={tap.state === 'running' && tap.done < 4} agent={tapBorn} /></span>}
    {tap && (!browserBlocksCloud || inside.state === 'checking') && <EveOneTapProgress view={tap} since={tapStart} kept={tapKept} owner={ownerScope} advice={!!latest && !!painAdvice.routeFor(latest.id)} refusal={composerRefusal} disabled={browserBlocksCloud || busy || !!storageError} onNext={tapNext} />}
    {busy && !tap && <output className={`${styles.note} ${styles.thinking}`}><EveThread shape={thread} moving />{t(chat?.assist ? 'Eveが設計を検討しています…' : 'Eveが考えています…')}</output>}
    {storageError && <p role="alert" className={styles.error}>{t(storageError)}</p>}
    {(!importOpen || browserBlocksCloud) && error && (!browserLocal || error !== 'Eveのクラウドは準備中です。') && <p role="alert" className={styles.error}>{t(error)}</p>}
    {pcWaiting && <button type="button" onClick={() => pcStop.current?.abort()}>応答待ちを中止</button>}
    {chat && pcWindow?.id === chat.id && <PcDialog key={chat.owner + chat.id} owner={chat.owner} link={pc} selected={chat.pcModel}
      ready={(link, model) => {
        if (current.current?.id !== chat.id || current.current.owner !== link.owner) return;
        setConnection(link);
        setError('');
        if (pcWindow.intent === 'send' && model === chat.pcModel) setPcWindow({ id: chat.id, review: pcContext(chat, draft) });
        else {
          setPcWindow(undefined);
          if (model !== chat.pcModel) void persist({ ...chat, draft, pcModel: model });
        }
      }}
      connect={setConnection} close={() => setPcWindow(undefined)} review={pcWindow.review}
      submit={() => { if (pcWindow.review) void sendToPc(pcWindow.review); }}
      choose={model => {
        setPcWindow(undefined);
        setError('');
        void persist({ ...chat, draft, pcModel: model });
      }} />}
    {toolOptions()}
    {chat && !importOpen && !confirmation && !tap && <EveWorkChoices key={chat.id + chat.owner}
      draft={draft} previous={chat.messages.findLast(message => message.role === 'user')?.content ?? ''}
      disabled={coachingDisabled} append={text => {
        if (current.current?.owner !== chat.owner || current.current?.id !== chat.id || coachingDisabled) return;
        const combined = draft.trim() ? draft + '\n' + text : text;
        if (combined.length > 3000) { setError(t('下書きが長いため追記できません。入力欄を短くしてください。')); return; }
        editDraft(combined);
        void persist({ ...current.current, draft: combined, assist: true });
        question.current?.focus();
      }} />}
    {coaching}
    {buildHome && !importOpen && !confirmation && chat?.owner && <EveEleven key={'eleven:' + chat.owner} owner={chat.owner} inside={inside} />}
    {buildHome && !importOpen && !confirmation && <EveSocialActions disabled={!chat || coachingDisabled} onDraft={(instruction, choices) => {
      if (!chat || coachingDisabled) return;
      const prior = choices.find(choice => draft.startsWith(choice + '\n'));
      const combined = instruction + '\n' + (prior ? draft.slice(prior.length + 1) : draft);
      if (combined.length > 3000) { setError(t('下書きが長いため追記できません。入力欄を短くしてください。')); return; }
      editDraft(combined);
      if (chat.assist) void persist({ ...chat, draft: combined, assist: false });
      question.current?.focus();
    }}>{cloudWork.trigger}</EveSocialActions>}
    {buildHome && !importOpen && !confirmation && !browserBlocksCloud && cloudWork.panel}
    {!browserBlocksCloud && webModels.offer && chat && <div className={styles.confirm}>
      <p>{t('この PC でログイン中の Codex・Claude Code を相談の自動選択に加えます。今回入力した文だけを選んだサービスに送り、契約の利用枠を使います。')}</p>
      <button type="button" disabled={busy || webModels.waiting} onClick={() => void webModels.pair()}>{t('このタブで連携する')}</button>
      <button type="button" disabled={busy} onClick={webModels.stop}>{t('キャンセル')}</button>
    </div>}
    {webModels.notice && <p role="alert" className={styles.error}>{t(webModels.notice)}</p>}
    {chat && liveKey && <EveVoiceConversation takeIdea={creator.takeIdea} key={liveKey} chat={chat} local={browserLocal}
      open={liveChat === liveKey} close={()=>setLiveChat('')} busy={busy} disabled={liveDisabled}
      pc={!browserLocal && chat.pcModel ? {
        model: chat.pcModel, connected: !!pc?.models.includes(chat.pcModel),
        reconnect: () => setPcWindow({ id: chat.id, intent: 'resume' }),
        send: (review, text) => sendToPc(review, { chat, text }),
        cancel: pcWaiting ? () => pcStop.current?.abort() : undefined,
      } : undefined}
      confirmation={confirmation} confirm={async ()=>(await send(true))?.message} edit={editAgain} error={storageError || error}
      buildChoice={id=>{
        const model=modelForDesign(id), runModel=runModelFor(id);
        if (model !== undefined && !isEveCloudBuildModel(model)) return null;
        return {separateTrial:!oneTap.open,buildModel:model,runModel,label:'作成　'+(model ? buildModelNames[model] : 'クラウド自動選択')+' ／ 試運転　'+(runModel ? buildModelNames[runModel] : '標準クラウド')};
      }}
      recordBuild={(design,id,build)=>void noteUsage(design.id, eveBuildUsage({id,model:build?.model,plan:design.plan,instructions:build?.instructions,named:modelForDesign(design.id)!==undefined}))}
      ask={async (text,design) => {
        if (liveDisabled || busy || chat.id !== current.current?.id || chat.owner !== current.current.owner) return;
        if (browserLocal) return sendInside(text,design);
        if (!chat.pcModel && !current.current.pcModel && inside.allowsCloud()) {
          const reply = await send(false, undefined, text, design);
          return reply?.confirm ? 'confirm' : reply?.message;
        }
      }} />}
    {painHandoff && <section className={styles.confirm} aria-live="polite">
      <p>痛み入口の文を受け取りました。入力欄へ入れますか？</p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={applyPainHandoff}>入力欄に入れる</button>
        <button type="button" className={styles.secondary} onClick={() => { setPainHandoff(null); setPainHandoffNotice(''); }}>使わない</button>
      </div>
    </section>}
    {painHandoffNotice && <output className={styles.note} aria-live="polite">{painHandoffNotice}</output>}
    {confirmation ? <div className={styles.confirm}><p>{t('この相談をクラウドへ送信してよいですか？')}</p><button type="button" disabled={busy} onClick={confirmSend}>{t('確認して送信')}</button><button type="button" disabled={busy} onClick={editAgain}>{t('編集に戻る')}</button></div> :
    <form data-agent-mode={chat?.assist || undefined} className={buildLanding ? `${wish.form} ${styles.buildComposer}` : styles.composer} onSubmit={event => { event.preventDefault(); submitDraft(); }}>
      <label className={styles.srOnly} htmlFor="eve-question">{t('Eveに相談する')}</label>
      <div className={buildLanding ? wish.field + " " + styles.well : styles.conversationField}>
        {chat?.assist && <EveBuildMark rtl={locale === 'ar'} />}
        {chat && !latest && !browserBlocksCloud && <BuildModelPicker extras={<>{pcChoice}{webLinks}{attachments}{voiceSettings}<a href="/noah/engineering?personal=list">{t('自分用Agentを開く')}</a></>} openTimeline={() => void openTimeline()} id={`composer-${chat.id}`} selected={conversationModel}
          directory={directory} device={device} cloudReady={ready} disabled={busy || madeElsewhere || !!storageError} compact
          onChange={model => { setPendingTools(undefined); setConversationModels(previous => ({ ...previous, [chat.id]: model })); }} />}
        {!buildLanding && latest && !browserBlocksCloud && <div className={styles.quick}>
          <button type="button" aria-label={t('ファイル・モデル・Agentを追加')} popoverTarget="eve-add"><Plus size={20}/></button>
          <div className={styles.modelPanel} popover="auto" id="eve-add">
            {pcChoice}
            {attachments}
            {voiceSettings}
            {webLinks}
            <button type="button" className={styles.modelOption} disabled={madeElsewhere} onClick={()=>void openTimeline(latest.id)}>{t('モデルを繋ぐ')}</button>
            <button type="button" className={styles.modelOption} popoverTarget={'eve-build-model-'+latest.id}>{t('LLM・MCPを選ぶ')}</button>
            <a href="/noah/engineering?personal=list">{t('自分用Agentを開く')}</a>
          </div>
          <button type="button" popoverTarget={'eve-build-model-'+latest.id}>{modelForDesign(latest.id)?choiceLabel(modelForDesign(latest.id)!):t('自動選択')} <ChevronDown size={15}/></button>
        </div>}
        <textarea ref={question} id="eve-question" rows={2} maxLength={3000} value={draft} disabled={localBlocked || busy || voiceState !== 'idle'}
          onKeyDown={event => {
            if ((!buildLanding && !event.metaKey && !event.ctrlKey) || event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }} placeholder={locale === 'ja' && !chat?.assist ? (buildLanding ? 'Eveに相談する…' : '続きを入力…') : t(chat?.assist && !chat.messages.length ? '例：会議メモから担当者と期限の一覧を作りたい' : 'やりたいこと、変えたいところを書いてください')} onChange={event => editDraft(event.target.value)} onBlur={() => {
            if (current.current && editedDraft !== null && !busy && !storageError && !madeElsewhere) void persist({ ...current.current, draft });
          }} />
        <>
          {voiceState === 'listening' && <VoiceCountdown />}
          <button type="button" className={styles.liveTrigger} aria-label={locale === 'ja' ? 'ボイスモード' : 'Voice mode'} aria-haspopup="dialog"
            title={chat?.pcModel && !browserLocal ? '選択中のPCは、送る前に内容の確認が必要です。' : 'ボイスモード'}
            disabled={liveBlocked || busy} onClick={()=>{if (liveKey) { clearReview(); setVoiceOptions(false); setLiveChat(liveKey); }}}>
            <AudioLines size={20} aria-hidden/><span>{locale === 'ja' ? 'ボイスモード' : 'Voice'}</span>
          </button>
          <button type="button" className={styles.audioSetup} hidden={voiceState === 'listening'} disabled={voiceState !== 'idle'} aria-label={t('音声入力の設定')} title={t('音声入力の設定')} aria-expanded={voiceOptions}
            onClick={() => { if (!voiceOptions) currentVoiceSettings(); setVoiceOptions(!voiceOptions); }}>
            <SlidersHorizontal size={18} aria-hidden="true" />
          </button>
          <button type="button" className={wish.mic} data-eve-voice disabled={browserBlocksCloud || (voiceState === 'idle' && (busy || trialBusy))} onClick={() => void toggleVoice()} aria-pressed={voiceState === 'listening'} aria-label={t(voiceState === 'listening' ? '聞くのを止める' : voiceState === 'idle' ? '声で言う' : '中止')}>
            {voiceState !== 'idle' ? <Square size={18} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
            {buildLanding && locale === "ja" && <span>{voiceState === "idle" ? "声で言う" : voiceState === "listening" ? "停止" : "中止"}</span>}
          </button>
          {buildLanding && <NoahNeuronSlap refusal={composerRefusal} place="send"><button className={wish.go} type="submit" aria-label={t('相談を送信')} disabled={!composerReady || !draft.trim() || busy || trialBusy || voiceState !== 'idle' || !!storageError}><ArrowUp size={20} aria-hidden="true" /></button></NoahNeuronSlap>}
        </>
      </div>
      {chat?.pcModel && !tap && !browserBlocksCloud && <button type="button" className={styles.pcBadge} disabled={busy || trialBusy}
        onClick={() => setPcWindow({ id: chat.id, intent: 'resume' })}>相談 · {pcName(chat.pcModel)}{!pc?.models.includes(chat.pcModel) && '（再接続）'}<ChevronDown size={16} /></button>}
      {!latest && conversationModel && <output className={styles.composerModelChoice}>{t('ビルド用LLM')} · {choiceLabel(conversationModel)}</output>}
      {voiceState === 'listening' && levels.length > 0 && <div className={styles.monitor}>
        <span aria-hidden="true">{levels.map((value, index) => <i key={index} style={{ transform: 'scaleY(' + Math.max(.08, value) + ')' }} />)}</span>
        {levels.length === 32 && !levels.some(Boolean) && <strong>{locale === 'ja' ? '音が届いていません。マイクを確認してください。' : t('マイクを使えません。接続と入力設定を確認してください。')}</strong>}
      </div>}
      {voiceNotice && <output className={wish.notice}>{t(voiceNotice)}{voiceProgress !== null ? ` ${voiceProgress}%` : ''}</output>}
      {review && draft === review.original && <section className={styles.voiceOptions} aria-live="polite">
        <p>{t(review.notice)}</p>
        {review.candidate && <p dir="auto"><strong>{review.candidate}</strong></p>}
        <div>
          {review.edited && <button type="button" onClick={() => {
            if (!review.edited || draft !== review.original) return;
            const { cursor, value } = review.edited;
            editDraft(value);
            requestAnimationFrame(() => { question.current?.focus(); question.current?.setSelectionRange?.(cursor, cursor); });
          }}>{t('候補を使う')}</button>}
          <button type="button" onClick={clearReview}>{t(review.candidate ? '原文のまま' : review.notice === '文脈を確認中…' ? '確認を中止' : '閉じる')}</button>
        </div>
      </section>}
      {voiceReload && <button type="button" disabled={!chat || !!storageError} onClick={async () => {
        if (current.current && await persist({ ...current.current, draft })) window.location.assign(eveChatHref(window.location.href, current.current.id));
      }}>{t('下書きを保存して開き直す')}</button>}
      {voiceState === 'idle' && voiceOptions && <section className={styles.voiceOptions} aria-label={t('音声入力の設定')}>
        <label>{t('「Eveに話す」で聞き取りを開始')}
          <input type="checkbox" checked={quickVoice} onChange={event => {
            const value = event.target.checked ? 'on' : 'off';
            storeVoicePreference(EVE_VOICE_LAUNCH_KEY, value);
            const saved = voicePreference(EVE_VOICE_LAUNCH_KEY, '') === value;
            setQuickVoice(voicePreference(EVE_VOICE_LAUNCH_KEY, '') === 'on');
            if (!saved) setVoiceNotice(t('この端末に設定を保存できません。'));
          }} />
        </label>
        <p>{t('通常のEveはマイクを開きません。ウィジェットやショートカットから端末内認識を開始します。始まらない時は「声で言う」を押してください。')}</p>
        <details><summary>{t('ショートカット用URL')}</summary>
          <p>{t('このブラウザで設定をオンにし、次のURLをiPhoneのアクションボタンやAndroidのショートカットに登録します。')}</p>
          <p>{typeof window !== 'undefined' && window.location.origin}{EVE_VOICE_HREF}</p>
          <button type="button" onClick={async event => {
            const text = event.currentTarget.previousElementSibling;
            try {
              await navigator.clipboard.writeText(window.location.origin + EVE_VOICE_HREF);
              setShortcutCopied(true);
            } catch {
              if (text) window.getSelection()?.selectAllChildren(text);
            }
          }}>{t(shortcutCopied ? 'コピーしました' : 'コピー')}</button>
        </details>
        <p>{t('音声入力はWhisperが言語を自動判定して端末内で行います。APIキーは不要です。初回だけ約1.1GBをダウンロードします。')}</p>
        <label>{locale === 'ja' ? 'マイク' : 'Microphone'} <select value={inputId} onChange={event => setInputId(event.target.value)}>
          <option value="">{locale === 'ja' ? '端末の既定のマイク' : 'Default'}</option>
          {inputDevices.map((d, index) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Mic ' + (index + 1)}</option>)}
        </select></label>
        <p>{t('文脈補正は、前後の文章を手がかりに端末内で修正候補を出します。採用するまで原文は変わりません。')}</p>
        <div>{useContext
          ? <button type="button" onClick={() => {
            clearReview(); storeVoicePreference(EVE_CONTEXT_KEY, 'off'); setUseContext(false);
          }}>{t('文脈補正をオフにする')}</button>
          : <button type="button" onClick={() => void prepareVoiceContext()}>{t('文脈補正を準備する')} · Qwen3 (630 MB)</button>}
        </div>
        <button type="button" onClick={() => setVoiceOptions(false)}>{t('閉じる')}</button>
      </section>}
      {!buildLanding && <NoahNeuronSlap refusal={composerRefusal} place="send"><button className={styles.primary} type="submit" disabled={!composerReady || !draft.trim() || busy || trialBusy || voiceState !== 'idle' || !!storageError || (chat?.messages.length ?? 0) >= 100}><ArrowUp size={18} />{t('相談を送信')}</button></NoahNeuronSlap>}
      {!browserBlocksCloud && <NoahNeuronsLeft gate={neurons} />}
      <NoahNeuronsOutText refusal={composerRefusal} place="send" />
      {buildLanding && !draft.trim() && !voiceOptions && !chat?.assist && <ul className={`${wish.chips} ${styles.buildExamples}`} aria-label={t('相談の例')}>
        {gameEntry && <li>{gameEntry}</li>}
        <li>{storyEntry}</li>
        {examples.map((example, index) => {
          const Icon = starterIcons[index];
          return <li key={example}><button type="button" title={t(example)} disabled={busy || voiceState !== 'idle'} onClick={() => { editDraft(t(example)); question.current?.focus(); }}><Icon size={17} aria-hidden="true" />{locale === "ja" ? starterTitles[index] : t(example)}</button></li>; })}
      </ul>}
    </form>}
    <EveInBrowserSwitch inside={inside} disabled={localWorkBusy || busy || trialBusy || confirmation || voiceState !== 'idle'} onExtract={setLocalExtracting} />
    {browserLocal && chat && <EveBrowserWork key={JSON.stringify([chat.owner, chat.id])} scope={JSON.stringify([chat.owner, chat.id])}
      request={draft} edit={editDraft} eve={inside.eve} reset={inside.reset} onBusy={setLocalWorkBusy}
      disabled={localExtracting || busy || trialBusy || confirmation || voiceState !== 'idle' || !!storageError} />}
    {buildLanding && agentTools}
    {(!buildLanding && !!chat?.messages.length || !!chat?.assist || (buildLanding && !!draft.trim())) && !importOpen && !voiceOptions && <div className={styles.examples}>{gameEntry}{storyEntry}</div>}
    {buildLanding && !importOpen && <div className={styles.buildUtilities}>{utilities}</div>}
    {!buildLanding && !chat?.assist && !chat?.messages.length && <div className={styles.examples}>{gameEntry}{storyEntry}{examples.map(example => <button key={example} type="button" disabled={busy} onClick={() => editDraft(t(example))}>{t(example)}</button>)}</div>}
    {(chat?.messages.length ?? 0) >= 100 && <output>{t('この会話は長くなりました。書き出して、新しい相談を始めてください。')}</output>}
    {!buildLanding && (!coaching || !chat?.assist) ? roleTable : null}
    <details className={styles.privacy}><summary>{browserBlocksCloud ? t('履歴も返答も、この端末の中だけ') : chat?.pcModel ? '履歴はこの端末に保存・相談は選択したPCのモデルへ' : t('履歴はこの端末に保存・返答はクラウドで生成')}</summary>
      <p>{t('会話履歴はこのブラウザーのIndexedDBに保存します。ブラウザーのデータを消すと失われるため、書き出して保管できます。別の端末には同期しません。')}</p>
      {!browserBlocksCloud && <>
        <p>{t('直近の会話を必要な範囲で送信します（最大10発言）。古い条件を引き継ぎたいときは、もう一度伝えてください。')}</p>
        <p>{t('送信内容は返答生成のためCloudflareへ渡します。Noahには新しい相談の本文・返答を保存しません。利用量と受付記録は上限管理のため保存します。以前の相談履歴は変更しません。')}</p>
        <a href="https://developers.cloudflare.com/workers-ai/platform/data-usage/">{t('計算を行う提供元のデータの扱い')}</a>
      </>}
    </details>
  </section>;
}
