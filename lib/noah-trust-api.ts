/**
 * 任せ方の入口と、仕組みの側が呼ぶ関数（作業票 298・docs/services/noah-trust.md の「入口」）。
 * 本人の確かめ・同じ Noah からの操作か・OWNER_SCOPE_HEADER・JSON だけ・Cache-Control・body の大きさは、/api/noah/standing と同じ形。
 * 開いていない時（open: false）は、GET が { open: false }、POST が 404。request は work に trust、ほかに ask（via: 'screen-only'）を返し、D1 に触らない。
 * 他人の行の id は 404（あるか無いかを教えない）。版（revision）が合わない時と、待ちでない物に答えた時は 409。
 */
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahCloudId } from './noah-cloud-contract.ts';
import { NOAH_HANDS_TRUST_SOURCE } from './noah-hands-trust.ts';
import type { DelegationMode } from './noah-profile-contract.ts';
import type { createNoahPush } from './noah-push.ts';
import {
  NOAH_TRUST_BODY_BYTES, NOAH_TRUST_CATEGORIES, NOAH_TRUST_PUSH_GAP_MS, NOAH_TRUST_RECENT, NOAH_TRUST_RERING_AFTER_MS, NOAH_TRUST_RERING_UNTIL_MS, NOAH_TRUST_SETTING_SOURCE, NOAH_TRUST_SETTING_TARGET,
  NOAH_TRUST_TELL_PUSHES_PER_DAY, NOAH_TRUST_TICK_ROWS, NOAH_TRUST_WAIT_MS, NOAH_TRUST_WAITING_MAX,
  noahTrustCapProblem, noahTrustCategory, noahTrustChosen, noahTrustClosedDecision, noahTrustDay, noahTrustDayStart, noahTrustDecide, noahTrustEased, noahTrustFullSource, noahTrustItems,
  noahTrustLevel, noahTrustLevelProblem, noahTrustMoreSource, noahTrustPushSource, noahTrustRef, noahTrustRule, noahTrustSource, noahTrustStored, noahTrustTarget,
  type NoahTrustCategory, type NoahTrustLevel, NOAH_TRUST_SCREEN_ONLY,
} from './noah-trust.ts';
import type { NoahTrustStore, TrustRequestRow, TrustVia } from './noah-trust-store.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

const DAY = 24 * 60 * 60 * 1000;
/** 鳴らす端末が 1 台も無い（noahTrustNotifier が出す）。 */
const NO_DEVICE = 'push-no-device';

/** 仕組みの側が request に渡す物。値そのもの（名前・口座番号・書類）は渡さない。 */
export type NoahTrustRequestInput = {
  category: NoahTrustCategory;
  /** 呼んだ仕組みの名前（例: reward-scout）。 */
  source: string;
  /** 呼んだ仕組みの中の番号（ID の形だけ）。 */
  sourceRef: string;
  /** 動き 1 つの鍵。同じ鍵の 2 回目は、前の行の答えを返す（行を増やさない・知らせを重ねない）。 */
  actionKey: string;
  /** 送り先の名前（ドメインかサービス名。80 字まで）。 */
  target: string;
  /** 項目の種類の名前（lib/noah-trust.ts の NOAH_TRUST_ITEM_KINDS）。 */
  items?: string[];
  /** 額（最小単位）。money_out で上限額と比べる。 */
  amountMinor?: number | null;
  currency?: string | null;
  /** 今ある「接続ごとの任せる範囲」で見る接続と操作（lib/noah-profile-store.ts の authorize と同じ 3 つ）。無ければ範囲は見ない。 */
  connection?: { target: string; action: string; digest: string };
};
export type NoahTrustRequestView = {
  id: string; category: NoahTrustCategory; kind: 'ask' | 'tell'; state: TrustRequestRow['state']; source: string; target: string; items: string[];
  amountMinor: number | null; currency: string | null; createdAt: number; expiresAt: number; decidedAt: number | null; decidedVia: TrustVia | null;
  usedAt: number | null; revision: number;
  /** 鳴らさずに、記録だけ残した。 */
  quiet: boolean;
  /** 1 件ごとに鳴らさず、1 日 1 回のまとめで知らせる。 */
  digest: boolean;
  /** 知らせを済ませた時刻。まだの時は null（合図を押した先を決めるのに使う）。 */
  notifiedAt: number | null;
};
type Action = Pick<TrustRequestRow, 'source' | 'sourceRef' | 'actionKey' | 'target' | 'items' | 'amountMinor' | 'currency'>;
export type NoahTrustOutcome =
  | { decision: 'trust' }
  | { decision: 'tell'; request: NoahTrustRequestView }
  | { decision: 'ask'; request: NoahTrustRequestView }
  | { decision: 'ask'; via: typeof NOAH_TRUST_SCREEN_ONLY }
  | { decision: 'deny'; reason: 'delegation' | 'denied' | 'expired' | 'used' | 'full'; request?: NoahTrustRequestView };

