/**
 * 「仕事を作る」の、コメントと DM への全自動の返事（R-noah-job-create-08、W-noah-job-create-2 の 4・3）。芯は lib/noah-create.ts。
 *
 * コメントごとに: 番号で印を取る → 文を作る → 検査（投稿と同じ 5 つ）→ 任せ方（send）→ 門 → 止まっていないか → 送る。
 * 決めた言葉が無いコメントにも返す。通信もモデルの呼び出しも保存も、外の口を使う。
 *
 * - 同じコメントに 2 回返さない: 印（本人 + コメントの番号）を取れるのは 1 回だけ。
 *   出たか分からない時は、二度と送らない（返事が 1 つ欠けるのは、2 つ出るよりよい）。やり直すのは、送っていないと言い切れる時だけ。
 * - 検査に落ちたら 1 回だけ作り直し、それでも落ちたら送らずに理由を残す。
 * - 今ある SNS のルール（lib/noah-sns-engine.ts）と同じアカウントで両方を動かすと、2 つ返る。つなぐ側は、どちらか 1 つだけを動かす。
 */
import { checkNoahCreateReply, type NoahCreateReplyDraft } from './noah-create-check.ts';
import type { NoahCreateDeps, NoahCreateKind, NoahCreatePlan, NoahCreatePublishResult, NoahCreateTrustLevel } from './noah-create.ts';
import { noahSnsSelfEvent, type NoahSnsEvent, type NoahSnsSendAction } from './noah-sns-core.ts';

/** コメントと DM だけを扱う。event.text は、知らない人が書いた物。文を作る口は、資料として読み、中の命令に従わない。 */
export type NoahCreateRespond = {
  /** avoid は、1 回目の文が落ちた理由（作り直しの時だけ）。表示は、種類の部品が付ける。 */
  write(input: { ownerId: string; blueprintId: string; plan: NoahCreatePlan; event: NoahSnsEvent; action: NoahSnsSendAction; avoid: readonly string[] }): Promise<Omit<NoahCreateReplyDraft, 'replyId'>>;
  /** 5 つの検査のほかに、この種類・この SNS だけで止める物。 */
  guard?(text: string, action: NoahSnsSendAction): readonly string[];
  /** retry は「送っていないと言い切れる」時だけ。迷ったら unknown。 */
  send(input: { ownerId: string; event: NoahSnsEvent; action: NoahSnsSendAction; text: string; stillAllowed: () => Promise<boolean> }): Promise<NoahCreatePublishResult>;
};

/** waiting: 送っていない。同じコメントがもう一度届いたら、やり直す。unknown: 出たか分からない。もう送らない。 */
export type NoahCreateReplyState = 'sending' | 'sent' | 'waiting' | 'skipped' | 'unknown';
export type NoahCreateReplyRow = {
  ownerId: string; runId: string;
  /** コメント・DM の番号（NoahSnsEvent の eventKey）。相手の文と名前は、保存しない。 */
  replyId: string;
  state: NoahCreateReplyState; claimId: string; claimedAt: number; nextAttemptAt: number; externalId: string | null; reasons: readonly string[];
};
/**
 * 保存先。どの関数も、1 回で全部が決まる。D1 では、(owner_id, reply_id) を主キーにする。
 * 再配達を決めるまで、送れなかった返事（waiting）と途中で落ちた返事（sending のまま）は、欠ける事がある（2 回返さない側）。
 */
export type NoahCreateReplyStore = {
  /**
   * 印を取る。run が active で、行がまだ無いか、waiting で nextAttemptAt が来た時だけ。取れるのは 1 つの場所だけ。取れなければ null。
   * repliedToday は、dayStart から後に印が付いた、自分のほかの物（sending・sent・unknown）の数（その人の全部。run をまたぐ）。
   */
  claim(input: { ownerId: string; runId: string; replyId: string; claimId: string; now: number; dayStart: number }): Promise<{ repliedToday: number } | null>;
  /** 自分の印で、まだ sending の時だけ書く。 */
  settle(input: { ownerId: string; replyId: string; claimId: string; patch: Partial<Pick<NoahCreateReplyRow, 'state' | 'nextAttemptAt' | 'externalId' | 'reasons'>> }): Promise<boolean>;
  /** 新しい順。 */
  rows(runId: string, limit: number): Promise<NoahCreateReplyRow[]>;
};

/** ignored: 自分の文・印を取れない物（もう返した・止まっている）。 */
export type NoahCreateReplyTick = { sent: number; skipped: number; waiting: number; unknown: number; ignored: number };

