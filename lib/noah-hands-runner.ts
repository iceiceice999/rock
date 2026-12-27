/**
 * 手を動かす役（AMC の中。作業票 293 の 3.5）。続けて任せる本体（lib/noah-standing-engine.ts）から呼ばれる。
 * 流れ: Agent の返事の `use:` 1 行 → 台帳の検査 → 門（lib/noah-hand-gate.ts）→ 手の記録に claimed（一意の索引で 2 回目は入らない）
 *       → 実行する役 → sent・failed・unknown → 出来事（hand_result）として箱へ。
 * 決まり:
 * - 設定が閉じている時・設計に手が無い時・生きている委任状が無い時は、v2 の文を使わない（prepare が null。今の v1 のまま）。
 * - 結果が分からない手を、送り直さない。claimed のまま残った行は、次の回に unknown にする。
 * - skip は本人に聞かない・鳴らさない（出来事にだけ入れる）。
 * - 出来事・記録・ログに、本人情報の値を入れない（記録は引数の SHA-256 だけ。まとめは実行する役が作る、公開してよい短い文）。
 */
import { handGate, type HandCallState, type HandOwnerSetting, type HandRuleVerdict } from './noah-hand-gate.ts';
import {
  NOAH_HANDS_LIMITS as L, designHands, handArgs, handArgsDigest, handDesignDigest, handDestination, handEventKey, handKind, handPromptLines, handWindows, sha256,
  handReadsInside, handReady, handTarget, mandateAcked, maxLevel, type HandArgs, type HandLevel, type HandName, type ProposalSendArgs, type RegistrationStartArgs,
} from './noah-hands.ts';
import { handNeedsRegistration, HAND_REGISTRATION_NONE, type HandRegistration } from './noah-hands-registration.ts';
import { mandateStoppedKey } from './noah-hand-terms.ts';
import { AFTER_SEND_HANDS, type NoahHandsStore } from './noah-hands-store.ts';
import type { HandTrust } from './noah-hands-trust.ts';
import { NOAH_STANDING_PROMPT_VERSION_V2, personalStandingPromptV2, type SavedPersonalPlan } from './noah-personal-agents.ts';
import { SKY_GIG_OFFERS } from './sky-gig-offers.ts';
import type { GigPosting } from './sky-gig-desk.ts';

export type HandExecutorContext = { ownerId: string; agentId: string; callId: string; destination: string; level: HandLevel; now: number; today: string;
  /** この実行で確認した公開募集だけ。手の引数や保存する出来事には渡さない。 */
  capture?: (posting: GigPosting, today: string) => void;
  /** 本人が自分で送る道と決めて、任せ方を聞かずに通した応募・返信・納品。実行する役は、必ず本人の一覧に入れる（パソコンにも、クラウドにも渡さない）。 */
  ownerSends?: true;
};
export type HandExecutorResult = {
  /** pending: 外（本人のパソコン）へ渡した。結果は後で届く。手の記録は claimed のまま（lib/noah-hands-dispatch.ts が進める）。 */
  state: 'sent' | 'failed' | 'unknown' | 'pending'; summary: string;
  /** 本人にしかできない事を待っている（知らせる）。pending: 応募を本人が送る。登録の手の sent: 本人の確かめが要る。 */
  waitsOwner?: boolean;
  /** pending の時だけ: 送ったが、結果が分からない（後で売り場の記録で確かめる）。害の合図には、結果不明として数える。 */
  unsure?: boolean;
  /** false は、外へ何も出さずに止まった（検収で落ちた・応募の記録が無い・表が無い・数の上限など）。害の合図に数えない。省くと、外へ出した物として数える。 */
  external?: boolean;
  /** earn.sources.read だけ: 読んだ募集ごとの判定（noah_hand_postings に置く。依頼者の名前と本文は入れない）。 */
  postings?: { posting: string; propose: boolean; floorYen: number | null }[];
};
/** 実行する役（外から渡す。この作業票でつなぐのは earn.sources.read と registration.start だけ）。 */
export type HandExecutor = {
  (ctx: HandExecutorContext, args: HandArgs): Promise<HandExecutorResult>;
  /** 頼みの形で、つながっているかが違う手だけが持つ（入金を読み戻す手）。false の頼みは、門で unbound になる。無い時は、どの頼みも受ける。 */
  bound?: (args: HandArgs) => boolean;
};

