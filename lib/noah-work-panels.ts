import { noahAgentLook, type NoahAgentLook } from './noah-agent-character.ts';
import type { NoahLocale } from './noah-i18n.ts';
import { NOAH_CARD_ROLES, type NoahCardRole } from './noah-need-concepts.ts';
import type { NoahAskItem } from './noah-ask-view.ts';
import { resultExcerpt } from './noah-result-timeline.ts';

type PanelScene = NoahCardRole | 'owner' | 'done' | 'stopped';
type PanelCopy = readonly [label: string, bubble: string, sfx?: string];

/** 場面の文は固定。仕事の本文や成果は、ここへ入れない（成果は、本人の画面だけの看板 `NoahPanelSign` へ分ける）。 */
export const NOAH_PANEL_SCENES = {
  gather: { ja: ['集める', '材料を 集めてる！', 'ペラッ'], en: ['Gather', 'Gathering materials!'], 'zh-CN': ['收集', '正在收集材料！'], ko: ['모으기', '자료를 모으고 있어요!'], es: ['Reunir', '¡Estoy reuniendo material!'], ar: ['جمع', 'أجمع المواد!'] },
  compare: { ja: ['比べる', 'どれがいいか 見比べ中', 'じーっ'], en: ['Compare', 'Comparing the options'], 'zh-CN': ['比较', '正在比较各个选项'], ko: ['비교하기', '어느 게 좋을지 비교 중'], es: ['Comparar', 'Estoy comparando las opciones'], ar: ['مقارنة', 'أقارن بين الخيارات'] },
  explain: { ja: ['説明する', 'わかりやすく まとめてる', 'ふむふむ'], en: ['Explain', 'Making it easier to understand'], 'zh-CN': ['说明', '正在整理得更清楚'], ko: ['설명하기', '이해하기 쉽게 정리 중'], es: ['Explicar', 'Lo estoy explicando de forma sencilla'], ar: ['شرح', 'أبسط الشرح'] },
  make: { ja: ['作る', 'いま 作ってる…！', 'カキカキ'], en: ['Make', 'Making it now…!'], 'zh-CN': ['制作', '正在制作……！'], ko: ['만들기', '지금 만들고 있어요…!'], es: ['Crear', '¡Lo estoy preparando…!'], ar: ['إنشاء', 'أعمل عليه الآن…!'] },
  remind: { ja: ['見張る', 'ちゃんと 見張ってるよ', 'キョロキョロ'], en: ['Watch', 'Keeping an eye on it'], 'zh-CN': ['关注', '我正留意着呢'], ko: ['살펴보기', '계속 지켜보고 있어요'], es: ['Vigilar', 'Lo estoy vigilando'], ar: ['متابعة', 'أتابع الأمر'] },
  act: { ja: ['送る', '送る準備が できた', 'スッ'], en: ['Send', 'Ready to send'], 'zh-CN': ['发送', '已准备好发送'], ko: ['보내기', '보낼 준비가 됐어요'], es: ['Enviar', 'Listo para enviar'], ar: ['إرسال', 'جاهز للإرسال'] },
  owner: { ja: ['あなたの番', 'ここは あなたの番だよ', 'トントン'], en: ['Your turn', 'Over to you'], 'zh-CN': ['轮到你了', '这一步轮到你了'], ko: ['당신 차례', '이제 당신 차례예요'], es: ['Tu turno', 'Ahora te toca a ti'], ar: ['دورك', 'حان دورك الآن'] },
  done: { ja: ['できた', 'できた！', 'ジャーン！'], en: ['Done', 'All done!'], 'zh-CN': ['完成', '完成了！'], ko: ['완료', '다 됐어요!'], es: ['Hecho', '¡Todo listo!'], ar: ['اكتمل', 'انتهينا!'] },
  stopped: { ja: ['止まった', 'ここで 止まったよ', 'シーン…'], en: ['Stopped', 'It stopped here'], 'zh-CN': ['已停止', '在这里停下了'], ko: ['중지', '여기에서 멈췄어요'], es: ['Detenido', 'Se detuvo aquí'], ar: ['توقف', 'توقف العمل هنا'] },
} as const satisfies Record<PanelScene, Record<NoahLocale, PanelCopy>>;

