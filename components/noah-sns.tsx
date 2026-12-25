'use client';
/**
 * SNS の自動の返事（task 231 の手順 7。設計は docs/services/noah-sns-extension.md）。
 * つなぐ → 型から選ぶ → ルールを作る（1 行の文・欄・相手に届く形の見本）→ 試す → 動かす → 一覧で止める・続ける → 記録を見る。
 * 他の人のコメントや DM の本文は、記録に出さない（保存もしていない）。押す所は 44px 以上。結果は aria-live で知らせる。
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AtSign, Bell, CalendarClock, Camera, Check, ChevronLeft, CircleAlert, Clock, FlaskConical, Hash, History, Inbox, Link2, Mail, MessageCircle,
  MessageSquareReply, MessagesSquare, MonitorPlay, Moon, Music2, Pause, Play, Plus, Power, RotateCcw, Send, ShieldCheck, Trash2, X,
} from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import { engineeringEveHref } from '@/lib/noah-engineering-eve';
import { noahMakeEntryAnswer } from '@/lib/noah-make-entry';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { noahSnsPostProblem, noahSnsPostTargets, requireNoahSnsPost, NOAH_SNS_POST_CONFIRMATION, NOAH_SNS_POST_UNCHECKED, NOAH_SNS_POST_STATE_LABELS, type NoahSnsPostContent, type NoahSnsPostState } from '@/lib/noah-sns-post-draft';
import { noahSnsSentSummary, noahSnsStage, noahSnsUsable, NOAH_SNS_STAGE_STEPS, type NoahSnsAlternative, type NoahSnsBlockKind } from '@/lib/noah-sns-stages';
import { noahSnsAgentSpec, type NoahSnsAgent } from '@/lib/noah-sns-agent';
import {
  noahSnsBlankSpec, noahSnsEveDraft, noahSnsEveRequest, noahSnsTemplateSpec, noahSnsWishDraft, noahSnsWishNext, noahSnsWishPlan, noahSnsWishTriesOnOpen, NOAH_SNS_SAMPLE_LINK,
  type NoahSnsCardId, type NoahSnsWishGap, type NoahSnsWishNext, type NoahSnsWishPlan,
} from '@/lib/noah-sns-wish';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import type { NoahMakeOnMissAnswer } from '@/lib/noah-make-on-miss';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import {
  validateNoahSnsRule, renderNoahSnsFixed, noahSnsTextProblem, GUARD_MESSAGES, noahSnsReplyLength, noahSnsBytes, noahSnsDisclosure, NOAH_SNS_AGENT_WAITING, NOAH_SNS_CONFIRMATION, NOAH_SNS_LIMITS,
  type NoahSnsAction, type NoahSnsCapabilities, type NoahSnsEventKind, type NoahSnsProvider, type NoahSnsRuleSpec, type NoahSnsSendAction,
} from '@/lib/noah-sns-core';
import { noahSnsProviderText, noahXRuleProblem } from '@/lib/noah-sns-x-policy';
import styles from './noah-sns.module.css';

type T = (source: string, values?: Record<string, string | number>) => string;
type ProviderView = { provider: NoahSnsProvider; label: string; can: string; status: 'ready' | 'setup' | 'coming'; note: string | null; waiting: string | null; block: NoahSnsBlockKind | null; alternative: NoahSnsAlternative; triggers: NoahSnsEventKind[]; actions: NoahSnsSendAction[]; replyMaxChars: number | null; dmMaxBytes: number | null; replyAllowsLinks: boolean; aiReplyAllowed?: boolean; posting?: { maxChars: number; weight?: 'x' | 'threads'; maxImages: number; scope: string } | null };
type AccountView = { provider: NoahSnsProvider; accountId: string; username: string; status: 'active' | 'error' | 'revoked'; sending: 'on' | 'off'; selfTest: boolean; errorCode: string | null; scopes: string[]; revision: number };
type RuleView = { id: string; provider: NoahSnsProvider; accountId: string; spec: NoahSnsRuleSpec; state: 'draft' | 'approved' | 'paused' | 'stopped' | 'expired'; pauseReason: string | null; snapshotSha256: string; expiresAt: number | null; sentToday: number; renewable: boolean; revision: number };
type EventView = { id: string; provider: NoahSnsProvider; kind: NoahSnsEventKind; ruleId: string | null; status: string; skipReason: string | null; sentReplyText: string | null; sentDmText: string | null; replyExternalId: string | null; dmExternalId: string | null; inboxRef: string | null; errorCode: string | null; receivedAt: number; processedAt: number | null; occurredAt: number };
type Data = { status: 'loading' | 'ready' | 'error'; signedIn: boolean; available: boolean; modelAvailable: boolean; agentWriter: boolean; providers: ProviderView[]; accounts: AccountView[]; rules: RuleView[]; events: EventView[]; waiting?: number; ownerScope: string | null };
type Editing = { ruleId: string | null; revision: number | null; provider: NoahSnsProvider; accountId: string; spec: NoahSnsRuleSpec; note: string | null; wasApproved: boolean; /** 開く時に、画面が済ませた試しの結果。 */ preview?: PreviewResult | null };
/** Agent の詳細の「SNS で使う」から来た時の、その Agent。 */
type AgentStart = { agent: NoahSnsAgent; draft: RuleView | null } | { error: string };
type PostView = NoahSnsPostContent & { id: string; state: NoahSnsPostState; reason: string | null; revision: number; snapshotSha256: string };
type PostsData = { status: 'loading' | 'open' | 'closed' | 'error'; posts: PostView[] };
/** 予約投稿の欄。id は開いた時に 1 回だけ作る（送り直しても 1 件）。saved は、サーバーが整えて返した下書き。 */
type PostForm = { id: string; saved: PostView | null; provider: NoahSnsProvider | ''; accountId: string; body: string; localTime: string; timeZone: string };
type PreviewResult = { ok: boolean; matched?: boolean; outputs?: { which: NoahSnsSendAction; index: number | null; text: string; source: string; ok: boolean; reason: string | null }[]; message?: string; modelAvailable?: boolean };

const ICONS: Record<NoahSnsProvider, typeof Camera> = { instagram: Camera, threads: AtSign, x: MessagesSquare, youtube: MonitorPlay, tiktok: Music2, line: MessageCircle, mail: Mail, slack: Hash };
const KIND_LABEL: Record<NoahSnsEventKind, string> = { comment: 'コメント', reply: '返信', mention: '@ で呼ばれた', dm: 'DM', mail: 'メール', message: 'メッセージ' };
const ACTION_LABEL: Record<NoahSnsAction, string> = { reply: 'コメントに返す', dm: 'DM を送る', 'reply+dm': 'コメントに返して、DM を送る', inbox: '受け取り箱に入れる', notify: '自分に知らせる' };
const STATE_LABEL: Record<RuleView['state'], string> = { draft: '下書き', approved: '動いている', paused: '止めている', stopped: '止めた', expired: '期限切れ' };
const EVENT_LABEL: Record<string, string> = { received: '処理を待っている', sending: '送っている', no_account: 'つないでいない', no_rule: '当たるルールなし', skipped: '飛ばした', sent: '送った', inbox: '受け取り箱へ', notified: '知らせた', failed: '失敗した' };
const SKIP_LABEL: Record<string, string> = { stuck: '途中で止まった', self: '自分の出来事', 'account-off': '送信を止めていた', daily: '1 日の上限', actor: '同じ人への間隔', window: '返せる時間の外', guard: '守りに外れた', 'inbox-unavailable': '受け取り箱は準備中', 'notify-unavailable': '知らせは準備中', expired: '24 時間たった', unreadable: '読めなかった', budget: '運営の予算枠がいっぱい', quota: 'SNS の利用枠がいっぱい', 'opt-out': '相手が受け取りを止めた', 'x-policy': 'X の同意条件を満たしていない', 'model-silent': 'モデルから返事が無い', 'model-refused': 'モデルが断った', agent: '選んだ Agent を使えない', trust: '任せ方で止めた', 'trust-wait': '本人の許可を待っている', retry: '処理を待っている' };
const ERROR_PARAM: Record<string, string> = { signin: 'サインインしてから、つないでください。', 'setup-required': 'この SNS は、まだつなげません。札に理由があります。', denied: 'つなぐのをやめました。', state: '時間がたったので、もう一度つないでください。', taken: 'このアカウントは、別の Noah の利用者がつないでいます。', 'connect-failed': 'つなげませんでした。少し後で、もう一度お試しください。', unavailable: '今はつなげません。少し後で、もう一度お試しください。', 'unknown-provider': 'この SNS は、まだつなげません。札に理由があります。' };

const LINK_NOTE = '見本のリンクを、自分のリンクに替えてください。';
const GAP_LABEL: Record<NoahSnsWishGap, string> = { link: '送るリンク', hours: '返す時間（日本の時刻）' };
const GMAIL_SEND = 'https://www.googleapis.com/auth/gmail.send';
/** 押すと、選んだ SNS の欄が埋まった下書きが開く。下書きの中身は lib/noah-sns-wish.ts の noahSnsTemplateSpec が作る。 */
const TEMPLATES: { id: NoahSnsCardId; title: string; lead: string; Icon: typeof Camera; provider?: NoahSnsProvider; requiresScope?: string }[] = [
  { id: 'link-dm', title: 'コメントの言葉に、リンクを DM で送る', lead: '「詳しく」とコメントした人に、リンクを DM で届けます。', Icon: Link2 },
  { id: 'faq', title: 'よくある質問に返す', lead: '営業時間・場所・値段の質問に、決めた文で返します。', Icon: MessageSquareReply },
  { id: 'dm-ack', title: 'DM に、まず受け取りの返事をする', lead: 'DM が届いたら、すぐに受け取った事を伝えます。', Icon: Send },
  { id: 'comment-notify', title: 'コメントが来たら知らせる', lead: '投稿にコメントが付いた時に、Noah から知らせます。', Icon: Bell },
  { id: 'mention', title: '@ で呼ばれたら知らせる', lead: '自分が呼ばれた時に、Noah から知らせます。Threads・X・Slack で使えます。', Icon: AtSign },
  { id: 'inbox', title: '共有した投稿を、受け取り箱に入れる', lead: 'DM で共有した投稿を、あとで読めるように集めます。', Icon: Inbox },
  { id: 'after-hours', title: '営業時間の外に返す', lead: '夜や朝早くの DM に、返事の時間を伝えます。', Icon: Moon },
  { id: 'line-faq', provider: 'line', title: 'LINE のよくある質問に返す', lead: '公式アカウントに届いた質問へ、応答メッセージで返します。', Icon: MessageCircle },
  { id: 'mail-ack', provider: 'mail', title: 'メールに、まず受け取りの返事をする', lead: 'DMARC が確認できたメールに、まず受け取りの返事をします。', Icon: Mail, requiresScope: GMAIL_SEND },
  { id: 'slack-away', provider: 'slack', title: 'Slack の DM に戻る日を返す', lead: '同じ Slack の会話スレッドへ、戻る日を返します。', Icon: Hash },
  { id: 'x-link', Icon: MessageSquareReply, provider: 'x', title: '「詳しく」と返信した人にリンクを返す', lead: '送るリンクを下書きで決めます。' },
  { id: 'youtube-questions', Icon: MessageSquareReply, provider: 'youtube', title: '動画のコメントの質問に返す', lead: '質問を含むコメントに対する返事を用意します。' },
];
const sends = (action: NoahSnsAction, which: NoahSnsSendAction) => action === which || action === 'reply+dm';
const capsOf = (view: ProviderView): Pick<{ capabilities: NoahSnsCapabilities }, 'capabilities'> => ({ capabilities: { triggers: view.triggers, actions: view.actions, replyMaxChars: view.replyMaxChars ?? 300, replyWeight: view.provider === 'x' || view.provider === 'threads' ? view.provider : undefined, dmMaxBytes: view.dmMaxBytes ?? 1000, replyAllowsLinks: view.replyAllowsLinks, pricing: 'free', pollEveryMs: null } });
/** する事を変えた時に、文の欄の形を合わせる（使わない欄は空にし、要る欄は 1 つ用意する）。 */
function fitWriting(next: NoahSnsRuleSpec): NoahSnsRuleSpec {
  const w = next.writing, { agent: _agent, ...plain } = w, sendsAny = sends(next.action, 'reply') || sends(next.action, 'dm');
  if (!sendsAny) return { ...next, writing: { ...plain, mode: 'fixed', replyTexts: [], dmTexts: [], ai: null } };
  if (w.mode === 'ai') return { ...next, writing: { ...w, replyTexts: [], dmTexts: [], ai: { ...(w.ai ?? { purpose: '', tone: '', mustInclude: '', avoid: [], fallbackReply: '', fallbackDm: '' }), fallbackReply: sends(next.action, 'reply') ? w.ai?.fallbackReply ?? '' : '', fallbackDm: sends(next.action, 'dm') ? w.ai?.fallbackDm ?? '' : '' } } };
  return { ...next, writing: { ...plain, ai: null, replyTexts: sends(next.action, 'reply') ? (w.replyTexts.length ? w.replyTexts : ['']) : [], dmTexts: sends(next.action, 'dm') ? (w.dmTexts.length ? w.dmTexts : ['']) : [] } };
}
const fmtTime = (ms: number | null, locale: string) => (ms ? new Intl.DateTimeFormat(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' }).format(ms) : '—');
const fmtDate = (ms: number | null, locale: string) => (ms ? new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'Asia/Tokyo' }).format(ms) : '—');
const reasonText = (reason: string | null, t: T) => {
  if (!reason) return '';
  if (reason === 'owner') return t('自分で止めました。');
  if (reason === 'disconnected') return t('アカウントを外したので止まりました。');
  if (reason === 'expired') return t('期限が過ぎました。');
  if (reason.startsWith('failed:')) return t('同じ失敗が 3 回続いたので、自動で止まりました（{code}）。', { code: reason.slice(7) });
  return reason;
};

