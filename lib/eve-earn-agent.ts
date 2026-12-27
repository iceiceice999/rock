/**
 * 「稼ぎたい」は、続けて任せる Agent を 1 つ作って起こす（W-eve-earn-phrase-3。R-eve-earn-phrase-01・04・06、R-eve-goal-agent-07）。
 *
 * - 利用者の「稼ぐ」運転は、続けて任せる仕組み（noah_standing_agents）の 1 つだけ。稼ぐための別の表・別の運転を作らない。
 * - 1 人 1 つは、印の列 purpose と一意の索引（drizzle/0142_noah_standing_purpose.sql）が守る。ここは、索引に当たった時に、今ある Agent を使うだけ。
 * - 作る Agent は、手（外へ送る操作）を持たない。返すのは文だけ。一言で、応募・公開・登録・支払いは 1 つも起きない。
 * - 目的（1 つ目の稼ぎ方）は、共通の形（lib/eve-goal-contract.ts）に写し、続けて任せる予定の依頼として持つ。Agent の設計は、だれの物も同じ。
 * - 試作が止まる所は、lib/eve-earn-plan.ts の eveEarnStop が決める。モデルの返事からは決めない。
 * - 運営本人の運転（lib/eve-revenue-server.ts）には触らない。使うのは、通信しない部品だけ。
 * - ここは通信しない。保存・クラウド・任せ方は deps が受け持つ（試験では偽物）。金額は扱わない。
 */
import type { EveButtonMandate } from './eve-earn-mandate.ts';
import { eveGoal, goalStanding, type EveGoal } from './eve-goal-contract.ts';
import { eveEarnStop, type EveEarnFacts, type EveEarnOption, type EveEarnPlan, type EveEarnStop, type EveEarnStopWhy } from './eve-earn-plan.ts';
import type { PersonalPlan } from './eve-personal-build.ts';
import { automationId } from './noah-automation-store.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import { NOAH_STANDING_LIMITS as L, standingEventAad, standingNextUtcMidnight, standingTimeZone, standingTimerAad, type NoahStandingState } from './noah-standing-contract.ts';
import type { NoahStandingEngine } from './noah-standing-engine.ts';
import type { NoahStandingStore } from './noah-standing-store.ts';

/** 「稼ぐ」の Agent の設計。だれの物も同じ文（本人の情報を入れない）。手を持たないので、返すのは文だけ。 */
export const EVE_EARN_DESIGN: PersonalPlan = {
  name: '稼ぐ Agent',
  summary: '本人の「稼ぎたい」を受けて、選んだ稼ぎ方の仕事案と試作を、始められる工程の中で作る。外へは何も送らない。',
  input: '毎回の依頼（稼ぎ方・始められる工程・止まる工程）と、前の回の続き',
  outcome: '仕事案 1 枚と、始められる工程の試作。止まった工程と理由。',
  acceptance: '始められる工程の中だけで作る。確かめていない事実と金額を書かない。応募・公開・登録・支払いをしたと書かない。止まった工程と理由を書く。',
  steps: [
    { role: '仕事案を作る', output: 'だれに・何を・どの手順で、をまとめた 1 枚' },
    { role: '始められる工程を試作する', output: '工程ごとの下書き' },
    { role: '止まった所を書く', output: '止まった工程と理由、本人がする事' },
  ],
};
/** 新しい事があるかを見に行く間隔（候補）。見るだけの回は、モデルを呼ばない（lib/eve-next-work.ts の wakeWork）。 */
export const EVE_EARN_LOOK_MS = 86_400_000;
/** 出来事に入れる、本人の一言。 */
export const EVE_EARN_WORDS = '稼ぎたい';
/** 送った番号（同じ番号は 1 回だけ）。画面が決める。 */
export const EVE_EARN_SEND_ID = /^[A-Za-z0-9:_-]{1,80}$/u;

/** 本人ごとに 1 つの、決まった番号。同じ人が何回・同時に送っても、作る自分用 Agent は同じ 1 つになる。 */
export const eveEarnAgentId = (owner: string) => automationId(`eve-earn-agent/1:${owner}`);