/** picture は、その Agent に決まったキャラクターの絵（Noah の中の道筋だけ）。無い時は、属性から組む。 */
export type NoahPanelAgent = { id: string; name: string; picture?: string };
type PanelAgent = NoahPanelAgent;
type PanelStep = {
  index: number;
  kind: 'agent' | 'person';
  role: string | null;
  state: 'pending' | 'running' | 'waiting' | 'succeeded' | 'failed';
  agent?: PanelAgent | null;
  wait?: { reason: string } | null;
};

export type NoahPanelRun = {
  state: 'running' | 'waiting' | 'succeeded' | 'failed' | 'stopped';
  current: number;
  steps: readonly PanelStep[];
  /** 工程の記録が無い仕事（止めている・続けて任せる）の担当。 */
  agent?: PanelAgent | null;
  /** 続けて任せる仕事だけ。今日の回数と、次の時刻（どちらも記録にある数）。終わりが無いので、全部のコマの数は出さない。 */
  today?: { runs: number; nextAt: number | null; running: boolean };
  /** ボタンを押した後、記録がまだ届いていない間だけの印（`noahPanelRunStarted`）。 */
  started?: true;
};

export type NoahWorkPanel = {
  index: number;
  scene: PanelScene;
  state: 'done' | 'now' | 'stopped' | 'next';
  agent: PanelAgent | null;
};

const OWNER_WAITS = new Set(['confirm', 'input', 'connect']);
const ownPicture = (value: unknown): value is string => typeof value === 'string' && /^\/(?![/\\])[^\s\\]*$/u.test(value);
const agentFields = (agent: PanelAgent | null | undefined) => agent && typeof agent.id === 'string' && typeof agent.name === 'string'
  ? { id: agent.id, name: agent.name, ...(ownPicture(agent.picture) ? { picture: agent.picture } : {}) } : null;

export function noahPanelScene(step: PanelStep): PanelScene {
  if (step.kind === 'person' || (step.state === 'waiting' && step.wait && OWNER_WAITS.has(step.wait.reason))) return 'owner';
  return NOAH_CARD_ROLES.find((role) => role === step.role) ?? 'make';
}

export function noahWorkPanels(run: NoahPanelRun) {
  // 記録の形が古い・欠けている時も、例外にしない。
  const steps = Array.isArray(run?.steps) ? (run.steps as readonly PanelStep[]).filter((step) => step && typeof step === 'object') : [];
  const total = steps.length + 1, current = Number.isSafeInteger(run?.current) ? run.current : -1;
  const going = run?.state === 'running' || run?.state === 'waiting';
  const finalScene = run?.state === 'succeeded' ? 'done' : run?.state === 'failed' || run?.state === 'stopped' ? 'stopped' : null;
  const indexOf = (step: PanelStep, at: number) => Number.isSafeInteger(step.index) ? step.index : at;
  const panels = steps.map((step, at): NoahWorkPanel => ({
    index: indexOf(step, at),
    scene: noahPanelScene(step),
    state: step.state === 'succeeded' ? 'done'
      : going && current === indexOf(step, at) ? 'now'
      : step.state === 'failed' ? 'stopped'
      : 'next',
    agent: agentFields(step.agent),
  }));
  const final: NoahWorkPanel | null = finalScene ? {
    index: steps.length,
    scene: finalScene,
    state: finalScene,
    agent: agentFields(steps.findLast((step) => step.kind === 'agent')?.agent ?? run.agent),
  } : null;
  return { total, panels, final, currentIndex: final ? total : Math.max(1, Math.min(total, current + 1)) };
}

/** 工程がこの数を超える仕事は、描くコマを、今のコマと最後の NOAH_PANELS_KEPT 個に絞る（どちらも候補）。 */
export const NOAH_PANELS_ALL = 50;
export const NOAH_PANELS_KEPT = 12;
export function noahPanelWindow(panels: readonly NoahWorkPanel[], steps: number): { shown: readonly NoahWorkPanel[]; hidden: number } {
  if (!((Number.isFinite(steps) ? steps : panels.length) > NOAH_PANELS_ALL)) return { shown: panels, hidden: 0 };
  // 今のコマは、最後の 12 個より前にあっても落とさない。止まった仕事では、止まった所を今のコマと数える。
  const current = panels.findLast((panel) => panel.state === 'now') ?? panels.findLast((panel) => panel.state === 'stopped');
  const shown = panels.filter((panel, at) => panel === current || at >= panels.length - NOAH_PANELS_KEPT);
  return { shown, hidden: panels.length - shown.length };
}