/** 同じ中身の動きが何度も来る仕組み（Agent の手）が使う門。 */
export type NoahTrustPass = (owner: string, categories: readonly NoahTrustCategory[], input: Omit<NoahTrustRequestInput, 'category' | 'connection'> & { resumed?: boolean }) => Promise<{ decision: 'run' | 'wait' | 'stop' }>;

export type NoahTrustServiceDeps = {
  /** 開いているか（NOAH_TRUST === 'on' で、D1 がある）。偽なら D1 にも本人の確かめにも触らない。 */
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  store: NoahTrustStore;
  /** 知らせの口（下の noahTrustNotifier）。source は行の id と日付と数だけ。送れなかった時は例外を出す事（印を付けず、次の合図で鳴らし直す）。 */
  notify: (owner: string, source: string) => Promise<void>;
  /** 接続ごとの任せる範囲を読む（lib/noah-trust.ts の noahTrustDelegationOf）。読めない時は 'deny' を返す事（止めを飛ばさない）。 */
  delegation?: (owner: string, connection: { target: string; action: string; digest: string }) => Promise<DelegationMode | null>;
  /** 本人が許可した時に、頼んだ仕組みへ伝える（続けて任せる Agent を起こす）。失敗しても許可は残り、次の合図が同じ行でもう一度呼ぶ（2 回呼ばれてもよい形にする事）。 */
  approved?: (owner: string, row: TrustRequestRow) => Promise<void>;
  /** その人へ、今日もう「続けて任せる」の知らせ（report）を鳴らしたか。真なら、まとめは鳴らさずに済みにする（同じ日に 2 通にしない）。 */
  folded?: (owner: string) => Promise<boolean>;
  now?: () => number;
  uuid?: () => string;
};

/**
 * 今ある知らせ（lib/noah-push.ts）を、任せ方の知らせの口にする。閉じている・断られた（5xx・429）・鳴らす端末が無い時は、例外にする（未送信のまま残す）。
 * 断られた時は 10 分（候補）空けて試し直す。回数では切らず、鳴らし直しの窓（24 時間。候補）で終わる。結果が分からない（時間切れ）物は、push の側の決まりどおり、送り直さない。
 */
export function noahTrustNotifier(push: Pick<ReturnType<typeof createNoahPush>, 'devices' | 'notifyWithRetry'>): NoahTrustServiceDeps['notify'] {
  return async (owner, source) => {
    const result = await push.notifyWithRetry(owner, source, { attempts: Infinity, gapMs: NOAH_TRUST_PUSH_GAP_MS, until: Infinity });
    if (result !== 'done') throw new Error(`push-${result}`);
    // 端末が 0 台の時も 'done' が返るので、ここで見分ける。
    if (!(await push.devices.list(owner)).some((d) => d.noahAutomation.value.state === 'enabled')) throw new Error(NO_DEVICE);
  };
}

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } });
const fail = (message: string, status = 400): never => { throw new NoahAgentError(message, status); };
const KEYS: Record<string, string[]> = {
  set: ['category', 'level', 'capMinor', 'revision'],
  decide: ['requestId', 'answer', 'via', 'revision'],
};
const VIAS: readonly TrustVia[] = ['screen', 'device', 'push'];