async function readJson<TValue>(response: Response): Promise<TValue & { error?: string; code?: string; field?: string }> {
  try { return await response.json() as TValue & { error?: string }; } catch { return {} as TValue & { error?: string }; }
}
/** 「試す」の最初の見本。 */
function sampleFor(spec: NoahSnsRuleSpec): { kind: NoahSnsEventKind; text: string; name: string } {
  return { kind: spec.trigger.kinds[0] ?? 'comment', text: spec.condition.keywords[0] ? `${spec.condition.keywords[0]}について知りたいです` : 'こんにちは', name: spec.condition.from === 'anyone' ? 'hanako' : spec.condition.from[0] ?? 'hanako' };
}
const EMPTY: Data = { status: 'loading', signedIn: false, available: false, modelAvailable: false, agentWriter: false, providers: [], accounts: [], rules: [], events: [], ownerScope: null };
/** 画面の全部を読む（状態は変えない。読んだ結果を返す）。 */
async function fetchSnsData(): Promise<Data> {
  try {
    const accounts = await fetch('/api/noah/sns/accounts', { cache: 'no-store' });
    const a = await readJson<{ signedIn: boolean; available: boolean; modelAvailable?: boolean; agentWriter?: boolean; providers: ProviderView[]; accounts: AccountView[]; ownerScope: string | null }>(accounts);
    if (!accounts.ok || !Array.isArray(a.providers)) return { ...EMPTY, status: 'error' };
    let rules: RuleView[] = [], events: EventView[] = [], waiting = 0;
    if (a.signedIn) {
      const [r, e] = await Promise.all([fetch('/api/noah/sns/rules', { cache: 'no-store' }), fetch('/api/noah/sns/events', { cache: 'no-store' })]);
      const rb = await readJson<{ rules?: RuleView[] }>(r), eb = await readJson<{ events?: EventView[]; waiting?: number }>(e);
      if (!r.ok || !e.ok) return { ...EMPTY, status: 'error' };
      rules = rb.rules ?? []; events = eb.events ?? []; waiting = eb.waiting ?? 0;
    }
    return { status: 'ready', signedIn: a.signedIn, available: a.available, modelAvailable: a.modelAvailable === true, agentWriter: a.agentWriter === true, providers: a.providers, accounts: a.accounts ?? [], rules, events, waiting, ownerScope: a.ownerScope };
  } catch { return { ...EMPTY, status: 'error' }; }
}
function useSnsData() {
  const [data, setData] = useState<Data>(EMPTY);
  useEffect(() => {
    let alive = true;
    void fetchSnsData().then((next) => { if (alive) setData(next); });
    return () => { alive = false; };
  }, []);
  const load = useCallback(async () => { setData(await fetchSnsData()); }, []);
  return { data, load };
}

async function fetchSnsAgent(key: string): Promise<AgentStart> {
  try {
    const response = await fetch(`/api/noah/sns/rules?${new URLSearchParams({ agent: key })}`, { cache: 'no-store' });
    const body = await readJson<{ agent?: NoahSnsAgent; draft?: RuleView | null }>(response);
    return response.ok && body.agent ? { agent: body.agent, draft: body.draft ?? null } : { error: body.error ?? '今はできません。少し後で、もう一度お試しください。' };
  } catch { return { error: '通信できませんでした。少し後で、もう一度お試しください。' }; }
}
async function fetchSnsPosts(): Promise<PostsData> {
  try {
    const response = await fetch('/api/noah/sns/posts', { cache: 'no-store' });
    const body = await readJson<{ open?: boolean; posts?: PostView[] }>(response);
    if (response.ok && typeof body.open === 'boolean') return { status: body.open ? 'open' : 'closed', posts: body.posts ?? [] };
  } catch { /* 下で「読めなかった」にする。 */ }
  return { status: 'error', posts: [] };
}

