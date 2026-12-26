/**
 * Eve が、本人の頼みを本当に作る番（W-eve-need-resolution-2・3・8。R-eve-need-resolution-02・03・06・08・12）。
 *
 * 1 回の合図（毎分）で、型から届ける行を 1 つまでと、番を 1 つだけ進める。
 *   queued（順番待ち）→ building（作る）→ trial（例で試し、Jev が見る）→ offered（本人に差し出す）→ accepted / declined
 *                                                                          └ 3 回だめなら failed（理由を本人に出す）
 *  - 作る物は lib/eve-need-birth.ts の eveNeedBuildPlan が選ぶ。設計図は eveNeedSpec。作る口は、今ある自分用 Agent の口
 *    （lib/noah-personal-agents.ts）を、その本人の名義で呼ぶ。1 日の数（全体 20・1 人 5。候補）も、その口が今ある表で数える。
 *  - 確かめた型がある負は、人数にかかわらず、押したその場で型から用意して offered にする（合図を待たない・作らない・枠を使わない）。
 *    先に順番待ちに入った行も、後から型ができれば、押し直した時か次の合図で、枠切れの待ちに関係なく型から届ける。
 *    型を使うのは、今つないだ手順が、試験に通った時の手順と同じ時だけ（eveNeedTypeReady）。違う時は、作って試す道へ進む。
 *  - 順番は、前の日までに頼んで残っている行（古い順）→ その日にまだ 1 つも作っていない人の行 → みんなの分 → 頼んだ時刻の古い順。
 *  - 作る前に、確かめた型 → マスの部品の順に棚を見る。部品がそろっていれば、LLM を呼ばずに、つないで組む。
 *    足りない時は、その番で部品を 1 つだけ作り、本人の行は順番待ちに戻す。
 *  - 試験は、設計図の例を、本人のクラウドの口で 1 つずつ動かし、Jev（lib/jev-trial.ts）が合格条件だけで見る。
 *    合格の印は、作る口が仕事の記録をもう一度 Jev に見せて付ける。Eve は合格にしない。
 *  - 二重に作らない: 同じ人の同じ負は 1 日 1 行。番は期限（lease_until）つきで、書いた時刻（updated_at）が合う時だけ取れる。
 *    Agent と依頼の番号は行から決まるので、途中で止まって続きから始めても、同じ物を指す。
 *  - 枠・クラウドの都合で進めない時は、失敗に数えずに待つ。
 *  - 本人は画面の前にいないので、「毎回確認する」に設定した人の分は、確認した事にせず、理由を出して止める。
 * この表は、作る順番の列だけに使う。accepted の後に Agent を動かす運転は、ここでは持たない。
 * 本人の 1 文は、表・記録（ログ）・型・部品に書かない。外への送信・登録・支払いはしない（作る物は、文を返すだけの Agent）。
 */
import { EVE_SHARED_BUILD_MIN_PEOPLE, eveNeedBuildPlan, eveNeedGroups, type EveNeedRequest } from './eve-need-birth.ts';
import { eveCellBrief, eveCellKey, type EveCellKey } from './eve-need-cells.ts';
import { EVE_NEED_TYPE_TRIAL_TEXT, eveNeedBuildText, type EveNeedBuildAction, type EveNeedBuildState, type EveNeedBuildView, type EveNeedFailReason } from './eve-need-offer.ts';
import { createEveNeedRequestStore, eveNeedRenewalKey, eveNeedRequestLive, type EveNeedBuilderDesk, type EveNeedRequestBucket } from './eve-need-requests.ts';
import { eveNeedSpec, type EveNeedCoarseFrame, type EveNeedSpec } from './eve-need-spec.ts';
import { createEveNeedShelf, eveNeedType, eveNeedTypeKey, type EveNeedCellPart, type EveNeedShelf, type EveNeedType } from './eve-need-types.ts';
import { EVE_ONE_TAP_BUSY, EVE_ONE_TAP_CROWDED, EVE_ONE_TAP_FULL, EVE_ONE_TAP_SAME, takeEveDailyBuild } from './eve-one-tap-quota.ts';
import { EVE_BUILD_INSTRUCTIONS_LIMIT, eveBuildInstructions, evePersonalBuildModel, evePersonalPlan, type PersonalPlan } from './eve-personal-build.ts';
import { jevTrialVerdict } from './jev-trial.ts';
import { automationId, automationStore, type AutomationDb } from './noah-automation-store.ts';
import { NOAH_BROWSER_QUOTA_MESSAGE } from './noah-browser-quota.ts';
import { createNoahCloudApi, noahCloudRuntime } from './noah-cloud-api.ts';
import { NOAH_CLOUD_ALL_OUT_TEXT, NOAH_CLOUD_OWNER_OUT_TEXT, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT, noahCloudDigest } from './noah-cloud-contract.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import type { NoahCardRole, NoahPainKind } from './noah-need-concepts.ts';
import { createNoahPersonalAgentsApi, PERSONAL_AGENT_FULL, personalAgents, saveReusablePersonalAgent } from './noah-personal-agents.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

const DAY = 86_400_000;
const MINUTE = 60_000;
/** 番を持てる時間。作る口の時間切れ（55 秒）と、その口の鍵（90 秒）より長くする。 */
export const EVE_NEED_LEASE_MS = 180_000;
/** この回数だめなら、理由を出して終わる。 */
export const EVE_NEED_MAX_ATTEMPTS = 3;
/** クラウドが止まっている時・混んでいる時に、次に試すまでの間（候補）。 */
const CLOUD_WAIT_MS = 10 * MINUTE;
/** 1 回の合図で読む、順番待ちの行・同じ負を数えるための行・型の鍵の数。 */
const SCAN = 40;
/** 新しい作成・試行の番と同じ合図で届けられる型の数。 */
const TYPE_DELIVERIES_PER_TICK = 8;
const ORIGIN = 'https://avoado.si';

export type EveNeedBuildRow = {
  id: string; owner_id: string; signature_hash: string; day: string; request_key: string; type_key: string | null; state: EveNeedBuildState;
  via: 'built' | 'type' | null; agent_id: string | null; people: number; attempts: number; run_no: number; reason: string | null;
  lease_until: number | null; offered_at: number | null; presses: number; solved_at: number | null; created_at: number; updated_at: number;
};
/** 順番待ちの行に、並べるための印を付けた物。carried は前の日までに頼んで残っている行、built はその日にもう作った人の行。 */
type Waiting = EveNeedBuildRow & { carried: number; built: number };
type Reply = { status: number; body: Record<string, unknown> };
export type EveNeedBuilderDeps = {
  db: AutomationDb;
  bucket: EveNeedRequestBucket;
  now?: () => number;
  /** 無料のクラウドの受付（eve-build）。 */
  runtime: (body: Record<string, unknown>) => Promise<Response>;
  /** 本人のクラウドの口（GET /api/noah/cloud-agents と同じ物）を、本人の名義で呼ぶ。post が無い時は読むだけ。 */
  cloud: (owner: string, agentId: string, request: { jobId?: string; post?: Record<string, unknown> }) => Promise<Reply>;
  authorizeBuild: (owner: string) => Promise<void>;
  /** 本人が開いた画面外の知らせ。中身は渡さない。 */
  notify: (owner: string, source: string) => Promise<unknown>;
};