const STOP_WHY: Readonly<Record<EveEarnStopWhy, string>> = { yours: '本人がする工程', gap: 'まだ Eve ができない工程', outside: '本人が許すまで進めない工程' };
/** 止まる工程の名前。 */
const stopName = (stop: EveEarnStop) => stop.text.replace('{place}', stop.place ?? '');
/** 目的の形の 1 行（400 字まで・制御文字なし）に入れる。文字の途中で切らない。 */
const clip = (text: string) => text.replace(/\p{Cc}+/gu, ' ').trim().slice(0, 400).replace(/[\uD800-\uDBFF]$/u, '');

/**
 * 稼ぎ方 1 つを、共通の形の目的にする。きっかけは new（新しい事があった時だけ動く。見るだけの回はモデルを呼ばない）。
 * 「稼ぐ」の印の Agent の 1 日の回数は、続けて任せる仕組みの dailyRunsEarn（候補。数の正本は、仕事を取ってくる Agent の 7 章の表）。
 */
export function eveEarnGoal(option: Pick<EveEarnOption, 'what' | 'where' | 'steps'>, stops: readonly EveEarnStop[], now: number): EveGoal {
  const halt = stops.map((stop) => `${stopName(stop)}（${STOP_WHY[stop.why]}）`).join('、');
  return eveGoal({
    goal: clip(`「${option.what} × ${option.where}」で稼ぐ準備を、始められる工程の中で進める`),
    trigger: { kind: 'new', firstAt: now + EVE_EARN_LOOK_MS, everyMs: EVE_EARN_LOOK_MS },
    inputs: [clip(`始められる工程: ${option.steps.join(' → ')}`), ...(halt ? [clip(`ここで止まる: ${halt}`)] : [])],
    outputs: ['仕事案 1 枚（だれに・何を・どの手順で）', '始められる工程の試作（下書き）', '止まった工程と理由'],
    acceptance: ['始められる工程の中だけで作る', '確かめていない事実と金額を書かない', '応募・公開・登録・支払いをしたと書かない', '止まった工程と理由を書く'],
    end: { achieved: true, ownerStop: true, until: null, runs: null },
    dailyRuns: L.dailyRunsEarn,
  });
}

/** 画面に返す、「稼ぐ」の Agent の様子。登録情報の中身は入らない。 */
export type EveEarnAgentView = {
  ownerScope: string;
  /** none: まだ無い。on: 続けている。paused: 止まっている。attention: 確かめが要る。 */
  state: 'none' | NoahStandingState;
  /** 止まっている理由の符号（続けて任せる仕組みの reason）。 */
  reason: string | null;
  /** 今の目的の稼ぎ方（EveEarnOption の id）。 */
  target: string | null;
  /** 今の目的で、実行が始まったか、結果を受け取ったか。実行を始めた時に残した目的の番号から読む（時刻では決めない）。 */
  begun: boolean;
  /** 今の目的の試作が止まる所（設計図の順）。 */
  stops: EveEarnStop[];
  /** 今日は始められず、次の日まで待っている（全体の枠・本人の 1 日の回数・混雑のどれか。どれかは、ここからは分からない）。 */
  tomorrow?: true;
  /** tomorrow の時だけ付く。端末を閉じていると進まない人（次の日に Noah を開くと続く）。確かめられない時も付く。 */
  whenOpen?: true;
  /** 行の版。無い時（none）は付かない。「また始める」の送り直しに使う。 */
  revision?: number;
  /** 本人が、この Agent を、自分の別の依頼で任せている（「稼ぐ」の印は無い）。稼ぐ運転としては見せない。 */
  own?: true;
};
export type EveEarnRunView = { state: 'running' | 'stopped'; updatedAt: number };
/**
 * 送った後の結果。
 * started: 作って起こした。woken: 今ある Agent に出来事を入れた。resumed: 本人が押して、また始めた。switched: 目的を替えた。
 * same: 同じ番号の求めを、もう受け取っている（新しい実行は始まらない）。替える操作では、もう、その目的か、同時に押したほかの画面が先に替えた。
 * connecting: 動かす場所を用意している（同じ番号で、もう一度送る）。paused: 止まっている（本人が「また始める」を押す。押した後に本人が止めた物・もう受け取った押しでも、開けずにこれを返す）。
 * consent: 登録情報の再利用が止まっている。confirm・denied: 本人の任せ方が、続けて任せる事を許していない。
 * full: 本人の Agent の数の上限。crowded: 続けて任せられる人の数（全員の分。lib/noah-standing-contract.ts の ownersOpen）がいっぱい。none: 選べる稼ぎ方か、替える先が無い。other: この Agent は、本人の別の依頼で動いている（何も変えない）。
 */
