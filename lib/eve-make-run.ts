/**
 * 1 回押しで作っている番の控え（W-eve-search-to-build-9。R-eve-search-to-build-08）。
 *
 * 画面を閉じても、次に開いた時に、同じ番号で続きから進めるための控え。この端末の保存先（localStorage）にだけ置く。
 * 入れるのは、番号（会話・設計・Agent・試した回）と、進んだ段と時刻と、合格条件（「〇〇」を含む の語・足りなかった所）。
 * 検索の言葉と依頼の文そのものは、入れない（端末の会話の中にある）。ただし、合格条件の語には、会社や人の名前など、
 * 依頼に書いた言葉の一部が入る事がある。だから、違う本人が Eve を開いた時は、控えを消す。サーバーへは送らない。
 * 控えは 1 つだけ（新しい番が、古い番を置き換える）。
 *
 * ここは通信も時計も持たない（時刻と置き場は、呼ぶ側が渡す）。数字は、全部が候補。
 */
import type { EveOneTapView } from './eve-one-tap.ts';
import { JEV_TRIAL_ACCEPTANCE_MAX, type JevTrialNeed } from './jev-trial.ts';

export const EVE_MAKE_RUN_KEY = 'eve-make-run-v1';
/** 押してから、最初の工程を出すまでの上限（候補）。 */
export const EVE_MAKE_FIRST_STEP_MS = 1000;
/** これを超えて作っている時は、閉じてよいかどうかを出す（候補）。本人を待った時間は、数えない。 */
export const EVE_MAKE_LONG_MS = 10 * 60_000;
/** これを超えてもできない時は、理由を出して番を閉じる（候補）。 */
export const EVE_MAKE_CLOSE_MS = 24 * 3_600_000;
/**
 * 長く作っている時の文。本当の事だけを言う（知らせは、クラウドに残る「試した回」の記録から鳴る）。
 * - HERE: 試す回をクラウドがまだ受け付けていない間（言葉を送る・設計・作る）。閉じると止まる。
 * - TOLD: 試す回をクラウドが受け付けた後で、本人が知らせを開いている時。
 * - LATER: 同じ時で、知らせを開いていない・分からない時。
 */
export const EVE_MAKE_LONG_HERE_NOTE = 'まだ作っています。閉じると、ここで止まります。次に開くと、続きから進められます。';
export const EVE_MAKE_LONG_TOLD_NOTE = '閉じても大丈夫です。試し終わったら知らせます。';
export const EVE_MAKE_LONG_LATER_NOTE = '閉じても大丈夫です。次にここを開くと、結果が出ます。';
/** 控えが、この番の物でない時（別の会話の番が置き換えた時・控えを書けない端末）の、HERE と LATER の代わり。次に開いても続きが出ないので、そう言わない。 */
export const EVE_MAKE_LONG_HERE_LOST_NOTE = 'まだ作っています。閉じると、ここで止まります。終わるまで、この画面を開いたままにしてください。';
export const EVE_MAKE_LONG_LATER_LOST_NOTE = '閉じても大丈夫です。結果は、自分用 Agent の一覧から確かめられます。';
/** 作っている画面が、控えに「生きている時刻」を書く間隔（候補）。 */
export const EVE_MAKE_BEAT_MS = 5000;
/** 「生きている時刻」が、これより新しい間は、ほかの画面が作っている物として扱う（候補）。鍵（navigator.locks）が使える端末では、鍵で決める。 */
export const EVE_MAKE_BEAT_FRESH_MS = 30_000;
export const EVE_MAKE_CLOSED_NOTE = 'できませんでした。24 時間たっても作り終わらなかったので、止めました。';
export const EVE_MAKE_BACK_NOTE = '作る途中で、画面が閉じました。続きから進められます。';

/** 長く作っている時の文を選ぶ。cloud は、試す回をクラウドが受け付けたか。push は、本人が知らせを開いているか（分からない時は false）。kept は、端末の控えが、この番の物か。 */
export const eveMakeLongNote = (view: Pick<EveOneTapView, 'done' | 'cloud'>, push: boolean, kept = true) =>
  view.done !== 3 || !view.cloud ? (kept ? EVE_MAKE_LONG_HERE_NOTE : EVE_MAKE_LONG_HERE_LOST_NOTE)
    : push ? EVE_MAKE_LONG_TOLD_NOTE : kept ? EVE_MAKE_LONG_LATER_NOTE : EVE_MAKE_LONG_LATER_LOST_NOTE;