/** 今日の無料の枠が始まった時刻（UTC 0 時）。 */
const today = (now: number) => Math.floor(now / DAY) * DAY;
/** 次に無料の枠が戻る時刻（UTC 0 時）。次の受付枠を確かめられる時刻。 */
const tomorrow = (now: number) => today(now) + DAY;
/** 頼んだ日（UTC）。行の day の形。 */
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** 種類ごとの、できた文章に必ず入る見出し。Jev が機械で判定できる形にするため、語で決める。 */
const HEADINGS: Readonly<Record<NoahPainKind, readonly [string, string]>> = Object.freeze({
  time: ['できた物', '次にする事'], money: ['一覧', '減らせる所'], forget: ['期日', '次にする事'], unknown: ['手順', '出典'], decide: ['候補', '比べる軸'],
  find: ['候補', '条件'], worry: ['公式の相談先', '相談の目安'], body: ['公式の相談先', '相談の目安'], people: ['下書き', '本人が送る'],
});
const MAX_LINES = 40;

/** 設計図を、自分用 Agent の設計の形（evePersonalPlan が受け取る形）に直す。brief は本人の分だけに入る。 */
export function eveNeedPersonalPlan(spec: EveNeedSpec, brief: string | null): PersonalPlan | null {
  const kind = spec.scheme.id.split(':')[0] as NoahPainKind;
  const [first, second] = HEADINGS[kind];
  const steps = spec.parts.filter((part) => part.role !== 'act').slice(0, 4);
  return evePersonalPlan({
    name: spec.title.slice(0, 100),
    summary: spec.pain.slice(0, 500),
    input: `困っている事と、その材料の文。渡された物だけを使う。${brief ? `頼まれた事: ${brief}` : ''}`.slice(0, 300),
    outcome: `「${first}」と「${second}」の見出しを付けた、短い文章。分からない事は、分からないと書く。目当ては、${spec.proof.check}。`.slice(0, 300),
    acceptance: `「${first}」と「${second}」を含む。${MAX_LINES}行以内`,
    steps: steps.map((part) => ({ agentId: null, role: part.label, output: (part.build ?? part.label).slice(0, 180) })),
  });
}

/** 部品の手順を 1 つにつなぐ。長い部品は、行の切れ目までで短くする。入り切らない時は、部品の説明と合格条件だけを使う。 */
export function eveNeedCompose(parts: readonly EveNeedCellPart[]): string | null {
  if (!parts.length) return null;
  const share = Math.floor(EVE_BUILD_INSTRUCTIONS_LIMIT / parts.length) - 1;
  return eveBuildInstructions(parts.map((part, index) => {
    const head = `${index + 1}. ${part.does}\n`;
    let text = '';
    for (const line of part.instructions.split('\n')) {
      const next = text ? `${text}\n${line}` : line;
      if (head.length + next.length > share) break;
      text = next;
    }
    return (text ? head + text : `${head}合格: ${part.accept}`).slice(0, share);
  }).join('\n'));
}

type Design = { spec: EveNeedSpec; plan: PersonalPlan; roles: NoahCardRole[]; cells: EveCellKey[]; inputs: string[] };
function complete(spec: EveNeedSpec, coarse: EveNeedCoarseFrame, brief: string | null): Design | null {
  const plan = eveNeedPersonalPlan(spec, brief);
  const roles = spec.parts.filter((part) => part.role !== 'act').slice(0, 4).map((part) => part.role);
  return plan && roles.length ? { spec, plan, roles, cells: roles.map((role) => eveCellKey(role, coarse.domain)), inputs: [...new Set([...spec.examples.map((example) => example.input), ...(spec.examples.length ? [] : [spec.pain])])] } : null;
}

type Ready = { plan: PersonalPlan; instructions: string; roles: readonly NoahCardRole[] };
/**
 * 型の手順が今の部品と合えば、本人の試運転に渡せる中身を返す。ここではモデルもクラウドも呼ばない。
 * 使えるのは、合格条件と部品の並びが今の設計と同じで、部品がそろい、つないだ手順が試験に通った時の手順（proof）と同じ時だけ。
 * それ以外は null（いつもの、作って試す道へ進む）。棚の古い型を置き換えてよいかの判定にも使う。
 */
export async function eveNeedTypeReady(shelf: Pick<EveNeedShelf, 'cell'>, type: EveNeedType): Promise<Ready | null> {
  const made = complete(eveNeedSpec({ mode: 'shared', coarse: type.coarse, signature: [], brief: null }), type.coarse, null);
  if (!made || made.plan.acceptance !== type.acceptance || made.roles.join() !== type.roles.join() || made.cells.join() !== type.parts.join()) return null;
  const parts = await Promise.all(made.cells.map(shelf.cell));
  const instructions = parts.every(Boolean) ? eveNeedCompose(parts.filter((part) => part !== null)) : null;
  return instructions && await sha256Hex(instructions) === type.proof ? { plan: made.plan, instructions, roles: made.roles } : null;
}

type Halt = { kind: 'wait'; until: number; everyone?: boolean } | { kind: 'fail'; reason: EveNeedFailReason } | { kind: 'again' };
/** 作る口・クラウドの口の断りを読む。待てば進める物・すぐ終わる物・1 回の失敗に数える物に分ける。 */
export function eveNeedHalt(status: number, message: unknown, now: number): Halt {
  const text = typeof message === 'string' ? message : '';
  if (text === EVE_ONE_TAP_CROWDED || text === NOAH_CLOUD_ALL_OUT_TEXT) return { kind: 'wait', until: tomorrow(now), everyone: true };
  if (text === EVE_ONE_TAP_FULL || text === NOAH_CLOUD_OWNER_OUT_TEXT || text === NOAH_BROWSER_QUOTA_MESSAGE) return { kind: 'wait', until: tomorrow(now) };
  if (text === PERSONAL_AGENT_FULL) return { kind: 'fail', reason: 'full' };
  if (/毎回の確認が必要/u.test(text)) return { kind: 'fail', reason: 'authorize' };
  // 返って来た物の形が違う時は、クラウドは動いている。1 回の失敗に数える。
  if (text === 'ビルドの結果を確認できませんでした。') return { kind: 'again' };
  if (/現在利用できません/u.test(text)) return { kind: 'wait', until: now + CLOUD_WAIT_MS };
  if (text === EVE_ONE_TAP_BUSY || text === EVE_ONE_TAP_SAME || /ビルド中|build_in_progress|前の依頼が終わるか|もう一度接続|接続し直して|実行を再開できません|受付期限を過ぎました/u.test(text)) return { kind: 'wait', until: now + 2 * MINUTE };
  if (status === 429 || status >= 500 || status === 0) return { kind: 'wait', until: now + CLOUD_WAIT_MS };
  if (status === 401 || status === 403) return { kind: 'fail', reason: 'authorize' };
  return { kind: 'again' };
}

