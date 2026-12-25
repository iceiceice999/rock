import { NoahAgentError } from './noah-agent-upload.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import { bunshinPredict, type BunshinGenerate } from './noah-bunshin-model.ts';
import type { BunshinPut, BunshinQuestion, BunshinStatement, NoahBunshinStore } from './noah-bunshin-store.ts';
import {
  bunshinAskText, bunshinAutoClose, bunshinDecide, bunshinDecidedOpen, bunshinFreshness, bunshinGateTopics, bunshinOutcome, bunshinOverlap, bunshinPrivate, bunshinProvisionalTopics, bunshinRate, bunshinRequiresOwner,
  bunshinStrictestTopic, bunshinTopicOfWords, bunshinTopics, bunshinWordsUntil, NOAH_BUNSHIN_LIMITS as L,
  type BunshinDecision, type BunshinEvidence, type BunshinGateTopic, type BunshinJudgement, type BunshinTopic, type BunshinVerdict,
} from './noah-bunshin.ts';
import { bunshinEarlyBlock, bunshinOpenedEarly, bunshinRateHoldsAfterMiss, bunshinUndoImpossible, NOAH_BUNSHIN_EARLY_OPEN_MAX } from './noah-bunshin-early.ts';

const DAY = 86_400_000;
const TEN_MINUTES = 600_000;
const CORRECTED_MESSAGE = '本人が「違う」と言いました。止めて、本人と話してください。';
const WAIT_MESSAGE = '本人に聞きました。分身は、まだ練習中です。';
const CLOSED_PAIR = 'この相手には、今は聞けません。';
const LIMITED = '今日は、もう聞けません。明日、聞いてください。';
const conflict = () => new NoahAgentError('記録が変わりました。読み直してください。', 409);
const missing = () => new NoahAgentError('not_found', 404);
const length = (text: string) => Array.from(text).length;
const keyOf = (row: BunshinQuestion) => ({ id: row.id, revision: row.revision, state: row.state });
const timedOut = (row: BunshinQuestion | null) => (row?.state === 'settled' || row?.state === 'unseen') && row.owner_verdict === null;
const askOwner = (reason: Extract<BunshinDecision, { kind: 'ask' }>['reason'], evidence: BunshinEvidence[] = []): BunshinDecision =>
  ({ kind: 'ask', reason, evidence });
const counts = (rows: BunshinQuestion[], now: number) => ({
  daily: rows.filter((row) => row.created_at >= now - DAY).length,
  recent: rows.filter((row) => row.created_at >= now - TEN_MINUTES).length,
});
const atLimit = (rows: BunshinQuestion[], now: number) => {
  const { daily, recent } = counts(rows, now);
  return daily >= L.questionsPerPairDaily || recent >= L.questionsPerPair10Min;
};
type Quote = { quote: string; saidAt: number; freshness: string };
// 根拠の言葉が今も全部使えて、古くない物が 1 つは残っているか（R-noah-proxy-11）。
const basisLive = (row: BunshinQuestion, words: BunshinStatement[], now: number) => {
  const basis = (JSON.parse(row.evidence) as { statementId: string }[]).map(({ statementId }) => words.find(({ id }) => id === statementId));
  return basis.every((word) => word?.state === 'active' && !word.private_forced && (JSON.parse(word.audience) as string[]).includes(row.pair_id)) &&
    basis.some((word) => word && bunshinFreshness(word.kind, word.said_at, word.confirmed_at, now) !== 'stale');
};
// 分身が出したままの返事だけを見る。本人が答えた・取り消した行は、本人の答えとして残す。
const standing = (row: BunshinQuestion) => row.state === 'given' ? row.outcome !== 'miss'
  : ['provisional', 'settled', 'unseen'].includes(row.state) && row.owner_verdict === null;