export default function NoahSns() {
  const { t, locale } = useNoahLocale();
  const { data, load } = useSnsData();
  const [posts, setPosts] = useState<PostsData>({ status: 'loading', posts: [] });
  const [postForm, setPostForm] = useState<PostForm | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const searchParams = useSearchParams();
  const [announce, setAnnounce] = useState<{ text: string; tone: 'ok' | 'error' } | null>(() => {
    const error = searchParams.get('error'), connected = searchParams.get('connected');
    return error ? { text: ERROR_PARAM[error] ?? ERROR_PARAM.unavailable, tone: 'error' } : connected ? { text: 'アカウントをつなぎました。', tone: 'ok' } : null;
  });
  const [busy, setBusy] = useState(false);
  const [wish, setWish] = useState('');
  const [wishPlan, setWishPlan] = useState<NoahSnsWishPlan | null>(null);
  const [wishNext, setWishNext] = useState<NoahSnsWishNext | null>(null);
  /** 一言から決められなかった、1 つの欄への答え。 */
  const [gapAnswer, setGapAnswer] = useState('');
  const [agentStart, setAgentStart] = useState<AgentStart | null>(null);
  const [wishAnswer, setWishAnswer] = useState<NoahMakeOnMissAnswer | null>(null);
  const [eveBusy, setEveBusy] = useState(false);
  const [eveProblem, setEveProblem] = useState('');
  /** 待つ間に別の下書きを開いたら、遅れて届いた Eve の下書きで上書きしない。 */
  const eveRun = useRef(0);
  /** 下書きを直して、まだ保存していない時だけ true。一覧へ戻る前に確かめる。 */
  const unsaved = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const instagram = data.providers.find((p) => p.provider === 'instagram') ?? null;
  const editingView = editing ? data.providers.find((p) => p.provider === editing.provider) ?? null : null;
  const setupParam = searchParams.get('setup');
  const agentParam = searchParams.get('agent');
  const setupProvider: NoahSnsProvider | null = setupParam === 'line' || setupParam === 'mail' ? setupParam : null;

  useEffect(() => {
    // 戻ってきた時の印（?connected= ・?error=）は、知らせた後に URL から消す（読み直しで同じ知らせを出さない）。
    const params = new URLSearchParams(window.location.search);
    if (params.has('error') || params.has('connected')) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  useEffect(() => {
    if (!data.signedIn) return;
    let alive = true;
    void fetchSnsPosts().then((next) => { if (alive) setPosts(next); });
    return () => { alive = false; };
  }, [data.signedIn]);

  /** 予約投稿の一覧と、開いている欄の元を読み直す。読めなければ、今の表示を残す。 */
  const reloadPosts = async () => {
    const latest = await fetchSnsPosts();
    if (latest.status === 'error') return false;
    setPosts(latest);
    // 返事が届かなかった操作が、実は通っていた時に、続きから直せるようにする。送り始めた物の欄は閉じる。
    setPostForm((old) => { const found = old && latest.posts.find((post) => post.id === old.id); return !found ? old : isOpenPost(found) ? { ...old, saved: found } : null; });
    return true;
  };

  /** 書く操作（同じ本人の印をつけて送る）。成功なら返り値、失敗なら null（理由は aria-live に出す）。 */
  const send = useCallback(async <TValue,>(path: string, body: unknown, method: 'POST' | 'PUT' = 'POST'): Promise<(TValue & { error?: string; field?: string }) | null> => {
    if (!data.ownerScope) { setAnnounce({ text: 'サインインしてください。', tone: 'error' }); return null; }
    setBusy(true);
    try {
      const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: data.ownerScope }, body: JSON.stringify(body) });
      const result = await readJson<TValue>(response);
      if (!response.ok) { setAnnounce({ text: result.error ?? '今はできません。少し後で、もう一度お試しください。', tone: 'error' }); return null; }
      return result;
    } catch { setAnnounce({ text: '通信できませんでした。少し後で、もう一度お試しください。', tone: 'error' }); return null; }
    finally { setBusy(false); }
  }, [data.ownerScope]);

  const open = useCallback((next: Editing) => { eveRun.current += 1; unsaved.current = false; setEveBusy(false); setEditing(next); setAnnounce(null); requestAnimationFrame(() => { window.scrollTo({ top: 0 }); heading.current?.focus(); }); }, []);
  const close = useCallback(() => { if (unsaved.current && !window.confirm(t('直した中身は、まだ保存していません。一覧へ戻ると消えます。戻りますか？'))) return; unsaved.current = false; setEditing(null); requestAnimationFrame(() => { window.scrollTo({ top: 0 }); heading.current?.focus(); }); }, [t]);
  const accountFor = (provider: NoahSnsProvider) => data.accounts.find((a) => a.provider === provider && a.status !== 'revoked')?.accountId ?? '';
  const connected = data.accounts.filter((a) => a.status !== 'revoked').map((a) => a.provider);
  const viewOf = (provider: NoahSnsProvider) => data.providers.find((p) => p.provider === provider) ?? null;
  const labelOf = (provider: NoahSnsProvider) => t(viewOf(provider)?.label ?? provider);
  /** 型の下書きを開く。その SNS でできない型は開かない（別のきっかけに替えない）。 */
  const openTemplate = (id: NoahSnsCardId, provider: NoahSnsProvider) => {
    const view = viewOf(provider), built = view && noahSnsTemplateSpec(id, view);
    if (!built) return;
    const canSendMail = data.accounts.some((a) => a.provider === 'mail' && a.status === 'active' && (a.scopes ?? []).includes(GMAIL_SEND));
    open({ ruleId: null, revision: null, provider, accountId: accountFor(provider), spec: built, wasApproved: false,
      note: provider === 'mail' && !canSendMail ? 'Gmail の送信をつなぐまでは、下書きだけ作れます。' : built.writing.links.length ? LINK_NOTE : null });
  };
  /** 試しまで済ませてから、下書きを開く（何も送らない）。試せなくても開き、本人が「試す」を押せる。 */
  const openTried = async (next: Editing, tries: boolean) => {
    const run = ++eveRun.current;
    const preview = tries && data.signedIn ? await send<PreviewResult>('/api/noah/sns/rules/preview', { provider: next.provider, spec: next.spec, sample: sampleFor(next.spec) }) : null;
    if (run === eveRun.current) open({ ...next, preview });
  };
  /** 一言から欄を埋めた下書きを開く。決められない欄が残っていれば、開かない。 */
  const openWish = (card: NoahSnsCardId, provider: NoahSnsProvider, kind: 'open' | 'choose' | 'answer', answers: Partial<Record<NoahSnsWishGap, string>> = {}) => {
    const view = viewOf(provider), built = view && noahSnsWishDraft(card, view, wish, answers);
    if (!built || built.gaps.length) return;
    const canSendMail = data.accounts.some((a) => a.provider === 'mail' && a.status === 'active' && (a.scopes ?? []).includes(GMAIL_SEND));
    void openTried({ ruleId: null, revision: null, provider, accountId: accountFor(provider), spec: built.spec, wasApproved: false, note: provider === 'mail' && !canSendMail ? 'Gmail の送信をつなぐまでは、下書きだけ作れます。' : null }, noahSnsWishTriesOnOpen(kind));
  };
  /** Agent を「反応の文を作る役」に入れた下書き。保存と「動かす」は、本人が押す。 */
  const agentTargets = (agent: NoahSnsAgent) => {
    const able = data.providers.flatMap((view) => { const spec = noahSnsAgentSpec(agent, view); return spec ? [{ provider: view.provider, spec }] : []; });
    const mine = able.filter((item) => connected.includes(item.provider));
    return mine.length ? mine : able;
  };
  const openAgent = (target: { provider: NoahSnsProvider; spec: NoahSnsRuleSpec }) => open({ ruleId: null, revision: null, provider: target.provider, accountId: accountFor(target.provider), spec: target.spec, note: data.agentWriter ? null : NOAH_SNS_AGENT_WAITING, wasApproved: false });
  const openAgentDraft = (rule: RuleView) => open({ ruleId: rule.id, revision: rule.revision, provider: rule.provider, accountId: rule.accountId, spec: rule.spec, note: data.agentWriter ? null : NOAH_SNS_AGENT_WAITING, wasApproved: false });
  const openedAgent = agentStart && 'agent' in agentStart ? agentStart.agent : null;
  const agentDraft = openedAgent ? data.rules.find((rule) => rule.state === 'draft' && rule.spec.writing.agent?.source === openedAgent.source && rule.spec.writing.agent.id === openedAgent.id) ?? null : null;
  const startAgent = useRef<(found: AgentStart) => void>(() => {});
  useEffect(() => {
    startAgent.current = (found) => {
      setAgentStart(found);
      if ('error' in found || editing) return;
      const targets = agentTargets(found.agent);
      // 今ある下書きを先に開く。同じ所を 2 回押しても、下書きは増えない。
      if (found.draft) openAgentDraft(found.draft); else if (targets.length === 1) openAgent(targets[0]);
    };
  });
  const agentReady = data.status === 'ready' && data.signedIn;
  useEffect(() => {
    if (!agentParam || !agentReady) return;
    let alive = true;
    void fetchSnsAgent(agentParam).then((found) => { if (alive) startAgent.current(found); });
    return () => { alive = false; };
  }, [agentParam, agentReady]);
  const cardOf = (id: NoahSnsCardId) => TEMPLATES.find((template) => template.id === id);
  const clearWish = () => { setWishPlan(null); setWishNext(null); setGapAnswer(''); setWishAnswer(null); setEveProblem(''); };
  const findWish = (event: { preventDefault(): void }) => {
    event.preventDefault();
    const answer = noahMakeEntryAnswer(wish);
    const plan = answer?.kind === 'unavailable' ? null : noahSnsWishPlan(wish, data.providers, connected);
    const next = plan && noahSnsWishNext(plan, data.providers, wish);
    setWishPlan(plan);
    setWishNext(next);
    setGapAnswer('');
    setEveProblem('');
    setWishAnswer(answer?.kind === 'unavailable' || plan?.eve.length ? answer : null);
    if (plan && next?.kind === 'open') openWish(plan.choices[0].card, plan.choices[0].provider, 'open');
  };
  /** 合う型が無い願いを Eve に渡し、返ってきた下書きを検査してから、同じ画面で開く。保存と「動かす」は本人が押す。 */
  const askEve = async (provider: NoahSnsProvider) => {
    const view = viewOf(provider);
    if (!view || !data.ownerScope || eveBusy) return;
    const run = ++eveRun.current;
    setEveBusy(true); setAnnounce(null); setEveProblem('');
    try {
      const response = await fetch('/api/noah/eve-chat', { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: data.ownerScope }, signal: AbortSignal.timeout(60000),
        body: JSON.stringify({ id: crypto.randomUUID(), confirm: true, messages: [{ role: 'user', content: noahSnsEveRequest(wish, view) }] }) });
      const result = await readJson<{ reply?: string; ownerScope?: string }>(response);
      if (run !== eveRun.current) return;
      if (!response.ok || result.ownerScope !== data.ownerScope) { setEveProblem(result.error ?? '今はできません。少し後で、もう一度お試しください。'); return; }
      const draft = noahSnsEveDraft(result.reply, { wish, provider, ...capsOf(view) });
      if (!draft.ok) { setEveProblem(draft.message); return; }
      await openTried({ ruleId: null, revision: null, provider, accountId: accountFor(provider), spec: draft.spec, note: 'Eve が作った下書きです。中身を確かめて、試してから動かしてください。', wasApproved: false }, noahSnsWishTriesOnOpen('eve'));
    } catch { if (run === eveRun.current) setEveProblem('通信できませんでした。少し後で、もう一度お試しください。'); }
    finally { if (run === eveRun.current) setEveBusy(false); }
  };
  const wishAnswerText = wishAnswer
    ? wishAnswer.kind === 'wait'
      ? `${t(wishAnswer.reason)} ${t(wishAnswer.timeEstimate)}`
      : wishAnswer.kind === 'unavailable'
        ? `${t(wishAnswer.reason)} ${t(wishAnswer.alternative)}`
        : t(wishAnswer.reason)
    : '';
  const handWishToEve = () => {
    const text = wish.normalize('NFKC').trim().slice(0, 400);
    if (!text) return;
    try { window.sessionStorage.setItem(NOAH_WISH_EVE_KEY, `「${text}」に合う Agent を作りたいです。`); } catch { /* 開いた先で入力できる。 */ }
  };

  /** 予約投稿をまだ使えない理由。ある間は、押す所を出さず、この 1 行だけを出す。null なら欄を開ける。 */
  const postWaiting = !data.signedIn ? 'サインインすると、使えるかどうかを確かめられます。'
    : posts.status === 'loading' ? '読み込んでいます'
    : posts.status === 'error' ? '予約投稿を読み込めませんでした。ページを開き直してください。'
    : posts.status === 'closed' ? '予約投稿は、まだ使えません。運営が使えるようにするのを待っています。'
    : !data.providers.some((p) => p.status === 'ready' && p.posting) ? '投稿する口を公式の文書で確かめた SNS がまだ無いので、予約投稿は使えません。' : null;
  const openPost = () => {
    if (!postForm) {
      const targets = noahSnsPostTargets(data.providers.map((p) => ({ ...p, posting: p.posting ?? null })), data.accounts).ready, only = targets.length === 1 ? targets[0] : null;
      setPostForm({ id: crypto.randomUUID(), saved: null, provider: only?.provider ?? '', accountId: only?.accountId ?? '', body: '', localTime: '', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
    }
    requestAnimationFrame(() => document.getElementById('sns-posts')?.focus());
  };

  const live = <output className={styles.live} aria-live="polite" data-tone={announce?.tone}>{announce ? t(announce.text) : ''}</output>;

  if (editing && editingView) {
    return <main className={styles.page}>
      <div className={styles.topbar}><button type="button" className={styles.ghost} onClick={close}><ChevronLeft size={18} aria-hidden="true" />{t('一覧へ戻る')}</button></div>
      <h1 ref={heading} tabIndex={-1} className={styles.title}>{editing.ruleId ? t('ルールを直す') : t('ルールを作る')}</h1>
      {live}
      <RuleEditor t={t} locale={locale} editing={editing} data={data} view={editingView} busy={busy} onTouched={(value) => { unsaved.current = value; }}
        onSaved={async (rule, message) => { await load(); setEditing((old) => old ? { ...old, ruleId: rule.id, revision: rule.revision, wasApproved: false } : old); if (message) setAnnounce({ text: message, tone: 'ok' }); }}
        onApproved={async () => { await load(); setEditing(null); setAnnounce({ text: 'ルールを動かしました。当たる出来事に、自動で返します。', tone: 'ok' }); requestAnimationFrame(() => { window.scrollTo({ top: 0 }); heading.current?.focus(); }); }}
        send={send} setAnnounce={setAnnounce} />
    </main>;
  }

  return <main className={styles.page}>
    <header className={styles.hero}>
      <p className={styles.eyebrow}>{t('Noah の機能')}</p>
      <h1 ref={heading} tabIndex={-1} className={styles.title}>{t('SNS の自動の返事')}</h1>
      <p className={styles.lead}>{t('自分の SNS で何かが起きた時の反応を、ルールで決めておけます。決めたルールは、1 通ごとの確認なしに自動で動きます。')}</p>
      <div className={styles.row}>
        {data.status === 'ready' && <a className={styles.secondary} href="#sns-templates">{t('型から選ぶ')}</a>}
        <Link className={styles.ghost} href="/noah/clips">{t('今日の分を開く')}</Link>
      </div>
    </header>
    {live}
    {data.status === 'loading' && <div className={styles.skeleton} aria-busy="true"><span /><span /><span /><span className={styles.srOnly}>{t('読み込んでいます')}</span></div>}
    {data.status === 'error' && <div className={styles.notice} data-tone="error" role="alert"><CircleAlert size={20} aria-hidden="true" /><div><strong>{t('読み込めませんでした。')}</strong><p>{t('少し後で、もう一度お試しください。')}</p></div><button type="button" className={styles.secondary} onClick={() => void load()}><RotateCcw size={18} aria-hidden="true" />{t('読み直す')}</button></div>}
    {data.status === 'ready' && <>
      {!data.signedIn && <div data-eye-lock="signin" className={styles.notice}><ShieldCheck size={20} aria-hidden="true" /><div><strong>{t('サインインすると、SNS をつないでルールを動かせます。')}</strong><p>{t('型を見て、どんな事ができるかは今すぐ確かめられます。')}</p></div><a className={styles.primary} href={noahEsimAccessHref(agentParam ? `/noah/sns?${new URLSearchParams({ agent: agentParam })}` : '/noah/sns')}>{t('サインインする')}</a></div>}
      {agentStart && <div className={styles.wishResult} data-noah-sns-agent>
        {'error' in agentStart ? <p role="alert">{t(agentStart.error)}</p> : <>
          <strong>{t('{name} を SNS で使う', { name: agentStart.agent.name })}</strong>
          <p>{t(agentDraft ? 'この Agent の下書きが、もうあります。' : agentTargets(agentStart.agent).length ? 'どの SNS で使うかを選ぶと、下書きを開きます。' : 'この Agent を使える SNS は、まだありません。')}</p>
          <div className={styles.row}>{agentDraft ? <button type="button" className={styles.secondary} onClick={() => openAgentDraft(agentDraft)}>{t('下書きを開く')}</button>
            : agentTargets(agentStart.agent).map((target) => <button key={target.provider} type="button" className={styles.secondary} data-provider={target.provider} onClick={() => openAgent(target)}>{labelOf(target.provider)}</button>)}</div>
        </>}
      </div>}
      {data.signedIn && !data.available && <div className={styles.notice} data-tone="warning"><Clock size={20} aria-hidden="true" /><div><strong>{t('準備中')}</strong><p>{t('保存の場所を用意しています。ルールの形を作って、試す事はできます。')}</p></div></div>}
      <ConnectSection t={t} data={data} busy={busy} send={send} reload={load} reloadPosts={reloadPosts} setAnnounce={setAnnounce} setupProvider={setupProvider} />
      <section className={styles.section} aria-labelledby="sns-wish">
        <div className={styles.sectionHead}><h2 id="sns-wish">{t('やりたい事を一言で')}</h2><p>{t('型に当たれば、欄が埋まった下書きを開けます。型が無い時は、Eve に下書きを頼めます。')}</p></div>
        <form className={styles.wishForm} onSubmit={findWish}>
          <label className={styles.wishField}><span>{t('願い')}</span><textarea value={wish} disabled={eveBusy} onChange={(event) => { setWish(event.target.value); clearWish(); }} maxLength={400} rows={3} placeholder={t('例: 詳しくとコメントされたらリンクを送りたい')} /></label>
          <button type="submit" className={styles.primary} disabled={!wish.trim() || eveBusy}>{t('型を探す')}</button>
        </form>
        {wishPlan && (wishNext?.kind === 'open' || wishNext?.kind === 'choose') && <div className={styles.wishResult} data-noah-wish-match={wishPlan.template ?? wishPlan.choices[0].card}>
          {wishPlan.choices.length === 1
            ? <><strong>{t(cardOf(wishPlan.choices[0].card)?.title ?? '')}</strong><p>{t('{name} の下書きを開きます。', { name: labelOf(wishPlan.choices[0].provider) })}</p></>
            : <><strong>{t(cardOf(wishPlan.template ?? wishPlan.choices[0].card)?.title ?? '')}</strong><p>{t('どの SNS で使うかを選ぶと、下書きを開きます。')}</p></>}
          <div className={styles.row}>{wishPlan.choices.map((choice) => <button key={choice.provider} type="button" className={styles.secondary} data-provider={choice.provider} disabled={busy} onClick={() => openWish(choice.card, choice.provider, 'choose')}>{wishPlan.choices.length === 1 ? t('下書きを開く') : labelOf(choice.provider)}</button>)}</div>
        </div>}
        {wishPlan && wishNext?.kind === 'answer' && wishNext.missing.slice(0, 1).map((missing) => {
          const gap = missing as NoahSnsWishGap, choice = wishPlan.choices[0], view = viewOf(choice.provider);
          const filled = !!view && noahSnsWishDraft(choice.card, view, wish, { [gap]: gapAnswer })?.gaps.length === 0;
          return <form key={gap} className={styles.wishForm} data-noah-wish-gap={gap} onSubmit={(event) => { event.preventDefault(); if (filled) openWish(choice.card, choice.provider, 'answer', { [gap]: gapAnswer }); }}>
            <label className={styles.wishField}><span>{t(GAP_LABEL[gap])}</span><input value={gapAnswer} inputMode={gap === 'link' ? 'url' : undefined} placeholder={gap === 'link' ? 'https://' : t('例: 19時から10時')} maxLength={NOAH_SNS_LIMITS.linkMax} onChange={(event) => setGapAnswer(event.target.value)} /></label>
            <button type="submit" className={styles.primary} disabled={!filled || busy}>{t('下書きを開く')}</button>
          </form>;
        })}
        {wishNext?.kind === 'consult' && <div className={styles.wishResult} data-noah-wish-consult>
          <strong>{t('決まっていない事が 2 つ以上あります')}</strong>
          <p>{wishNext.missing.map((item) => t(item === 'sns' ? 'どの SNS で使うか' : GAP_LABEL[item])).join(' · ')}</p>
          <p>{t('一言に書き足して、もう一度探せます。Eve に相談して決める事もできます。')}</p>
          <div className={styles.row}><a className={styles.secondary} href={engineeringEveHref('create', locale)} onClick={handWishToEve}>{t('Eveに相談する')}</a></div>
        </div>}
        {wishPlan?.blocked.map((provider) => {
          const view = viewOf(provider), stage = view && noahSnsStage(view, data.available);
          const commentInstead = wishPlan.template === 'mention' && !!view && !!noahSnsTemplateSpec('comment-notify', view);
          return <div key={provider} className={styles.wishResult} data-noah-wish-blocked={provider}>
            <strong>{wishPlan.template === 'mention' && view?.triggers.length ? t('{name} では、@ の知らせを受けられません。', { name: labelOf(provider) }) : view?.triggers.length ? t('{name} では、この型を使えません。', { name: labelOf(provider) }) : t('{name} は、まだ使えません。', { name: labelOf(provider) })}</strong>
            {!view?.triggers.length && stage && <p>{t(stage.reason)}</p>}
            {commentInstead && <><p>{t('コメントの知らせは、別の型として使えます。')}</p><div className={styles.row}><button type="button" className={styles.secondary} onClick={() => openTemplate('comment-notify', provider)}>{t('コメントが来たら知らせる')}</button></div></>}
            {stage?.path && <div className={styles.row}><Link className={styles.secondary} href={stage.path.href}>{t(stage.path.label, { name: labelOf(provider) })}</Link></div>}
          </div>;
        })}
        {wishPlan && wishPlan.eve.length > 0 && data.signedIn && <div className={styles.wishResult} data-noah-wish-eve aria-busy={eveBusy}>
          <strong>{t('Eve に下書きを頼む')}</strong><p>{t('押すと、この願いの文を Eve のクラウドへ送ります。返ってきた下書きは、ここで開きます。動かすのは、あなたが確かめた後です。')}</p>
          <div className={styles.row}>{wishPlan.eve.map((provider) => <button key={provider} type="button" className={styles.secondary} disabled={eveBusy} data-provider={provider} onClick={() => void askEve(provider)}>{t('{name} の下書きを頼む', { name: labelOf(provider) })}</button>)}</div>
          {eveBusy && <output className={styles.small}>{t('Eve が下書きを作っています。1 分ほどかかる事があります。')}</output>}
          {eveProblem && <p className={styles.small} data-tone="error" role="alert">{t(eveProblem)}</p>}
        </div>}
        {wishAnswer && <div className={styles.notice} data-noah-make-answer={wishAnswer.kind} data-tone={wishAnswer.kind === 'unavailable' ? 'error' : 'warning'}><Clock size={20} aria-hidden="true" /><div><strong>{t(wishAnswer.kind === 'wait' ? '作るのに少し待つ' : 'できない')}</strong><p>{wishAnswerText}</p></div>{wishAnswer.kind === 'wait' && <a className={styles.primary} href={engineeringEveHref('create', locale)} onClick={handWishToEve}>{t('Eve に作ってもらう')}</a>}</div>}
      </section>
      <section className={styles.section} aria-labelledby="sns-templates">
        <div className={styles.sectionHead}><h2 id="sns-templates">{t('型から選ぶ')}</h2><p>{t('押すと、欄が埋まった下書きが開きます。中身はあとで変えられます。')}</p></div>
        <ul className={styles.templates}>
          {TEMPLATES.map(({ id, title, lead, Icon, provider: fixed, requiresScope }) => {
            // @ の型は、受けられる SNS で開く（つないでいる物を先に）。ほかの共通の型は、今までどおりインスタで開く。
            const provider = fixed ?? (id === 'mention' ? connected.find((name) => viewOf(name)?.triggers.includes('mention')) ?? 'threads' : 'instagram');
            const target = viewOf(provider);
            const scopeReady = !requiresScope || data.accounts.some((account) => account.provider === provider && account.status === 'active' && (account.scopes ?? []).includes(requiresScope));
            return <li key={id}>
            <button type="button" className={styles.template} disabled={!target || !noahSnsTemplateSpec(id, target) || !scopeReady} onClick={() => openTemplate(id, provider)}>
              <span className={styles.templateArt} data-art={id} aria-hidden="true"><Icon size={30} strokeWidth={1.6} /></span>
              <strong>{t(title)}</strong>
              <small>{t(lead)}</small>
            </button>
          </li>; })}
          <li>{postWaiting ? <div className={styles.template} data-noah-sns-post-card="waiting">
            <span className={styles.templateArt} data-art="post" aria-hidden="true"><CalendarClock size={30} strokeWidth={1.6} /></span>
            <strong>{t('決めた時刻に投稿する')}</strong>
            <small>{t(postWaiting)}</small>
          </div> : <button type="button" className={styles.template} data-noah-sns-post-card="open" aria-expanded={!!postForm} onClick={openPost}>
            <span className={styles.templateArt} data-art="post" aria-hidden="true"><CalendarClock size={30} strokeWidth={1.6} /></span>
            <strong>{t('決めた時刻に投稿する')}</strong>
            <small>{t('文と時刻を決めて「予約する」を押すと、その時刻に自分のアカウントから出します。')}</small>
          </button>}</li>
          <li><button type="button" className={styles.template} data-blank disabled={!instagram} onClick={() => instagram && open({ ruleId: null, revision: null, provider: 'instagram', accountId: accountFor('instagram'), spec: noahSnsBlankSpec({}), note: null, wasApproved: false })}>
            <span className={styles.templateArt} data-art="blank" aria-hidden="true"><Plus size={30} strokeWidth={1.6} /></span>
            <strong>{t('白紙から作る')}</strong><small>{t('きっかけ・条件・する事を、自分で決めます。')}</small>
          </button></li>
        </ul>
      </section>
      {data.signedIn && posts.status === 'open' && (postForm || posts.posts.length > 0) && <PostsSection t={t} locale={locale} data={data} posts={posts} setPosts={setPosts} reloadPosts={reloadPosts} form={postForm} setForm={setPostForm} />}
      {data.signedIn && <RulesSection t={t} locale={locale} data={data} busy={busy} send={send} reload={load} setAnnounce={setAnnounce}
        edit={(rule) => open({ ruleId: rule.id, revision: rule.revision, provider: rule.provider, accountId: rule.accountId, spec: rule.spec, note: rule.state === 'approved' || rule.state === 'paused' ? '直して保存すると、このルールは止まります。もう一度「動かす」まで、送りません。' : null, wasApproved: rule.state === 'approved' })} />}
      {data.signedIn && <EventsSection t={t} locale={locale} data={data} />}
    </>}
  </main>;
}

type Send = <TValue>(path: string, body: unknown, method?: 'POST' | 'PUT') => Promise<(TValue & { error?: string; field?: string }) | null>;
type Announce = (value: { text: string; tone: 'ok' | 'error' } | null) => void;

function ConnectSection({ t, data, busy, send, reload, reloadPosts, setAnnounce, setupProvider }: { t: T; data: Data; busy: boolean; send: Send; reload: () => Promise<void>; reloadPosts: () => Promise<boolean>; setAnnounce: Announce; setupProvider: NoahSnsProvider | null }) {
  const count = noahSnsUsable(data.providers, data.available);
  return <section className={styles.section} aria-labelledby="sns-connect">
    <div className={styles.sectionHead}><h2 id="sns-connect">{t('つなぐ')}</h2><p>{t('公式の口だけでつなぎます。パスワードを Noah に渡す事はありません。')}</p></div>
    <div className={styles.stageCount} data-noah-sns-usable={count.usable}>
      <strong>{t('使える SNS: {total} つのうち {count} つ', { total: count.total, count: count.usable })}</strong><span className={styles.badge} data-tone={count.label === '全部使える' ? 'ok' : 'warning'}>{t(count.label)}</span>
      <p className={styles.small}>{t('本番で一周を通して確かめた SNS だけを「使える」と数えます。「試行」は数えません。メールと Slack は、この数に入れていません。')}</p>
    </div>
    <ul className={styles.providers}>
      {data.providers.map((p) => {
        const Icon = ICONS[p.provider];
        const account = data.accounts.find((a) => a.provider === p.provider && a.status !== 'revoked');
        const { stage, reason, path, done, left } = noahSnsStage(p, data.available);
        const state = account ? 'connected' : p.status === 'ready' ? 'ready' : 'coming';
        return <li key={p.provider} className={styles.provider} data-state={state}>
          <div className={styles.providerHead}>
            <span className={styles.providerIcon} aria-hidden="true"><Icon size={22} strokeWidth={1.7} /></span>
            <span className={styles.providerName}><strong>{t(p.label)}</strong><small>{t(p.can)}</small></span>
          </div>
          <div data-noah-sns-stage={stage} data-noah-sns-block={stage === 'まだ使えない' ? p.block ?? 'unconfirmed' : undefined}>
            <span className={styles.badge} data-tone={stage === '使える' ? 'ok' : stage === '試行' ? 'warning' : 'muted'}>{t(stage)}</span>
            <p className={styles.small}>{t(reason)}</p>
            <p className={styles.small}>{t('段: {total} つのうち {done} つ済み', { total: NOAH_SNS_STAGE_STEPS.length, done })}{left.length > 0 && <><br />{t('まだの段: {steps}', { steps: left.map((step) => t(step)).join(' / ') })}</>}</p>
          </div>
          {p.note && <p className={styles.providerNote}>{t(p.note)}</p>}
          {account ? <div className={styles.accountBox}>
            <p className={styles.badge} data-tone={account.status === 'active' ? (account.sending === 'on' ? 'ok' : 'warning') : 'error'}><Check size={14} aria-hidden="true" />{account.status === 'error' ? t('つなぎ直しが要ります') : account.sending === 'on' ? t('つながっている') : t('送信を止めている')}{account.username ? ` · @${account.username}` : ''}</p>
            {account.errorCode && <p className={styles.small}>{t('相手の会社から: {code}', { code: account.errorCode })}</p>}
            {p.provider === 'mail' && !(account.scopes ?? []).includes(GMAIL_SEND) && <a className={styles.secondary} href={`/api/noah/sns/mail/connect?accountId=${encodeURIComponent(account.accountId)}`}>{t('Gmail の送信をつなぐ')}</a>}
            <label className={styles.switchRow}><input type="checkbox" checked={account.selfTest} disabled={busy} onChange={async (event) => { const ok = await send('/api/noah/sns/accounts', { action: 'self-test', provider: p.provider, accountId: account.accountId, value: event.target.checked, revision: account.revision }); if (ok) { setAnnounce({ text: event.target.checked ? '自分で送った DM でも試せるようにしました。' : '自分で試すを切りました。', tone: 'ok' }); await reload(); } }} /><span>{t('自分で試す（自分に送った DM にも反応する）')}</span></label>
            <div className={styles.row}>
              {account.status === 'error' && <a data-eye-lock="connect" className={styles.secondary} href={`/api/noah/sns/${p.provider}/connect`}>{t('つなぎ直す')}</a>}
              <button type="button" className={styles.danger} disabled={busy} onClick={async () => { if (!window.confirm(t('{name} を外しますか？このアカウントのルールは全部止まります。予約した投稿は、下書きに戻ります。', { name: t(p.label) }))) return; const ok = await send('/api/noah/sns/accounts', { action: 'disconnect', provider: p.provider, accountId: account.accountId }); if (ok) { setAnnounce({ text: 'アカウントを外しました。', tone: 'ok' }); await Promise.all([reload(), reloadPosts()]); } }}>{t('外す')}</button>
            </div>
          </div> : p.status === 'ready' && data.signedIn && data.available ? <a data-eye-lock="connect" className={styles.primary} href={`/api/noah/sns/${p.provider}/connect`}>{t('つなぐ')}</a>
            : p.status === 'ready' && !data.signedIn && data.available ? <p className={styles.badge} data-tone="muted">{t('サインインするとつなげます')}</p> : null}
          {path && <><Link className={`${styles.secondary} ${styles.sharePath}`} href={path.href}>{t(path.label, { name: t(p.label) })}</Link><p className={styles.small}>{t(path.note)}</p></>}
        </li>;
      })}
    </ul>
    {setupProvider && <ManualConnectPanel t={t} provider={setupProvider} busy={busy} send={send} reload={reload} setAnnounce={setAnnounce} />}
  </section>;
}

function ManualConnectPanel({ t, provider, busy, send, reload, setAnnounce }: { t: T; provider: NoahSnsProvider; busy: boolean; send: Send; reload: () => Promise<void>; setAnnounce: Announce }) {
  const [channelSecret, setChannelSecret] = useState('');
  const [channelAccessToken, setChannelAccessToken] = useState('');
  const [replyAddress, setReplyAddress] = useState('');
  const isLine = provider === 'line';
  const submit = async (event: { preventDefault(): void }) => {
    event.preventDefault();
    const result = await send<{ account: AccountView }>('/api/noah/sns/accounts', { action: 'connect', provider, input: isLine ? { channelSecret, channelAccessToken } : { emailAddress: replyAddress } });
    if (result?.account) {
      setChannelSecret(''); setChannelAccessToken(''); setReplyAddress('');
      setAnnounce({ text: 'アカウントをつなぎました。', tone: 'ok' });
      await reload();
    }
  };
  return <section data-eye-lock="connect" className={styles.card} aria-labelledby={`${provider}-setup`} data-noah-manual-connect={provider}>
    <h3 id={`${provider}-setup`}>{t(isLine ? 'LINE をつなぐ' : 'メールの受け取り先を作る')}</h3>
    {isLine ? <>
      <p className={styles.small}>{t('LINE Developers でチャネルの秘密をコピーし、チャネルアクセストークンを発行してから、ここへ貼ります。Noah は入力後にボット情報を 1 回だけ確かめます。')}</p>
      <p className={styles.small}>{t('Webhook の住所')} <code>https://avoado.si/api/noah/sns/line/webhook</code>。{t('LINE 管理画面の応答メッセージはオフにしてください。')}</p>
      <form className={styles.manualForm} onSubmit={submit}>
        <label className={styles.field}><span>{t('チャネルの秘密')}</span><input type="password" autoComplete="off" value={channelSecret} onChange={(event) => setChannelSecret(event.target.value)} required /></label>
        <label className={styles.field}><span>{t('チャネルアクセストークン')}</span><textarea rows={2} autoComplete="off" value={channelAccessToken} onChange={(event) => setChannelAccessToken(event.target.value)} required /></label>
        <button type="submit" className={styles.primary} disabled={busy || !channelSecret || !channelAccessToken}>{t('つながったか確かめる')}</button>
      </form>
    </> : <>
      <p className={styles.small}>{t('作成した受け取り先へ転送し、送り主の本人確認が Cloudflare の DMARC で合格した時だけ自動返信します。')}</p>
      <form className={styles.manualForm} onSubmit={submit}>
        <label className={styles.field}><span>{t('返信元のメールアドレス')}</span><input type="email" autoComplete="email" value={replyAddress} onChange={(event) => setReplyAddress(event.target.value)} required /></label>
        <button type="submit" className={styles.primary} disabled={busy || !replyAddress}>{t('受け取り先を作る')}</button>
      </form>
    </>}
  </section>;
}

const postTime = (post: PostView, locale: string) => `${new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: post.timeZone }).format(post.publishAt)}（${post.timeZone}）`;
const isOpenPost = (post: PostView) => post.state === 'draft' || post.state === 'scheduled';
const formOf = (post: PostView): PostForm => ({ id: post.id, saved: post, provider: post.provider, accountId: post.accountId, body: post.body, localTime: post.localTime, timeZone: post.timeZone });

/** 予約投稿（R-eve-sns-extension-03）。欄を書く → サーバーが整えた中身を見る → 本人が 1 回「予約する」。中身を変えたら、もう一度押す。 */
function PostsSection({ t, locale, data, posts, setPosts, reloadPosts, form, setForm }: { t: T; locale: string; data: Data; posts: PostsData; setPosts: Dispatch<SetStateAction<PostsData>>; reloadPosts: () => Promise<boolean>; form: PostForm | null; setForm: Dispatch<SetStateAction<PostForm | null>> }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [problem, setProblem] = useState<{ field: string; message: string } | null>(null);
  /** 画面が描き直される前の 2 回目の押しも止める。 */
  const sending = useRef(false);
  const id = useId();
  const { ready, blocked } = useMemo(() => noahSnsPostTargets(data.providers.map((p) => ({ ...p, posting: p.posting ?? null })), data.accounts), [data.providers, data.accounts]);
  const target = form ? ready.find((item) => item.provider === form.provider && item.accountId === form.accountId) ?? null : null;
  const saved = form?.saved ?? null;
  const canPost = (provider: NoahSnsProvider) => data.providers.some((p) => p.provider === provider && p.status === 'ready' && p.posting);
  const reasonOf = (provider: NoahSnsProvider, accountId: string) => blocked.find((item) => item.provider === provider && item.accountId === accountId)?.reason ?? (canPost(provider) ? 'アカウントをつなぎ直すと使えます。' : NOAH_SNS_POST_UNCHECKED);
  const dirty = !!form && (!saved || saved.provider !== form.provider || saved.accountId !== form.accountId || saved.body !== form.body || saved.localTime !== form.localTime || saved.timeZone !== form.timeZone);
  const left = form && target ? target.posting.maxChars - noahSnsReplyLength(form.body.trim(), target.posting.weight) : null;
  const bodyProblem = problem?.field === 'body' ? problem.message : form?.body.trim() && target ? noahSnsPostProblem(form.body, target.posting) : null;
  const nameOf = (provider: NoahSnsProvider, accountId: string) => {
    const account = data.accounts.find((a) => a.provider === provider && a.accountId === accountId);
    return `${t(data.providers.find((p) => p.provider === provider)?.label ?? provider)} · ${account?.username ? `@${account.username}` : accountId}`;
  };
  const focusOn = (key: string) => requestAnimationFrame(() => document.getElementById(key)?.focus());
  const change = (patch: Partial<PostForm>) => { setForm((old) => old && { ...old, ...patch }); setProblem(null); setNotice(null); };
  const command = async (body: Record<string, unknown>): Promise<PostView | null> => {
    if (sending.current || !data.ownerScope) return null;
    sending.current = true; setBusy(true); setNotice(null); setProblem(null);
    try {
      let message = '通信できませんでした。少し後で、もう一度お試しください。', field = '';
      try {
        const response = await fetch('/api/noah/sns/posts', { method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: data.ownerScope }, body: JSON.stringify(body) });
        const result = await readJson<{ post?: PostView }>(response), post = result.post;
        if (response.ok && post) {
          setPosts((old) => ({ status: 'open', posts: old.posts.some((item) => item.id === post.id) ? old.posts.map((item) => item.id === post.id ? post : item) : [post, ...old.posts] }));
          return post;
        }
        message = result.error ?? '今はできません。少し後で、もう一度お試しください。'; field = result.field ?? '';
      } catch { /* 下で、今の状態を読み直す。 */ }
      await reloadPosts();
      if (['accountId', 'body', 'localTime'].includes(field)) setProblem({ field, message }); else setNotice({ text: message, tone: 'error' });
      return null;
    } finally { sending.current = false; setBusy(false); }
  };
  const review = async () => {
    if (!form) return;
    const post = { provider: form.provider, accountId: form.accountId, body: form.body, imageRefs: [], localTime: form.localTime, timeZone: form.timeZone };
    if (!target) { setProblem({ field: 'accountId', message: 'つないだアカウントを選んでください。' }); focusOn(`${id}-accountId`); return; }
    try { requireNoahSnsPost(post, target.posting, Date.now()); } catch (error) {
      const field = String((error as { field?: string }).field ?? 'body');
      setProblem({ field, message: (error as Error).message }); focusOn(`${id}-${field}`); return;
    }
    const next = await command(saved ? { action: 'edit', id: form.id, revision: saved.revision, post } : { action: 'create', id: form.id, post });
    if (next) { setForm(formOf(next)); focusOn(`${id}-review`); }
  };
  const schedule = async () => {
    if (!saved || dirty) return;
    const next = await command({ action: 'schedule', id: saved.id, revision: saved.revision, snapshotSha256: saved.snapshotSha256, confirmation: NOAH_SNS_POST_CONFIRMATION });
    if (next) { setForm(null); setNotice({ text: '予約しました。決めた時刻に 1 回だけ出します。', tone: 'ok' }); focusOn('sns-posts'); }
  };
  const cancel = async (post: PostView) => {
    if (!window.confirm(t(post.state === 'draft' ? 'この下書きを取り消しますか？' : 'この予約を取り消しますか？'))) return;
    const next = await command({ action: 'cancel', id: post.id, revision: post.revision });
    if (next) { setForm((old) => old?.id === next.id ? null : old); setNotice({ text: '取り消しました。この投稿は出ません。', tone: 'ok' }); }
  };
  const fieldProblem = (field: string, message: string | null) => message ? <p id={`${id}-${field}-err`} className={styles.fieldError} role="alert"><CircleAlert size={15} aria-hidden="true" />{t(message)}</p> : null;
  const problemOf = (field: string) => problem?.field === field ? problem.message : null;

  return <section className={styles.section} aria-labelledby="sns-posts" data-noah-sns-posts>
    <div className={styles.sectionHead}><h2 id="sns-posts" tabIndex={-1} className={styles.focusHead}>{t('決めた時刻に投稿する')}</h2>
      <button type="button" className={styles.secondary} disabled={busy} onClick={async () => { if (!await reloadPosts()) setNotice({ text: '読み込めませんでした。', tone: 'error' }); }}><RotateCcw size={18} aria-hidden="true" />{t('読み直す')}</button>
      <p>{t('中身を見て、1 回「予約する」を押すと、その時刻に 1 回だけ出します。1 時間より遅れた時は、出さずに知らせます。')}</p></div>
    <output className={styles.live} aria-live="polite" data-tone={notice?.tone}>{notice ? t(notice.text) : ''}</output>
    {form && <div className={styles.editor}>
      <div className={styles.card}>
        <fieldset className={styles.fieldset} disabled={busy}>
          <legend className={styles.srOnly}>{t('投稿の中身')}</legend>
          <div className={styles.field}><label htmlFor={`${id}-accountId`}>{t('出る先')}</label>
            <select id={`${id}-accountId`} value={target ? `${target.provider}/${target.accountId}` : ''} aria-describedby={problemOf('accountId') ? `${id}-accountId-err` : undefined} onChange={(e) => { const next = ready.find((item) => `${item.provider}/${item.accountId}` === e.target.value); change({ provider: next?.provider ?? '', accountId: next?.accountId ?? '' }); }}>
              <option value="">{t('選んでください')}</option>
              {ready.map((item) => <option key={`${item.provider}/${item.accountId}`} value={`${item.provider}/${item.accountId}`}>{`${t(item.label)} · ${item.name}`}</option>)}
            </select>
            {fieldProblem('accountId', problemOf('accountId'))}
            {!ready.length && <p className={styles.small} data-tone="warning">{t('使えるアカウントがありません。上の「つなぐ」から、次の SNS をつないでください: {names}', { names: data.providers.filter((p) => p.status === 'ready' && p.posting).map((p) => t(p.label)).join(' / ') })}</p>}
            {blocked.map((item) => <p key={`${item.provider}/${item.accountId}`} className={styles.small}>{`${t(item.label)} · ${item.name}: ${t(item.reason)}`}</p>)}
          </div>
          <div className={styles.field}><label htmlFor={`${id}-body`}>{t('投稿の文')}</label>
            <textarea id={`${id}-body`} rows={5} value={form.body} aria-invalid={bodyProblem ? true : undefined} aria-describedby={`${bodyProblem ? `${id}-body-err ` : ''}${id}-left`} onChange={(e) => change({ body: e.target.value })} />
            {fieldProblem('body', bodyProblem)}
            <div className={styles.textMeta}><span id={`${id}-left`} data-over={(left !== null && left < 0) || undefined}>{left === null ? t('出る先を選ぶと、残りの字数が出ます。') : left < 0 ? t('{n} 字 超えています', { n: -left }) : t('残り {n} 字', { n: left })}</span></div>
          </div>
          <p className={styles.small}>{t('画像つきの投稿は準備中です。今は文だけを出せます。')}</p>
          <div className={styles.field}><label htmlFor={`${id}-localTime`}>{t('出す日時')}</label>
            <input id={`${id}-localTime`} type="datetime-local" value={form.localTime} aria-invalid={problemOf('localTime') ? true : undefined} aria-describedby={`${problemOf('localTime') ? `${id}-localTime-err ` : ''}${id}-zone`} onChange={(e) => change({ localTime: e.target.value.slice(0, 16) })} />
            {fieldProblem('localTime', problemOf('localTime'))}
            <p id={`${id}-zone`} className={styles.small}>{t('時間帯: {zone}', { zone: form.timeZone })}</p>
          </div>
          {dirty && saved?.state === 'scheduled' && <p className={styles.small} data-tone="warning">{t('今は、直す前の中身で予約されています。「中身を確かめる」を押すと前の予約は外れ、もう一度「予約する」を押すまで出ません。')}</p>}
          <div className={styles.row}>
            <button type="button" className={dirty ? styles.primary : styles.secondary} disabled={!dirty} onClick={() => void review()}>{t('中身を確かめる')}</button>
            <button type="button" className={styles.secondary} onClick={() => { setForm(null); setProblem(null); focusOn('sns-posts'); }}>{t('閉じる')}</button>
          </div>
        </fieldset>
      </div>
      <div className={styles.card}>
        <h3 id={`${id}-review`} tabIndex={-1} className={styles.focusHead}>{t('この中身で出します')}</h3>
        {saved && !dirty ? <>
          <dl className={styles.confirm}>
            <div><dt>{t('出る先')}</dt><dd>{nameOf(saved.provider, saved.accountId)}</dd></div>
            <div><dt>{t('投稿の文')}</dt><dd>{saved.body}</dd></div>
            <div><dt>{t('画像')}</dt><dd>{t('なし（画像つきは準備中）')}</dd></div>
            <div><dt>{t('出す日時')}</dt><dd>{postTime(saved, locale)}</dd></div>
          </dl>
          {saved.state === 'scheduled' ? <p className={styles.badge} data-tone="ok"><Check size={14} aria-hidden="true" />{t('予約済み')}</p>
            : !target ? <p className={styles.small} data-tone="warning">{t(reasonOf(saved.provider, saved.accountId))}</p>
            : <button type="button" className={styles.go} disabled={busy} onClick={() => void schedule()}><CalendarClock size={18} aria-hidden="true" />{t('予約する')}</button>}
          <p className={styles.small}>{t('文・時刻・出る先を変えたら、もう一度「予約する」を押すまで出ません。')}</p>
        </> : <p className={styles.small}>{t('「中身を確かめる」を押すと、出す文と時刻がここに出ます。')}</p>}
      </div>
    </div>}
    {posts.posts.length > 0 && <>
      <h3 className={styles.postsHead}>{t('予約の一覧')}</h3>
      <ul className={styles.rules}>{posts.posts.map((post) => {
        const state = NOAH_SNS_POST_STATE_LABELS[post.state];
        return <li key={post.id} className={styles.rule} data-post-state={post.state}>
          <div className={styles.ruleHead}><strong>{nameOf(post.provider, post.accountId)}</strong><span className={styles.badge} data-tone={state.tone}>{t(state.label)}</span></div>
          <p className={`${styles.sentence} ${styles.pre}`}>{post.body}</p>
          <p className={styles.small}>{postTime(post, locale)}</p>
          {post.reason && <p className={styles.small} data-tone={state.tone}>{t(post.reason)}</p>}
          {post.state === 'unknown' && <p className={styles.small}>{t('送り直しはしません。')}</p>}
          {isOpenPost(post) && !canPost(post.provider) && <p className={styles.small} data-tone="warning">{t(reasonOf(post.provider, post.accountId))}</p>}
          {isOpenPost(post) && <div className={styles.row}>
            {canPost(post.provider) && <button type="button" className={styles.secondary} disabled={busy} onClick={() => { setForm(formOf(post)); setProblem(null); setNotice(null); focusOn('sns-posts'); }}>{t(post.state === 'draft' ? '確かめて予約する' : '直す')}</button>}
            <button type="button" className={styles.danger} disabled={busy} onClick={() => void cancel(post)}>{t(post.state === 'draft' ? '下書きを取り消す' : '予約を取り消す')}</button>
          </div>}
        </li>;
      })}</ul>
    </>}
  </section>;
}