function viewOf(row: TrustRequestRow, now: number): NoahTrustRequestView {
  return {
    id: row.id, category: row.category, kind: row.kind, state: ['waiting', 'approved'].includes(row.state) && row.expiresAt <= now ? 'expired' : row.state,
    source: row.source, target: row.target, items: row.items, amountMinor: row.amountMinor, currency: row.currency,
    createdAt: row.createdAt, expiresAt: row.expiresAt, decidedAt: row.decidedAt, decidedVia: row.decidedVia, usedAt: row.usedAt, revision: row.revision, quiet: row.quiet, digest: row.digest, notifiedAt: row.notifiedAt,
  };
}

/** 前の日（UTC）と、その始まりと終わり。 */
const yesterday = (at: number) => { const to = noahTrustDayStart(at), from = to - DAY; return { from, to, day: noahTrustDay(from) }; };
type DigestDeps = Pick<NoahTrustServiceDeps, 'store' | 'notify' | 'folded'>;
/**
 * 前の日の分のまとめを、まだ送っていない人へ 1 通ずつ送る。1 回の合図で 50 人まで（候補）。送り終えた人は noah_trust_digests に記すので、同じ日に 2 通にならない。
 * 合図には中身が無い。種類ごとの数は、合図を鳴らさなかった日も、「任せ方」の画面（view の digest）と、手の画面（lib/noah-hands-api.ts の summary）に出す。
 */
async function sendDigests(deps: DigestDeps, at: number, find: (day: string, from: number, to: number) => Promise<{ ownerId: string; count: number }[]>) {
  const { from, to, day } = yesterday(at);
  let processed = 0;
  if (await deps.store.digestDone(day)) return { processed };
  const due = await find(day, from, to);
  for (const { ownerId, count } of due) {
    try {
      if (!await deps.folded?.(ownerId)) await deps.notify(ownerId, noahTrustMoreSource(day)).catch((error: unknown) => {
        // 鳴らす端末が無い人は、その日の分を済みにする（毎分、数え直さない。中身は画面に残る）。
        if (!(error instanceof Error && error.message === NO_DEVICE)) throw error;
      });
      await deps.store.markDigest(ownerId, day, count, at);
      processed += 1;
    } catch { /* 印が無いので、次の合図でもう一度。 */ }
  }
  // 残りがいない日は、もう数え直さない。
  if (processed === due.length && due.length < NOAH_TRUST_TICK_ROWS) await deps.store.markDigest('*', day, 0, at);
  return { processed };
}
/** 任せ方の設定が閉じている間の、委任状のまとめ（約束した文のとおり、手が送った事を 1 日 1 回知らせる）。開いている時の tick と同じ道・同じ印を使う。 */
export const noahMandateDigest = (deps: DigestDeps & { now?: () => number }) =>
  sendDigests(deps, (deps.now ?? Date.now)(), (day, from, to) => deps.store.handSends(day, from, to, NOAH_TRUST_TICK_ROWS));

/** 閉じている時の形（D1 に触らない）。 */
export function closedNoahTrust() {
  return {
    open: false as const,
    handle: async (request: Request) => (request.method === 'GET' ? json({ open: false }) : json({ error: 'not_found' }, 404)),
    request: async (_owner: string, input: Pick<NoahTrustRequestInput, 'category'>): Promise<NoahTrustOutcome> => {
      if (!noahTrustCategory(input?.category)) fail('種類を確認してください。');
      return noahTrustClosedDecision(input.category);
    },
    consume: async (_owner: string, _requestId: string) => false,
    tick: async () => ({ disabled: true as const }),
  };
}
export type NoahTrustService = ReturnType<typeof closedNoahTrust> | ReturnType<typeof createNoahTrustService>;