/** 終わりの 1 枚を押した時の動きの長さ（R-eve-work-panels-05）。 */
export const NOAH_PANEL_REEL_MS = 5_000;
/** 5 秒の中で見せる場面の上限（候補）。多い時は、初めから終わりまでを同じ間で選ぶ。 */
const REEL_SCENES = 7;
/** 5 秒の動きの場面の順と時刻。本当に済んだ所と、終わりの 1 枚だけを使う。 */
export function noahPanelReel(panels: readonly NoahWorkPanel[], final: NoahWorkPanel | null) {
  if (!final) return [];
  const past = panels.filter((panel) => panel.state === 'done' || panel.state === 'stopped'), room = REEL_SCENES - 1;
  const picked = past.length <= room ? past
    : Array.from({ length: room }, (_, n) => past[Math.round(n * (past.length - 1) / (room - 1))]);
  const scenes = [...picked, final], edge = (n: number) => Math.round(n * NOAH_PANEL_REEL_MS / scenes.length);
  return scenes.map((panel, n) => ({ panel, startMs: edge(n), ms: edge(n + 1) - edge(n) }));
}

// ---- 仕事の記録 → コマの元 ----
// 記録に無い工程は足さない。工程が分からない仕事は「作る」と「できた」の 2 コマだけ。読めない状態の時は null（画面は、文字の進み具合だけを出す）。

const oneStep = (agent: PanelAgent | null, state: PanelStep['state'], wait?: string): PanelStep =>
  ({ index: 0, kind: 'agent', role: null, state, agent, ...(wait ? { wait: { reason: wait } } : {}) });
/** 今の場所が無い印。順番を待つ仕事に「いま 作ってる」と出さないため。 */
const NOT_STARTED = -1;
function oneStepRun(state: string, agent: PanelAgent | null): NoahPanelRun | null {
  switch (state) {
    case 'queued': return { state: 'waiting', current: NOT_STARTED, steps: [oneStep(agent, 'pending')] };
    case 'running': return { state: 'running', current: 0, steps: [oneStep(agent, 'running')] };
    case 'needs_user': case 'your_turn': return { state: 'waiting', current: 0, steps: [oneStep(agent, 'waiting', 'input')] };
    case 'succeeded': case 'returned': return { state: 'succeeded', current: 0, steps: [oneStep(agent, 'succeeded')] };
    case 'failed': case 'limit': return { state: 'failed', current: 0, steps: [oneStep(agent, 'failed')] };
    case 'cancelled': case 'stopped': return { state: 'stopped', current: 0, steps: [oneStep(agent, 'failed')] };
    // 結果を確かめられない仕事（unknown）と、知らない状態は、できたとも止まったとも描かない。
    default: return null;
  }
}

/** ボタンを押してから、最初のコマが見えるまでの目安（候補。実機で測る。R-eve-work-panels-10）。通信を待たないので、画面は次の描き直しで出す。 */
export const NOAH_PANEL_FIRST_MS = 1_000;
/** 記録がまだ無い間の札と吹き出し。「いま 作ってる」とは言わない。 */
export const NOAH_PANEL_STARTED = {
  ja: ['始めた', 'いま はじめるよ！', 'トン'], en: ['Started', 'Getting started!'], 'zh-CN': ['开始', '马上开始！'], ko: ['시작', '지금 시작할게요!'], es: ['Inicio', '¡Empiezo ahora!'], ar: ['البداية', 'سأبدأ الآن!'],
} as const satisfies Record<NoahLocale, PanelCopy>;
/** 押した直後の「始めた」の 1 コマ。端末の中だけの物で、済みでも「できた」でもない。記録が届いたら、記録から組んだ物に替え、始められなかった時は消す。 */
export function noahPanelRunStarted(agent: PanelAgent | null): NoahPanelRun {
  return { state: 'running', current: 0, steps: [oneStep(agent, 'running')], started: true };
}

type AskReader = (ownerScope: string, asks: readonly NoahAskItem[]) => void;
const askReaders = new Set<AskReader>();
/** 仕事の一覧が読んだ依頼の記録を、同じ画面の頼む欄のコマへ渡す。通信も保存もしない。返すのは、受け取りをやめる関数。 */
export function noahPanelAsksWatch(reader: AskReader): () => void {
  askReaders.add(reader);
  return () => { askReaders.delete(reader); };
}
export function noahPanelAsksRead(ownerScope: string, asks: readonly NoahAskItem[]): void {
  for (const reader of askReaders) reader(ownerScope, asks);
}