/** 知らせの設定の口（GET /api/noah/push）の返事から、この本人の知らせが、今鳴るかを読む。形が違う時・違う本人の時は false。 */
export function eveMakePushOn(value: unknown, owner: string): boolean {
  const data = value as { ownerScope?: unknown; enabled?: unknown; devices?: unknown } | null;
  return !!data && typeof data === 'object' && data.ownerScope === owner && data.enabled === true
    && Array.isArray(data.devices) && data.devices.some(device => (device as { state?: unknown } | null)?.state === 'enabled');
}

export type EveMakeRunStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type EveMakeRun = {
  v: 1;
  /** 本人の印（ownerScope）。違う本人には、見せない。 */
  owner: string;
  /** 端末の会話の番号。 */
  chat: string;
  /** 押した時刻。 */
  startedAt: number;
  /** 本人を待った時間の合計（ミリ秒）と、今待っている時は、その始まりの時刻。作っている時間（EVE_MAKE_LONG_MS）に数えない。 */
  waited?: number; waitAt?: number;
  /** 作っている画面（タブ）の印と、その画面が最後に「生きている」と書いた時刻。作っていない時は、時刻が無い。 */
  tab?: string; beat?: number;
  /** 本当に終わった段（lib/eve-one-tap.ts の done と同じ。0〜4）。 */
  done: number;
  state: EveOneTapView['state'];
  remakes: number;
  next?: EveOneTapView['next'];
  /** 設計（端末の会話の中の発言）・作った Agent・試した回の番号。 */
  designId?: string; agentId?: string; jobId?: string;
  /** 作る時に使った合格条件の文（設計の文と違う時だけ。前の条件を残して書き直した時）。 */
  acceptance?: string;
  /** 前に読めた合格条件と、足りなかった所。作り直しで、線をゆるめないために持つ。 */
  needs: JevTrialNeed[];
  missing?: JevTrialNeed[];
};

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const id = (value: unknown): value is string => typeof value === 'string' && ID.test(value);
const count = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const STATES = ['running', 'ask', 'confirm', 'full', 'stopped'], NEXTS = ['send', 'build', 'trial', 'remake'];
const KINDS = ['maxChars', 'minChars', 'maxLines', 'minLines'];
function needs(value: unknown): JevTrialNeed[] | null {
  if (!Array.isArray(value) || value.length > 40) return null;
  const list: JevTrialNeed[] = [];
  for (const item of value as { kind?: unknown; word?: unknown; count?: unknown }[]) {
    if (item?.kind === 'refused') list.push({ kind: 'refused' });
    else if (item?.kind === 'include' && typeof item.word === 'string' && item.word && item.word.length <= JEV_TRIAL_ACCEPTANCE_MAX) list.push({ kind: 'include', word: item.word });
    else if (typeof item?.kind === 'string' && KINDS.includes(item.kind) && Number.isSafeInteger(item.count) && (item.count as number) >= 0) list.push({ kind: item.kind as 'maxChars', count: item.count as number });
    else return null;
  }
  return list;
}