export type NoahHandsRunnerDeps = {
  /** 設定（NOAH_HANDS === 'on'）。 */
  open: boolean;
  store: NoahHandsStore;
  now: () => number;
  uuid?: () => string;
  executors: Partial<Record<HandName, HandExecutor>>;
  /** 確かめた相手か・要る本人情報の段（登録先の項目から）。知らない相手は null。 */
  destination: (hand: HandName, destination: string) => { level: HandLevel } | null;
  /** 画面に出す、今の確かめた相手（使わない時は省く）。 */
  knownDestinations?: () => string[];
  /** 名乗る手: 本人がその登録先について決めた事（lib/noah-hands-executors.ts の registrationOwnerSetting）。省くと none。 */
  ownerSetting?: (ownerId: string, hand: HandName, destination: string) => Promise<HandOwnerSetting>;
  /** 新しく仕事を取りに行く手（応募・登録）: 登録エージェントが付いていて（eSIM の人か、試しの人）、要る項目がそろっているか（項目の名前だけ。値は返さない）。読めない時は、止まる。 */
  registration: (ownerId: string, hand: HandName, destination: string) => Promise<HandRegistration>;
  /** 相手の決まり（作業票 294 の売り場の印から、296 がつなぐ）。acked は、今の委任状で、その相手の注意に同意しているか。渡さない間は、読む手だけ通る。 */
  rule?: (hand: HandName, destination: string, acked: boolean) => HandRuleVerdict;
  /** 門を通った後、手の記録に足す前に見る: 今は動かさない理由の印（無ければ null）。見送った行は、2 回出さない鍵を使わないので、後でもう一度頼める。 */
  held?: (ownerId: string, hand: HandName, args: HandArgs, now: number) => Promise<string | null>;
  /** 売る型の最低額。省くと lib/sky-gig-offers.ts の SKY_GIG_OFFERS。 */
  offerFloorYen?: (offer: string) => number | null;
  /** 本人の任せ方（lib/noah-hands-trust.ts）。NOAH_TRUST が閉じている間は渡さない（渡さない時の動きは、今のまま）。 */
  trust?: HandTrust;
  /** その応募・返信・納品が、本人が自分で送る道へ入るか（応募は lib/noah-hands-dispatch.ts の handOwnerSends、返信と納品は lib/noah-hands-after-server.ts の noahAfterOwnerSends）。その時は、本人が 1 件ずつ押すので、任せ方を重ねない。渡さない時・読めない時は、いつも任せ方を読む。 */
  ownerSends?: (ownerId: string, destination: string, today: string, acked: boolean, hand: HandName) => Promise<boolean>;
  rewardOrder?: (owner: string) => Promise<{ ids: string[] } | null>;
  log?: (line: Record<string, unknown>) => void;
};
export type HandRunEvent = { eventKey: string; text: string };
export type HandRunNotice = { code: 'hands:ask' | 'hands:document' | 'hands:brake' | 'hands:proposal' | 'hands:needs-user' | 'hands:mandate' | 'hands:trust'; key: string; immediate: boolean };
/** 続けて任せる本体に渡す形（lib/noah-standing-engine.ts の deps.hands）。 */
export type StandingHands = {
  prepare(input: { ownerId: string; agentId: string; runId: string; plan: SavedPersonalPlan }): Promise<{ version: string; render: (plan: SavedPersonalPlan, context: string) => string } | null>;
  /** prepare が null の時: 手を持つ設計なのに、委任状が期限切れ・前の版なので手が止まっていたら、その知らせ（同じ委任状につき 1 回の鍵）。本人が止めた時・委任状がまだ無い時は null。 */
  stopped?(input: { ownerId: string; agentId: string; plan: SavedPersonalPlan }): Promise<HandRunNotice | null>;
  isV2(ownerId: string, agentId: string, runId: string): Promise<boolean>;
  act(input: { ownerId: string; agentId: string; runId: string; plan: SavedPersonalPlan | null; uses: { hand: string; args: unknown }[]; capture?: HandExecutorContext['capture'] }): Promise<{ events: HandRunEvent[]; notices: HandRunNotice[] }>;
};