/** 頼む欄が今コマで見せている依頼。同じ画面の一覧は、その依頼の大きい 1 枚を重ねて出さない。 */
let heldAsk: string | null = null;
const heldReaders = new Set<() => void>();
const setHeldAsk = (id: string | null) => { heldAsk = id; for (const reader of heldReaders) reader(); };
/** 返すのは、見せるのをやめた時に呼ぶ関数。 */
export function noahPanelAskHold(id: string): () => void {
  setHeldAsk(id);
  return () => { if (heldAsk === id) setHeldAsk(null); };
}
export const noahPanelAskHeld = (): string | null => heldAsk;
export function noahPanelAskHeldWatch(reader: () => void): () => void {
  heldReaders.add(reader);
  return () => { heldReaders.delete(reader); };
}

/** 一覧で、5 秒の動きと保存がある終わりの 1 枚を出す依頼（R-eve-work-panels-09）。「できた」と描ける物の中で、一番新しく終わった 1 件だけ。 */
export function noahPanelNewestAsk(asks: readonly NoahAskItem[]): string | null {
  const ended = (ask: NoahAskItem) => ask.finishedAt ?? ask.createdAt;
  const done = asks.filter((ask) => ask.state === 'succeeded' && noahPanelRunFromAsk(ask, null));
  return done.length ? done.reduce((best, ask) => ended(ask) > ended(best) ? ask : best).id : null;
}

/** 1 回の依頼。 */
export function noahPanelRunFromAsk(ask: Pick<NoahAskItem, 'state' | 'mode' | 'delivery' | 'result'> | null | undefined, agent: PanelAgent | null): NoahPanelRun | null {
  // 収益の記録は、仕事の工程ではない。画像がまだ届いていない依頼は、できたと描かない。
  if (!ask || ask.mode === 'revenue' || ask.delivery || ask.result?.delivery) return null;
  return oneStepRun(ask.state, agent);
}

/** クラウドの仕事。 */
export function noahPanelRunFromCloud(job: { state: string; delivery?: string } | null | undefined, agent: PanelAgent | null): NoahPanelRun | null {
  return job && !job.delivery ? oneStepRun(job.state, agent) : null;
}

type StandingRecord = { agentId: string; name: string; picture?: string; state: string; running: boolean; runsToday: number; schedule: { dueAt: number; state: string } | null };
/** 続けて任せる仕事。終わりが無いので「できた」は出さない。1 回を 1 コマと数え、今の 1 コマだけを描く（前の回の結果は、この記録に無い）。 */
export function noahPanelRunFromStanding(record: StandingRecord | null | undefined, asking = false): NoahPanelRun | null {
  if (!record || !['on', 'attention', 'paused'].includes(record.state)) return null;
  // 回数が記録に無い時は、0 回と作らない。
  if (!Number.isSafeInteger(record.runsToday) || record.runsToday < 0) return null;
  const agent = { id: record.agentId, name: record.name, ...(record.picture ? { picture: record.picture } : {}) }, on = record.state === 'on', due = record.schedule;
  const today = {
    runs: record.runsToday,
    nextAt: on && due?.state === 'active' && Number.isFinite(due.dueAt) && due.dueAt > 0 && due.dueAt <= 8.64e15 ? due.dueAt : null,
    running: on && record.running === true,
  };
  if (record.state === 'paused') return { state: 'stopped', current: 0, steps: [], agent, today };
  if (today.running) return { state: 'running', current: 0, steps: [oneStep(agent, 'running')], today };
  if (!on || asking) return { state: 'waiting', current: 0, steps: [oneStep(agent, 'waiting', 'input')], today };
  return { state: 'waiting', current: NOT_STARTED, steps: [oneStep(agent, 'pending')], today };
}

// ---- 成果の看板（本人の画面だけ） ----