export type EveEarnResult = 'started' | 'woken' | 'resumed' | 'switched' | 'same' | 'connecting' | 'paused' | 'consent' | 'confirm' | 'denied' | 'full' | 'crowded' | 'none' | 'other';

/** 本人の任せ方が止めた時に、deps の connect・authorize が投げる。 */
export class EveEarnBlocked extends Error {
  readonly why: 'confirm' | 'denied';
  constructor(why: 'confirm' | 'denied') { super(why); this.why = why; }
}

export type EveEarnAgentDeps = {
  store: Pick<NoahStandingStore, 'purposeReady' | 'earnAgent' | 'enableEarnAgent' | 'countEntrusted' | 'seat' | 'ownerSchedule' | 'swapOwnerSchedule' | 'skipPendingSchedule' | 'systemState' | 'runGoal' | 'goalBegun' | 'pendingFrom'>;
  engine: Pick<NoahStandingEngine, 'enqueue' | 'pump'>;
  cipher: NoahSnsCipher;
  /** 自分用 Agent の置き場（lib/noah-personal-agents.ts）。create は、同じ番号がもうあれば、その物を返す。保存の数の上限の時は null。 */
  records: {
    get(owner: string, id: string): Promise<{ revision: number } | null>;
    capacity?(owner: string, id: string): Promise<boolean>;
    install?(owner: string, id: string, plan: PersonalPlan): Promise<{ revision: number } | null>;
    create(owner: string, id: string, plan: PersonalPlan): Promise<{ revision: number } | null>;
  };
  /** 運営の人か（続けて任せられる人の数の上限に数えられても、いつも始められる）。省くと、だれも運営ではない。 */
  staff?(owner: string): Promise<boolean>;
  /** 自分用 Agent のクラウドの接続。 */
  inspect(owner: string, agentId: string): Promise<{ connectionId: string | null; connected: boolean; digest: string }>;
  /** つなぐ（もう用意中・接続済みなら、何も変えない）。任せ方が止めた時は EveEarnBlocked。 */
  connect(owner: string, agentId: string, id: string): Promise<void>;
  /** 続けて任せてよいか（本人の任せ方）。止めた時は EveEarnBlocked。 */
  authorize(owner: string, digest: string): Promise<void>;
  /** 端末を閉じていても続く人か（続けて任せる仕組みと同じ確かめ）。渡さない時は、続かない人として扱う。 */
  closedRuns?(owner: string): Promise<boolean>;
  now(): number;
  uuid(): string;
};
/** revision は、本人が「また始める」を押した時に、画面が見ていた行の版（EveEarnAgentView の revision）。同じ押しの送り直しは、同じ版を送る。無い時は、止まっている物を開けない。 */
export type EveEarnSend = { sendId: string; revision?: number; timeZone?: unknown; facts: EveEarnFacts; plan: EveEarnPlan };