function RulesSection({ t, locale, data, busy, send, reload, setAnnounce, edit }: { t: T; locale: string; data: Data; busy: boolean; send: Send; reload: () => Promise<void>; setAnnounce: Announce; edit: (rule: RuleView) => void }) {
  const anySending = data.accounts.some((a) => a.status !== 'revoked' && a.sending === 'on');
  const anyAccount = data.accounts.some((a) => a.status !== 'revoked');
  const command = async (rule: RuleView, action: string, message: string, extra: Record<string, unknown> = {}) => {
    const ok = await send(`/api/noah/sns/rules/${rule.id}`, { action, revision: rule.revision, ...extra });
    if (ok) { setAnnounce({ text: message, tone: 'ok' }); await reload(); }
  };
  return <section className={styles.section} aria-labelledby="sns-rules">
    <div className={styles.sectionHead}>
      <h2 id="sns-rules">{t('ルール')}</h2>
      {anyAccount && <button type="button" className={anySending ? styles.danger : styles.secondary} disabled={busy} onClick={async () => {
        if (anySending && !window.confirm(t('全部のアカウントの自動の返事を止めますか？'))) return;
        const ok = await send('/api/noah/sns/accounts', { action: anySending ? 'stop-all' : 'resume-all' });
        if (ok) { setAnnounce({ text: anySending ? '全部の自動の返事を止めました。' : '自動の返事をまた動かしました。', tone: 'ok' }); await reload(); }
      }}><Power size={18} aria-hidden="true" />{anySending ? t('全部を止める') : t('全部をまた動かす')}</button>}
    </div>
    {!data.rules.length ? <div className={styles.empty}><FlaskConical size={28} strokeWidth={1.5} aria-hidden="true" /><p>{t('まだルールがありません。上の型から 1 つ選ぶと、すぐに作れます。')}</p></div>
      : <ul className={styles.rules}>{data.rules.map((rule) => {
        const account = data.accounts.find((a) => a.provider === rule.provider && a.accountId === rule.accountId);
        return <li key={rule.id} className={styles.rule} data-state={rule.state}>
          <div className={styles.ruleHead}>
            <strong>{rule.spec?.name ?? t('（読めないルール）')}</strong>
            <span className={styles.badge} data-tone={rule.state === 'approved' ? 'ok' : rule.state === 'draft' ? 'muted' : 'warning'}>{t(STATE_LABEL[rule.state])}</span>
          </div>
          {rule.spec && <p className={styles.sentence}>{sentenceText(rule.spec, t, data.providers.find((p) => p.provider === rule.provider)?.label ?? rule.provider)}</p>}
          <dl className={styles.facts}>
            <div><dt>{t('アカウント')}</dt><dd>{account?.username ? `@${account.username}` : rule.accountId ? rule.accountId : t('まだ選んでいない')}</dd></div>
            <div><dt>{t('今日')}</dt><dd>{t('{count} / {limit} 件', { count: rule.sentToday, limit: rule.spec?.limits.daily ?? 0 })}</dd></div>
            <div><dt>{t('期限')}</dt><dd>{fmtDate(rule.expiresAt, locale)}</dd></div>
          </dl>
          {rule.pauseReason && rule.state !== 'approved' && <p className={styles.small} data-tone="warning">{reasonText(rule.pauseReason, t)}</p>}
          <div className={styles.row}>
            {rule.state === 'approved' && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void command(rule, 'pause', 'ルールを止めました。')}><Pause size={18} aria-hidden="true" />{t('止める')}</button>}
            {rule.state === 'paused' && rule.pauseReason === 'owner' && <button type="button" className={styles.primary} disabled={busy} onClick={() => void command(rule, 'resume', 'ルールをまた動かしました。')}><Play size={18} aria-hidden="true" />{t('また動かす')}</button>}
            {rule.renewable && <button type="button" className={styles.primary} disabled={busy} onClick={() => void command(rule, 'renew', '期限を延ばしました。', { snapshotSha256: rule.snapshotSha256, confirmation: NOAH_SNS_CONFIRMATION })}><RotateCcw size={18} aria-hidden="true" />{t('続ける')}</button>}
            {rule.state === 'stopped' && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void command(rule, 'draft', '下書きに戻しました。')}>{t('下書きに戻す')}</button>}
            {(rule.state !== 'stopped') && <button type="button" className={styles.secondary} disabled={busy || !rule.spec} onClick={() => edit(rule)}>{rule.state === 'draft' || rule.state === 'expired' ? t('確かめて動かす') : t('直す')}</button>}
            {rule.state !== 'approved' && <button type="button" className={styles.dangerQuiet} disabled={busy} aria-label={t('「{name}」を消す', { name: rule.spec?.name ?? '' })} onClick={() => { if (window.confirm(t('このルールを消しますか？'))) void command(rule, 'delete', 'ルールを消しました。'); }}><Trash2 size={18} aria-hidden="true" /></button>}
          </div>
        </li>;
      })}</ul>}
  </section>;
}