/** 終わりの 1 枚の看板。`noahWorkPanels` の返す物には入らない。人に送る絵は `noahWorkPanels` だけから作り、本人が「文字も入れる」を選んだ時だけ、これを足す。 */
export type NoahPanelSign = { title: string; count?: number; images?: true };
/** 看板の字の上限（候補）。 */
export const NOAH_PANEL_SIGN_CHARS = 40;
/** 見た目の 1 字ずつに分ける（絵文字の組・濁点・結合文字を、途中で切らない）。 */
const signChars = (value: string) => typeof Intl.Segmenter === 'function'
  ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value), (part) => part.segment) : Array.from(value);
export function noahPanelSignText(title: string): string {
  if (typeof title !== 'string') return '';
  const chars = signChars(title.replace(/\s+/gu, ' ').trim());
  return chars.length > NOAH_PANEL_SIGN_CHARS ? chars.slice(0, NOAH_PANEL_SIGN_CHARS - 1).join('') + '…' : chars.join('');
}
/** 終わった依頼の、題と件数だけ。取り出せない時は null（「できた！」だけを出す）。 */
export function noahPanelSign(job: NoahAskItem | null | undefined): NoahPanelSign | null {
  try {
    const excerpt = job ? resultExcerpt(job) : null;
    if (!excerpt || !noahPanelSignText(excerpt.title)) return null;
    // 途中で切れた成果から数えた件数は、本当の件数ではないので出さない（届いた画像そのものの数は、切れない）。
    const partial = job?.result?.truncated === true && !job.result.images?.length;
    const count = !partial && 'count' in excerpt && Number.isSafeInteger(excerpt.count) ? excerpt.count : undefined;
    // 題は、画面の言葉に訳す前の決まった日本語（resultExcerpt が返す字そのもの）。訳した後の字とは比べない。
    return { title: excerpt.title, ...(count === undefined ? {} : { count }), ...(excerpt.title === '届いた画像' ? { images: true as const } : {}) };
  } catch { return null; }
}
/** クラウドの仕事と、組み合わせの仕事の最後の成果の文から。 */
export function noahPanelSignFromText(result: { text: string; truncated?: boolean } | null | undefined, fileName?: string): NoahPanelSign | null {
  if (!result && !fileName) return null;
  return noahPanelSign({
    state: 'succeeded', mode: 'cloud', stopRequested: false, ...(result ? { result } : {}), ...(fileName ? { cloudFiles: [{ name: fileName }] } : {}),
  } as NoahAskItem);
}

/**
 * 話の番号。jobs は、同じ本人・同じ Agent の仕事の、新しい順の一覧（画面がもう読んだ物。新しく通信しない）。
 * whole が false（一覧の上限に届いていて、もっとあるかもしれない）の時は、数えられないので null。
 */
export function noahPanelEpisode<T extends { id: string }>(jobs: readonly T[], id: string, whole: boolean, ended: (job: T) => boolean): { number: number; previous: T | null } | null {
  if (whole !== true || !Array.isArray(jobs)) return null;
  const at = jobs.findIndex((job) => job?.id === id);
  if (at < 0) return null;
  const past = (jobs as readonly T[]).slice(at + 1).filter((job) => job && ended(job));
  return { number: past.length + 1, previous: past[0] ?? null };
}

// ---- 見た目 ----
// 頭・目・持ち物を決めるのは lib/noah-agent-character.ts だけ（R-noah-character-09）。ここは読むだけで、対応の表を持たない。

export {
  NOAH_AGENT_LOOK_EYES as NOAH_PANEL_EYES, NOAH_AGENT_LOOK_HEADS as NOAH_PANEL_HEADS, NOAH_AGENT_LOOK_ITEMS as NOAH_PANEL_ITEMS,
} from './noah-agent-character.ts';
export type { NoahAgentLookEyes as NoahPanelEyes, NoahAgentLookHead as NoahPanelHead, NoahAgentLookItem as NoahPanelItem } from './noah-agent-character.ts';
/** 担当が分からない時は、頭・目・持ち物が無い。 */
export type NoahPanelLook = Pick<NoahAgentLook, 'base' | 'hex'> & Partial<NoahAgentLook>;

const UNKNOWN_LOOK: NoahPanelLook = { base: 'object', hex: '#9AA3AE' };

/** 同じ Agent（id と名前）は、どの仕事でも同じ姿。乱数は使わない。 */
export function noahPanelLook(agent: PanelAgent | null): NoahPanelLook {
  if (!agent) return UNKNOWN_LOOK;
  try {
    return noahAgentLook({ id: agent.id, name: agent.name });
  } catch {
    return UNKNOWN_LOOK;
  }
}
