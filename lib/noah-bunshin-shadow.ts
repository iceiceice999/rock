import { NoahAgentError } from './noah-agent-upload.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import { bunshinPredict, type BunshinGenerate } from './noah-bunshin-model.ts';
import type { BunshinPut, BunshinQuestion, NoahBunshinStore } from './noah-bunshin-store.ts';
import {
  bunshinFreshness, bunshinOutcome, bunshinOverlap, bunshinPrivate, bunshinRate, bunshinRequiresOwner,
  bunshinStrictestTopic, bunshinTopicOfWords, bunshinTopics, NOAH_BUNSHIN_LIMITS as L,
  type BunshinDecision, type BunshinEvidence, type BunshinTopic, type BunshinVerdict,
} from './noah-bunshin.ts';

const DAY = 86_400_000;
const TEN_MINUTES = 600_000;
const WAIT_MESSAGE = '本人に聞きました。分身は、まだ練習中です。';
const CLOSED_PAIR = 'この相手には、今は聞けません。';
const LIMITED = '今日は、もう聞けません。明日、聞いてください。';
const conflict = () => new NoahAgentError('記録が変わりました。読み直してください。', 409);
const missing = () => new NoahAgentError('not_found', 404);
const length = (text: string) => Array.from(text).length;
const keyOf = (row: BunshinQuestion) => ({ id: row.id, revision: row.revision, state: 'waiting' });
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