function EventsSection({ t, locale, data }: { t: T; locale: string; data: Data }) {
  const names = useMemo(() => Object.fromEntries(data.rules.map((r) => [r.id, r.spec?.name ?? ''])), [data.rules]);
  const sent = noahSnsSentSummary(data.rules);
  return <section className={styles.section} aria-labelledby="sns-events">
    <div className={styles.sectionHead}><h2 id="sns-events">{t('記録')}</h2><p>{t('他の人のコメントや DM の本文は、ここに出しません（Noah に残していません）。')}</p></div>
    {!!data.waiting && <output className={styles.small}>{t('上限に当たったので、残り {count} 人への返事を待たせています。上限が戻ってから、順に返します。', { count: data.waiting })}</output>}
    {data.rules.length > 0 && <p className={styles.sentSummary} data-noah-sns-sent-today={sent.total}><strong>{t('今日、自動で返した数: {count} 件', { count: sent.total })}</strong>{sent.byProvider.length > 0 && <small>{sent.byProvider.map(([provider, total]) => `${t(data.providers.find((p) => p.provider === provider)?.label ?? provider)} ${total}`).join(' / ')}</small>}</p>}
    {!data.events.length ? <div className={styles.empty}><History size={28} strokeWidth={1.5} aria-hidden="true" /><p>{t('まだ記録がありません。ルールが動くと、ここに並びます。')}</p></div>
      : <ul className={styles.events}>{data.events.map((event) => <li key={event.id}>
        <Link className={styles.event} href={`/noah/sns/events/${event.id}`}>
          <span className={styles.eventTime}>{fmtTime(event.receivedAt, locale)}</span>
          <span className={styles.eventMain}>
            <span className={styles.eventLine}><strong>{t(KIND_LABEL[event.kind] ?? event.kind)}</strong><span className={styles.badge} data-tone={event.status === 'sent' || event.status === 'inbox' || event.status === 'notified' ? 'ok' : event.status === 'failed' ? 'error' : 'muted'}>{t(EVENT_LABEL[event.status] ?? event.status)}</span></span>
            <small>{event.ruleId ? names[event.ruleId] || t('消したルール') : t('ルールなし')}{event.skipReason ? ` · ${t(SKIP_LABEL[event.skipReason] ?? event.skipReason)}` : ''}{event.errorCode ? ` · ${event.errorCode}` : ''}</small>
            {(event.sentReplyText || event.sentDmText) && <small className={styles.eventSent}>{event.sentReplyText ?? event.sentDmText}</small>}
          </span>
        </Link>
      </li>)}</ul>}
  </section>;
}