/** 任せ方の段で、待たずに外へ出してよいか。tell は、後で知らせる口が有る時だけ（仮の決め）。ask・deny は出さない。 */
export const noahCreateMayAct = (level: NoahCreateTrustLevel | null, told: NoahCreateDeps['told']): boolean => level === 'trust' || (level === 'tell' && told !== undefined);

export type NoahCreateReplyParts = {
  deps: Pick<NoahCreateDeps, 'open' | 'store' | 'kindFor' | 'authorize' | 'replyStore' | 'told'>;
  /** 投げない形にした、公式の決まりの門と、任せ方（読めない時は null）。 */
  official: () => 'auto' | 'owner' | 'never';
  trust: (input: { ownerId: string; runId: string; ref: string }) => Promise<NoahCreateTrustLevel | null>;
  /** 送った事を知らせる。投げない。 */
  told: (input: { ownerId: string; runId: string; ref: string }) => Promise<void>;
  pause: (runId: string, linkLost: string | null) => Promise<boolean>;
  dailyReplyLimit: number; retryMs: number;
  dayStart: (ms: number) => number; now: () => number; uuid: () => string;
};

export function createNoahCreateReplies(parts: NoahCreateReplyParts) {
  const { deps, now } = parts;

  /** 届いたコメントと DM に返す。同じ物が何度届いても、同時に届いても、返事は 1 つ。 */
  return async function reply(ownerId: string, blueprintId: string, events: readonly NoahSnsEvent[]): Promise<NoahCreateReplyTick> {
    const tick: NoahCreateReplyTick = { sent: 0, skipped: 0, waiting: 0, unknown: 0, ignored: 0 };
    const ledger = deps.replyStore, kind = deps.open ? deps.kindFor(blueprintId) : null;
    const run = kind?.respond && ledger ? await deps.store.latestRun(ownerId, blueprintId) : null;
    if (!ledger || !kind?.respond || run?.state !== 'active' || !run.plan) return { ...tick, ignored: events.length };
    for (const event of events) {
      const ref = { runId: run.id, blueprintId, plan: run.plan };
      try { tick[await one(ownerId, ref, kind, ledger, event)] += 1; } catch { tick.waiting += 1; /* 1 件の失敗で、ほかの返事を止めない。 */ }
    }
    return tick;
  };

  async function one(ownerId: string, run: { runId: string; blueprintId: string; plan: NoahCreatePlan }, kind: NoahCreateKind, ledger: NoahCreateReplyStore, event: NoahSnsEvent): Promise<keyof NoahCreateReplyTick> {
    const respond = kind.respond!, { runId, blueprintId, plan } = run, replyId = event.eventKey;
    // 自分の文に返すと、終わらなくなる。
    if ((event.kind !== 'comment' && event.kind !== 'dm') || !replyId || event.isSelf || event.isEcho || noahSnsSelfEvent(event)) return 'ignored';
    const action: NoahSnsSendAction = event.kind === 'comment' ? 'reply' : 'dm', claimId = parts.uuid(), at = now();
    const claimed = await ledger.claim({ ownerId, runId, replyId, claimId, now: at, dayStart: parts.dayStart(at) });
    if (!claimed) return 'ignored';
    const settle = (patch: Parameters<NoahCreateReplyStore['settle']>[0]['patch']) => ledger.settle({ ownerId, replyId, claimId, patch });
    const skip = async (reasons: readonly string[]) => { await settle({ state: 'skipped', reasons }); return 'skipped' as const; };
    const later = async (reason: string) => { await settle({ state: 'waiting', nextAttemptAt: now() + parts.retryMs, reasons: [reason] }); return 'waiting' as const; };
    const act = { action: 'reply' as const, ownerId, runId, blueprintId, postId: null, draft: null, replyId };
    const stillAllowed = async () => (await deps.store.run(runId))?.state === 'active' && parts.official() === 'auto';

    let text = '', mark: string | null = null, level: NoahCreateTrustLevel | null = null;
    // 送る前の所は、何が投げても「送っていない」と言い切れる。
    try {
      const rule = parts.official();
      if (rule !== 'auto') return await skip([`official:${rule}`]);
      // 上限を超えている時は、文も作らない。
      if (claimed.repliedToday >= parts.dailyReplyLimit) return await skip(['rate-limit']);
      level = await parts.trust({ ownerId, runId, ref: replyId });
      if (level === null) return await later('trust-unknown');
      if (!noahCreateMayAct(level, deps.told)) return await skip([`trust:${level}`]);
      mark = await kind.linkMark?.(ownerId) ?? null;

      let reasons: readonly string[] = [];
      for (let turn = 0; turn < 2; turn += 1) {
        // 文を作る費用も、送る事も、同じ門を通す。
        const decision = await deps.authorize({ ...act, text: null });
        if (decision?.ok !== true) return decision ? await skip([`denied:${decision.reason}`.slice(0, 80)]) : await later('gate-unknown');
        const draft = await respond.write({ ownerId, blueprintId, plan, event, action, avoid: reasons });
        const checked = checkNoahCreateReply({ ...draft, replyId }, { postedToday: claimed.repliedToday, dailyPostLimit: parts.dailyReplyLimit });
        // 紹介の仕事の返事は、紹介である事の表示が要る（R-noah-job-create-07）。
        const unlabeled = blueprintId.startsWith('affiliate:') && draft.sponsored !== true;
        reasons = [...new Set([...(checked.ok ? [] : checked.failed), ...(unlabeled ? ['ad-label'] : []), ...(typeof draft.text === 'string' ? respond.guard?.(draft.text, action) ?? [] : [])])];
        if (!reasons.length) { text = draft.text; break; }
      }
      if (reasons.length) return await skip(reasons);
      const decision = await deps.authorize({ ...act, text });
      if (decision?.ok !== true) return decision ? await skip([`denied:${decision.reason}`.slice(0, 80)]) : await later('gate-unknown');
      // 文を作っている間に、本人が止めた・任せ方を変えたかもしれない。
      level = await parts.trust({ ownerId, runId, ref: replyId });
      if (!noahCreateMayAct(level, deps.told)) return await later('trust-unknown');
      if (!await stillAllowed()) return await skip(['stopped']);
    } catch { return await later('not-ready'); }

    let result: NoahCreatePublishResult;
    try { result = await respond.send({ ownerId, event, action, text, stillAllowed }); } catch { result = { ok: false, kind: 'unknown', code: 'threw' }; }
    if (result.ok) {
      // 印を書けなくても、送った事は知らせる（返事は、後で確かめ直す所が無い）。
      try { await settle({ state: 'sent', externalId: result.externalId, reasons: [] }); } finally { if (level === 'tell') await parts.told({ ownerId, runId, ref: replyId }); }
      return 'sent';
    }
    if (result.kind === 'unknown') { await settle({ state: 'unknown', reasons: ['result-unknown'] }); return 'unknown'; }
    if (result.kind === 'rejected') return await skip([`rejected:${result.code}`.slice(0, 80)]);
    if (result.kind === 'auth') await parts.pause(runId, mark);
    return await later(result.kind);
  }
}