export function createBunshinShadow(deps: {
  store: NoahBunshinStore; cipher: NoahSnsCipher; generate: BunshinGenerate | null; uuid: () => string; answerOpen: boolean; provisionalOpen: boolean;
  notify: (owner: string, source: string) => Promise<void>; compare: (owner: string, now: number) => Promise<void>;
}) {
  const { store, cipher, generate, uuid, notify, compare, answerOpen, provisionalOpen } = deps;
  const send = (owner: string, key: string) => Promise.resolve().then(() => notify(owner, key)).catch(() => undefined);
  const notifyRevoked = (rows: { id: string; asker_id: string }[]) =>
    Promise.all(rows.map((row) => send(row.asker_id, 'bunshin-revoked:' + row.id)));
  async function settle(now: number, actor?: string) {
    const rows = await store.settleProvisionals(now, actor);
    await Promise.all(rows.filter((row) => row.state === 'unseen').map((row) => send(row.asker_id, 'bunshin-unseen:' + row.id)));
  }
  const questionOf = (row: BunshinQuestion) => cipher.open<string>(row.owner_id, 'question:' + row.id, row.question_cipher);
  const undoOf = (row: BunshinQuestion) => row.undo_cipher
    ? cipher.open<string>(row.owner_id, 'undo:' + row.id, row.undo_cipher) : Promise.resolve(null);
  // 引用と「何日までの言葉か」を、同じ暗号に入れる。前の形（引用の配列だけ）も読む。
  async function quotesOf(row: BunshinQuestion): Promise<{ quotes: Quote[]; wordsUntil: number | null }> {
    if (!row.quotes_cipher) return { quotes: [], wordsUntil: null };
    const value = await cipher.open<Quote[] | { quotes: Quote[]; wordsUntil: number | null }>(row.owner_id, 'quotes:' + row.id, row.quotes_cipher);
    return Array.isArray(value) ? { quotes: value, wordsUntil: null } : value;
  }

  // 初めから開けた印を、割合の道（rate）に書きかえる。印が残っている時だけ通る条件つき。
  function backToRate(owner: string, topic: BunshinTopic, now: number, puts: BunshinPut[], guards: NonNullable<Parameters<typeof store.atomic>[1]>) {
    const where = { owner_id: owner, topic, opened_by: 'owner_early' };
    guards.push({ table: 'gate_openings', where });
    puts.push({ table: 'gate_openings', where, fields: { opened_by: 'rate', opened_at: now } });
  }

  async function matchPrevious(rows: BunshinQuestion[], text: string) {
    for (const row of rows) {
      if (row.state !== 'withdrawn' && bunshinOverlap(text, await questionOf(row)) >= L.sameQuestion) return row;
    }
    return null;
  }

  // 前の返事の使い回し。読んでいる途中と、根拠が使えなくなった返事は、使い回さずに聞き直す（R-noah-proxy-11）。
  async function reusable(rows: BunshinQuestion[], text: string, owner: string, now: number) {
    const words = await store.statements(owner);
    const reading = words.some((word) => word.state === 'new') || Boolean(await store.pending(owner));
    return matchPrevious(rows.filter((row) => !standing(row) || (!reading && basisLive(row, words, now))), text);
  }

  async function predict(owner: string, pairId: string, resting: boolean, firstTopic: BunshinTopic, text: string,
    undo: string | null, reversibleClaim: boolean, now: number): Promise<{ topic: BunshinTopic; decision: BunshinDecision; judgement?: BunshinJudgement }> {
    const answer = (reason: Extract<BunshinDecision, { kind: 'ask' }>['reason']) => ({ topic: firstTopic, decision: askOwner(reason) });
    if (resting) return answer('resting');
    if (await store.pending(owner)) return answer('reading');
    const rows = await store.statements(owner);
    if (rows.some((row) => row.state === 'new')) return answer('reading');
    if (bunshinRequiresOwner(firstTopic)) return answer('topic');
    const shareable = rows.filter((row) => (row.state === 'active' || row.state === 'held') && row.private_forced === 0 &&
      row.text_cipher !== null && (JSON.parse(row.audience) as string[]).includes(pairId));
    const candidates = await Promise.all(shareable.map(async (row) => ({
      id: row.id, kind: row.kind, saidAt: row.said_at,
      text: await cipher.open<string>(owner, 'statement:' + row.id, row.text_cipher!),
      freshness: bunshinFreshness(row.kind, row.said_at, row.confirmed_at, now), state: row.state,
    })));
    return bunshinPredict({ generate, candidates, topic: firstTopic, question: text, undo, reversibleClaim });
  }

  async function ask(asker: string, pairId: string, input: Record<string, unknown>, now: number) {
    const { topic, question, reversible } = input;
    // 聞いた物の種類。今は人だけを受ける（agent も断る）。
    const { askerKind = 'person' } = input;
    const undo = input.undo === null ? null : typeof input.undo === 'string' ? input.undo.trim() : undefined;
    if (askerKind !== 'person' || !bunshinTopics.some((value) => value === topic) || typeof question !== 'string' ||
      !question.trim() || length(question) > L.questionChars || typeof reversible !== 'boolean' ||
      undo === undefined || (undo !== null && (!undo || length(undo) > L.undoChars))) {
      throw new NoahAgentError('質問、種類、戻し方を確認してください。', 400);
    }
    const text = question.trim();
    const pair = await store.pair(pairId, asker);
    if (!pair || pair.asker_id !== asker) throw missing();
    const owner = await store.owner(pair.owner_id);
    if (!owner || owner.state === 'frozen' || pair.state !== 'active' || pair.expires_at <= now) {
      throw new NoahAgentError(CLOSED_PAIR, 409);
    }
    const since = now - L.sameQuestionMs;
    const snapshot = await store.questionWindow(pairId, since);
    const previous = await reusable(snapshot, text, owner.owner_id, now);
    if (previous) return { id: previous.id, repeated: true };
    if (atLimit(snapshot, now)) throw new NoahAgentError(LIMITED, 429);
    // 戻し方の文にお金や外へ出す事が入っていれば、その種類として扱う。「戻せない」と書いた戻し方は、戻せる印があっても戻せない事として扱う。
    const firstTopic = bunshinStrictestTopic([topic as BunshinTopic, bunshinTopicOfWords(text), undo === null ? null : bunshinTopicOfWords(undo)]);
    const reversibleClaim = reversible && !bunshinUndoImpossible(undo);
    const prediction = await predict(owner.owner_id, pairId, owner.state === 'resting', firstTopic, text, undo, reversibleClaim, now);
    const id = uuid();
    const { decision, judgement } = prediction;
    const gate = bunshinGateTopics.some((topic) => topic === prediction.topic) ? await store.gate(owner.owner_id, prediction.topic as BunshinGateTopic) : null;
    const canProvision = provisionalOpen && owner.answer_decided === 1 && owner.answer_provisional === 1 &&
      gate?.provisional_open === 1 && bunshinProvisionalTopics.some((topic) => topic === prediction.topic);
    const early = canProvision && bunshinOpenedEarly(await store.opening(owner.owner_id, prediction.topic));
    const openProvisionals = canProvision ? await store.provisionalCount(owner.owner_id) : 0;
    let actual = judgement ? bunshinDecide({ topic: prediction.topic, judgement, undo, reversibleClaim,
      decidedOpen: bunshinDecidedOpen({ setting: answerOpen, owner: owner.answer_decided === 1, gate: gate?.decided_open === 1 }),
      provisionalOpen: canProvision, openProvisionals }) : decision;
    const blocked = early && actual.kind === 'provisional'
      ? bunshinEarlyBlock({ topic: prediction.topic, undo, reversibleClaim, openProvisionals }) : null;
    if (blocked) actual = askOwner(blocked);
    if ((actual.kind === 'provisional' || (actual.kind === 'decided' && actual.value === 'ok')) &&
      await matchPrevious(await store.revokedQuestions(pairId), text)) actual = askOwner('conflict');
    const baseGuards: NonNullable<Parameters<typeof store.atomic>[1]> = [
      { table: 'pairs', where: { id: pairId, revision: pair.revision, state: 'active' } },
      { table: 'owners', where: { owner_id: owner.owner_id, revision: owner.revision } },
    ];
    const baseConsistency = store.consistentQuestions(pairId, since, snapshot);
    const guards = [...baseGuards];
    let consistency = baseConsistency;
    if (actual.kind !== 'ask' && gate) {
      const live = await Promise.all(actual.evidence.map(({ statementId }) => store.statement(statementId, owner.owner_id)));
      const current = live.filter((row) => row !== null && row.state === 'active' && !row.private_forced &&
        (JSON.parse(row.audience) as string[]).includes(pairId));
      if (current.length !== live.length) actual = askOwner('unknown');
      else {
        const gateField = actual.kind === 'decided' ? 'decided_open' : 'provisional_open';
        guards.push({ table: 'gates', where: { owner_id: owner.owner_id, topic: gate.topic, revision: gate.revision, [gateField]: 1 } });
        for (const row of current) if (row) guards.push({ table: 'statements', where: { id: row.id, revision: row.revision } });
        consistency = { sql: consistency.sql + " AND NOT EXISTS (SELECT 1 FROM noah_bunshin_sources WHERE owner_id=? AND state='pending') AND NOT EXISTS (SELECT 1 FROM noah_bunshin_statements WHERE owner_id=? AND state='new')",
          values: [...consistency.values, owner.owner_id, owner.owner_id] };
      }
    }
    const start = now - (now % DAY);
    const displayEvidence = actual.kind === 'ask' ? decision.evidence : actual.evidence;
    const evidence = displayEvidence.map(({ statementId, kind, freshness, saidAt }) => ({ statementId, kind, freshness, saidAt }));
    const quotes = displayEvidence.map(({ quote, saidAt, freshness }) => ({ quote, saidAt, freshness }));
    const wordsUntil = owner.answer_decided ? bunshinWordsUntil(await store.statements(owner.owner_id), pairId) : null; // 練習中は、聞く人に何も出さない。
    const fields: BunshinPut['fields'] = {
      id, pair_id: pairId, owner_id: owner.owner_id, asker_id: asker, topic_asked: topic as BunshinTopic, topic_effective: prediction.topic,
      question_cipher: await cipher.seal(owner.owner_id, 'question:' + id, text),
      undo_cipher: undo !== null ? await cipher.seal(owner.owner_id, 'undo:' + id, undo) : null, reversible_claim: Number(reversible),
      shadow: Number(!owner.answer_decided), predicted_kind: decision.kind, predicted_value: decision.kind === 'decided' ? decision.value : null,
      predicted_reason: decision.kind === 'ask' ? decision.reason : null, evidence: JSON.stringify(evidence),
      quotes_cipher: quotes.length || wordsUntil !== null ? await cipher.seal(owner.owner_id, 'quotes:' + id, { quotes, wordsUntil }) : null, created_at: now, updated_at: now,
    };
    const replyFields = (reply: BunshinDecision): BunshinPut['fields'] => ({
      answer_kind: reply.kind, answer_value: reply.kind === 'decided' ? reply.value : null, answer_reason: reply.kind === 'ask' ? reply.reason : null,
      state: reply.kind === 'decided' ? 'given' : reply.kind === 'provisional' ? 'provisional' : 'waiting',
      ask_expires_at: reply.kind === 'ask' ? now + L.askTtlMs : null, valid_until: reply.kind === 'decided' ? now + L.decidedValidMs : null,
      revoke_until: reply.kind === 'provisional' ? now + owner.revoke_window_ms : null,
    });
    const capacity = actual.kind === 'provisional' ? store.provisionalCapacity(owner.owner_id, start, start + DAY, early ? NOAH_BUNSHIN_EARLY_OPEN_MAX : undefined) : undefined;
    // 質問の行が入った時だけ、聞いた物の種類も入れる（枠が無くて入らなかった時に、行だけ残さない）。
    const askerRow: BunshinPut = { table: 'question_askers', fields: { question_id: id, asker_kind: askerKind },
      guard: { sql: 'EXISTS (SELECT 1 FROM noah_bunshin_questions WHERE id=?)', values: [id] } };
    let added = await store.atomic([{ table: 'questions', fields: { ...fields, ...replyFields(actual) }, guard: capacity }, askerRow], guards, consistency);
    if (!added && actual.kind === 'provisional') {
      actual = askOwner('busy');
      added = await store.atomic([{ table: 'questions', fields: { ...fields, ...replyFields(actual) } }, askerRow], baseGuards, baseConsistency);
    }
    if (!added) {
      const current = await store.questionWindow(pairId, since);
      const same = await reusable(current, text, owner.owner_id, now);
      if (same) return { id: same.id, repeated: true };
      if (atLimit(current, now)) throw new NoahAgentError(LIMITED, 429);
      throw conflict();
    }
    if (actual.kind === 'provisional') await send(owner.owner_id, 'bunshin-provisional:' + id);
    else if (actual.kind === 'ask' && (await store.questionNotices(owner.owner_id, start, start + DAY)).some((row) => row.id === id)) {
      await send(owner.owner_id, 'bunshin-ask:' + id);
    }
    return { id, repeated: false };
  }

  async function verdict(owner: string, id: string, input: Record<string, unknown>, now: number): Promise<void> {
    const row = await store.question(id, owner);
    if (!row || row.owner_id !== owner) throw missing();
    const value = input.verdict as BunshinVerdict;
    const note = typeof input.note === 'string' ? input.note.trim() : input.note === undefined || input.note === null ? '' : null;
    if (!['ok', 'no', 'conditional'].includes(value) || note === null || length(note) > L.noteChars || (value === 'conditional' && !note)) {
      throw new NoahAgentError('答えと一言を確認してください。', 400);
    }
    await store.expireQuestions(now, row.pair_id);
    const given = row.state === 'given';
    const provisional = row.answer_kind === 'provisional';
    const pending = row.state === 'provisional' || row.state === 'settled' || row.state === 'unseen';
    if (provisional && value === 'conditional') throw new NoahAgentError('答えと一言を確認してください。', 400);
    const reviewable = provisional
      ? (pending && row.owner_verdict === null) || (row.state === 'confirmed' && value === 'no')
      : (given || (row.state === 'waiting' && (row.ask_expires_at ?? 0) > now)) && row.owner_verdict === null;
    // 時間切れは版を 1 つだけ進める。その直前の画面から押した「取り消す」は、時間切れに負けない（W-noah-proxy-6）。
    const overTimeout = value === 'no' && timedOut(row) && row.revision - 1 === input.revision;
    if (!reviewable || (row.revision !== input.revision && !overTimeout)) throw conflict();
    const settings = await store.owner(owner);
    if (!settings || settings.state === 'frozen') throw conflict();
    const key = keyOf(row);
    const outcome = provisional ? (value === 'ok' ? 'hit' : 'miss') : given ? (value === row.answer_value ? 'hit' : 'miss')
      : bunshinOutcome({ kind: row.predicted_kind, value: row.predicted_value }, value);
    const corrected = given && outcome === 'miss';
    const revoked = provisional && value === 'no';
    const addStatement = value !== 'conditional' && (!given || corrected);
    const puts: BunshinPut[] = [{ table: 'questions', where: key, fields: {
      owner_verdict: value, owner_note_cipher: note ? await cipher.seal(owner, 'note:' + id, note) : null,
      outcome, verdict_at: now, ...(corrected ? { valid_until: now } : {}), ...(revoked ? { undo_state: 'needed' } : {}),
      state: provisional ? (revoked ? 'revoked' : 'confirmed') : given ? 'given' : 'answered', updated_at: now, revision: row.revision + 1,
    } }];
    if (addStatement) {
      const quote = await questionOf(row);
      const suffix = `』に、本人は『${value === 'ok' ? '進めてよい' : 'だめ'}』と答えた。${note ? ' 一言: ' + note : ''}`;
      const room = L.statementChars - length(suffix) - 1;
      const text = '『' + (length(quote) <= room ? quote : Array.from(quote).slice(0, room - 1).join('') + '…') + suffix;
      const kind = value === 'ok' ? 'decision' : 'boundary';
      const sourceId = uuid(), statementId = uuid();
      const privateForced = Number(bunshinPrivate(text));
      const audience = JSON.stringify(privateForced ? [] : [row.pair_id]);
      puts.push(
        { table: 'sources', fields: { id: sourceId, owner_id: owner, kind: 'answer', given_kind: kind, question_id: id,
          body_sha256: await sha256Hex(id + '\n' + text), audience, consent: 1, recorded_at: now, received_at: now,
          state: 'done', processed_at: now, statements: 1 } },
        { table: 'statements', fields: { id: statementId, owner_id: owner, source_id: sourceId, kind, said_at: now,
          text_cipher: await cipher.seal(owner, 'statement:' + statementId, text), audience, private_forced: privateForced,
          state: 'new', created_at: now, updated_at: now } },
      );
    }
    const ownerWhere = { owner_id: owner, revision: settings.revision };
    const guards: NonNullable<Parameters<typeof store.atomic>[1]> = [
      { table: 'questions', where: key },
      { table: 'owners', where: ownerWhere },
    ];
    puts.push({ table: 'owners', where: ownerWhere, fields: { revision: settings.revision + 1, updated_at: now } });
    let autoClosed = false;
    if (corrected || revoked) {
      const which = revoked ? 'provisional' : 'decided';
      const correctedOutcomes = (await store.actualOutcomes(owner, row.topic_effective, which, id))
        .map((item) => item.id === id ? 'miss' as const : item.outcome).filter((item) => item !== null);
      // 本人が初めから開けた種類は、取り消し 1 回で割合の道に戻す。割合の条件を満たしていなければ、閉じる。
      const early = revoked && bunshinOpenedEarly(await store.opening(owner, row.topic_effective));
      const lostEarly = early && !bunshinRateHoldsAfterMiss(
        await store.rating(owner, row.topic_effective, 'provisional'), row.outcome, settings.min_rate);
      if (early) backToRate(owner, row.topic_effective, now, puts, guards);
      if (lostEarly || bunshinAutoClose(correctedOutcomes)) {
        const gate = await store.gate(owner, row.topic_effective as BunshinGateTopic);
        if (gate?.[which === 'provisional' ? 'provisional_open' : 'decided_open']) {
          const where = { owner_id: owner, topic: gate.topic, revision: gate.revision };
          guards.push({ table: 'gates', where });
          puts.push({ table: 'gates', where, fields: { [which + '_open']: 0, [which + '_closed_reason']: 'auto_miss',
            updated_at: now, revision: gate.revision + 1 } });
          autoClosed = revoked;
        }
      }
    }
    // 取り消し（仮の OK も、前に決めた事の OK も）は、言葉の上限で止めない。「だめ」の言葉だけ、上限を超えて残る。
    const cancels = value === 'no' && (revoked || corrected);
    if (!await store.atomic(puts, guards, addStatement && !cancels ? store.remaining(owner, 1) : undefined)) {
      // 読んだ後に時間切れが先に書いた時だけ、読み直して取り消す。次は時間切れの行なので、やり直しは 1 回で終わる。
      if (revoked && row.state === 'provisional' && timedOut(await store.question(id, owner))) return verdict(owner, id, input, now);
      throw conflict();
    }
    if (revoked) await notifyRevoked([row]);
    if (autoClosed) await send(owner, 'bunshin-auto-miss:' + id);
    if (addStatement) await compare(owner, now).catch(() => undefined);
    if (!revoked && (!given || corrected)) await send(row.asker_id, 'bunshin-answer:' + id);
  }

  async function undo(asker: string, id: string, input: Record<string, unknown>, now: number) {
    const row = await store.question(id, asker);
    if (!row || row.asker_id !== asker) throw missing();
    const result = input.result;
    const note = typeof input.note === 'string' ? input.note.trim() : input.note == null ? '' : null;
    if ((result !== 'undone' && result !== 'cannot') || note === null || length(note) > L.noteChars || (result === 'cannot' && !note)) {
      throw new NoahAgentError('戻せない理由を確認してください。', 400);
    }
    if (row.state !== 'revoked' || row.undo_state !== 'needed' || row.revision !== input.revision) throw conflict();
    const where = { ...keyOf(row), undo_state: 'needed' };
    const guards: NonNullable<Parameters<typeof store.atomic>[1]> = [{ table: 'questions', where }];
    const puts: BunshinPut[] = [{ table: 'questions', where, fields: { undo_state: result, undo_at: now,
      undo_note_cipher: note ? await cipher.seal(row.owner_id, 'undo-note:' + id, note) : null, updated_at: now, revision: row.revision + 1 } }];
    if (result === 'cannot') {
      const gate = await store.gate(row.owner_id, row.topic_effective as BunshinGateTopic);
      if (gate) {
        const gateWhere = { owner_id: row.owner_id, topic: gate.topic, revision: gate.revision };
        guards.push({ table: 'gates', where: gateWhere });
        puts.push({ table: 'gates', where: gateWhere, fields: { provisional_open: 0, provisional_closed_reason: 'auto_undo',
          updated_at: now, revision: gate.revision + 1 } });
      }
      if (bunshinOpenedEarly(await store.opening(row.owner_id, row.topic_effective))) backToRate(row.owner_id, row.topic_effective, now, puts, guards);
    }
    if (!await store.atomic(puts, guards)) throw conflict();
    if (result === 'cannot') await send(row.owner_id, 'bunshin-auto-undo:' + id);
  }

  async function withdraw(asker: string, id: string, revision: unknown, now: number) {
    const row = await store.question(id, asker);
    if (!row || row.asker_id !== asker) throw missing();
    await store.expireQuestions(now, row.pair_id);
    if (row.state !== 'waiting' || row.revision !== revision || (row.ask_expires_at ?? 0) <= now) throw conflict();
    const key = keyOf(row);
    if (!await store.atomic([{ table: 'questions', where: key,
      fields: { state: 'withdrawn', updated_at: now, revision: row.revision + 1 } }], [{ table: 'questions', where: key }])) throw conflict();
  }

  async function label(row: BunshinQuestion, actor: string, side: 'owner' | 'asker') {
    const pair = await store.pair(row.pair_id, actor);
    const value = side === 'owner' ? pair?.owner_label_cipher : pair?.asker_label_cipher;
    return value ? cipher.open<string>(actor, 'label:' + row.pair_id, value) : '';
  }

  async function ownerView(owner: string, now: number) {
    const waiting = await Promise.all((await store.waitingQuestions(owner, now)).map(async (row) => ({
      id: row.id, pairId: row.pair_id, label: await label(row, owner, 'owner'), topic: row.topic_effective,
      question: await questionOf(row), undo: await undoOf(row), predicted: { kind: row.predicted_kind, value: row.predicted_value },
      quotes: (await quotesOf(row)).quotes,
      createdAt: row.created_at, revision: row.revision,
    })));
    const rates = await Promise.all((['work', 'plan', 'publish'] as const).map(async (topic) => ({
      topic, decided: bunshinRate(await store.rating(owner, topic, 'decided')),
      provisional: bunshinRate(await store.rating(owner, topic, 'provisional')), overAsk: await store.overAsk(owner, topic),
    })));
    const given = await Promise.all((await store.given(owner)).map(async (row) => ({
      id: row.id, label: await label(row, owner, 'owner'), question: await questionOf(row), topic: row.topic_effective,
      value: row.answer_value, validUntil: row.valid_until, seenAt: row.seen_at, createdAt: row.created_at,
      ownerVerdict: row.owner_verdict, revision: row.revision,
    })));
    const provisionals = await Promise.all((await store.provisionals(owner)).map(async (row) => ({
      id: row.id, label: await label(row, owner, 'owner'), question: await questionOf(row), topic: row.topic_effective,
      state: row.state, seenAt: row.seen_at, revokeUntil: row.revoke_until, undo: await undoOf(row), revision: row.revision,
      undoState: row.undo_state,
      undoNote: row.undo_note_cipher ? await cipher.open<string>(owner, 'undo-note:' + row.id, row.undo_note_cipher) : null,
    })));
    return { waiting, rates, given, provisionals };
  }

  async function asked(asker: string, now: number) {
    const rows = await store.askedQuestions(asker);
    const owners = [...new Set(rows.filter((row) => row.state === 'given' && (row.valid_until ?? 0) > now).map((row) => row.owner_id))];
    const words = new Map(await Promise.all(owners.map(async (owner) => [owner, await store.statements(owner)] as const)));
    return Promise.all(rows.map(async (row) => {
      const given = row.answer_kind === 'decided';
      const pair = given ? await store.pair(row.pair_id, asker) : null;
      const expired = given && ((row.valid_until ?? 0) <= now || !pair || pair.state !== 'active' || pair.expires_at <= now ||
        (standing(row) && !basisLive(row, words.get(row.owner_id) ?? [], now)));
      const provisional = row.answer_kind === 'provisional';
      const reasonText = row.shadow ? WAIT_MESSAGE : given ? row.outcome === 'miss' ? CORRECTED_MESSAGE
        : row.answer_value === 'ok' ? '前に決めた事です: 進めてよい。' : '前に決めた事です: だめ。'
        : provisional ? ({
          provisional: '仮の OK です。{label} が {time} までに取り消す事があります。',
          confirmed: '本人が OK と言いました。',
          settled: '取り消されませんでした。本人の承認ではありません。',
          unseen: '本人は、まだ見ていません。これ以上進めず、本人に直接聞いてください。',
          revoked: '仮の OK が取り消されました。',
        } as Partial<Record<BunshinQuestion['state'], string>>)[row.state] ?? bunshinAskText.unknown
        : bunshinAskText[row.answer_reason ?? 'unknown'];
      const basis = await quotesOf(row);
      const quotes = given || provisional ? basis.quotes : [];
      const wordsUntil = row.shadow ? null : basis.wordsUntil;
      return {
        id: row.id, pairId: row.pair_id, label: await label(row, asker, 'asker'), topic: row.topic_asked,
        question: await questionOf(row), undo: await undoOf(row), shadow: row.shadow === 1,
        answer: { kind: row.answer_kind, value: row.answer_value, reasonText, quotes, wordsUntil, validUntil: row.valid_until, expired },
        state: row.state, ownerVerdict: row.owner_verdict, revokeUntil: row.revoke_until, undoState: row.undo_state,
        undoNote: row.undo_note_cipher ? await cipher.open<string>(row.owner_id, 'undo-note:' + row.id, row.undo_note_cipher) : null,
        ownerNote: row.owner_note_cipher ? await cipher.open<string>(row.owner_id, 'note:' + row.id, row.owner_note_cipher) : null,
        createdAt: row.created_at, askExpiresAt: row.ask_expires_at, revision: row.revision,
      };
    }));
  }

  return { ask, verdict, withdraw, ownerView, asked, undo, settle, notifyRevoked };
}