/** 「〔インスタ〕で〔コメント〕に〔『料金』か『予約』〕が入っていたら、〔コメントに返して、DM を送る〕」の文。 */
function sentenceParts(s: NoahSnsRuleSpec, t: T) {
  const kinds = s.trigger.kinds.map((k) => t(KIND_LABEL[k])).join(t('か'));
  const words = s.condition.keywords.length ? s.condition.keywords.map((k) => `「${k}」`).join(s.condition.match === 'all' ? t('と') : t('か')) : null;
  const hours = s.condition.hours ? t('{start} 時〜{end} 時', { start: s.condition.hours.start, end: s.condition.hours.end }) : null;
  return { kinds, words, hours, action: t(ACTION_LABEL[s.action]) };
}
function sentenceText(s: NoahSnsRuleSpec, t: T, label: string) {
  const p = sentenceParts(s, t);
  return `${t(label)} ${t('で')} ${p.kinds}${t('が来て')}${p.words ? `、${p.words}${t('が入っていたら')}` : ''}${p.hours ? `（${p.hours}）` : ''}、${p.action}`;
}

const FIELD_GROUP: Record<string, string> = { name: 'name', trigger: 'trigger', condition: 'condition', action: 'action', writing: 'writing', limits: 'limits', expiresInDays: 'limits', spec: 'name' };
const groupOf = (field: string) => FIELD_GROUP[field.split('.')[0]] ?? 'name';