const today = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const head = (text: string, n: number) => Array.from(text).slice(0, Math.max(0, n)).join('');
const defaultFloor = (offer: string) => SKY_GIG_OFFERS.find((o) => o.id === offer)?.floorYen ?? null;

/** 出来事の中身（公開してよい短いまとめ。2,000 文字まで）。 */
export function handResultText(input: { hand: string; destination: string | null; targetKey: string | null; state: HandCallState; reason: string | null; previous?: HandCallState; missing?: string[]; summary?: string }): string {
  const base = { hand: head(input.hand, 60), destination: input.destination, target: input.targetKey, state: input.state, reason: input.reason, ...(input.previous ? { previous: input.previous } : {}), ...(input.missing?.length ? { missing: input.missing } : {}) };
  const whole = JSON.stringify({ ...base, summary: head(input.summary ?? '', L.summaryChars) });
  return whole.length <= L.resultChars ? whole : JSON.stringify({ ...base, summary: '' });
}

/**
 * 害の合図: 同じ本人・同じ相手で、失敗か結果不明が続いたら、その組を止める。新しく止めた時 true。
 * 手をその場で動かした時（下の act）と、後から結果が届いた時（lib/noah-hands-dispatch.ts）の両方から呼ぶ。
 * hand は、今だめだった手（省くと応募。後から結果が届くのは、応募だけ）。
 * - 応募: 応募だけで数える。間に、読む手・返信・納品・入金の読み戻しの結果が何回入っても、数えないし、続きを切りもしない。
 * - 返信と納品: 合わせて 1 つで数える。間に、ほかの手の成功（募集を読む・入金の読み戻し・応募）が入っても、続きを切らない。公開の頁は、本人のアカウントが止められていても読めるので、返信が通る証拠にならない。
 * - 入金を読み戻す手など、ほかの手: その手だけで続いていて、間にほかの手の成功も無い時だけ。応募の失敗に足して、止める事は無い。
 */
export async function noahHandHarm(store: NoahHandsStore, input: { ownerId: string; destination: string; hand?: HandName; id: string; now: number }): Promise<boolean> {
  const hand = input.hand ?? 'earn.proposal.send';
  const lasts = async (hands?: readonly HandName[]) => {
    const streak = await store.streak(input.ownerId, input.destination, L.harmStreak, hands);
    return streak.length >= L.harmStreak && streak.every((s) => s === 'failed' || s === 'unknown');
  };
  const after = AFTER_SEND_HANDS.includes(hand);
  if (!await lasts(after ? AFTER_SEND_HANDS : [hand])) return false;
  if (hand !== 'earn.proposal.send' && !after && !await lasts()) return false;
  return store.setBrake({ id: input.id, scope: `pair:${input.ownerId}:${input.destination}`, reason: 'harm-streak', setBy: 'auto', now: input.now });
}
/** 登録が、本人の確かめ待ちになった知らせの鍵（同じ登録につき 1 回）。後から分かった時（lib/noah-hands-server.ts）も同じ鍵を使う。 */
export const handNeedsUserKey = (callId: string) => `hands:needs-user:${callId}`;
export const handBrakeNoticeKey = (destination: string, now: number) => `hands:brake:${destination}:${today(now)}`;