export function createEveNeedBuilder(deps: EveNeedBuilderDeps) {
  const { db } = deps;
  const now = deps.now ?? Date.now;
  const requests = createEveNeedRequestStore(deps.bucket, now);
  const shelf = createEveNeedShelf(deps.bucket);
  const agents = personalAgents(db);

  // ---------------------------------------------------------------- 表
  /**
   * 取った時の updated_at が変わっていない時だけ書く。止まった番が後から戻って来ても、次の番の結果を消さない。
   * press は、本人が押した答えの時だけ真。読んだ後に増えた分を消さないよう、数は表の中で足す。
   */
  async function write(row: EveNeedBuildRow, change: Partial<EveNeedBuildRow>, guard = '', binds: (string | number)[] = [], press = false): Promise<EveNeedBuildRow | null> {
    const next = { ...change, updated_at: Math.max(now(), row.updated_at + 1) };
    const keys = Object.keys(next) as (keyof typeof next)[];
    return db.prepare(`UPDATE eve_need_builds SET ${keys.map((key) => `${key} = ?`).join(', ')}${press ? ', presses = presses + 1' : ''} WHERE id = ? AND state = ? AND updated_at = ?${guard} RETURNING *`)
      .bind(...keys.map((key) => next[key] ?? null), row.id, row.state, row.updated_at, ...binds).first<EveNeedBuildRow>();
  }
  /** 番を取る。作る番は、全体で 1 つだけ（同じマスの部品を 2 つ作らないためにも要る）。 */
  const claim = (row: EveNeedBuildRow, change: Partial<EveNeedBuildRow>) => write(row, { ...change, lease_until: now() + EVE_NEED_LEASE_MS },
    ` AND reason IS NOT 'renew' AND (lease_until IS NULL OR lease_until <= ?)${change.state === 'building' ? " AND NOT EXISTS (SELECT 1 FROM eve_need_builds other WHERE other.state = 'building' AND other.lease_until > ?)" : ''}`,
    change.state === 'building' ? [now(), now()] : [now()]);

  async function halt(row: EveNeedBuildRow, stop: Halt, reason: EveNeedFailReason, waiting: 'queued' | 'trial'): Promise<void> {
    if (stop.kind === 'wait') {
      await write(row, { state: waiting, lease_until: stop.until });
      // みんなの枠が無くなった時は、待っている行を全部受付枠が戻るまで待たせる。型から届けている途中の行は、枠を使わないので触らない。
      if (stop.everyone) await db.prepare("UPDATE eve_need_builds SET lease_until = ?, updated_at = updated_at + 1 WHERE state = 'queued' AND via IS NOT 'type' AND (lease_until IS NULL OR lease_until < ?)").bind(stop.until, stop.until).run();
      return;
    }
    const attempts = row.attempts + 1;
    const saved = await write(row, stop.kind === 'fail' ? { state: 'failed', reason: stop.reason, agent_id: null, lease_until: null } : attempts >= EVE_NEED_MAX_ATTEMPTS ? { state: 'failed', reason, attempts, agent_id: null, lease_until: null }
      : { state: 'queued', attempts, agent_id: null, run_no: 0, lease_until: null });
    // 書けた時だけ外す。期限が過ぎて次の番に移った後なら、同じ番号の Agent は次の番の物なので、触らない。
    if (saved) await dropAgent(row);
  }
  /** 本文が指せなくなった行は残し、古い番の成果は差し出さない。 */
  async function requestAgain(row: EveNeedBuildRow): Promise<void> {
    if (row.reason === 'renew') return;
    const saved = await write(row, { state: 'queued', reason: 'renew', agent_id: null, lease_until: null, via: null, people: 1, run_no: 0 });
    if (saved) await dropAgent(row);
  }
  async function waitForRequest(row: EveNeedBuildRow, request: EveNeedRequest | null): Promise<void> {
    const at = now();
    if (request && request.at > at) {
      // 別の番の時計が少し進んでいた。保存期限切れにはせず、本文の時刻まで待つ。
      await write(row, { state: row.state === 'building' ? 'queued' : row.state, lease_until: request.at });
      return;
    }
    await requestAgain(row);
  }
  async function deferRequestRead(row: EveNeedBuildRow): Promise<void> {
    // 作成中の印を残して待つと全体の作成枠を塞ぐ。Agent の番号と試行回数はそのままにする。
    await write(row, { state: row.state === 'building' ? 'queued' : row.state, lease_until: now() + CLOUD_WAIT_MS });
  }
  async function removeSupersededAgent(row: EveNeedBuildRow): Promise<void> {
    const kept = await db.prepare('SELECT 1 FROM eve_need_builds WHERE id = ? AND owner_id = ? AND agent_id = ?')
      .bind(row.id, row.owner_id, row.agent_id).first();
    if (!kept) await dropAgent(row);
  }

  /** 差し出す前にだめだった Agent・いらないと言われた Agent を、本人の一覧から外す。 */
  async function dropAgent(row: EveNeedBuildRow): Promise<void> {
    const saved = row.agent_id ? await agents.get(row.owner_id, row.agent_id) : null;
    if (saved) await agents.remove(row.owner_id, saved).catch(() => undefined);
  }

  // ---------------------------------------------------------------- 設計
  /** 行と頼みから、いつも同じ設計を作る（途中で止まっても、同じ設計で続けるため）。 */
  function design(row: EveNeedBuildRow, request: EveNeedRequest): Design | null {
    const shared = row.people >= EVE_SHARED_BUILD_MIN_PEOPLE && !request.sensitive;
    const coarse = coarseOf(request);
    const spec = eveNeedSpec({ mode: shared ? 'shared' : 'personal', coarse, signature: request.signature, brief: shared ? null : request.brief });
    return complete(spec, coarse, shared ? null : request.brief);
  }
  const coarseOf = (request: EveNeedRequest): EveNeedCoarseFrame => {
    const frame = request.frame ?? { kind: null, stage: null, domain: null, period: null, bucket: null };
    return request.sensitive ? { ...frame, domain: null, bucket: null } : frame;
  };
  const requestOf = async (row: EveNeedBuildRow) => (await requests.keyed(row.owner_id, true)).get(row.request_key) ?? null;
  /** 読めなかった時は、本文が無いと照合できた時と区別する。 */
  async function requestForBuild(row: EveNeedBuildRow): Promise<EveNeedRequest | null | undefined> {
    try { return await requestOf(row); }
    catch { await deferRequestRead(row); return undefined; }
  }


  // ---------------------------------------------------------------- 作る
  /** trialInputs は、この番が試した例題。試験に通った印は、その例題の回の結果だけで付く。 */
  async function save(owner: string, body: Record<string, unknown>, composed: string | null, trialInputs?: readonly string[]): Promise<Reply> {
    const api = createNoahPersonalAgentsApi({
      db, now, oneTapOpen: true, trialInputs, authenticate: async () => owner, authorizeBuild: deps.authorizeBuild,
      // 部品がそろっている時は、つないだ手順をそのまま返す（LLM を呼ばない）。
      runtime: async (input) => composed && input.action === 'eve-build'
        ? Response.json({ id: input.id, model: evePersonalBuildModel(input.plan as PersonalPlan), instructions: composed }) : deps.runtime(input),
    });
    const response = await api(new Request(`${ORIGIN}/api/noah/personal-agents`, {
      method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) }, body: JSON.stringify(body),
    }));
    return { status: response.status, body: await response.json().catch(() => ({})) as Record<string, unknown> };
  }

  /** 足りないマスの部品を 1 つ作って棚に置く。材料は役割と分野だけ。 */
  async function makeCell(owner: string, key: EveCellKey): Promise<Halt | null> {
    const back = await takeEveDailyBuild(db, now());
    if (!back) return { kind: 'wait', until: tomorrow(now()), everyone: true };
    let made = false;
    try {
      const brief = eveCellBrief(key);
      const plan = evePersonalPlan({ name: brief.title, summary: brief.does, input: '渡された文だけ', outcome: brief.does, acceptance: brief.accept, steps: [{ agentId: null, role: brief.title, output: brief.does }] });
      if (!plan) return { kind: 'again' };
      const response = await deps.runtime({ action: 'eve-build', owner: await noahCloudDigest(owner), id: await automationId(`eve-need-cell:${key}`), plan });
      const body = await response.json().catch(() => null) as { error?: unknown; instructions?: unknown } | null;
      if (!response.ok) return eveNeedHalt(response.status, body?.error, now());
      const instructions = eveBuildInstructions(body?.instructions);
      if (!instructions) return { kind: 'again' };
      made = !!await shelf.addCell({ schema: 'eve-need-cell/1', key, does: brief.does, accept: brief.accept, instructions });
      return made ? null : { kind: 'again' };
    } catch { return { kind: 'wait', until: now() + CLOUD_WAIT_MS }; }
    finally { if (!made) await back().catch(() => undefined); }
  }

  const covers = (request: EveNeedRequest, ready: Ready) =>
    (request.missing ?? []).every(role => ready.roles.includes(role));

  /** 頼みに合う確認済みの型から、自分用 Agent の手順を用意する。 */
  async function fromType(request: EveNeedRequest): Promise<Ready | null> {
    const type = await shelf.type(coarseOf(request));
    const ready = type && await eveNeedTypeReady(shelf, type);
    return ready && covers(request, ready) ? ready : null;
  }
  /** 確かめた版だけを、従来の本人別・ブラウザ別登録枠の内側で置く。 */
  async function place(row: EveNeedBuildRow, { plan, instructions }: Ready): Promise<boolean> {
    const saved = await saveReusablePersonalAgent(db, row.owner_id, row.agent_id!, plan, instructions, now);
    if (saved === 'saved') return true;
    if (saved === 'changed') throw new Error('different agent already exists');
    const stop: Halt = saved === 'browser-full' ? { kind: 'wait', until: tomorrow(now()) } : { kind: 'fail', reason: 'full' };
    await halt(row, stop, 'full', 'queued');
    return false;
  }
  const agentIdOf = (id: string, attempts: number, key: string) => automationId(`eve-need-agent:${id}:${attempts}:${key}`);

  /**
   * 型から用意して差し出す。行は、期限と via = 'type' を付けた queued なので、合図の番とは重ならない。
   * 途中で止まっても、期限の後に合図の番が続きから拾う。done は差し出し方（本人が今この画面で押した時は show で、知らせを出さない。合図の時は offer）。
   */
  async function hand(row: EveNeedBuildRow, ready: Ready, done: typeof show): Promise<void> {
    try {
      const request = await requestForBuild(row);
      if (request === undefined) return;
      if (!request || !eveNeedRequestLive(request, now())) return waitForRequest(row, request);
      if (!await place(row, ready)) return;
      if (await done(row, { via: 'type' })) return;
      // 用意している間に、みんなの枠切れの書き直し（halt）が当たった時。型は枠を使わないので、読み直して差し出す。
      const fresh = await db.prepare("SELECT * FROM eve_need_builds WHERE id = ? AND state = 'queued' AND agent_id = ?").bind(row.id, row.agent_id!).first<EveNeedBuildRow>();
      if (fresh) await done(fresh, { via: 'type' });
      else await removeSupersededAgent(row);
    } catch { await write(row, { lease_until: null }).catch(() => undefined); }
  }
  /**
   * 順番を待っている行を取って、型から差し出す。取れない時は false。
   * 型の道の途中の行（via = 'type' で期限の前）や、新しく作って試している Agent の行は、取らない。
   */
  async function take(row: EveNeedBuildRow, ready: Ready, done: typeof show): Promise<boolean> {
    if (row.state !== 'queued' || row.reason === 'renew' || (row.via === 'type' && (row.lease_until ?? 0) > now())) return false;
    const request = await requestForBuild(row);
    if (request === undefined) return false;
    if (!request) { await requestAgain(row); return false; }
    if (request.at > now() || !covers(request, ready)) return false;
    const agent_id = row.agent_id ?? await agentIdOf(row.id, row.attempts, row.request_key);
    const old = await agents.get(row.owner_id, agent_id);
    if (old && !old.noahAutomation.value.typeExamplePassed) return false;
    const mine = await write(row, { via: 'type', agent_id, lease_until: now() + EVE_NEED_LEASE_MS });
    if (mine) await hand(mine, ready, done);
    return !!mine;
  }
  /**
   * 待っている行のうち、棚に使える型がある分を、作らずに届ける。日次枠を待つ行も含む。同じ型では古い頼みから。
   * 鍵が SCAN より多い時は、合図ごとに読む所をずらして、どの鍵も順に見る。
   */
  async function deliver(): Promise<boolean> {
    const loose = "state = 'queued' AND reason IS NOT 'renew' AND (via IS NOT 'type' OR lease_until IS NULL OR lease_until <= ?)";
    const keys = (await db.prepare(`SELECT DISTINCT type_key FROM eve_need_builds WHERE ${loose} AND type_key IS NOT NULL ORDER BY type_key`).bind(now()).all<{ type_key: string }>()).results.map((row) => row.type_key);
    const start = keys.length ? Math.floor(now() / MINUTE) * SCAN % keys.length : 0;
    let delivered = 0;
    for (const type of await Promise.all([...keys.slice(start), ...keys.slice(0, start)].slice(0, SCAN).map(shelf.typeAt))) {
      const ready = type && await eveNeedTypeReady(shelf, type);
      if (!ready) continue;
      const rows = (await db.prepare(`SELECT * FROM eve_need_builds WHERE ${loose} AND type_key = ? ORDER BY created_at LIMIT ?`).bind(now(), type.key, SCAN).all<EveNeedBuildRow>()).results;
      for (const row of rows) {
        if (await take(row, ready, offer)) delivered += 1;
        if (delivered >= TYPE_DELIVERIES_PER_TICK) return true;
      }
    }
    return delivered > 0;
  }

  async function build(row: EveNeedBuildRow, request: EveNeedRequest): Promise<void> {
    if (!eveNeedRequestLive(request, now())) return waitForRequest(row, request);
    // 1. 型の例題に通った手順を使う。本人用の試行は本人が Agent の画面から始める。
    const held = row.agent_id ? await agents.get(row.owner_id, row.agent_id) : null;
    const heldType = held?.noahAutomation.value.typeExamplePassed === true;
    if (held && row.via === 'type' && !heldType) return halt(row, { kind: 'again' }, 'build', 'queued');
    if (held?.noahAutomation.value.trial === 'passed' && !heldType) { await offer(row, {}); return; }
    const ready = row.type_key && row.agent_id && (!held || heldType) ? await fromType(request) : null;
    if (ready) {
      if (!eveNeedRequestLive(request, now())) return waitForRequest(row, request);
      if (!await place(row, ready)) return;
      await offer(row, { via: 'type' }); return;
    }
    if (heldType) return halt(row, { kind: 'again' }, 'build', 'queued');
    // 2. 道の空いたマスを先に見る。無い部品は、この番で 1 つだけ作る。
    const made = design(row, request);
    if (!made) return halt(row, { kind: 'again' }, 'build', 'queued');
    const parts = await Promise.all(made.cells.map(shelf.cell));
    const empty = parts.findIndex((part) => !part);
    if (empty >= 0) {
      if (!eveNeedRequestLive(request, now())) return waitForRequest(row, request);
      const stop = await makeCell(row.owner_id, made.cells[empty]);
      if (stop) return halt(row, stop, 'build', 'queued');
      await write(row, { state: 'queued', lease_until: null });
      return;
    }
    // 3. 部品をつないで、本人の Agent を組む。前の組み方が試験に落ちた時は、Eve が手順を書き直す。
    if (!eveNeedRequestLive(request, now())) return waitForRequest(row, request);
    const reply = await save(row.owner_id, { id: row.agent_id, plan: made.plan, confirm: true, oneTap: true }, row.attempts ? null : eveNeedCompose(parts.filter((part) => part !== null)));
    if (reply.status !== 200) return halt(row, eveNeedHalt(reply.status, reply.body.error, now()), 'build', 'queued');
    if (!await write(row, { state: 'trial', via: 'built', run_no: 0, lease_until: null })) await removeSupersededAgent(row);
  }

  // ---------------------------------------------------------------- 試す
  async function trial(row: EveNeedBuildRow, request: EveNeedRequest): Promise<void> {
    const made = design(row, request), agentId = row.agent_id, owner = row.owner_id;
    if (!made || !agentId) return halt(row, { kind: 'again' }, 'trial', 'trial');
    // 口が投げた時（つながらない・時間切れ）は、状態 0 として読む。待つ側に入る。
    const cloud = (call: { jobId?: string; post?: Record<string, unknown> }) => deps.cloud(owner, agentId, call).catch((): Reply => ({ status: 0, body: {} }));
    const pause = (ms: number, change: Partial<EveNeedBuildRow> = {}) => write(row, { ...change, lease_until: now() + ms });
    let last = '';
    for (const [index, input] of made.inputs.entries()) {
      const jobId = last = await automationId(`eve-need-trial:${agentId}:${index}:${row.run_no}`);
      const poll = await cloud({ jobId });
      if (poll.status === 404) {
        const status = await cloud({});
        if (status.status !== 200) return halt(row, eveNeedHalt(status.status, status.body.error, now()), 'trial', 'trial');
        const connection = status.body.connection as { id?: unknown; state?: unknown } | null | undefined;
        if (connection?.state !== 'connected') {
          if (connection?.state === 'preparing') { await pause(MINUTE / 2); return; }
          if (!eveNeedRequestLive(request, now())) return waitForRequest(row, request);
          const connected = await cloud({ post: { action: 'connect', id: await automationId(`eve-need-connect:${agentId}:${Math.floor(now() / CLOUD_WAIT_MS)}`), confirm: false } });
          if (connected.status >= 300) return halt(row, eveNeedHalt(connected.status, connected.body.error, now()), 'trial', 'trial');
          await pause(MINUTE / 2); return;
        }
        await hush(owner, jobId);
        if (!eveNeedRequestLive(request, now())) return waitForRequest(row, request);
        const started = await cloud({ post: { action: 'start', jobId, connectionId: connection.id, prompt: input, confirm: false } });
        if (started.status < 300) { await pause(MINUTE / 2); return; }
        const stop = eveNeedHalt(started.status, started.body.error, now());
        // 受付で断られた依頼の番号は、もう使えない。待った後は、次の番号で始める。
        if (stop.kind === 'wait') { await write(row, { run_no: row.run_no + 1, lease_until: stop.until }); return; }
        return halt(row, stop, 'trial', 'trial');
      }
      if (poll.status !== 200) return halt(row, eveNeedHalt(poll.status, poll.body.error, now()), 'trial', 'trial');
      const job = poll.body.job as { state?: unknown; error?: unknown; result?: { text?: unknown } } | undefined;
      if (job?.state === 'queued' || job?.state === 'running') { await pause(MINUTE / 2); return; }
      // クラウドが記録を無くした時は、作った物のせいではない。次の番号で、もう一度試す。
      if (job?.state === 'unknown') { await write(row, { run_no: row.run_no + 1, lease_until: now() + CLOUD_WAIT_MS }); return; }
      if (job?.state === 'failed' && typeof job.error === 'string') {
        const stop = eveNeedHalt(409, job.error, now());
        if (stop.kind === 'wait') { await write(row, { run_no: row.run_no + 1, lease_until: stop.until }); return; }
      }
      const text = job?.state === 'returned' && typeof job.result?.text === 'string' ? job.result.text : null;
      if (text === null || jevTrialVerdict(made.plan.acceptance, text).verdict !== 'pass') return halt(row, { kind: 'again' }, 'trial', 'trial');
    }
    if (!eveNeedRequestLive(request, now())) return waitForRequest(row, request);
    const passed = await save(owner, { id: agentId, plan: made.plan, confirm: true, oneTap: true, trialJobId: last }, null, made.inputs);
    if (passed.status !== 200) return halt(row, eveNeedHalt(passed.status, passed.body.error, now()), 'trial', 'trial');
    await offer(row, {});
  }
  /** 試しの 1 回ごとに、終わった知らせ（lib/noah-push.ts の tick）を鳴らさない。知らせるのは、差し出す時の 1 回だけ。 */
  async function hush(owner: string, jobId: string): Promise<void> {
    const notices = automationStore<{ source: string; devices: Record<string, never>; done: true }>(db, 'notice', now);
    await notices.create(owner, notices.record(await automationId(`notice:${owner}:${jobId}`), { source: jobId, devices: {}, done: true }, '通知の送信記録'), 1000).catch(() => null);
  }
  async function show(row: EveNeedBuildRow, change: Partial<EveNeedBuildRow>) {
    const request = await requestForBuild(row);
    if (request === undefined) return null;
    if (!request || !eveNeedRequestLive(request, now())) { await waitForRequest(row, request); return null; }
    const shown = await write(row, { ...change, state: 'offered', reason: null, lease_until: null, offered_at: now() });
    if (!shown) await removeSupersededAgent(row);
    return shown;
  }
  async function offer(row: EveNeedBuildRow, change: Partial<EveNeedBuildRow>): Promise<EveNeedBuildRow | null> {
    const shown = await show(row, change);
    if (shown) await Promise.resolve().then(() => deps.notify(row.owner_id, `eve-need:${row.id}`)).catch(() => undefined);
    return shown;
  }

  // ---------------------------------------------------------------- 番
  /**
   * 始めてよい順番待ちの行を、選ぶ順に読む。前の日までに頼んで残っている行が一番前で、その中は古い順（2 日続けて回さない）。
   * 見分けは頼んだ日（day）だけなので、一時の待ちや失敗の後でも、一番前のまま。「その日にもう作った人」は、作る段へ進んだ行（via = 'built'）が今日動いた人。
   * 並べてから SCAN 件に切るので、1 人がたくさん頼んでも、ほかの人の行が読む範囲から外れない。
   */
  const queue = async () => (await db.prepare(`SELECT waiting.*, (waiting.day < ?) AS carried,
      EXISTS (SELECT 1 FROM eve_need_builds made WHERE made.owner_id = waiting.owner_id AND made.via = 'built' AND COALESCE(made.offered_at, made.updated_at) >= ?) AS built
    FROM eve_need_builds waiting WHERE waiting.state = 'queued' AND waiting.reason IS NOT 'renew' AND waiting.created_at <= ?
      AND (waiting.lease_until IS NULL OR waiting.lease_until <= ?)
    ORDER BY carried DESC, CASE WHEN waiting.day < ? THEN 0 ELSE built END, waiting.created_at, waiting.updated_at LIMIT ?`).bind(dayOf(now()), today(now()), now(), now(), dayOf(now()), SCAN).all<Waiting>()).results;
  /** 順番待ちの中から 1 つを返す。前の日から残っている行があれば、一番古い物。無ければ、一番前の組（built が同じ行）の中で、みんなの分は eveNeedBuildPlan の順で先に、本人の分は頼んだ時刻の古い順に選ぶ。頼みの文が無くなった行は、再入力を待つ。 */
  async function pick(waiting: Waiting[]): Promise<{ row: Waiting; request: EveNeedRequest; people: number } | null> {
    const near = (await db.prepare("SELECT * FROM eve_need_builds WHERE state NOT IN ('queued', 'failed') AND created_at > ? ORDER BY created_at DESC LIMIT ?").bind(now() - 30 * DAY, SCAN).all<EveNeedBuildRow>()).results;
    const files = new Map(await Promise.all([...new Set([...waiting, ...near].map((row) => row.owner_id))].map(async (owner) => [owner, await requests.keyed(owner, true).catch(() => null)] as const)));
    const found = new Map<EveNeedRequest, Waiting>();
    const all: EveNeedRequest[] = [];
    for (const row of near) { const request = files.get(row.owner_id)?.get(row.request_key); if (request && eveNeedRequestLive(request, now())) all.push(request); }
    for (const row of waiting) {
      const file = files.get(row.owner_id);
      if (!file) { await deferRequestRead(row); continue; }
      const request = file.get(row.request_key);
      if (!request) { await requestAgain(row); continue; }
      if (request.at > now()) continue;
      if (!all.includes(request)) all.push(request);
      found.set(request, row);
    }
    const [first] = found.values();
    if (!first) return null;
    for (const [request, row] of found) if (first.carried ? row !== first : row.built !== first.built) found.delete(request);
    const at = now();
    // 1 日の数は、作る口が今ある表で数える。ここでは順番だけを使う。
    const plan = eveNeedBuildPlan({ requests: all, now: at, dailyBuilds: Number.MAX_SAFE_INTEGER });
    const groups = eveNeedGroups(all, at);
    for (const item of [...plan.today, ...plan.later]) {
      if (item.action !== 'build-shared') continue;
      const group = groups.find((one) => one.signature.join(',') === item.key);
      const chosen = group?.requests.filter((request) => found.has(request)).sort((a, b) => a.at - b.at)[0];
      if (chosen) return { row: found.get(chosen)!, request: chosen, people: item.people };
    }
    // 本人の分。新しい順に選ぶと、待ちが多い間は古い頼みがずっと作られないので、頼んだ時刻の古い順に進める。
    const [request, row] = [...found].sort((a, b) => a[1].created_at - b[1].created_at)[0];
    return { row, request, people: 1 };
  }

  /** 1 回の合図で、番を 1 つだけ進める。返すのは、何をしたかだけ（人の印も文も返さない）。 */
  async function tick(): Promise<{ step: 'idle' | 'build' | 'trial' }> {
    const due = async (state: 'trial' | 'building', limit: number) => (await db.prepare(`SELECT * FROM eve_need_builds WHERE state = ? AND created_at <= ? AND (lease_until IS NULL OR lease_until <= ?) ORDER BY updated_at, created_at LIMIT ?`).bind(state, now(), now(), limit).all<EveNeedBuildRow>()).results;
    // 型から届ける分は、枠もクラウドも使わないので、下の番とは別に進める。棚が読めない時も、下の番は止めない。
    const given = await deliver().catch(() => false);
    for (const testing of await due('trial', SCAN)) {
      const request = await requestForBuild(testing);
      if (request !== undefined) {
        const row = await claim(testing, {});
        if (row) await (request && eveNeedRequestLive(request, now()) ? trial(row, request) : waitForRequest(row, request));
        return { step: 'trial' };
      }
    }
    // 途中で止まった番。続きから 1 回だけ始める（止まった事は 1 回の失敗に数える。3 回で終わる）。
    const [stuck] = await due('building', 1);
    if (stuck) {
      const request = await requestForBuild(stuck);
      if (request !== undefined) {
        if (!request || !eveNeedRequestLive(request, now())) { await waitForRequest(stuck, request); return { step: 'build' }; }
        if (stuck.attempts + 1 >= EVE_NEED_MAX_ATTEMPTS) { if (await write(stuck, { state: 'failed', reason: 'stopped', attempts: EVE_NEED_MAX_ATTEMPTS, agent_id: null, lease_until: null })) await dropAgent(stuck); return { step: 'build' }; }
        const row = await claim(stuck, { state: 'building', attempts: stuck.attempts + 1 });
        if (row) await build(row, request);
        return { step: 'build' };
      }
    }
    const waiting = await queue();
    const next = waiting.length ? await pick(waiting) : null;
    if (!next) return { step: given ? 'build' : 'idle' };
    const row = await claim(next.row, { state: 'building', people: next.people, agent_id: next.row.agent_id ?? await agentIdOf(next.row.id, next.row.attempts, next.row.request_key) });
    if (row) await build(row, next.request);
    return { step: 'build' };
  }

  /**
   * 「消えた」と答えた行から、型を 1 つ残す。proof は、その行が試験に通った時の手順（保存した Agent の物）の sha256。
   * その手順が、今の部品と設計からもう作れない時は、残しても使えないので残さない。棚の古い型が使えない時は、置き換える。
   */
  async function keep(row: EveNeedBuildRow): Promise<void> {
    const request = await requestOf(row), made = request && design(row, request);
    const passed = row.agent_id ? (await agents.get(row.owner_id, row.agent_id))?.noahAutomation.value : null;
    if (!request || !made || !passed?.build || passed.trial !== 'passed' || passed.acceptance !== made.plan.acceptance) return;
    const type = eveNeedType({ coarse: coarseOf(request), sensitive: request.sensitive, roles: made.roles, parts: made.cells, acceptance: made.plan.acceptance, proof: await sha256Hex(passed.build.instructions) });
    const usable = async (one: EveNeedType) => !!await eveNeedTypeReady(shelf, one);
    if (type && await usable(type)) await shelf.addType(type, usable);
  }

  // ---------------------------------------------------------------- 本人の画面
  const desk: EveNeedBuilderDesk = {
    async enqueue(owner, { request, key }) {
      const at = now(), signature = await sha256Hex(request.signature.join(',')), day = dayOf(request.at);
      // 同じ負が、まだ作っている途中か、差し出したままの時は、足さずに、押した回数だけを足す（番の守りに使う updated_at は変えない）。
      // 順番を待っている間に型ができていれば、この押し直しで、型から届ける。
      const active = "state IN ('queued', 'building', 'trial', 'offered') AND reason IS NOT 'renew'";
      const again = async () => {
        const live = await db.prepare(`SELECT * FROM eve_need_builds WHERE owner_id = ? AND signature_hash = ? AND ${active}
          ORDER BY created_at, id LIMIT 1`).bind(owner, signature).first<EveNeedBuildRow>();
        if (!live) return false;
        const current = live.state === 'offered' ? null : await requestOf(live);
        if (live.state !== 'offered' && !current) { await requestAgain(live); return false; }
        const pressed = await db.prepare(`UPDATE eve_need_builds SET presses = presses + 1 WHERE owner_id = ? AND id = ?
          AND request_key = ? AND ${active} RETURNING *`).bind(owner, live.id, live.request_key).first<EveNeedBuildRow>();
        const ready = pressed?.state === 'queued' && current && eveNeedRequestLive(current, now()) ? await fromType(current).catch(() => null) : null;
        if (pressed && ready) await take(pressed, ready, show).catch(() => false);
        return !!pressed;
      };
      if (await again()) return true;
      const renewals = (await db.prepare(`SELECT * FROM eve_need_builds WHERE owner_id = ? AND signature_hash = ? AND state = 'queued'
        AND reason = 'renew' ORDER BY created_at, id`).bind(owner, signature).all<EveNeedBuildRow>()).results;
      for (const old of renewals) {
        if (old.request_key !== await eveNeedRenewalKey(request, old.day) || !eveNeedRequestLive(request, now())) continue;
        const renewed = await write(old, { day, request_key: key, reason: null },
          ` AND owner_id = ? AND request_key = ? AND reason = 'renew'
            AND NOT EXISTS (SELECT 1 FROM eve_need_builds other WHERE other.owner_id = ? AND other.signature_hash = ? AND other.id <> ?
              AND (other.day = ? OR (${active})))`, [owner, old.request_key, owner, signature, old.id, day], true);
        if (renewed) {
          const ready = await fromType(request).catch(() => null);
          if (ready) await take(renewed, ready, show).catch(() => false);
          return true;
        }
        if (await again()) return true;
      }
      // 型がある負は、期限と Agent の番号を付けて足す。足した時から、合図の番は取れない。型が読めない時は、いつもの順番に入れる。
      const ready = eveNeedRequestLive(request, now()) ? await fromType(request).catch(() => null) : null;
      const id = await automationId(`eve-need-build:${owner}:${signature}:${day}`);
      const row = await db.prepare(`INSERT INTO eve_need_builds (id, owner_id, signature_hash, day, request_key, type_key, state, via, agent_id, lease_until, created_at, updated_at)
        SELECT ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM eve_need_builds WHERE owner_id = ? AND signature_hash = ? AND ${active})
        ON CONFLICT DO NOTHING RETURNING *`).bind(id, owner, signature, day, key, eveNeedTypeKey(coarseOf(request)), ready && 'type', ready && await agentIdOf(id, 0, key), ready && now() + EVE_NEED_LEASE_MS, at, at, owner, signature).first<EveNeedBuildRow>();
      if (row) { if (ready) await hand(row, ready, show); return true; }
      // 同時に押した別の 1 回が先に足していれば、回数に数える。今日の分がもう終わっている（いらない・失敗・使っている）時は false を返し、画面が「明日また頼めます」と言う。
      return again();
    },
    async views(owner, { after, limit } = { limit: 20 }) {
      // 終わっていない頼みを先に出す。前のページの最後の時刻と番号から、同じ本人の続きを読む。
      const rank = "(state IN ('failed', 'accepted') AND reason IS NOT 'missing')";
      if (after && !await db.prepare('SELECT 1 FROM eve_need_builds WHERE owner_id = ? AND id = ? AND created_at = ?')
        .bind(owner, after.id, after.createdAt).first()) return [];
      const rows = (await db.prepare(`SELECT * FROM eve_need_builds WHERE owner_id = ? AND state <> 'declined'
        AND (NOT ${rank} OR created_at > ?)
        ${after ? `AND id <> ? AND (${rank} > ? OR (${rank} = ? AND (created_at, id) < (?, ?)))` : ''}
        ORDER BY ${rank}, created_at DESC, id DESC LIMIT ?`)
        .bind(owner, now() - 30 * DAY, ...(after ? [after.id, after.rank, after.rank, after.createdAt, after.id] : []), limit).all<EveNeedBuildRow>()).results;
      if (!rows.length) return [];
      const file = await requests.keyed(owner, true);
      return Promise.all(rows.map(async (row): Promise<EveNeedBuildView> => {
        const stored = file.get(row.request_key), shown = row.state === 'offered' || row.state === 'accepted';
        const request = stored && eveNeedRequestLive(stored, now()) ? stored : undefined;
        const needsInput = row.reason === 'renew' || row.reason === 'missing' || (!stored && ['queued', 'building', 'trial'].includes(row.state));
        const state = needsInput ? 'queued' : row.state;
        const agent = shown && row.agent_id ? await agents.get(owner, row.agent_id) : null;
        const name = agent?.title ?? '';
        const needsTrial = agent?.noahAutomation.value.typeExamplePassed === true && agent.noahAutomation.value.trial !== 'passed';
        return {
          id: row.id, state, agentId: shown ? row.agent_id : null, ...(needsTrial ? { needsTrial: true } : {}), solved: row.solved_at !== null, createdAt: row.created_at,
          text: needsTrial && !row.solved_at ? EVE_NEED_TYPE_TRIAL_TEXT : eveNeedBuildText({ state, people: row.people, reason: needsInput ? 'renew' : row.reason, solved: row.solved_at !== null, tomorrow: row.lease_until === tomorrow(now()) }, name || '新しいエージェント'),
          signature: [...request?.signature ?? []], coarse: request ? coarseOf(request) : null, sensitive: request?.sensitive ?? true,
        };
      }));
    },
    async answer(owner, id, action: EveNeedBuildAction) {
      const row = await db.prepare('SELECT * FROM eve_need_builds WHERE id = ? AND owner_id = ?').bind(id, owner).first<EveNeedBuildRow>();
      if (!row) return false;
      if (action !== 'solved') {
        const needsInput = action === 'decline' && (row.reason === 'renew' || row.reason === 'missing' ||
          (['queued', 'building', 'trial'].includes(row.state) && !await requestOf(row)));
        if (row.state !== 'offered' && !needsInput) return false;
        if (!await write(row, { state: action === 'accept' ? 'accepted' : 'declined', lease_until: null }, '', [], true)) return false;
        if (action === 'decline') await dropAgent(row);
        return true;
      }
      if (row.state !== 'accepted' || row.solved_at !== null || !await write(row, { solved_at: now() })) return false;
      // Jev に通り、本人が「消えた」と答えた。粗い欄からだけ型を作る（本人の文は渡さない）。
      // 型にするのは、部品をつないだ 1 回目の組み方が、そのまま通った時だけ。書き直した手順で通った物は、型にしない。
      if (row.via === 'built' && row.attempts === 0) await keep(row).catch(() => undefined);
      return true;
    },
  };
  return { tick, desk };
}
export type EveNeedBuilder = ReturnType<typeof createEveNeedBuilder>;