function RuleEditor({ t, locale, editing, data, view, busy, onTouched, onSaved, onApproved, send, setAnnounce }: {
  t: T; locale: string; editing: Editing; data: Data; view: ProviderView; busy: boolean;
  onTouched: (value: boolean) => void; onSaved: (rule: RuleView, message: string | null) => Promise<void>; onApproved: () => Promise<void>; send: Send; setAnnounce: Announce;
}) {
  const [draft, setDraft] = useState<NoahSnsRuleSpec>(() => fitWriting(editing.spec));
  const [accountId, setAccountId] = useState(editing.accountId);
  // 型や Eve の下書きは文まで埋まっているので、直す文の欄を先に開く。白紙と、保存したルールは「きっかけ」から。
  const [openGroup, setOpenGroup] = useState<string>(() => !editing.ruleId && [...editing.spec.writing.replyTexts, ...editing.spec.writing.dmTexts].some((text) => text.trim()) ? 'writing' : 'trigger');
  const [focus, setFocus] = useState<{ which: NoahSnsSendAction; index: number }>({ which: sends(editing.spec.action, 'reply') ? 'reply' : 'dm', index: 0 });
  const [sample, setSample] = useState(() => sampleFor(editing.spec));
  const [preview, setPreview] = useState<PreviewResult | null>(editing.preview ?? null);
  const running = useRef(false);
  const [trying, setTrying] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [link, setLink] = useState('');
  const [avoid, setAvoid] = useState('');
  const id = useId();
  const caps = useMemo(() => capsOf(view), [view]);
  const isX = editing.provider === 'x';
  const modelAvailable = data.modelAvailable && (!isX || view.aiReplyAllowed === true);
  const check = useMemo(() => {
    const result = validateNoahSnsRule(draft, caps);
    if (!result.ok || !isX) return result;
    const problem = noahXRuleProblem(result.spec, { NOAH_X_SNS_AI_APPROVED: view.aiReplyAllowed ? '1' : undefined });
    if (!problem) return result;
    const missingKeyword = result.spec.action === 'reply' && result.spec.condition.keywords.length === 0;
    return { ok: false as const, field: missingKeyword ? 'condition.keywords' : 'action', message: problem };
  }, [draft, caps, isX, view.aiReplyAllowed]);
  const saved = data.rules.find((r) => r.id === editing.ruleId) ?? null;
  const dirty = !saved || JSON.stringify(saved.spec) !== JSON.stringify(check.ok ? check.spec : draft) || saved.accountId !== accountId;
  const accounts = data.accounts.filter((a) => a.provider === editing.provider && a.status !== 'revoked');
  const account = accounts.find((a) => a.accountId === accountId) ?? null;
  const update = (next: NoahSnsRuleSpec) => { setDraft(next); setPreview(null); onTouched(true); };
  const set = <K extends keyof NoahSnsRuleSpec>(key: K, value: NoahSnsRuleSpec[K]) => update({ ...draft, [key]: value });
  const setWriting = (patch: Partial<NoahSnsRuleSpec['writing']>) => update({ ...draft, writing: { ...draft.writing, ...patch } });
  const setAi = (patch: Partial<NonNullable<NoahSnsRuleSpec['writing']['ai']>>) => setWriting({ ai: { ...(draft.writing.ai ?? { purpose: '', tone: '', mustInclude: '', avoid: [], fallbackReply: '', fallbackDm: '' }), ...patch } });
  const openTo = (group: string) => { setOpenGroup(group); requestAnimationFrame(() => document.getElementById(`${id}-${group}`)?.querySelector<HTMLElement>('summary')?.focus()); };
  const problemGroup = check.ok ? null : groupOf(check.field);
  /** 確かめの結果が、この欄（field の先頭が prefix）を指す時、その欄のすぐ下に理由を出す。 */
  const fieldProblem = (prefix: string) => !check.ok && (check.field === prefix || check.field.startsWith(`${prefix}.`))
    ? <p id={`${id}-err-${prefix}`} className={styles.fieldError}><CircleAlert size={15} aria-hidden="true" />{t(check.message)}</p> : null;
  const describedBy = (prefix: string) => (!check.ok && (check.field === prefix || check.field.startsWith(`${prefix}.`)) ? `${id}-err-${prefix}` : undefined);

  const persist = async (): Promise<RuleView | null> => {
    if (!check.ok) { openTo(groupOf(check.field)); setAnnounce({ text: check.message, tone: 'error' }); return null; }
    const body = { provider: editing.provider, accountId, spec: check.spec };
    onTouched(false);
    const result = editing.ruleId && saved
      ? await send<{ rule: RuleView }>(`/api/noah/sns/rules/${editing.ruleId}`, { ...body, revision: saved.revision }, 'PUT')
      : await send<{ rule: RuleView }>('/api/noah/sns/rules', body);
    if (!result?.rule) onTouched(true);
    return result?.rule ?? null;
  };
  const save = async () => {
    if (running.current) return;
    running.current = true;
    try {
      const rule = await persist();
      if (rule) await onSaved(rule, editing.wasApproved ? '保存しました。ルールは止まっています。下で確かめて、もう一度動かしてください。' : '下書きを保存しました。下で確かめて、動かせます。');
    } finally { running.current = false; }
  };
  /** 動かす: まだ保存していなければ保存し、画面に出している中身と同じ物だけを承認する。押すのは 1 回。 */
  const approve = async () => {
    if (!check.ok || !account || running.current) return;
    running.current = true;
    try {
      const target = saved && !dirty ? saved : await persist();
      if (!target) return;
      if (target.accountId !== accountId || JSON.stringify(target.spec) !== JSON.stringify(check.spec)) {
        await onSaved(target, null);
        setAnnounce({ text: '中身が変わりました。読み直して、確かめてください。', tone: 'error' });
        return;
      }
      const result = await send<{ rule: RuleView }>(`/api/noah/sns/rules/${target.id}`, { action: 'approve', revision: target.revision, snapshotSha256: target.snapshotSha256, confirmation: NOAH_SNS_CONFIRMATION });
      // 動かせなかった時も、保存した下書きを開いたままにする（もう一度押しても、下書きは増えない）。
      if (result?.rule) await onApproved(); else if (target !== saved) await onSaved(target, null);
    } finally { running.current = false; }
  };
  const tryIt = async () => {
    if (!check.ok) { openTo(groupOf(check.field)); setAnnounce({ text: check.message, tone: 'error' }); return; }
    setTrying(true);
    const result = await send<PreviewResult>('/api/noah/sns/rules/preview', { provider: editing.provider, spec: check.spec, sample });
    setTrying(false);
    if (result) setPreview(result);
  };

  // 相手に届く形の見本（打つたびに変わる）。
  const event = { actorName: sample.name };
  const replyText = draft.writing.mode === 'fixed' ? (draft.writing.replyTexts.length ? renderNoahSnsFixed(draft, 'reply', focus.which === 'reply' ? focus.index : 0, event) : '') : draft.writing.ai?.fallbackReply ? renderNoahSnsFixed({ ...draft, writing: { ...draft.writing, replyTexts: [draft.writing.ai.fallbackReply] } }, 'reply', 0, event) : '';
  const dmBase = draft.writing.mode === 'fixed' ? (draft.writing.dmTexts.length ? renderNoahSnsFixed(draft, 'dm', focus.which === 'dm' ? focus.index : 0, event) : '') : draft.writing.ai?.fallbackDm ? renderNoahSnsFixed({ ...draft, writing: { ...draft.writing, dmTexts: [draft.writing.ai.fallbackDm] } }, 'dm', 0, event) : '';
  const dmText = draft.writing.mode === 'ai' && draft.writing.disclose && dmBase ? `${dmBase}\n${noahSnsDisclosure(locale === 'ja' ? 'ja' : locale)}` : dmBase;
  const parts = sentenceParts(draft, t);

  const chip = (group: string, text: string) => <button type="button" className={styles.chip} data-open={openGroup === group || undefined} data-problem={problemGroup === group || undefined} onClick={() => openTo(group)}>{text}</button>;
  const group = (key: string, title: string, children: ReactNode) => <details id={`${id}-${key}`} className={styles.group} open={openGroup === key} data-problem={problemGroup === key || undefined} onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) setOpenGroup(key); else if (openGroup === key) setOpenGroup(''); }}>
    <summary>{t(title)}{problemGroup === key && <span className={styles.dot} aria-label={t('直す所があります')} />}</summary>
    <div className={styles.groupBody}>{children}</div>
  </details>;

  const textList = (which: NoahSnsSendAction) => {
    const list = which === 'reply' ? draft.writing.replyTexts : draft.writing.dmTexts;
    const max = which === 'reply' ? view.replyMaxChars ?? 300 : view.dmMaxBytes ?? 1000;
    const setList = (next: string[]) => setWriting(which === 'reply' ? { replyTexts: next } : { dmTexts: next });
    return <fieldset className={styles.fieldset}>
      <legend>{which === 'reply' ? t('公開の返事の文（1〜5 個を順に使います）') : t('DM の文（1〜5 個を順に使います）')}</legend>
      {list.map((text, index) => {
        const outgoing = noahSnsProviderText(editing.provider, which, text);
        const used = which === 'reply' ? noahSnsReplyLength(outgoing, caps.capabilities.replyWeight) : noahSnsBytes(outgoing);
        const reason = text.trim() ? noahSnsTextProblem(text, which, draft, caps) : null;
        const own = `writing.${which}Texts.${index}`;
        const message = reason ? GUARD_MESSAGES[reason] : !check.ok && check.field === own ? check.message : null;
        const errorId = `${id}-${which}-${index}-err`;
        return <div key={index} className={styles.textItem}>
          <label className={styles.srOnly} htmlFor={`${id}-${which}-${index}`}>{t('{n} 個目', { n: index + 1 })}</label>
          <textarea id={`${id}-${which}-${index}`} rows={3} value={text} aria-invalid={message ? true : undefined} aria-describedby={message ? errorId : undefined} onFocus={() => setFocus({ which, index })} onChange={(e) => { const next = [...list]; next[index] = e.target.value; setList(next); setFocus({ which, index }); }} placeholder={t('例: {name}さん、ありがとうございます！')} />
          {message && <p id={errorId} className={styles.fieldError}><CircleAlert size={15} aria-hidden="true" />{t(message)}</p>}
          <div className={styles.textMeta}>
            <span data-over={used > max || undefined}>{which === 'reply' ? t('{used} / {max} 字', { used, max }) : t('{used} / {max} バイト', { used, max })}</span>
            {list.length > 1 && <button type="button" className={styles.iconButton} aria-label={t('{n} 個目を消す', { n: index + 1 })} onClick={() => { setList(list.filter((_, i) => i !== index)); setFocus({ which, index: 0 }); }}><X size={18} aria-hidden="true" /></button>}
          </div>
        </div>;
      })}
      {list.length < NOAH_SNS_LIMITS.textsMax && <button type="button" className={styles.secondary} onClick={() => { setList([...list, '']); setFocus({ which, index: list.length }); }}><Plus size={18} aria-hidden="true" />{t('文を足す')}</button>}
      <p className={styles.hint}>{t('{name} と書くと、相手の名前に置き換わります（1 回まで）。同じ文を続けて送らないよう、いくつか用意すると安心です。')}</p>
    </fieldset>;
  };
  const tags = (label: string, values: string[], input: string, setInput: (v: string) => void, onChange: (v: string[]) => void, max: number, placeholder: string, inputMode: 'text' | 'url' = 'text') => <div className={styles.tags}>
    <label htmlFor={`${id}-${label}`}>{t(label)}</label>
    <ul className={styles.tagList}>{values.map((value, i) => <li key={`${value}-${i}`}><span>{value}</span><button type="button" className={styles.iconButton} aria-label={t('「{value}」を消す', { value })} onClick={() => onChange(values.filter((_, k) => k !== i))}><X size={16} aria-hidden="true" /></button></li>)}</ul>
    {values.length < max && <div className={styles.addRow}>
      <input id={`${id}-${label}`} type={inputMode} inputMode={inputMode === 'url' ? 'url' : undefined} value={input} placeholder={t(placeholder)} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (input.trim()) { onChange([...values, input.trim()]); setInput(''); } } }} />
      <button type="button" className={styles.secondary} disabled={!input.trim()} onClick={() => { onChange([...values, input.trim()]); setInput(''); }}><Plus size={18} aria-hidden="true" />{t('足す')}</button>
    </div>}
  </div>;

  const sendsReply = sends(draft.action, 'reply'), sendsDm = sends(draft.action, 'dm'), sendsAny = sendsReply || sendsDm;
  /** 「動かす」の前に見せる中身。押すと、この中身のまま保存して動かす。 */
  const shown = check.ok ? check.spec : null;
  const agentWaiting = !!draft.writing.agent && !data.agentWriter, sampleLeft = !!shown?.writing.links.includes(NOAH_SNS_SAMPLE_LINK);
  return <div className={styles.editor}>
    {editing.note && <p className={styles.notice} data-tone="warning"><CircleAlert size={18} aria-hidden="true" /><span>{t(editing.note)}</span></p>}
    <div className={styles.editorMain}>
      <div className={styles.nameRow}>
        <label htmlFor={`${id}-name`}>{t('ルールの名前')}</label>
        <input id={`${id}-name`} value={draft.name} maxLength={NOAH_SNS_LIMITS.nameMax} aria-describedby={describedBy('name')} onChange={(e) => set('name', e.target.value)} onFocus={() => setOpenGroup('name')} />
        {fieldProblem('name')}
      </div>
      <p className={styles.formula} aria-label={t('ルールの文')}>
        {chip('trigger', t(view.label))}<span className={styles.joint}>{t('で')}</span>{chip('trigger', parts.kinds || t('きっかけを選ぶ'))}<span className={styles.joint}>{t('が来て')}</span>
        {chip('condition', parts.words ?? t('どんな言葉でも'))}{parts.words ? <span className={styles.joint}>{t('が入っていたら')}</span> : null}{parts.hours ? <><span className={styles.joint}>{t('、')}</span>{chip('condition', parts.hours)}<span className={styles.joint}>{t('の間なら')}</span></> : null}<span className={styles.joint}>{t('、')}</span>
        {chip('action', parts.action)}
      </p>
      {group('trigger', 'きっかけ', <>
        <div className={styles.field}><label htmlFor={`${id}-account`}>{t('アカウント')}</label>
          <select id={`${id}-account`} value={accountId} onChange={(e) => { setAccountId(e.target.value); onTouched(true); }}>
            <option value="">{t('まだつないでいない（下書きで作る）')}</option>
            {accounts.map((a) => <option key={a.accountId} value={a.accountId}>{a.username ? `@${a.username}` : a.accountId}</option>)}
          </select></div>
        <fieldset className={styles.fieldset}><legend>{t('何が来た時')}</legend>
          <div className={styles.checks}>{view.triggers.map((kind) => <label key={kind} className={styles.check}><input type="checkbox" checked={draft.trigger.kinds.includes(kind)} onChange={(e) => set('trigger', { ...draft.trigger, kinds: e.target.checked ? [...draft.trigger.kinds, kind] : draft.trigger.kinds.filter((k) => k !== kind) })} /><span>{t(KIND_LABEL[kind])}</span></label>)}</div>
          {fieldProblem('trigger.kinds')}
        </fieldset>
        <fieldset className={styles.fieldset}><legend>{t('どの投稿')}</legend>
          <div className={styles.checks}>
            <label className={styles.check}><input type="radio" name={`${id}-posts`} checked={draft.trigger.posts === 'all'} onChange={() => set('trigger', { ...draft.trigger, posts: 'all' })} /><span>{t('全部の投稿')}</span></label>
            <label className={styles.check}><input type="radio" name={`${id}-posts`} checked={draft.trigger.posts !== 'all'} onChange={() => set('trigger', { ...draft.trigger, posts: [] })} /><span>{t('決めた投稿だけ')}</span></label>
          </div>
          {draft.trigger.posts !== 'all' && <div className={styles.field}><label htmlFor={`${id}-posts-list`}>{t('投稿の ID（1 行に 1 つ）')}</label><textarea id={`${id}-posts-list`} rows={3} value={draft.trigger.posts.join('\n')} onChange={(e) => set('trigger', { ...draft.trigger, posts: e.target.value.split('\n').map((v) => v.trim()).filter(Boolean) })} /></div>}
          {fieldProblem('trigger.posts')}
        </fieldset>
      </>)}
      {group('condition', '条件', <>
        {tags(isX && draft.action === 'reply' ? '相手が返事を求める言葉（必須）' : '含む言葉（空なら、何でも）', draft.condition.keywords, keyword, setKeyword, (v) => set('condition', { ...draft.condition, keywords: v }), NOAH_SNS_LIMITS.keywordsMax, '例: 料金')}
        {fieldProblem('condition.keywords')}
        <div className={styles.checks} role="radiogroup" aria-label={t('言葉の当て方')}>
          <label className={styles.check}><input type="radio" name={`${id}-match`} checked={draft.condition.match === 'any'} onChange={() => set('condition', { ...draft.condition, match: 'any' })} /><span>{t('どれか 1 つ')}</span></label>
          <label className={styles.check}><input type="radio" name={`${id}-match`} checked={draft.condition.match === 'all'} onChange={() => set('condition', { ...draft.condition, match: 'all' })} /><span>{t('全部')}</span></label>
        </div>
        <fieldset className={styles.fieldset}><legend>{t('だれから')}</legend>
          <div className={styles.checks}>
            <label className={styles.check}><input type="radio" name={`${id}-from`} checked={draft.condition.from === 'anyone'} onChange={() => set('condition', { ...draft.condition, from: 'anyone' })} /><span>{t('だれでも')}</span></label>
            <label className={styles.check}><input type="radio" name={`${id}-from`} checked={draft.condition.from !== 'anyone'} onChange={() => set('condition', { ...draft.condition, from: [] })} /><span>{t('決めた人だけ')}</span></label>
          </div>
          {draft.condition.from !== 'anyone' && <div className={styles.field}><label htmlFor={`${id}-from-list`}>{t('名前か ID（1 行に 1 つ）')}</label><textarea id={`${id}-from-list`} rows={3} value={draft.condition.from.join('\n')} onChange={(e) => set('condition', { ...draft.condition, from: e.target.value.split('\n').map((v) => v.trim()).filter(Boolean) })} /></div>}
          {fieldProblem('condition.from')}
        </fieldset>
        <fieldset className={styles.fieldset}><legend>{t('時間帯（日本の時刻）')}</legend>
          <label className={styles.check}><input type="checkbox" checked={!!draft.condition.hours} onChange={(e) => set('condition', { ...draft.condition, hours: e.target.checked ? { start: 18, end: 9, timeZone: 'Asia/Tokyo' } : null })} /><span>{t('時間帯を決める')}</span></label>
          {draft.condition.hours && <div className={styles.hours}>
            <label>{t('から')}<select value={draft.condition.hours.start} onChange={(e) => set('condition', { ...draft.condition, hours: { ...draft.condition.hours!, start: Number(e.target.value) } })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{t('{h} 時', { h })}</option>)}</select></label>
            <label>{t('まで')}<select value={draft.condition.hours.end} onChange={(e) => set('condition', { ...draft.condition, hours: { ...draft.condition.hours!, end: Number(e.target.value) } })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{t('{h} 時', { h })}</option>)}</select></label>
          </div>}
          {fieldProblem('condition.hours')}
        </fieldset>
      </>)}
      {group('action', 'する事', <div className={styles.choices} role="radiogroup" aria-label={t('する事')}>
        {(['reply', 'dm', 'reply+dm', 'inbox', 'notify'] as NoahSnsAction[]).map((action) => {
          const possible = (editing.provider !== 'x' || action !== 'reply+dm') &&
            (!sends(action, 'reply') || view.actions.includes('reply')) && (!sends(action, 'dm') || view.actions.includes('dm'));
          return <label key={action} className={styles.choice} data-disabled={!possible || undefined}><input type="radio" name={`${id}-action`} disabled={!possible} checked={draft.action === action} onChange={() => { const next = fitWriting({ ...draft, action }); update(next); setFocus({ which: sends(action, 'reply') ? 'reply' : 'dm', index: 0 }); }} /><span>{t(ACTION_LABEL[action])}</span></label>;
        })}
        {fieldProblem('action')}
        {editing.provider === 'x' && <p className={styles.hint}>{t('投稿に「指定の言葉で返信するとリンクを送ります」と書き、相手が求めた時だけ 1 回返します。')}</p>}
        {editing.provider === 'youtube' && <p className={styles.hint}>{t('YouTube の返信は 1 アカウントにつき 1 日 10 件までです。')}</p>}
        {(draft.action === 'inbox' || draft.action === 'notify') && <p className={styles.hint}>{draft.action === 'inbox' ? t('受け取り箱は準備中です。今は記録にだけ残ります。') : t('知らせは準備中です。今は記録にだけ残ります。')}</p>}
      </div>)}
      {sendsAny && group('writing', '書き方', <>
        <div className={styles.segment} role="radiogroup" aria-label={t('書き方')}>
          <label data-on={draft.writing.mode === 'fixed' || undefined}><input type="radio" name={`${id}-mode`} checked={draft.writing.mode === 'fixed'} onChange={() => update(fitWriting({ ...draft, writing: { ...draft.writing, mode: 'fixed' } }))} /><span>{t('決めた文')}</span></label>
          <label data-on={draft.writing.mode === 'ai' || undefined} data-off={!modelAvailable || undefined}><input type="radio" name={`${id}-mode`} checked={draft.writing.mode === 'ai'} disabled={!modelAvailable} onChange={() => update(fitWriting({ ...draft, writing: { ...draft.writing, mode: 'ai' } }))} /><span>{t('モデルが書く')}</span></label>
        </div>
        {isX && !view.aiReplyAllowed && <p className={styles.hint}>{t('X の AI による自動返信には、X の書面での承認が必要です。')}</p>}
        {!data.modelAvailable && <p className={styles.hint}>{draft.writing.mode === 'ai' ? t('今はモデルが使えないので、このルールは保存も動かしもできません。「決めた文」を選んでください。') : t('今はモデルが使えないので、「決めた文」だけを選べます。')}</p>}
        {draft.writing.agent && <p className={styles.hint} data-noah-sns-agent-name>{t('文を書く Agent: {name}', { name: draft.writing.agent.name })}</p>}
        {draft.writing.mode === 'fixed' ? <>{sendsReply && textList('reply')}{sendsDm && textList('dm')}</> : <>
          <div className={styles.field}><label htmlFor={`${id}-purpose`}>{t('何のための返事か')}</label><textarea id={`${id}-purpose`} rows={2} maxLength={NOAH_SNS_LIMITS.purposeMax} value={draft.writing.ai?.purpose ?? ''} aria-describedby={describedBy('writing.ai.purpose')} onChange={(e) => setAi({ purpose: e.target.value })} placeholder={t('例: 料金の質問に、料金の頁を案内する')} />{fieldProblem('writing.ai.purpose')}</div>
          <div className={styles.field}><label htmlFor={`${id}-tone`}>{t('口調')}</label><input id={`${id}-tone`} maxLength={NOAH_SNS_LIMITS.toneMax} value={draft.writing.ai?.tone ?? ''} aria-describedby={describedBy('writing.ai.tone')} onChange={(e) => setAi({ tone: e.target.value })} placeholder={t('例: ていねいで、短く')} />{fieldProblem('writing.ai.tone')}</div>
          <div className={styles.field}><label htmlFor={`${id}-must`}>{t('必ず入れる事')}</label><textarea id={`${id}-must`} rows={2} maxLength={NOAH_SNS_LIMITS.mustIncludeMax} value={draft.writing.ai?.mustInclude ?? ''} aria-describedby={describedBy('writing.ai.mustInclude')} onChange={(e) => setAi({ mustInclude: e.target.value })} />{fieldProblem('writing.ai.mustInclude')}</div>
          {tags('入れてはいけない事', draft.writing.ai?.avoid ?? [], avoid, setAvoid, (v) => setAi({ avoid: v }), NOAH_SNS_LIMITS.avoidMax, '例: 値引き')}
          {fieldProblem('writing.ai.avoid')}
          {sendsReply && <div className={styles.field}><label htmlFor={`${id}-fb-reply`}>{t('うまく書けない時の文（公開の返事）')}</label><textarea id={`${id}-fb-reply`} rows={2} value={draft.writing.ai?.fallbackReply ?? ''} aria-describedby={describedBy('writing.ai.fallbackReply')} onChange={(e) => setAi({ fallbackReply: e.target.value })} />{fieldProblem('writing.ai.fallbackReply')}</div>}
          {sendsDm && <div className={styles.field}><label htmlFor={`${id}-fb-dm`}>{t('うまく書けない時の文（DM）')}</label><textarea id={`${id}-fb-dm`} rows={2} value={draft.writing.ai?.fallbackDm ?? ''} aria-describedby={describedBy('writing.ai.fallbackDm')} onChange={(e) => setAi({ fallbackDm: e.target.value })} />{fieldProblem('writing.ai.fallbackDm')}</div>}
          <label className={styles.check}><input type="checkbox" checked={draft.writing.disclose} onChange={(e) => setWriting({ disclose: e.target.checked })} /><span>{t('DM の最後に「（自動の返事です）」と付ける')}</span></label>
          <p className={styles.hint}>{t('モデルの文は、送る前に守り（リンク・他の人の @・連絡先・鍵・入れてはいけない事）を通します。外れたら、うまく書けない時の文を送ります。')}</p>
        </>}
        {tags('入れてよいリンク（https だけ）', draft.writing.links, link, setLink, (v) => setWriting({ links: v }), NOAH_SNS_LIMITS.linksMax, 'https://', 'url')}
        {fieldProblem('writing.links')}
        {!view.replyAllowsLinks && sendsReply && <p className={styles.hint}>{t('{name} の公開の返事にはリンクを入れられません。リンクは DM で送ってください。', { name: t(view.label) })}</p>}
      </>)}
      {group('limits', '上限と期限', <div className={styles.grid2}>
        <div className={styles.field}><label htmlFor={`${id}-daily`}>{t('1 日に送る上限')}</label><input id={`${id}-daily`} type="number" inputMode="numeric" min={1} max={NOAH_SNS_LIMITS.dailyMax} value={draft.limits.daily} onChange={(e) => set('limits', { ...draft.limits, daily: Math.trunc(Number(e.target.value)) })} /></div>
        <div className={styles.field}><label htmlFor={`${id}-actor`}>{t('同じ人へ、次に送るまで（時間）')}</label><input id={`${id}-actor`} type="number" inputMode="numeric" min={1} max={NOAH_SNS_LIMITS.perActorHoursMax} value={draft.limits.perActorHours} onChange={(e) => set('limits', { ...draft.limits, perActorHours: Math.trunc(Number(e.target.value)) })} /></div>
        <div className={styles.field}><label htmlFor={`${id}-expires`}>{t('動かす期間')}</label><select id={`${id}-expires`} value={draft.expiresInDays} onChange={(e) => set('expiresInDays', Number(e.target.value) as NoahSnsRuleSpec['expiresInDays'])}>{[30, 90, 180, 365].map((d) => <option key={d} value={d}>{t('{d} 日', { d })}</option>)}</select></div>
        {fieldProblem('limits')}
      </div>)}
      {!check.ok && <p className={styles.problem} role="alert"><CircleAlert size={18} aria-hidden="true" /><span>{t(check.message)}</span><button type="button" className={styles.link} onClick={() => openTo(groupOf(check.field))}>{t('その欄へ')}</button></p>}
    </div>

    <aside className={styles.side} aria-label={t('相手に届く形の見本')}>
      <div className={styles.phone}>
        <p className={styles.phoneHead}>{t('相手に届く形')}</p>
        <div className={styles.bubbleIn}><span className={styles.who}>@{sample.name || t('相手')}</span>{sample.text || t('（見本の文）')}<small>{t(KIND_LABEL[sample.kind])}</small></div>
        {sendsReply && <div className={styles.bubbleOut}><span className={styles.who}>{t('公開の返事')}</span>{replyText ? noahSnsProviderText(editing.provider, 'reply', replyText) : <em>{t('（文を入れてください）')}</em>}</div>}
        {sendsDm && <div className={styles.bubbleOut} data-dm><span className={styles.who}>{t('DM')}</span>{dmText ? noahSnsProviderText(editing.provider, 'dm', dmText).split('\n').map((line, i) => <span key={i} className={styles.line}>{line}</span>) : <em>{t('（文を入れてください）')}</em>}</div>}
        {draft.writing.mode === 'ai' && sendsAny && <p className={styles.small}>{t('モデルが書く文は、試すと見られます。ここには、うまく書けない時の文を出しています。')}</p>}
        {draft.action === 'inbox' && <div className={styles.bubbleOut} data-system><Inbox size={16} aria-hidden="true" />{t('受け取り箱に入れます')}</div>}
        {draft.action === 'notify' && <div className={styles.bubbleOut} data-system><Bell size={16} aria-hidden="true" />{t('あなたに知らせます')}</div>}
      </div>

      <section className={styles.card} aria-labelledby={`${id}-try`}>
        <h2 id={`${id}-try`}><FlaskConical size={18} aria-hidden="true" />{t('試す')}</h2>
        <p className={styles.small}>{t('見本を打って試します。何も送りません。保存もしません。')}</p>
        <div className={styles.grid2}>
          <div className={styles.field}><label htmlFor={`${id}-s-kind`}>{t('種類')}</label><select id={`${id}-s-kind`} value={sample.kind} onChange={(e) => { setSample({ ...sample, kind: e.target.value as NoahSnsEventKind }); setPreview(null); }}>{view.triggers.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}</select></div>
          <div className={styles.field}><label htmlFor={`${id}-s-name`}>{t('相手の名前')}</label><input id={`${id}-s-name`} value={sample.name} maxLength={60} onChange={(e) => { setSample({ ...sample, name: e.target.value }); setPreview(null); }} /></div>
        </div>
        <div className={styles.field}><label htmlFor={`${id}-s-text`}>{t('見本の文')}</label><textarea id={`${id}-s-text`} rows={2} maxLength={1000} value={sample.text} onChange={(e) => { setSample({ ...sample, text: e.target.value }); setPreview(null); }} /></div>
        <button type="button" className={styles.primary} disabled={busy || trying || !data.signedIn || agentWaiting} onClick={() => void tryIt()}><FlaskConical size={18} aria-hidden="true" />{trying ? t('試しています') : t('試す')}</button>
        {!data.signedIn && <p className={styles.small}>{t('試すには、サインインが要ります。')}</p>}
        {agentWaiting && <p className={styles.small} data-tone="warning">{t(NOAH_SNS_AGENT_WAITING)}</p>}
        <div aria-live="polite">{preview && <div className={styles.result} data-tone={preview.matched ? 'ok' : 'muted'}>
          <p><strong>{preview.matched ? t('当たります') : t('当たりません')}</strong>{!preview.matched && <> — {t('きっかけ・言葉・相手・時間帯を見直してください。')}</>}</p>
          {preview.outputs?.map((o, i) => <div key={i} className={styles.resultItem} data-ok={o.ok || undefined}>
            <small>{o.which === 'reply' ? t('公開の返事') : t('DM')}{o.index !== null ? ` · ${t('{n} 個目', { n: o.index + 1 })}` : ''}{o.source === 'model' ? ` · ${t('モデルの文')}` : o.source === 'fallback' ? ` · ${t('うまく書けない時の文')}` : ''}</small>
            <p>{o.text || t('（文がありません）')}</p>
            {!o.ok && <p className={styles.small} data-tone="error">{t('この文は送りません（{reason}）。', { reason: t(o.reason ? GUARD_REASON[o.reason] ?? o.reason : '') })}</p>}
          </div>)}
          {preview.matched && draft.writing.mode === 'ai' && !preview.modelAvailable && <p className={styles.small}>{t('今はモデルが使えないので、うまく書けない時の文で動きます。')}</p>}
        </div>}</div>
      </section>

      <section className={styles.card} aria-labelledby={`${id}-go`}>
        <h2 id={`${id}-go`}><ShieldCheck size={18} aria-hidden="true" />{t('動かす')}</h2>
        <button type="button" className={styles.secondary} disabled={busy || !check.ok || !data.signedIn || (!dirty && !!saved)} onClick={() => void save()}>{saved ? (dirty ? t('直した中身を保存する') : t('保存してあります')) : t('下書きを保存する')}</button>
        {shown ? <>
          <dl className={styles.confirm}>
            <div><dt>{t('アカウント')}</dt><dd>{account ? `@${account.username || account.accountId}` : t('まだ選んでいない')}</dd></div>
            <div><dt>{t('きっかけ')}</dt><dd>{shown.trigger.kinds.map((k) => t(KIND_LABEL[k])).join('・')}{shown.trigger.posts === 'all' ? '' : ` · ${t('決めた投稿だけ')}`}</dd></div>
            <div><dt>{t('条件')}</dt><dd>{shown.condition.keywords.length ? shown.condition.keywords.join(shown.condition.match === 'all' ? ' + ' : ' / ') : t('どんな言葉でも')}{shown.condition.hours ? ` · ${t('{start} 時〜{end} 時', { start: shown.condition.hours.start, end: shown.condition.hours.end })}` : ''}{shown.condition.from === 'anyone' ? '' : ` · ${t('決めた人だけ')}`}</dd></div>
            <div><dt>{t('する事')}</dt><dd>{t(ACTION_LABEL[shown.action])}</dd></div>
            {shown.writing.mode === 'fixed' ? [...shown.writing.replyTexts.map((x) => ['reply', x]), ...shown.writing.dmTexts.map((x) => ['dm', x])].map(([which, x], i) => <div key={i}><dt>{which === 'reply' ? t('公開の返事') : t('DM')}</dt><dd>{x}</dd></div>)
              : shown.writing.ai && <>
                {shown.writing.agent && <div><dt>{t('文を書く Agent')}</dt><dd>{shown.writing.agent.name}</dd></div>}
                <div><dt>{t('モデルが書く')}</dt><dd>{shown.writing.ai.purpose}{shown.writing.ai.tone ? ` · ${shown.writing.ai.tone}` : ''}</dd></div>
                <div><dt>{t('守り')}</dt><dd>{t('一覧に無いリンク・他の人の @・メールアドレス・電話番号・鍵・入れてはいけない事を、送る前に外します。')}</dd></div>
                {preview?.outputs?.[0] && <div><dt>{t('試した例')}</dt><dd>{preview.outputs[0].text}</dd></div>}
              </>}
            {shown.writing.links.length > 0 && <div><dt>{t('入れてよいリンク')}</dt><dd>{shown.writing.links.join(' ')}</dd></div>}
            <div><dt>{t('1 日の上限')}</dt><dd>{t('{count} 件', { count: shown.limits.daily })} · {t('同じ人へは {h} 時間に 1 回', { h: shown.limits.perActorHours })}</dd></div>
            <div><dt>{t('期限')}</dt><dd>{t('動かしてから {d} 日', { d: shown.expiresInDays })}</dd></div>
          </dl>
          {!account && <p className={styles.small} data-tone="warning">{t('動かすには、つないだアカウントを「きっかけ」で選んでください。')}</p>}
          {sampleLeft && <p className={styles.small} data-tone="warning">{t(LINK_NOTE)}</p>}
          {agentWaiting && <p className={styles.small} data-tone="warning">{t(NOAH_SNS_AGENT_WAITING)}</p>}
          {saved?.state === 'approved' && !dirty ? <p className={styles.badge} data-tone="ok"><Check size={14} aria-hidden="true" />{t('動いている')}</p>
            : <button type="button" className={styles.go} disabled={busy || !account || !data.available || sampleLeft || agentWaiting} onClick={() => void approve()}><Send size={18} aria-hidden="true" />{t('このルールで自動に送る')}</button>}
          <p className={styles.small}>{t('1 通ごとの確認はありません。止めたい時は、一覧の「止める」か「全部を止める」を押します。')}</p>
        </> : <p className={styles.small}>{t('欄を全部埋めると、ここで中身を確かめて動かせます。')}</p>}
      </section>
    </aside>
  </div>;
}
const GUARD_REASON: Record<string, string> = { empty: '文が空です', 'too-long': '長すぎます', link: '一覧に無いリンク', mention: '他の人の @', secret: '鍵のような文字列', contact: 'メールアドレスか電話番号', avoid: '入れてはいけない事', never: 'もうかる・治る・法律の約束', 'model-silent': 'モデルから返事が無い', 'model-refused': 'モデルが断った' };