/** 置き場から読んだ物を確かめる。形が違う時は null（控えが無い時と同じに扱う）。 */
export function eveMakeRunParse(raw: unknown): EveMakeRun | null {
  let data = raw;
  if (typeof raw === 'string') { try { data = JSON.parse(raw); } catch { return null; } }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const run = data as Partial<Record<keyof EveMakeRun, unknown>>;
  const kept = needs(run.needs), missing = run.missing === undefined ? undefined : needs(run.missing);
  if (run.v !== 1 || typeof run.owner !== 'string' || !run.owner || run.owner.length > 200 || !id(run.chat)
    || typeof run.startedAt !== 'number' || !Number.isFinite(run.startedAt) || run.startedAt <= 0
    || (run.tab !== undefined && (typeof run.tab !== 'string' || !/^[a-z0-9]{1,40}$/u.test(run.tab)))
    || [run.waited, run.waitAt, run.beat].some(value => value !== undefined && !count(value))
    || !Number.isInteger(run.done) || (run.done as number) < 0 || (run.done as number) > 4
    || !STATES.includes(run.state as string) || !Number.isInteger(run.remakes) || (run.remakes as number) < 0 || (run.remakes as number) > 100
    || (run.next !== undefined && !NEXTS.includes(run.next as string))
    || [run.designId, run.agentId, run.jobId].some(value => value !== undefined && !id(value))
    || (run.acceptance !== undefined && (typeof run.acceptance !== 'string' || !run.acceptance || run.acceptance.length > 4000))
    || !kept || missing === null) return null;
  return { v: 1, owner: run.owner, chat: run.chat, startedAt: run.startedAt, done: run.done as number, state: run.state as EveMakeRun['state'], remakes: run.remakes as number,
    ...(run.next ? { next: run.next as EveMakeRun['next'] } : {}), ...(run.designId ? { designId: run.designId as string } : {}), ...(run.agentId ? { agentId: run.agentId as string } : {}),
    ...(run.waited ? { waited: run.waited as number } : {}), ...(run.waitAt ? { waitAt: run.waitAt as number } : {}),
    ...(run.tab ? { tab: run.tab as string } : {}), ...(run.beat ? { beat: run.beat as number } : {}),
    ...(run.jobId ? { jobId: run.jobId as string } : {}), ...(run.acceptance ? { acceptance: run.acceptance as string } : {}), needs: kept, ...(missing ? { missing } : {}) };
}
/** この端末の置き場。使えない時は null（控え無しで、今までどおりに動く）。 */
export function eveMakeRunDevice(): EveMakeRunStorage | null {
  try { return window.localStorage ?? null; } catch { return null; }
}
export function eveMakeRunRead(storage: EveMakeRunStorage | null | undefined): EveMakeRun | null {
  if (!storage) return null;
  try { return eveMakeRunParse(storage.getItem(EVE_MAKE_RUN_KEY)); } catch { return null; }
}
/** 控えを書く。書けたら true。書けない端末では、控え無しで動く。 */
export function eveMakeRunPut(storage: EveMakeRunStorage | null | undefined, run: EveMakeRun): boolean {
  const clean = eveMakeRunParse(run);
  if (!storage || !clean) return false;
  try { storage.setItem(EVE_MAKE_RUN_KEY, JSON.stringify(clean)); return true; } catch { return false; }
}
export function eveMakeRunClear(storage: EveMakeRunStorage | null | undefined) {
  try { storage?.removeItem(EVE_MAKE_RUN_KEY); } catch { /* 消せない端末では、期限で閉じる。 */ }
}
/** その会話の番の控えを消す。別の会話の番の控えは、残す（控えは端末に 1 つなので、別の言葉を作っている画面の物かもしれない）。 */
export function eveMakeRunDrop(storage: EveMakeRunStorage | null | undefined, chat: string) {
  if (eveMakeRunRead(storage)?.chat === chat) eveMakeRunClear(storage);
}
/** その Agent の番の控えを消す（Agent の頁の「もう一度試す」で通った時。残すと、次に Eve を開いた時に、古い「まだ使えません」が出る）。 */
export function eveMakeRunForget(storage: EveMakeRunStorage | null | undefined, agentId: string) {
  if (eveMakeRunRead(storage)?.agentId === agentId) eveMakeRunClear(storage);
}
/** ほかの画面（tab と違う印）が、今この番を作っているか。「生きている時刻」が新しい間だけ true。 */
export const eveMakeRunElsewhere = (run: EveMakeRun | null, chat: string, tab: string, now: number) =>
  !!run && run.chat === chat && run.tab !== tab && run.beat !== undefined && Math.abs(now - run.beat) < EVE_MAKE_BEAT_FRESH_MS;

/** 会話ごとに 1 つの鍵（Web Locks）。画面を閉じると、ブラウザーがすぐ開ける。使えない端末では null（上の「生きている時刻」で決める）。 */
export type EveMakeLocks = Pick<LockManager, 'request' | 'query'>;
const lockName = (chat: string) => 'eve-make-run:' + chat;
export function eveMakeLocks(): EveMakeLocks | null {
  try { return navigator.locks ?? null; } catch { return null; }
}
/** 鍵を取る。取れたら、開ける関数。ほかの画面が持っている時は 'busy'。鍵が使えない時は null。 */
export async function eveMakeHold(locks: EveMakeLocks | null, chat: string): Promise<(() => void) | 'busy' | null> {
  if (!locks) return null;
  try {
    return await new Promise<(() => void) | 'busy'>((resolve, reject) => {
      locks.request(lockName(chat), { ifAvailable: true }, lock => {
        if (!lock) { resolve('busy'); return undefined; }
        return new Promise<void>(open => { resolve(() => { open(); }); });
      }).catch(reject);
    });
  } catch { return null; }
}
/** 鍵を取らずに、だれかが持っているかだけを見る。鍵が使えない時は null。 */
export async function eveMakeHeld(locks: EveMakeLocks | null, chat: string): Promise<boolean | null> {
  if (!locks) return null;
  try { return (await locks.query()).held?.some(lock => lock.name === lockName(chat)) ?? false; } catch { return null; }
}