// ---------------------------------------------------------------- 組み立て
export type EveNeedBuilderConfig = { EVE_NEED_BUILDER?: string; BUCKET?: EveNeedRequestBucket; NOAH_CLOUD_URL?: string; NOAH_CLOUD_KEY?: string };
type CloudDeps = Parameters<typeof createNoahCloudApi>[0];
/** 設定 EVE_NEED_BUILDER。"true" の時だけ開く。既定は閉じる。開けるのは本人（AGENTS.md §6）。 */
export const eveNeedBuilderOpen = (config: EveNeedBuilderConfig) => config.EVE_NEED_BUILDER === 'true';

/** 本人の画面の口（/api/eve/need-requests）に渡す物。閉じている時は null。頼みを並べる・見せる・答えるだけで、クラウドは呼ばない。 */
export function eveNeedDeskFrom(config: EveNeedBuilderConfig, db: () => AutomationDb, now?: () => number): EveNeedBuilderDesk | null {
  if (!eveNeedBuilderOpen(config) || !config.BUCKET) return null;
  const closed = async () => { throw new Error('desk only'); };
  return createEveNeedBuilder({ db: db(), bucket: config.BUCKET, ...(now ? { now } : {}), runtime: closed, cloud: closed, authorizeBuild: closed, notify: closed }).desk;
}