/** 記録の 1 件（/noah/sns/events/<id>）。他の人の本文は持っていないので出さない。 */
export function NoahSnsEventDetail({ id }: { id: string }) {
  const { t, locale } = useNoahLocale();
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'missing' | 'signin' | 'error'; event: EventView | null; rule: RuleView | null }>({ status: 'loading', event: null, rule: null });
  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch(`/api/noah/sns/events?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
        if (response.status === 401) { setState({ status: 'signin', event: null, rule: null }); return; }
        if (response.status === 404) { setState({ status: 'missing', event: null, rule: null }); return; }
        const body = await readJson<{ event?: EventView }>(response);
        if (!response.ok || !body.event) { setState({ status: 'error', event: null, rule: null }); return; }
        let rule: RuleView | null = null;
        if (body.event.ruleId) { const r = await fetch(`/api/noah/sns/rules/${body.event.ruleId}`, { cache: 'no-store' }); if (r.ok) rule = (await readJson<{ rule?: RuleView }>(r)).rule ?? null; }
        setState({ status: 'ready', event: body.event, rule });
      } catch { setState({ status: 'error', event: null, rule: null }); }
    })();
  }, [id]);
  const e = state.event;
  return <main className={styles.page}>
    <div className={styles.topbar}><Link className={styles.ghost} href="/noah/sns"><ChevronLeft size={18} aria-hidden="true" />{t('SNS の自動の返事へ')}</Link></div>
    <h1 className={styles.title}>{t('記録の詳しい所')}</h1>
    {state.status === 'loading' && <div className={styles.skeleton} aria-busy="true"><span /><span /><span className={styles.srOnly}>{t('読み込んでいます')}</span></div>}
    {state.status === 'signin' && <div data-eye-lock="signin" className={styles.notice}><ShieldCheck size={20} aria-hidden="true" /><div><strong>{t('サインインしてください。')}</strong></div><a className={styles.primary} href={noahEsimAccessHref(`/noah/sns/events/${id}`)}>{t('サインインする')}</a></div>}
    {state.status === 'missing' && <div className={styles.empty}><History size={28} aria-hidden="true" /><p>{t('この記録は見つかりません。')}</p></div>}
    {state.status === 'error' && <div className={styles.notice} data-tone="error" role="alert"><CircleAlert size={20} aria-hidden="true" /><div><strong>{t('読み込めませんでした。')}</strong><p>{t('少し後で、もう一度お試しください。')}</p></div></div>}
    {e && <section className={styles.card}>
      <dl className={styles.confirm}>
        <div><dt>{t('受けた時刻')}</dt><dd>{fmtTime(e.receivedAt, locale)}</dd></div>
        <div><dt>{t('種類')}</dt><dd>{t(KIND_LABEL[e.kind] ?? e.kind)}</dd></div>
        <div><dt>{t('当たったルール')}</dt><dd>{state.rule?.spec?.name ?? (e.ruleId ? t('消したルール') : t('ルールなし'))}</dd></div>
        <div><dt>{t('状態')}</dt><dd>{t(EVENT_LABEL[e.status] ?? e.status)}{e.skipReason ? ` · ${t(SKIP_LABEL[e.skipReason] ?? e.skipReason)}` : ''}</dd></div>
        {e.processedAt && <div><dt>{t('処理した時刻')}</dt><dd>{fmtTime(e.processedAt, locale)}</dd></div>}
        {e.sentReplyText && <div><dt>{t('送った公開の返事')}</dt><dd>{e.sentReplyText}</dd></div>}
        {e.sentDmText && <div><dt>{t('送った DM')}</dt><dd className={styles.pre}>{e.sentDmText}</dd></div>}
        {(e.replyExternalId || e.dmExternalId) && <div><dt>{t('相手の会社が返した ID')}</dt><dd className={styles.mono}>{[e.replyExternalId, e.dmExternalId].filter(Boolean).join(' / ')}</dd></div>}
        {e.errorCode && <div><dt>{t('失敗の符号')}</dt><dd className={styles.mono}>{e.errorCode}</dd></div>}
      </dl>
      <p className={styles.small}>{t('相手のコメントや DM の本文は、処理が終わった時に消しています。')}</p>
    </section>}
  </main>;
}