/** 番を閉じる時刻を過ぎたか。 */
export const eveMakeRunClosed = (startedAt: number, now: number) => now - startedAt > EVE_MAKE_CLOSE_MS;
/** 長く作っている時の文を出す時刻を過ぎたか。startedAt は、押した時刻に、本人を待った時間を足した物。 */
export const eveMakeRunLong = (startedAt: number, now: number) => now - startedAt >= EVE_MAKE_LONG_MS;

/**
 * 今の画面の進み具合から、控えを作る。終わった番（試験に通った）と、番が無い時は null。
 * ids は、今の番の番号。plan は、作る時に使った合格条件と、設計の文の合格条件。
 */
export function eveMakeRunOf(view: EveOneTapView | null, at: { owner?: string; chat?: string | null; startedAt: number; waited?: number; waitAt?: number; tab?: string; beat?: number; designId?: string; agentId?: string; jobId?: string; acceptance?: string; designAcceptance?: string; needs: readonly JevTrialNeed[] }): EveMakeRun | null {
  if (!view || view.done >= 4 || !at.owner || !at.chat) return null;
  return eveMakeRunParse({ v: 1, owner: at.owner, chat: at.chat, startedAt: at.startedAt, done: view.done, state: view.state, remakes: view.remakes,
    ...(at.waited ? { waited: at.waited } : {}), ...(at.waitAt ? { waitAt: at.waitAt } : {}),
    ...(at.tab ? { tab: at.tab } : {}), ...(at.beat && view.state === 'running' ? { beat: at.beat } : {}),
    ...(view.next ? { next: view.next } : {}), ...(at.designId ? { designId: at.designId } : {}), ...(at.agentId ? { agentId: at.agentId } : {}), ...(at.jobId ? { jobId: at.jobId } : {}),
    ...(at.acceptance && at.acceptance !== at.designAcceptance ? { acceptance: at.acceptance } : {}), needs: [...at.needs], ...(view.missing ? { missing: [...view.missing] } : {}) });
}

/**
 * 次に開いた時に見せる物（最初からやり直さない）。
 * - closed: 24 時間（候補）を過ぎた。理由を出して、番を閉じる。
 * - read: 試した回の番号がある。新しく試さずに、その回の結果を読む（受け付けた作業は、クラウドで続いている）。
 * - view: それ以外。止まった段を出し、本人が 1 回押すと、同じ番号で続きから進む。言葉や設計を、開いただけで送り直さない。
 */
export function eveMakeRunBack(run: EveMakeRun, now: number): { kind: 'closed' | 'read' | 'view'; view: EveOneTapView } {
  const base = { done: run.done, remakes: run.remakes };
  if (eveMakeRunClosed(run.startedAt, now)) return { kind: 'closed', view: { ...base, state: 'stopped', note: EVE_MAKE_CLOSED_NOTE } };
  const working = run.state === 'running' || run.state === 'confirm';
  if (working && run.done === 3 && run.designId && run.agentId && run.jobId) return { kind: 'read', view: { ...base, state: 'running' } };
  if (run.state === 'ask') return { kind: 'view', view: { ...base, state: 'ask' } };
  // 番号が残っている所までしか、続きから進めない。設計が無ければ言葉を送る所から、設計があれば作る所から、Agent があれば試す所から。
  const reach = run.designId && run.agentId ? 'trial' : run.designId ? 'build' : 'send';
  if (!working) {
    const next = run.next === 'trial' && reach !== 'trial' ? reach : run.next === 'build' && reach === 'send' ? 'send' : run.next;
    return { kind: 'view', view: { ...base, state: run.state, ...(next ? { next } : {}), ...(run.missing ? { missing: run.missing } : {}), note: EVE_MAKE_BACK_NOTE } };
  }
  // 動いている途中で閉じた時。
  const next = run.done >= 3 && reach === 'trial' ? 'trial' : run.done >= 2 && reach !== 'send' ? 'build' : 'send';
  return { kind: 'view', view: { done: next === 'send' ? Math.min(run.done, 1) : next === 'build' ? 2 : 3, remakes: run.remakes, state: 'stopped', next, note: EVE_MAKE_BACK_NOTE } };
}