export function createNoahHandsRunner(deps: NoahHandsRunnerDeps): StandingHands {
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const log = deps.log ?? ((line: Record<string, unknown>) => console.info(JSON.stringify({ event: 'noah-hands', ...line })));
  const { store } = deps;
  const floor = deps.offerFloorYen ?? defaultFloor;

  async function prepare(input: { ownerId: string; agentId: string; runId: string; plan: SavedPersonalPlan }) {
    if (!deps.open) return null;
    const hands = designHands(input.plan.hands);
    if (!hands) return null;
    const now = deps.now();
    const mandate = await store.mandate(input.ownerId, input.agentId);
    if (!mandate || mandate.revokedAt !== null || mandate.expiresAt <= now) return null;
    await store.staleToUnknown(input.ownerId, input.runId, now);
    await store.markRun({ runId: input.runId, ownerId: input.ownerId, agentId: input.agentId, mandateId: mandate.id, designDigest: await handDesignDigest(input.plan), now });
    const destinations = [...new Set(mandate.destinations)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const order = hands.includes('earn.sources.read') ? await deps.rewardOrder?.(input.ownerId).catch(() => null) : null;
    return {
      version: NOAH_STANDING_PROMPT_VERSION_V2,
      render: (plan: SavedPersonalPlan, context: string) => {
        const lines = handPromptLines(designHands(plan.hands) ?? []);
        if (order?.ids.length) lines.push(`本人が選んだ順 ${order.ids.join('、')}`);
        return personalStandingPromptV2(plan, context, lines, destinations);
      },
    };
  }

  async function stopped(input: { ownerId: string; agentId: string; plan: SavedPersonalPlan }): Promise<HandRunNotice | null> {
    if (!deps.open || !designHands(input.plan.hands)) return null;
    const id = await store.lapsedMandate(input.ownerId, input.agentId, deps.now());
    return id === null ? null : { code: 'hands:mandate', key: mandateStoppedKey(id), immediate: true };
  }

  async function isV2(ownerId: string, agentId: string, runId: string) {
    return (await store.run(ownerId, agentId, runId)) !== null;
  }

  async function act(input: { ownerId: string; agentId: string; runId: string; plan: SavedPersonalPlan | null; uses: { hand: string; args: unknown }[]; capture?: HandExecutorContext['capture'] }) {
    const events: HandRunEvent[] = [], notices: HandRunNotice[] = [];
    const owner = input.ownerId, agentId = input.agentId, runId = input.runId;
    await store.staleToUnknown(owner, runId, deps.now());
    const design = { hands: designHands(input.plan?.hands) ?? [], digest: input.plan ? await handDesignDigest(input.plan) : '' };
    let runs = 0;
    const push = (seq: number, text: string) => events.push({ eventKey: handEventKey(runId, seq), text });
    for (const [seq, use] of input.uses.slice(0, L.usesPerRun).entries()) {
      // 台帳の検査（台帳に無い手・予定の手・形の合わない引数は、動かさない）。
      const args = handArgs(use.hand, use.args);
      if (!handReady(use.hand) || !args) {
        push(seq, handResultText({ hand: use.hand, destination: null, targetKey: null, state: 'skipped', reason: 'ledger' }));
        continue;
      }
      // 委任状・ブレーキ・数は、手を 1 つ動かすたびに読み直す（途中で止めた後に、残りの手を通さない）。
      const now = deps.now(), day = today(now);
      const mandate = await store.mandate(owner, agentId);
      const brakes = (await store.brakes(now)).map((b) => b.scope);
      const hand = use.hand;
      const destination = handDestination(hand, args), target = handTarget(hand, args);
      const info = deps.destination(hand, destination);
      const level: HandLevel = hand === 'registration.start' ? maxLevel([(args as RegistrationStartArgs).level, info?.level ?? 'none']) : 'none';
      const previous = target ? await store.previous(owner, hand, target.destination, target.targetKey) : null;
      const bounds = handWindows(now);
      const counts = await store.counts(owner, agentId, bounds, handKind(hand) === 'send' ? hand : undefined);
      const owned = handKind(hand) === 'identity' && deps.ownerSetting ? await deps.ownerSetting(owner, hand, destination).catch(() => 'paused' as const) : undefined;
      const registration = handNeedsRegistration(hand) ? await deps.registration(owner, hand, destination).catch(() => HAND_REGISTRATION_NONE) : undefined;
      const posting = hand === 'earn.proposal.send' ? await store.posting(owner, agentId, destination, (args as ProposalSendArgs).posting) : undefined;
      // 応募の鍵（本人・売り場・募集の番号）と、売り場ごとの数（lib/noah-hand-applications.ts。鍵の表がまだ無い時は null で、前と同じに動く）。
      const application = hand === 'earn.proposal.send' ? await store.application(owner, destination, (args as ProposalSendArgs).posting, now) : null;
      // 送り方は、その委任状の同意で変わる（同意が無い silent の売り場は、文を作って、本人が送る）。
      const acked = mandateAcked(mandate?.acks, destination);
      const gate = handGate({
        now, open: deps.open, bound: !!deps.executors[hand] && (deps.executors[hand]!.bound?.(args) ?? true), ownerId: owner, hand, args, destination, target, level, known: !!info,
        design, mandate, rule: deps.rule?.(hand, destination, acked), brakes, previous, today: day, offerFloorYen: floor,
        ...(owned ? { owner: owned } : {}), ...(registration ? { registration } : {}), ...(posting !== undefined ? { posting } : {}), ...(application ? { application } : {}),
        counts: { ...counts, runsThisRun: runs },
      });
      const call = {
        id: uuid(), ownerId: owner, agentId, runId, seq, hand, destination, targetKey: target?.targetKey ?? null, argsDigest: await handArgsDigest(hand, args),
        mandateId: mandate?.id ?? null, decision: gate.decision, reason: gate.reason, state: (gate.decision === 'run' ? 'claimed' : 'skipped') as HandCallState, createdAt: now,
      };
      const skip = async (reason: string, decision: 'skip' | 'ask', prev?: HandCallState) => {
        if (!await store.record({ ...call, decision, reason, state: 'skipped' })) return (await store.bySeq(runId, seq)) ? 'replay' : 'gone';
        push(seq, handResultText({ hand, destination, targetKey: call.targetKey, state: 'skipped', reason, previous: prev, missing: gate.missing }));
        // 聞く時は、同じ委任状・同じ印・同じ相手につき 1 回だけ知らせる。
        // 鍵は切らずに SHA-256 にする（相手の ID が長くても、別の知らせと同じ鍵にならない）。
        if (decision === 'ask') notices.push({ code: 'hands:ask', key: `hands:ask:${await sha256(JSON.stringify([mandate?.id ?? null, reason, destination]))}`, immediate: false });
        return 'recorded';
      };
      if (gate.decision !== 'run') {
        const done = await skip(gate.reason!, gate.decision, gate.previous);
        if (done === 'gone') break; // 実行の印が外れた（もう受け終えた）。後の手も足さない。
        continue;
      }
      // 今は動かさない理由がある時は、任せ方を聞く前に見送る（許可を使わない・聞かない）。
      const held = deps.held ? await deps.held(owner, hand, args, now) : null;
      if (held) {
        if (await skip(held, 'skip') === 'gone') break;
        continue;
      }
      // 本人が自分で送る応募・返信・納品は、外へ出る前に本人が押す。任せ方の「たずねる」を重ねると、2 回押す事になるので、聞かない。
      const ownerSends = !!deps.trust && handKind(hand) === 'send' && !!deps.ownerSends && await deps.ownerSends(owner, destination, day, acked, hand).catch(() => false);
      // 本人の任せ方。同じ実行の同じ番がもうある（2 回受けた）時は、許可を使わない。
      if (deps.trust && !ownerSends && !await store.bySeq(runId, seq)) {
        // 種類は、相手の欄へ実際に出す項目の段で決める（Agent が高い段を名乗っても、出さない身分証の事を聞かない・記録しない）。
        let unreadable = false;
        const answer = await deps.trust({ ownerId: owner, agentId, runId, seq, hand, args, destination, level: hand === 'registration.start' ? info?.level ?? level : level }, () => { unreadable = true; });
        if (answer !== 'run') {
          const done = await skip(answer === 'wait' ? 'trust_wait' : 'trust_denied', 'skip');
          if (done === 'gone') break;
          // 本人への知らせは、任せ方の側が鳴らす（ここでは重ねない）。任せ方を読めずに止めた時だけは、鳴らす人がいないので、ここで 1 回知らせる。
          if (done === 'recorded' && unreadable) notices.push({ code: 'hands:trust', key: `hands:trust:${runId}`, immediate: true });
          continue;
        }
      }
      const brakeScopes = ['all', `destination:${destination}`, `owner:${owner}`, `pair:${owner}:${destination}`];
      if (!await store.claim(call, { mandateId: mandate!.id, now, brakeScopes, sendsPerDay: mandate!.sendsPerDay, signupsPerMonth: mandate!.signupsPerMonth, ...bounds })) {
        // 同じ実行の同じ番がもうある（2 回受けた）→ 何もしない。そうでなければ、同時に来た物（止める・ブレーキ・同じ対象・数）が先に入った。
        if (await store.bySeq(runId, seq)) continue;
        const fresh = await store.mandate(owner, agentId);
        const braked = (await store.brakes(deps.now())).some((b) => brakeScopes.includes(b.scope));
        const raced = target ? await store.previous(owner, hand, target.destination, target.targetKey) : null;
        // 門の後に、本人が期限を延ばした・同意し直した時は、委任状の ID が変わる。門で見た委任状は止まっているので、理由は revoked（数の上限ではない）。
        const reason = !fresh || fresh.revokedAt !== null || fresh.id !== mandate!.id ? 'revoked' : fresh.expiresAt <= deps.now() ? 'expired' : braked ? 'brake' : raced ? 'already' : 'cap';
        const done = await skip(reason, 'skip', raced ?? undefined);
        if (done === 'gone') break;
        continue;
      }
      runs += 1;
      let out: HandExecutorResult;
      try {
        const result = await deps.executors[hand]!({ ownerId: owner, agentId, callId: call.id, destination, level, now, today: day,
          ...(hand === 'earn.sources.read' && input.capture ? { capture: input.capture } : {}), ...(ownerSends ? { ownerSends: true as const } : {}) }, args);
        out = ['sent', 'failed', 'unknown', 'pending'].includes(result?.state) ? { state: result.state, summary: typeof result.summary === 'string' ? result.summary : '', ...(result.waitsOwner ? { waitsOwner: true } : {}), ...(result.unsure ? { unsure: true } : {}), ...(result.external === false ? { external: false } : {}), ...(Array.isArray(result.postings) ? { postings: result.postings } : {}) } : { state: 'unknown', summary: '' };
      } catch { out = { state: 'unknown', summary: '' }; }
      // 害の合図: 同じ本人・同じ相手で、失敗か結果不明が続いたら、その組を止めて知らせる。
      const harm = async () => {
        if (!await noahHandHarm(store, { ownerId: owner, destination, hand, id: uuid(), now: deps.now() })) return;
        notices.push({ code: 'hands:brake', key: handBrakeNoticeKey(destination, deps.now()), immediate: true });
        log({ stage: 'brake', outcome: 'auto' });
      };
      if (out.state === 'pending') {
        // まだ終わっていない。記録は claimed のまま。失敗の続きにも数えない（送って結果が分からない物だけは、結果不明として数える）。
        push(seq, handResultText({ hand, destination, targetKey: call.targetKey, state: out.unsure ? 'unknown' : 'claimed', reason: null, summary: out.summary }));
        if (out.waitsOwner) notices.push({ code: 'hands:proposal', key: `hands:proposal:${call.id}`, immediate: false });
        log({ stage: 'hand', hand, kind: handKind(hand), outcome: out.unsure ? 'unknown' : 'pending' });
        if (out.unsure) await harm();
        continue;
      }
      await store.settle(call.id, out.state, deps.now());
      // 読んだ募集の判定を置く（応募の手は、ここに「出してよい」で在る募集にだけ出る）。
      if (hand === 'earn.sources.read' && out.postings?.length) {
        await store.putPostings({ ownerId: owner, agentId, source: destination, now: deps.now(), postings: out.postings }).catch(() => log({ stage: 'postings', outcome: 'error' }));
      }
      push(seq, handResultText({ hand, destination, targetKey: call.targetKey, state: out.state, reason: null, summary: out.summary }));
      log({ stage: 'hand', hand, kind: handKind(hand), outcome: out.state });
      // 本人確認の段の登録を出した時は、すぐ知らせる（夜の決まりの外）。
      if (hand === 'registration.start' && level === 'document') notices.push({ code: 'hands:document', key: `hands:document:${call.id}`, immediate: true });
      // 登録が、本人の確かめを待っている時は、すぐ知らせる。
      if (hand === 'registration.start' && out.state === 'sent' && out.waitsOwner) notices.push({ code: 'hands:needs-user', key: handNeedsUserKey(call.id), immediate: true });
      // Noah の中の記録だけを読む頼みと、外へ何も出さずに止まった物は、相手の害ではない。
      if (out.state !== 'sent' && out.external !== false && !handReadsInside(hand, args)) await harm();
    }
    return { events, notices };
  }

  return { prepare, stopped, isV2, act };
}