/** 毎分の合図から、番を 1 つ進める。閉じている時は、D1 にも R2 にも触らない。無料のクラウドでない時は、費用が出るので進めない。 */
export async function eveNeedBuilderTick(config: EveNeedBuilderConfig, sources: { cloud: () => CloudDeps; notify: EveNeedBuilderDeps['notify'] }): Promise<{ step: 'closed' | 'idle' | 'build' | 'trial' }> {
  if (!eveNeedBuilderOpen(config) || !config.BUCKET) return { step: 'closed' };
  const base = sources.cloud();
  if (!base.freeRuntime) return { step: 'closed' };
  return createEveNeedBuilder({
    db: base.db, bucket: config.BUCKET, notify: sources.notify, ...(base.now ? { now: base.now } : {}),
    // 作る口は、画面から作る時（app/api/noah/personal-agents/route.ts）と同じ 55 秒まで待つ。
    runtime: noahCloudRuntime({ url: config.NOAH_CLOUD_URL, key: config.NOAH_CLOUD_KEY, timeoutMs: 55_000 }),
    authorizeBuild: async (owner) => base.authorize(owner, NOAH_EVE_HERMES_PROJECT, 'run', await noahCloudDigest(JSON.stringify(NOAH_CLOUD_PROFILES.hermes)), false),
    cloud: async (owner, agentId, { jobId, post }) => {
      const api = createNoahCloudApi({ ...base, authenticate: async () => owner }), url = `${ORIGIN}/api/noah/cloud-agents`;
      const target = { projectId: NOAH_EVE_HERMES_PROJECT, personalAgentId: agentId };
      const response = await api(post
        ? new Request(url, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) }, body: JSON.stringify({ ...target, ...post }) })
        : new Request(`${url}?${new URLSearchParams({ ...target, ...(jobId ? { jobId } : {}) })}`));
      return { status: response.status, body: await response.json().catch(() => ({})) as Record<string, unknown> };
    },
  }).tick();
}