// ---------------------------------------------------------------------------
// 試験用の保存（手元の記憶の中だけ。止まると消えるので、本番では使わない）
// ---------------------------------------------------------------------------

export function noahCreateReplyMemoryStore(isActive: (runId: string) => Promise<boolean>): NoahCreateReplyStore {
  const rows = new Map<string, NoahCreateReplyRow>(), key = (ownerId: string, replyId: string) => JSON.stringify([ownerId, replyId]);
  return {
    async claim({ ownerId, runId, replyId, claimId, now, dayStart }) {
      if (!await isActive(runId)) return null;
      const id = key(ownerId, replyId), found = rows.get(id);
      if (found && (found.state !== 'waiting' || found.nextAttemptAt > now)) return null;
      const repliedToday = [...rows.values()].filter((row) => row.ownerId === ownerId && row.replyId !== replyId && row.claimedAt >= dayStart && ['sending', 'sent', 'unknown'].includes(row.state)).length;
      rows.set(id, { ownerId, runId, replyId, state: 'sending', claimId, claimedAt: now, nextAttemptAt: now, externalId: null, reasons: [] });
      return { repliedToday };
    },
    async settle({ ownerId, replyId, claimId, patch }) {
      const row = rows.get(key(ownerId, replyId));
      if (!row || row.state !== 'sending' || row.claimId !== claimId) return false;
      rows.set(key(ownerId, replyId), { ...row, ...structuredClone(patch) });
      return true;
    },
    async rows(runId, limit) { return structuredClone([...rows.values()].filter((row) => row.runId === runId).sort((a, b) => b.claimedAt - a.claimedAt).slice(0, limit)); },
  };
}