export function createNoahTrustService(deps: NoahTrustServiceDeps) {
  if (!deps.open) return closedNoahTrust();
  const now = deps.now ?? Date.now, uuid = deps.uuid ?? (() => crypto.randomUUID());
  const { store } = deps;
  const notify = async (owner: string, source: string) => { try { await deps.notify(owner, source); } catch { /* 知らせが届かなくても、行（記録）は残っている。 */ } };

  /** その鍵の行が、もうある時の答え。 */
  function outcomeOf(row: TrustRequestRow, at: number): NoahTrustOutcome {
    const view = viewOf(row, at);
    if (view.state === 'told') return { decision: 'tell', request: view };
    if (view.state === 'waiting' || view.state === 'approved') return { decision: 'ask', request: view };
    return { decision: 'deny', reason: view.state === 'used' ? 'used' : view.state === 'denied' ? 'denied' : 'expired', request: view };
  }

  /** 動き 1 つの中身の確かめ（値そのものを断る）。 */
  function checked(owner: string, input: Omit<NoahTrustRequestInput, 'category' | 'connection'>): Action {
    if (typeof owner !== 'string' || !owner || owner.length > 200) fail('本人を確認してください。');
    if (!input || typeof input !== 'object') fail('依頼を確認してください。');
    if (!noahTrustSource(input.source)) fail('仕組みの名前を確認してください。');
    if (!noahTrustRef(input.sourceRef)) fail('仕組みの番号を確認してください。');
    if (!noahTrustRef(input.actionKey, 160)) fail('動きの鍵を確認してください。');
    const target = noahTrustTarget(input.target);
    if (!target) fail('送り先の名前を確認してください（値は入れません）。');
    const items = noahTrustItems(input.items);
    if (!items) fail('項目の種類を確認してください（値は入れません）。');
    const amountMinor = input.amountMinor ?? null;
    if (amountMinor !== null && (!Number.isSafeInteger(amountMinor) || amountMinor < 0)) fail('額を確認してください。');
    const currency = amountMinor === null ? null : (input.currency ?? 'JPY');
    if (currency !== null && !/^[A-Z]{3}$/.test(currency)) fail('通貨を確認してください。');
    return { source: input.source, sourceRef: input.sourceRef, actionKey: input.actionKey, target: target!, items: items!, amountMinor, currency };
  }
  /** 前の行が、同じ動きの物か。許可 1 つは、本人が見た動き 1 つにだけ使える（送り先・項目・額・通貨の 1 つでも違えば 409）。 */
  function sameAction(row: TrustRequestRow, category: NoahTrustCategory, action: Action): TrustRequestRow {
    if (row.category !== category) fail('同じ動きの鍵が、別の種類で使われています。', 409);
    if (row.target !== action.target || row.amountMinor !== action.amountMinor || row.currency !== action.currency || JSON.stringify(row.items) !== JSON.stringify(action.items)) {
      fail('同じ動きの鍵が、別の中身で使われています。', 409);
    }
    return row;
  }
  /** 本人の段から決める。quiet は「待たずに進め、鳴らさずに記録だけ残す」。digest は、本人がまだ段を選んでいない（設定の行が無い）「知らせる」で、1 日 1 回のまとめに入れる。 */
  async function decide(owner: string, category: NoahTrustCategory, action: Action, delegation: DelegationMode | null) {
    const setting = await store.setting(owner, category);
    // 上限額は円。ほかの通貨の額は比べられないので、「額が分からない」と同じに扱う。
    const amountMinor = action.currency === 'JPY' ? action.amountMinor : null;
    const decision = noahTrustDecide({ category, level: setting ? noahTrustChosen(setting) : null, capMinor: setting?.capMinor ?? null, delegation, amountMinor });
    return { decision, quiet: decision === 'tell' && setting?.quiet === true, digest: decision === 'tell' && !setting };
  }
  /** 行を足して、知らせる。待ちがいっぱいの時は、動きを止めて（null）、その事を 1 日 1 回知らせる。 */
  async function write(owner: string, category: NoahTrustCategory, action: Action, decision: 'ask' | 'tell', how: { quiet: boolean; digest: boolean }, at: number): Promise<TrustRequestRow | null> {
    const saved = await store.insertRequest({
      id: uuid(), ownerId: owner, category, kind: decision, state: decision === 'tell' ? 'told' : 'waiting', ...action, createdAt: at, expiresAt: at + NOAH_TRUST_WAIT_MS, quiet: how.quiet, digest: how.digest,
    }, NOAH_TRUST_WAITING_MAX);
    if (!saved) { await notify(owner, noahTrustFullSource(noahTrustDay(at))); return null; }
    sameAction(saved.row, category, action);
    if (saved.inserted) await ring(saved.row);
    return saved.row;
  }
  /**
   * 行の知らせを鳴らし、済んだ印を付ける。鳴らす前や途中で止まった行は、印が無いので、次の合図（tick）が同じ source で鳴らし直す。
   * 1 件ごとに鳴らす「知らせる」（本人が選んだ種類）は 1 日 20 件まで（候補）。まとめに入れる行は、ここでは鳴らさない。超えた分は鳴らさず、次の日のまとめに回す。段を軽くした記録は、数に入れず必ず鳴らす。
   * 待ちから「知らせる」に変わった行（版が 2 以上）は、たずねた時の合図と別の source にする（push の側が、同じ source を 2 回鳴らさないため）。
   */
  async function ring(row: TrustRequestRow): Promise<void> {
    if (row.quiet || row.digest) return;
    try {
      const counted = row.kind === 'tell' && row.source !== NOAH_TRUST_SETTING_SOURCE;
      if (!counted || await store.tellRank(row, noahTrustDayStart(row.createdAt)) <= NOAH_TRUST_TELL_PUSHES_PER_DAY) await deps.notify(row.ownerId, noahTrustPushSource(row.id) + (row.kind === 'tell' && row.revision > 1 ? ':told' : ''));
      await store.markNotified(row.id, now());
    } catch { /* 知らせが届かなくても、行（記録）は残っている。印が無いので、次の合図で鳴らし直す。 */ }
  }

  /** 待ちの行を、進めた記録に変えて知らせる。黙って進める段（trust）でも、鳴らさない行を残す。変えられなかった時は null。 */
  async function tellWaiting(row: TrustRequestRow, sourceRef: string, how: { quiet: boolean; digest: boolean }, at: number): Promise<TrustRequestRow | null> {
    const told = await store.tellWaiting(row, { sourceRef, ...how, now: at, expiresAt: at + NOAH_TRUST_WAIT_MS });
    if (told) await ring(told);
    return told;
  }

  /** 仕組みの側が、動きの前に呼ぶ（HTTP ではない）。 */
  async function request(owner: string, input: NoahTrustRequestInput): Promise<NoahTrustOutcome> {
    const action = checked(owner, input), category = input.category;
    if (!noahTrustCategory(category)) fail('種類を確認してください。');
    const at = now();
    await store.expire(owner, at);
    const existing = await store.byAction(owner, action.actionKey);
    if (existing && sameAction(existing, category, action).state !== 'waiting') return outcomeOf(existing, at);
    let delegation: DelegationMode | null = null;
    if (input.connection) {
      const c = input.connection;
      if (typeof c.target !== 'string' || typeof c.action !== 'string' || typeof c.digest !== 'string') fail('接続を確認してください。');
      delegation = deps.delegation ? await deps.delegation(owner, c).catch(() => 'deny' as const) : 'deny';
    }
    const { decision, quiet, digest } = await decide(owner, category, action, delegation);
    if (existing) {
      // 待ちの間に、本人が待たない段へ変えた時は、待ちを閉じて進める。
      if (decision !== 'tell' && decision !== 'trust') return outcomeOf(existing, at);
      return outcomeOf(await tellWaiting(existing, action.sourceRef, { quiet: quiet || decision === 'trust', digest }, at) ?? await store.byAction(owner, action.actionKey) ?? existing, at);
    }
    if (decision === 'deny') return { decision: 'deny', reason: 'delegation' };
    if (decision === 'trust') return { decision: 'trust' };
    const row = await write(owner, category, action, decision, { quiet, digest }, at);
    return row ? outcomeOf(row, at) : { decision: 'deny', reason: 'full' };
  }

  /**
   * Agent の手のように、同じ中身の動きが何度も来て、種類が 2 つ以上になる動きの門。いちばん厳しい答えになる。
   * - run: 進めてよい（「知らせる」の行は書いた。許可は使った）。wait: 本人の許可を待つ。stop: 進めない。
   * - actionKey は、動きの中身の鍵（引数の指紋を入れる）。sourceRef は、1 回ごとの番号。前の回の許可を使い終えた後・期限の後は、新しい行で決め直す。
   *   「やめる」の答えは、その行の期限まで効く（後で段を軽くしても）。待ちの間に段を「知らせる」「任せる」に変えた時は、待ちを閉じて進む。
   * - resumed は、使った許可の動きが、相手にはっきり断られて出ていない時の続き（同じ actionKey・同じ sourceRef・同じ中身の「使った」行だけに効く）。新しい許可も、2 回目の動きも作らない。
   * - 全部の種類の許可がそろうまで、1 つも使わず、「知らせる」の行も書かない（進まない動きを、知らせない）。
   */
  async function pass(...[owner, categories, input]: Parameters<NoahTrustPass>): ReturnType<NoahTrustPass> {
    if (!categories.length || !categories.every(noahTrustCategory)) fail('種類を確認してください。');
    const action = checked(owner, input), at = now();
    await store.expire(owner, at);
    const asks: { row: TrustRequestRow }[] = [], eased: { row: TrustRequestRow; quiet: boolean; digest: boolean }[] = [], fresh: { category: NoahTrustCategory; action: Action; decision: 'ask' | 'tell'; quiet: boolean; digest: boolean }[] = [];
    for (const category of new Set(categories)) {
      const base = `${action.actionKey}:${category}`;
      const latest = await store.latestAction(owner, base);
      if (latest) {
        const { row } = latest, outcome = outcomeOf(row, at), again = row.sourceRef === action.sourceRef;
        // 終わった行とは比べない（新しい行で決め直す）。
        if (outcome.decision === 'ask' || again) sameAction(row, category, action);
        if (outcome.decision === 'ask') {
          const current = row.state === 'waiting' ? await decide(owner, category, action, null) : null;
          if (current?.decision === 'tell' || current?.decision === 'trust') eased.push({ row, quiet: current.quiet || current.decision === 'trust', digest: current.digest });
          else asks.push({ row });
          continue;
        }
        // 許可を使った後、相手にはっきり断られて（上限）まだ出ていない、同じ 1 回の続き。「やめる」・期限の後は、続きでも進めない。
        if (input.resumed && again && outcome.decision === 'deny' && outcome.reason === 'used') continue;
        if (outcome.decision === 'deny' && (again || (outcome.reason === 'denied' && row.expiresAt > at))) return { decision: 'stop' };
        if (outcome.decision === 'tell' && again) {
          if (!input.resumed) continue;
          // 上限で待った続きは、待つ間に本人が段を変えたかもしれない。今の段が「たずねる」なら、下で聞き直す。
          const current = await decide(owner, category, action, null);
          if (current.decision === 'tell' || current.decision === 'trust') continue;
        }
      }
      const { decision, quiet, digest } = await decide(owner, category, action, null);
      if (decision === 'deny') return { decision: 'stop' };
      if (decision !== 'trust') fresh.push({ category, action: { ...action, actionKey: latest ? `${base}.${latest.count + 1}` : base }, decision, quiet, digest });
    }
    const newAsks = fresh.filter((f) => f.decision === 'ask');
    for (const f of newAsks) if (!await write(owner, f.category, f.action, 'ask', f, at)) return { decision: 'stop' };
    if (newAsks.length || asks.some(({ row }) => row.state !== 'approved')) return { decision: 'wait' };
    if (asks.length && !await store.consume(owner, asks.map(({ row }) => row.id), at)) return { decision: 'wait' };
    // 読んだ後に、ほかの所で答えた・変わった待ちがあれば、進めない。
    for (const { row, ...how } of eased) if (!await tellWaiting(row, action.sourceRef, how, at)) return { decision: 'wait' };
    for (const f of fresh) await write(owner, f.category, f.action, 'tell', f, at);
    return { decision: 'run' };
  }

  /** 許可を 1 回だけ使う（approved → used）。真なら進めてよい。2 回目・期限の後・他人の行は偽。 */
  async function consume(owner: string, requestId: string): Promise<boolean> {
    if (!noahCloudId(requestId)) return false;
    return store.consume(owner, [requestId], now());
  }

  /**
   * 毎分の合図。① 知らせの前に止まった行（1 分〜24 時間前）を鳴らし直す。② 許可が出たまま使われていない手（期限内）で、Agent を起こす合図を入れ直す（鍵が同じなので、二重には起きない）。
   * ③ 前の日の 1 日のまとめを、1 人に 1 通。本人がまだ選んでいない種類の「知らせる」の全部と、1 件ごとに鳴らす分が上限を超えた「ほか n 件」を、同じ 1 通に入れる。どちらも無い人へは送らない。
   * どれも 1 回の合図で 50 件まで。まだ済んでいない分だけを進めるので、何人いても、くり返しの合図で全員に届く。同じ source は push の側で 2 回送らない。
   */
  async function tick() {
    const at = now();
    for (const row of await store.unrung(at - NOAH_TRUST_RERING_UNTIL_MS, at - NOAH_TRUST_RERING_AFTER_MS, at, NOAH_TRUST_TICK_ROWS)) await ring(row);
    if (deps.approved) for (const row of await store.approvedReady(NOAH_HANDS_TRUST_SOURCE, at, NOAH_TRUST_TICK_ROWS)) await deps.approved(row.ownerId, row).catch(() => undefined);
    return sendDigests(deps, at, (day, from, to) => store.digestDue(day, from, to, NOAH_TRUST_TELL_PUSHES_PER_DAY, NOAH_TRUST_TICK_ROWS));
  }

  async function view(owner: string, ownerScope: string) {
    const at = now();
    const digest = await store.digestView(owner, yesterday(at).day, NOAH_TRUST_TELL_PUSHES_PER_DAY);
    const saved = new Map((await store.settings(owner)).map((row) => [row.category, row]));
    return {
      open: true, ownerScope,
      categories: NOAH_TRUST_CATEGORIES.map((rule) => {
        const row = saved.get(rule.category);
        return { category: rule.category, level: row ? noahTrustChosen(row) : rule.defaultLevel, defaultLevel: rule.defaultLevel, floor: rule.floor, trustNeedsCap: rule.trustNeedsCap, capMinor: row?.capMinor ?? null, revision: row?.revision ?? 0 };
      }),
      waiting: (await store.waiting(owner, at)).map((row) => viewOf(row, at)),
      recent: (await store.recent(owner, NOAH_TRUST_RECENT)).map((row) => viewOf(row, at)),
      /** 前の日のまとめ（種類ごとの数。値も送り先も入れない）。前の日に無ければ、最後に済みにしたまとめ。1 度も無ければ null。 */
      digest,
    };
  }

  async function post(owner: string, b: Record<string, unknown>) {
    const at = now();
    if (b.action === 'set') {
      if (!noahTrustCategory(b.category)) fail('種類を確認してください。');
      if (!noahTrustLevel(b.level)) fail('段を確認してください。');
      if (!Number.isSafeInteger(b.revision) || (b.revision as number) < 0) fail('版を確認してください。');
      const category = b.category as NoahTrustCategory, level = b.level as NoahTrustLevel;
      const capProblem = noahTrustCapProblem(category, b.capMinor);
      if (capProblem) fail(capProblem);
      const capMinor = (b.capMinor ?? null) as number | null;
      const levelProblem = noahTrustLevelProblem(category, level, capMinor);
      if (levelProblem) fail(levelProblem);
      const current = await store.setting(owner, category);
      if ((current?.revision ?? 0) !== b.revision) fail('他の所で変わりました。読み直してください。', 409);
      const before = current ? { level: noahTrustChosen(current), capMinor: current.capMinor } : { level: noahTrustRule(category).defaultLevel, capMinor: null };
      // 口座・身分証・支払いの守りを軽くした時は、記録の行を同じまとまりで書き、必ず 1 回知らせる。
      const change = `set:${category}:${(b.revision as number) + 1}`, id = uuid();
      const record = noahTrustEased(category, before, { level, capMinor }) ? {
        id, ownerId: owner, category, kind: 'tell' as const, state: 'told' as const, source: NOAH_TRUST_SETTING_SOURCE, sourceRef: change, actionKey: change,
        target: NOAH_TRUST_SETTING_TARGET, items: [], amountMinor: null, currency: null, createdAt: at, expiresAt: at + NOAH_TRUST_WAIT_MS, quiet: false, digest: false,
      } : undefined;
      if (!await store.putSetting({ ownerId: owner, category, ...noahTrustStored(category, level), capMinor, revision: b.revision as number, now: at, ...(record ? { record } : {}) })) fail('他の所で変わりました。読み直してください。', 409);
      const saved = record ? await store.request(owner, id) : null;
      if (saved) await ring(saved);
      return;
    }
    // decide
    if (!noahCloudId(b.requestId)) fail('許可を待っている事を確認してください。');
    if (b.answer !== 'approve' && b.answer !== 'deny') fail('答えを確認してください。');
    if (!VIAS.includes(b.via as TrustVia)) fail('どこで答えたかを確認してください。');
    if (!Number.isSafeInteger(b.revision) || (b.revision as number) < 1) fail('版を確認してください。');
    const row = await store.request(owner, b.requestId as string);
    if (!row) fail('許可を待っている事が見つかりません。', 404);
    await store.expire(owner, at);
    if (row!.state !== 'waiting' || row!.expiresAt <= at) fail('この事には、もう答えられません。', 409);
    if (row!.revision !== b.revision) fail('他の所で変わりました。読み直してください。', 409);
    if (!await store.decide({ ownerId: owner, id: row!.id, revision: row!.revision, answer: b.answer as 'approve' | 'deny', via: b.via as TrustVia, now: at })) fail('この事には、もう答えられません。', 409);
    // 種類が 2 つ以上の動きは、全部の許可がそろった時に 1 回だけ起こす。失敗した時は、次の合図（tick）が入れ直す。
    if (b.answer === 'approve' && deps.approved) {
      try { for (const ready of await store.approvedReady(row!.source, at, 1, row!)) await deps.approved(owner, ready); } catch { /* 許可は残っている。 */ }
    }
  }

  async function handle(request: Request): Promise<Response> {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner), url = new URL(request.url);
      if (request.method === 'GET') return json(await view(owner, ownerScope));
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') fail('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) fail('アカウントが変わりました。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) fail('JSONで操作してください。', 415);
      const b = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, NOAH_TRUST_BODY_BYTES))) as Record<string, unknown>;
      if (!b || typeof b !== 'object' || Array.isArray(b) || typeof b.action !== 'string' || !Object.hasOwn(KEYS, b.action)
        || Object.keys(b).some((k) => k !== 'action' && !KEYS[b.action as string].includes(k))) fail('操作を確認してください。');
      await post(owner, b);
      return json(await view(owner, ownerScope));
    } catch (e) {
      return json(
        { error: e instanceof NoahAgentError ? e.message : e instanceof Error && e.message === 'UNAUTHORIZED' ? '本人の接続を確認してください。' : '任せ方を保存できません。' },
        e instanceof NoahAgentError ? e.status : e instanceof SyntaxError || e instanceof TypeError ? 400 : e instanceof Error && e.message === 'UNAUTHORIZED' ? 401 : 503,
      );
    }
  }

  return { open: true as const, handle, request, pass, consume, tick };
}