export function createEveEarnAgent(deps: EveEarnAgentDeps) {
  const { store } = deps;
  const stopped = (row: { state: string; reason: string | null }) => row.state === 'paused' && row.reason === 'stopped';

  /** 今の予定の番号と、それが持つ目的（稼ぎ方の番号）と、目的の番号（その目的を初めに置いた予定の番号。回数や時刻を変えても同じ）。 */
  async function current(owner: string, agentId: string): Promise<{ id: string; target: string | null; goalId: string } | null> {
    const schedule = await store.ownerSchedule(owner, agentId);
    if (!schedule) return null;
    let target: string | null = null, goalId = schedule.id;
    if (schedule.requestCipher) {
      try {
        const sealed = await deps.cipher.open<{ earn?: unknown; goalId?: unknown }>(owner, standingTimerAad(agentId, schedule.id), schedule.requestCipher);
        if (typeof sealed?.earn === 'string') target = sealed.earn;
        if (typeof sealed?.goalId === 'string') goalId = sealed.goalId;
      } catch { target = null; }
    }
    return { id: schedule.id, target, goalId };
  }
  /** 目的を、続けて任せる予定の形にする（依頼は暗号の中だけ）。 */
  async function goalOf(owner: string, agentId: string, option: EveEarnOption, accounts: readonly string[], timeZone: string) {
    const now = deps.now(), id = deps.uuid(), stops = eveEarnStop(option.id, accounts);
    const goal = goalStanding(eveEarnGoal(option, stops, now), timeZone);
    return {
      id, dueAt: goal.firstAt, everyMs: goal.everyMs, untilAt: goal.untilAt,
      requestCipher: await deps.cipher.seal(owner, standingTimerAad(agentId, id), { text: goal.request, trigger: goal.trigger, earn: option.id, stops: stops.map(stopName) }),
    };
  }
  /** 目的を置く（今の予定は終わりにして、新しく置く）。返すのは、置いた予定の番号。今の予定が、読んだ時の番号（before）のままでない時は、置かずに null。 */
  async function place(owner: string, agentId: string, before: string | null, option: EveEarnOption, accounts: readonly string[], timeZone: string) {
    const goal = await goalOf(owner, agentId, option, accounts, timeZone);
    return await store.swapOwnerSchedule({ ...goal, ownerId: owner, agentId, now: deps.now() }, before) ? goal.id : null;
  }
  /** 自分用 Agent・クラウドの接続・任せ方を確かめる。足りない物は、ここで用意する。どれも、2 回しても同じ。 */
  async function prepare(owner: string, agentId: string, design?: PersonalPlan): Promise<{ kind: 'ready'; connectionId: string; digest: string; revision: number } | { kind: 'connecting' | 'confirm' | 'denied' | 'full' }> {
    const record = design && deps.records.install ? await deps.records.install(owner, agentId, design)
      : await deps.records.get(owner, agentId) ?? await deps.records.create(owner, agentId, design ?? EVE_EARN_DESIGN);
    if (!record) return { kind: 'full' };
    try {
      let seen = await deps.inspect(owner, agentId);
      if (!seen.connected || !seen.connectionId) {
        await deps.connect(owner, agentId, deps.uuid());
        seen = await deps.inspect(owner, agentId);
        if (!seen.connected || !seen.connectionId) return { kind: 'connecting' };
      }
      await deps.authorize(owner, seen.digest);
      return { kind: 'ready', connectionId: seen.connectionId, digest: seen.digest, revision: record.revision };
    } catch (error) {
      if (error instanceof EveEarnBlocked) return { kind: error.why };
      throw error;
    }
  }
  /** 出来事を 1 つ入れて起こす。同じ番号は 1 行（続けて任せる仕組みの、一意の索引）。same: その番号は、もう受け取っている（新しい実行は始まらない）。off: 止まっている。 */
  async function wake(owner: string, agentId: string, key: string, text: string): Promise<'new' | 'same' | 'off'> {
    const result = await deps.engine.enqueue({ ownerId: owner, agentId, source: 'owner_message', eventKey: key, payload: { at: deps.now(), text } });
    if (!result.accepted) return 'off';
    // 画面を開いている間の合図と同じ。始められなくても、出来事は箱に残り、次の合図で始まる。
    await deps.engine.pump(owner).catch(() => undefined);
    return result.duplicate ? 'same' : 'new';
  }
  /** 起こした結果を、送った後の返事にする。新しい実行が始まらない時に、「始める」と言わない。 */
  const told = (woke: 'new' | 'same' | 'off', done: EveEarnResult): EveEarnResult => (woke === 'off' ? 'paused' : woke === 'same' ? 'same' : done);

  /**
   * 「稼ぎたい」を送った時（reopen が偽）と、本人が「また始める」を押した時（reopen が真）。
   * 無ければ、1 つ目の稼ぎ方を目的にして作り、起こす。あれば、作らずに起こす。止まっている物は、本人が押した時だけ開ける。
   * 本人が、決まった番号の Agent を自分の依頼で任せていた時も同じ（印が空でも、止めた物を開けない。動いている物を上書きしない）。
   * 「また始める」の出来事の番号は、いつも、届いた版（押した時に画面が見ていた版）で作る。止まっている行の版は、本人の操作でだけ進む
   * （lib/noah-standing-store.ts の BUMP_ON）。だから、届いた版が今の版と違う押し（送り直し・用意を待つ間の自動の送り直しを含む）では、開けない。
   */
  async function start(owner: string, input: EveEarnSend, reopen: boolean): Promise<EveEarnResult> {
    if (input.facts.reuse !== 'ok') {
      // 登録情報の利用を止めた人は、作らない・起こさない。動いている物は、確かめが要る状態にして止める。
      const row = await store.earnAgent(owner);
      if (row?.state === 'on') await store.systemState(owner, row.agentId, 'attention', 'authorize', deps.now());
      return 'consent';
    }
    const timeZone = standingTimeZone(input.timeZone) ? input.timeZone : 'UTC', fixed = await eveEarnAgentId(owner);
    // 2 回目は、一意の索引に当たった時（ほかの「稼ぐ」の Agent が、もうある）と、同時の「また始める」に先を越された時だけ。今ある物を使う。
    for (let turn = 0; turn < 2; turn += 1) {
      const row = await store.earnAgent(owner, fixed);
      if (row?.button) return 'paused';
      if (row?.own && row.state === 'on') return 'other';
      // 止まっている物は、画面が見ていた版が今の版と同じ「また始める」だけが開ける。その後に本人が止めた・やめた物は、開けない。
      const pressed = reopen && input.revision !== undefined ? { revision: input.revision, eventKey: `earn-resume:${String(input.revision)}` } : null;
      if (row && row.state !== 'on' && pressed?.revision !== row.revision) return 'paused';
      const option = input.plan.options[0], zone = row?.timeZone ?? timeZone;
      // 目的を、もう持っているか（本人が替えた物は、そのまま使う）。無い・読めない時は、1 つ目を置く。
      const held = row && !row.own ? await current(owner, row.agentId) : null, aimed = Boolean(held?.target);
      if (!aimed && !option) return 'none';
      if (row?.state === 'on') {
        // もう on なのに「また始める」が来た: 送り直しか、ほかの画面で開けた後。押した事は、開けた時に、同じまとまりで入っている（だから same）。
        // 開けた直後の版の時だけ、その押しの番号で起こす（まだ始まっていなければ、ここで進む）。それより古い押しでは、何も起こさない。
        if (reopen && pressed?.revision !== row.revision - 1) return 'same';
        if (!aimed) await place(owner, row.agentId, held?.id ?? null, option, input.facts.accounts, zone);
        return told(await wake(owner, row.agentId, pressed?.eventKey ?? `earn:${input.sendId}`, EVE_EARN_WORDS), reopen ? 'resumed' : 'woken');
      }
      const agentId = row?.agentId ?? fixed;
      if (!(row && !stopped(row)) && await store.countEntrusted(owner) >= L.agentsPerOwner) return 'full';
      // 続けて任せられる人の数（W-noah-standing-3。「続けて任せる」の操作 enable と同じ守り）。何かを作る前に見る。もう任せている人と、運営の人は、いつも入る。
      const maxOwners = await deps.staff?.(owner).catch(() => false) ? undefined : L.ownersOpen;
      if (maxOwners !== undefined && !await store.seat(owner, maxOwners)) return 'crowded';
      const ready = await prepare(owner, agentId);
      if (ready.kind !== 'ready') return ready.kind;
      const words = { at: deps.now(), text: EVE_EARN_WORDS };
      const enabled = await store.enableEarnAgent({
        ownerId: owner, agentId, connectionId: ready.connectionId, profileDigest: ready.digest, agentRevision: ready.revision,
        timeZone: zone, dailyRuns: row?.dailyRuns ?? L.dailyRunsEarn, now: deps.now(), maxOwners,
        // 押した事（出来事）も、行を開ける文と同じまとまりで入れる。行だけが開いて、押した事が消える場面を作らない。
        reopen: row && pressed ? { ...pressed, event: { id: deps.uuid(), payloadCipher: await deps.cipher.seal(owner, standingEventAad(agentId, pressed.eventKey), words) } } : null,
        // 印と目的を、1 つのまとまりで置く。片方だけが入って、目的の無いまま動く事が無い。
        goal: aimed ? null : await goalOf(owner, agentId, option, input.facts.accounts, zone),
      });
      if (enabled === 'taken') continue;
      // 確かめている間に、本人が止めた・自分の依頼で始めた・人の数がいっぱいになった。何も変えない。
      if (enabled === 'paused' || enabled === 'other' || enabled === 'crowded') return enabled;
      // 同時に届いた、ほかの「また始める」が先に開けた。読み直して、上の on の決まりに当てる。
      if (row && enabled === 'on') continue;
      if (row) {
        // 出来事は、もう入っている。始められなくても箱に残り、次の合図で始まる。
        await deps.engine.pump(owner).catch(() => undefined);
        return 'resumed';
      }
      return told(await wake(owner, agentId, `earn:${input.sendId}`, EVE_EARN_WORDS), 'started');
    }
    return 'paused';
  }

  /** 本人が、別の候補を押した。今の試作の切れ目（次の回）から、その目的で作る。できた試作（知らせと記憶）は、そのまま残る。 */
  async function switchTo(owner: string, input: EveEarnSend & { optionId: string }): Promise<EveEarnResult> {
    if (input.facts.reuse !== 'ok') return 'consent';
    const row = await store.earnAgent(owner);
    const option = input.plan.options.find((item) => item.id === input.optionId);
    if (!row || row.button || stopped(row) || !option) return 'none';
    const text = `目的を「${option.what} × ${option.where}」に替えます。前の試作は、そのまま残します。`;
    const now = await current(owner, row.agentId);
    if (now?.target === option.id) {
      // もう、その目的。前の送りが、目的を置いた所で途切れていた時だけ、ここで起きる（出来事の番号は予定の番号なので、2 回は起きない）。
      return row.state === 'on' && await wake(owner, row.agentId, `earn-switch:${now.id}`, text) === 'new' ? 'switched' : 'same';
    }
    // ほかの画面が、同じ時に替えた。先に置いた方が、起こす。
    const id = await place(owner, row.agentId, now?.id ?? null, option, input.facts.accounts, row.timeZone);
    if (id === null) return 'same';
    // 前の目的の依頼を持つ、待ちの予定の合図を外す（次の回が、前の目的で動かないように）。
    await store.skipPendingSchedule(owner, row.agentId, 'replaced', deps.now());
    if (row.state === 'on') await wake(owner, row.agentId, `earn-switch:${id}`, text);
    return 'switched';
  }

  /** 今の様子（何も変えない）。 */
  async function view(owner: string, ownerScope: string, accounts: readonly string[]): Promise<{ run: EveEarnRunView | null; earn: EveEarnAgentView }> {
    const row = await store.earnAgent(owner, await eveEarnAgentId(owner));
    if (!row) return { run: null, earn: { ownerScope, state: 'none', reason: null, target: null, begun: false, stops: [] } };
    // 本人の別の依頼の運転を、「稼ぐ」の運転として見せない。
    if (row.own) return { run: null, earn: { ownerScope, state: row.state, reason: row.reason, target: null, begun: false, stops: [], revision: row.revision, own: true } };
    const now = await current(owner, row.agentId), target = now?.target ?? null;
    // 受付の返事が分からない実行（始まっていないかもしれない）は、動いているとは言わない。
    const goal = row.runningRunId ? await store.runGoal(row.runningRunId) : null, running = goal !== null && !goal.startsWith('~');
    const tomorrow = row.state === 'on' && !row.runningRunId && await store.pendingFrom(owner, row.agentId) === standingNextUtcMidnight(deps.now());
    const whenOpen = tomorrow && await (deps.closedRuns?.(owner) ?? Promise.resolve(false)).catch(() => false) !== true;
    return {
      run: running ? { state: 'running', updatedAt: row.runningSince ?? row.updatedAt } : { state: 'stopped', updatedAt: row.lastRunAt ?? row.updatedAt },
      earn: {
        ownerScope, state: row.state, reason: row.reason, target,
        begun: now !== null && target !== null && await store.goalBegun(owner, row.agentId, now.goalId),
        stops: target ? eveEarnStop(target, accounts) : [], revision: row.revision, ...(tomorrow ? { tomorrow: true as const } : {}), ...(whenOpen ? { whenOpen: true as const } : {}),
      },
    };
  }

  /** 今動かしている紙の版。本人が編集した別の目的は、このボタンでは引き継がない。 */
  async function buttonStatus(owner: string, agentId: string) {
    const scheduled = await store.ownerSchedule(owner, agentId);
    if (!scheduled?.requestCipher) return null;
    const data = await deps.cipher.open<{ button?: string; gig?: boolean; press?: string }>(owner, standingTimerAad(agentId, scheduled.id), scheduled.requestCipher);
    return data.button ? { version: data.button, gig: data.gig === true, press: data.press, id: scheduled.id, until: scheduled.untilAt, createdAt: scheduled.createdAt } : null;
  }
  async function button(owner: string, input: {
    sendId: string; timeZone: unknown; revision?: number; resume: boolean; version: string;
    target: string; gig: boolean; design?: PersonalPlan; agree(): Promise<void>; mandate: EveButtonMandate;
  }): Promise<string> {
    const fixed = await eveEarnAgentId(owner);
    let row = await store.earnAgent(owner, fixed);
    if (row?.own) return 'other';
    if (row?.revision !== input.revision || (!row && input.resume)) return 'changed';
    const agentId = row?.agentId ?? fixed, eventKey = 'earn-button:' + input.sendId;
    const zone = row?.timeZone ?? (standingTimeZone(input.timeZone) ? input.timeZone : 'UTC');
    if ((!row || stopped(row)) && await store.countEntrusted(owner) >= L.agentsPerOwner) return 'full';
    const maxOwners = await deps.staff?.(owner).catch(() => false) ? undefined : L.ownersOpen;
    if (maxOwners !== undefined && !await store.seat(owner, maxOwners)) return 'crowded';
    if (deps.records.capacity && !await deps.records.capacity(owner, agentId)) return 'full';
    const previous = row ? await buttonStatus(owner, agentId) : null;
    const same = row?.state === 'on' && previous?.version === input.version;
    // 委任前の予定には期限がない。最初の押しが予定を置いてから委任を結ぶ間は、
    // 別の画面・別の Worker も先の処理に任せる。途切れた押しだけ、待ち時間後に同じ行の版で取り直せる。
    if (row?.state === 'on' && previous?.gig && previous.until === null && previous.createdAt + L.tickMs > deps.now()) return 'same';
    const bound = same && input.gig ? await input.mandate.status(owner, agentId) : null;
    if (same && (!input.gig || (bound?.active && bound.until && bound.until === previous.until && bound.until > deps.now()))) {
      // 同じ紙で動いている。同時の先の操作が起こす直前で切れていれば、同じ番号で起こす。
      if (previous?.press) await wake(owner, agentId, previous.press, EVE_EARN_WORDS);
      return 'same';
    }
    await input.agree();
    if (row?.state === 'on') {
      if (!await store.systemState(owner, agentId, 'attention', 'version', deps.now(), row.revision)) return 'changed';
      row = await store.earnAgent(owner, fixed);
      if (!row || row.own || row.state !== 'attention' || row.revision !== (input.revision ?? 0) + 1) return 'changed';
    }
    if (previous?.gig && !input.gig && !await input.mandate.revoke(owner, agentId)) return 'hands';
    const ready = await prepare(owner, agentId, input.design ?? EVE_EARN_DESIGN);
    if (ready.kind !== 'ready') return ready.kind;
    const goal = async (untilAt: number | null) => {
      const id = deps.uuid(), now = deps.now();
      const firstAt = untilAt === null ? now + EVE_EARN_LOOK_MS : Math.min(now + EVE_EARN_LOOK_MS, untilAt - 1);
      const spec = goalStanding({
        goal: '登録を利用できる稼ぎ方を選び、成果を確かめて次の工程を進める',
        trigger: { kind: 'every', firstAt, everyMs: EVE_EARN_LOOK_MS },
        inputs: ['登録の完了印と、確かめた部品、成果の記録'],
        outputs: ['用意できたものと、本人の確認を待つ工程'],
        acceptance: ['送信・公開・登録の決まりを守る', '金額の見込みを出さない'],
        end: { achieved: true, ownerStop: true, until: untilAt, runs: null },
        dailyRuns: L.dailyRunsEarn,
      }, zone);
      return { button: true as const, id, dueAt: spec.firstAt, everyMs: spec.everyMs, untilAt: spec.untilAt,
        requestCipher: await deps.cipher.seal(owner, standingTimerAad(agentId, id), {
          text: spec.request, trigger: spec.trigger, earn: input.target, button: input.version, gig: input.gig, press: eventKey,
        }) };
    };
    const plan = await goal(null);
    const enabled = await store.enableEarnAgent({
      ownerId: owner, agentId, connectionId: ready.connectionId, profileDigest: ready.digest, agentRevision: ready.revision,
      timeZone: zone, dailyRuns: row?.dailyRuns ?? L.dailyRunsEarn, now: deps.now(), maxOwners,
      reopen: row ? { revision: row.revision, eventKey } : null, goal: plan,
    });
    if (enabled !== 'enabled') return enabled === 'on' || enabled === 'taken' ? 'same' : enabled;
    if (input.gig) {
      const current = await store.earnAgent(owner, agentId);
      if (!current?.button || current.own || current.state !== 'on' || current.revision !== (row?.revision ?? 0) + 1
        || (await store.ownerSchedule(owner, agentId))?.id !== plan.id) return 'paused';
      if (!await input.mandate.agree(owner, agentId)) {
        await store.systemState(owner, agentId, 'attention', 'authorize', deps.now(), current.revision);
        return 'hands';
      }
      const bound = await input.mandate.status(owner, agentId);
      const after = await store.earnAgent(owner, agentId);
      if (!after || after.own || after.state !== 'on' || after.revision !== current.revision) {
        if (after?.state !== 'on') await input.mandate.revoke(owner, agentId);
        return 'changed';
      }
      if (!bound.active || !bound.until || bound.until <= deps.now() + 1) return 'hands';
      if (!await store.swapOwnerSchedule({ ...await goal(bound.until), ownerId: owner, agentId, now: deps.now() }, plan.id)) return 'changed';
    }
    return told(await wake(owner, agentId, eventKey, EVE_EARN_WORDS), input.resume ? 'resumed' : 'started');
  }

  return { ready: () => store.purposeReady(), start, switchTo, view, button, buttonStatus };
}
export type EveEarnAgent = ReturnType<typeof createEveEarnAgent>;

/**
 * 続けて任せる本体が、実行を始める前に呼ぶ確かめ（lib/noah-standing-engine.ts の preflight）。呼ぶ側が、「稼ぐ」の印の Agent の時だけ呼ぶ。
 * - 設定 EVE_EARN_PHRASE が、その人に閉じている: 始めない（closed。閉じれば、もうある「稼ぐ」の Agent も止まる。開けると続く）。
 * - 登録情報の利用を止めた人: 始めない（authorize。確かめが要る状態にする）。
 * - 読めない: 始めない（later。止めたかどうかが分からないので、安全な側。出来事は残り、少し待ってからやり直す）。
 */
export function eveEarnPreflight(deps: { reuse(owner: string): Promise<EveEarnFacts['reuse']>; open?(owner: string): Promise<boolean> }) {
  return async (agent: { ownerId: string }): Promise<'authorize' | 'later' | 'closed' | null> => {
    try {
      if (deps.open && !await deps.open(agent.ownerId)) return 'closed';
      const reuse = await deps.reuse(agent.ownerId);
      if (reuse === 'stopped') return 'authorize';
      return reuse === 'ok' ? null : 'later';
    } catch { return 'later'; }
  };
}