export function createBunshinShadow(deps: {
  store: NoahBunshinStore; cipher: NoahSnsCipher; generate: BunshinGenerate | null; uuid: () => string;
  notify: (owner: string, source: string) => Promise<void>; compare: (owner: string, now: number) => Promise<void>;
}) {
  const { store, cipher, generate, uuid, notify, compare } = deps;
  const send = (owner: string, key: string) => Promise.resolve().then(() => notify(owner, key)).catch(() => undefined);
  const questionOf = (row: BunshinQuestion) => cipher.open<string>(row.owner_id, 'question:' + row.id, row.question_cipher);
  const undoOf = (row: BunshinQuestion) => row.undo_cipher
    ? cipher.open<string>(row.owner_id, 'undo:' + row.id, row.undo_cipher) : Promise.resolve(null);

  async function matchPrevious(rows: BunshinQuestion[], text: string) {
    for (const row of rows) {
      if (row.state !== 'withdrawn' && bunshinOverlap(text, await questionOf(row)) >= L.sameQuestion) return row;
    }
    return null;
  }

  async function predict(owner: string, pairId: string, resting: boolean, firstTopic: BunshinTopic, text: string,
    undo: string | null, reversibleClaim: boolean, now: number): Promise<{ topic: BunshinTopic; decision: BunshinDecision }> {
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
    const undo = input.undo === null ? null : typeof input.undo === 'string' ? input.undo.trim() : undefined;
    if (!bunshinTopics.some((value) => value === topic) || typeof question !== 'string' ||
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
    const previous = await matchPrevious(snapshot, text);
    if (previous) return { id: previous.id, repeated: true };
    if (atLimit(snapshot, now)) throw new NoahAgentError(LIMITED, 429);
    const firstTopic = bunshinStrictestTopic([topic as BunshinTopic, bunshinTopicOfWords(text)]);
    const prediction = await predict(owner.owner_id, pairId, owner.state === 'resting', firstTopic, text, undo, reversible, now);
    const id = uuid();
    const { decision } = prediction;
    const evidence = decision.evidence.map(({ statementId, kind, freshness, saidAt }) => ({ statementId, kind, freshness, saidAt }));
    const quotes = decision.evidence.map(({ quote, saidAt, freshness }) => ({ quote, saidAt, freshness }));
    const added = await store.atomic([{ table: 'questions', fields: {
      id, pair_id: pairId, owner_id: owner.owner_id, asker_id: asker, topic_asked: topic as BunshinTopic, topic_effective: prediction.topic,
      question_cipher: await cipher.seal(owner.owner_id, 'question:' + id, text),
      undo_cipher: undo !== null ? await cipher.seal(owner.owner_id, 'undo:' + id, undo) : null, reversible_claim: Number(reversible),
      shadow: 1, predicted_kind: decision.kind, predicted_value: decision.kind === 'decided' ? decision.value : null,
      predicted_reason: decision.kind === 'ask' ? decision.reason : null, answer_kind: 'ask', answer_reason: decision.kind === 'ask' ? decision.reason : 'gate',
      evidence: JSON.stringify(evidence), quotes_cipher: quotes.length ? await cipher.seal(owner.owner_id, 'quotes:' + id, quotes) : null,
      state: 'waiting', ask_expires_at: now + L.askTtlMs, created_at: now, updated_at: now,
    } }], [
      { table: 'pairs', where: { id: pairId, revision: pair.revision, state: 'active' } },
      { table: 'owners', where: { owner_id: owner.owner_id, revision: owner.revision } },
    ], store.consistentQuestions(pairId, since, snapshot));
    if (!added) {
      const current = await store.questionWindow(pairId, since);
      const same = await matchPrevious(current, text);
      if (same) return { id: same.id, repeated: true };
      if (atLimit(current, now)) throw new NoahAgentError(LIMITED, 429);
      throw conflict();
    }
    const start = now - (now % DAY);
    if ((await store.questionNotices(owner.owner_id, start, start + DAY)).some((row) => row.id === id)) {
      await send(owner.owner_id, 'bunshin-ask:' + id);
    }
    return { id, repeated: false };
  }

  async function verdict(owner: string, id: string, input: Record<string, unknown>, now: number) {
    const row = await store.question(id, owner);
    if (!row || row.owner_id !== owner) throw missing();
    const value = input.verdict as BunshinVerdict;
    const note = typeof input.note === 'string' ? input.note.trim() : input.note === undefined || input.note === null ? '' : null;
    if (!['ok', 'no', 'conditional'].includes(value) || note === null || length(note) > L.noteChars || (value === 'conditional' && !note)) {
      throw new NoahAgentError('答えと一言を確認してください。', 400);
    }
    await store.expireQuestions(now, row.pair_id);
    if (row.state !== 'waiting' || row.revision !== input.revision || (row.ask_expires_at ?? 0) <= now) throw conflict();
    const settings = await store.owner(owner);
    if (!settings || settings.state === 'frozen') throw conflict();
    const key = keyOf(row);
    const puts: BunshinPut[] = [{ table: 'questions', where: key, fields: {
      owner_verdict: value, owner_note_cipher: note ? await cipher.seal(owner, 'note:' + id, note) : null,
      outcome: bunshinOutcome({ kind: row.predicted_kind, value: row.predicted_value }, value), verdict_at: now,
      state: 'answered', updated_at: now, revision: row.revision + 1,
    } }];
    if (value !== 'conditional') {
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
    if (!await store.atomic(puts, [
      { table: 'questions', where: key },
      { table: 'owners', where: { owner_id: owner, revision: settings.revision } },
    ], value !== 'conditional' ? store.remaining(owner, 1) : undefined)) throw conflict();
    if (value !== 'conditional') await compare(owner, now).catch(() => undefined);
    await send(row.asker_id, 'bunshin-answer:' + id);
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
      quotes: row.quotes_cipher ? await cipher.open<{ quote: string; saidAt: number; freshness: string }[]>(
        owner, 'quotes:' + row.id, row.quotes_cipher) : [],
      createdAt: row.created_at, revision: row.revision,
    })));
    const rates = await Promise.all((['work', 'plan', 'publish'] as const).map(async (topic) => ({
      topic, decided: bunshinRate(await store.rating(owner, topic, 'decided')),
      provisional: bunshinRate(await store.rating(owner, topic, 'provisional')), overAsk: await store.overAsk(owner, topic),
    })));
    return { waiting, rates };
  }

  async function asked(asker: string) {
    return Promise.all((await store.askedQuestions(asker)).map(async (row) => ({
      id: row.id, pairId: row.pair_id, label: await label(row, asker, 'asker'), topic: row.topic_asked,
      question: await questionOf(row), undo: await undoOf(row), shadow: row.shadow === 1,
      answer: { kind: 'ask' as const, value: null, reasonText: WAIT_MESSAGE }, state: row.state, ownerVerdict: row.owner_verdict,
      ownerNote: row.owner_note_cipher ? await cipher.open<string>(row.owner_id, 'note:' + row.id, row.owner_note_cipher) : null,
      createdAt: row.created_at, askExpiresAt: row.ask_expires_at, revision: row.revision,
    })));
  }

  return { ask, verdict, withdraw, ownerView, asked };
}
