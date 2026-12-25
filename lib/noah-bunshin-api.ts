import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import {
  bunshinApplyRelation, bunshinCanOpen, bunshinFreshness, bunshinGateTopics, bunshinRate, bunshinProvisionalTopics, bunshinJapanDay, bunshinKinds, bunshinLag, bunshinOverlap, bunshinParseLines, bunshinPickCheck,
  bunshinPrivate, bunshinQuoteAllowed, bunshinSpeakerCount, bunshinWordsUntil, NOAH_BUNSHIN_CONSENT_VERSION, NOAH_BUNSHIN_LIMITS as L,
  type BunshinGateTopic, type BunshinLine, type BunshinSourceKind, type BunshinStatementKind,
} from './noah-bunshin.ts';
import { bunshinExtract, bunshinRelate, type BunshinGenerate } from './noah-bunshin-model.ts';
import { NOAH_BUNSHIN_INTAKE as INTAKE } from './noah-bunshin-intake.ts';
import { bunshinCanOpenEarly, bunshinOpenedEarly } from './noah-bunshin-early.ts';
import { createBunshinPoints } from './noah-bunshin-points.ts';
import { createBunshinShadow } from './noah-bunshin-shadow.ts';
import { BunshinBudgetOut, bunshinBudgetDay, bunshinBudgeted, bunshinNullWhenOut, type BunshinBudgetTurn } from './noah-bunshin-budget.ts';
import { NOAH_BUNSHIN_CLOUD_LIMITS } from './noah-cloud-contract.ts';
import type { BunshinCheck, BunshinOwner, BunshinPut, BunshinSource, BunshinStatement, NoahBunshinStore } from './noah-bunshin-store.ts';

export type NoahBunshinDeps = {
  open: boolean; authenticate: (request: Request) => Promise<string>; store: NoahBunshinStore; cipher: NoahSnsCipher;
  generate: BunshinGenerate | null; notify: (owner: string, source: string) => Promise<void>;
  isOperator: (owner: string) => Promise<boolean>; answerOpen?: boolean; provisionalOpen?: boolean; now?: () => number; uuid?: () => string; code?: () => string;
  dailyModelCalls?: number;
};

const keys = {
  create: ['consent'], settings: ['minRate', 'answerDecided', 'answerProvisional', 'revokeWindowMs', 'revision'], rest: ['revision'], wake: ['revision'],
  invite: ['label'], accept: ['code', 'label'], 'pair.end': ['pairId', 'revision'],
  ingest: ['kind', 'onlyOwner', 'givenKind', 'body', 'recordedAt', 'audience', 'consent', 'madeAt', 'ids', 'points'],
  'statement.batch': ['confirm', 'reject'],
  'statement.set': ['statementId', 'op', 'audience', 'allowPrivate', 'revision'],
  'check.answer': ['checkId', 'answer', 'revision'], 'check.next': [],
  ask: ['pairId', 'topic', 'question', 'undo', 'reversible', 'askerKind'],
  verdict: ['questionId', 'verdict', 'note', 'revision'], withdraw: ['questionId', 'revision'],
  undo: ['questionId', 'result', 'note', 'revision'],
  gate: ['topic', 'which', 'open', 'early', 'revision'], seen: ['questionIds'], panic: ['revision'],
  freeze: ['ownerScope', 'revision'], unfreeze: ['ownerScope', 'revision'],
} as const;
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (message: string, status = 400): never => { throw new NoahAgentError(message, status); };
const notFound = () => fail('not_found', 404);
const changed = () => fail('記録が変わりました。読み直してください。', 409);
const missingInvite = () => fail('この招待は使えません。', 404);
const asId = (value: unknown): string => typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value) ? value : fail('IDを確認してください。');
const length = (text: string) => Array.from(text).length;
const list = (value: string): string[] => JSON.parse(value) as string[];
const sourceView = (source: BunshinSource) => ({ state: source.state, statements: source.statements, droppedLines: source.dropped_lines });
const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const statementGuard = (row: BunshinStatement) => ({ id: row.id, owner_id: row.owner_id, revision: row.revision });
const checkGuard = (row: BunshinCheck) => ({ id: row.id, owner_id: row.owner_id, revision: row.revision, state: 'open' });

export function closedNoahBunshin() {
  return { open: false, handle: async (request: Request) => request.method === 'GET' ? json({ open: false }) : json({ error: 'not_found' }, 404),
    tick: async () => ({ disabled: true as const }) };
}

export function createNoahBunshinService(deps: NoahBunshinDeps) {
  if (!deps.open) return closedNoahBunshin();
  const { store, cipher, notify } = deps;
  const now = deps.now ?? Date.now;
  const generate = bunshinBudgeted(deps.generate, () => {
    const time = now();
    return store.takeModelCall(bunshinBudgetDay(time), deps.dailyModelCalls ?? NOAH_BUNSHIN_CLOUD_LIMITS.dailyModelCalls, time);
  });
  const answerOpen = deps.answerOpen === true;
  const provisionalOpen = answerOpen && deps.provisionalOpen === true;
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const newCode = deps.code ?? (() => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(''));
  const shadow = createBunshinShadow({ store, cipher, generate, uuid, notify, compare: compareNew, answerOpen, provisionalOpen });
  const points = createBunshinPoints({ store, cipher, uuid });
  const textOf = (row: BunshinStatement) => row.text_cipher
    ? cipher.open<string>(row.owner_id, 'statement:' + row.id, row.text_cipher) : Promise.resolve('');

  async function audienceOf(value: unknown, owner: string, time: number) {
    if (!Array.isArray(value) || value.length > L.pairsPerOwner) fail('見せる相手を確認してください。');
    const ids = (value as unknown[]).map(asId);
    const mine = new Set((await store.pairs(owner, time)).filter(({ owner_id, state }) => owner_id === owner && state === 'active').map(({ id }) => id));
    if (new Set(ids).size !== ids.length || ids.some((id) => !mine.has(id))) notFound();
    return JSON.stringify(ids);
  }

  function updateStatement(row: BunshinStatement, time: number, fields: BunshinPut['fields']): BunshinPut {
    return { table: 'statements', where: statementGuard(row), fields: { ...fields, updated_at: time, revision: row.revision + 1 } };
  }

  async function compareNew(owner: string, time: number, budget: BunshinBudgetTurn = { out: false }) {
    await points.activate(owner, time);
    const rows = await store.statements(owner);
    const pending = rows.filter(({ state }) => state === 'new').reverse();
    const listed = new Set(pending.length ? (await store.points(owner)).map(({ statement_id }) => statement_id) : []);
    for (const row of pending) {
      const available = await store.statements(owner);
      const fresh = available.find(({ id, state }) => id === row.id && state === 'new');
      if (!fresh) continue;
      const text = await textOf(fresh);
      // 辞書の言葉どうしは比べない。どちらが新しいかは、辞書の「置き換える」が決めている（R-noah-proxy-10）。
      const comparable = available.filter(({ id, state }) => id !== row.id && (state === 'active' || state === 'held') && !(listed.has(row.id) && listed.has(id)));
      const related = (await Promise.all(comparable.map(async (old) => {
        const oldText = await textOf(old);
        return { old, text: oldText, overlap: bunshinOverlap(text, oldText) };
      }))).filter(({ overlap }) => overlap >= L.overlapMin).sort((a, b) => b.overlap - a.overlap).slice(0, L.relatedInPrompt);
      // 保留中の 2 つは、本人が 1 問に答えるまで崩さない。答えが出るまで比べても捨てるだけなので、モデルを呼ばない。
      if (related.some(({ old }) => old.state === 'held')) continue;
      if (related.length && (!generate || budget.out)) continue;
      const relations = related.length && generate ? await bunshinRelate(generate, [text], related.map((item) => item.text)).catch(bunshinNullWhenOut) : [];
      if (!relations) { // 枠が無い日は new のまま残し、次の日の tick で比べる。
        budget.out = true;
        continue;
      }
      const results = relations.map(({ old, relation }) => {
        const prior = related[old].old;
        return { prior, action: bunshinApplyRelation({ relation, newKind: row.kind, oldKind: prior.kind, newSaidAt: row.said_at,
          oldSaidAt: prior.said_at, sameSource: row.source_id === prior.source_id }) };
      });
      const conflict = results.find(({ action }) => action === 'hold');
      const older = results.some(({ action }) => action === 'old-wins');
      const updates: BunshinPut[] = [];
      if (older) {
        updates.push(updateStatement(fresh, time, { state: 'superseded' }));
      } else if (conflict) {
        updates.push(updateStatement(fresh, time, { state: 'held', other_id: conflict.prior.id }));
        updates.push(updateStatement(conflict.prior, time, { state: 'held', other_id: fresh.id }));
      } else {
        updates.push(updateStatement(fresh, time, { state: 'active', usable_at: time, other_id: null }));
        for (const { prior, action } of results) {
          if (action === 'new-wins') updates.push(updateStatement(prior, time, { state: 'superseded', other_id: null }));
        }
      }
      const guards = [{ table: 'statements' as const, where: statementGuard(fresh) }, ...related.map(({ old }) =>
        ({ table: 'statements' as const, where: statementGuard(old) }))];
      await store.atomic(updates, guards, store.consistent(owner, available));
    }
  }

  // 言葉の残りの空き。取り下げなどで変わるので、使う直前に数える。
  const spaceFor = async (owner: string) => Math.max(0, L.statementsPerOwner - await store.liveCount(owner));
  const full = () => new Error('bunshin statements are full');

  async function processSource(source: BunshinSource, time: number, budget: BunshinBudgetTurn) {
    if (!source.body_cipher) return false;
    const guard = { id: source.id, owner_id: source.owner_id, state: 'pending', attempts: source.attempts };
    const state = await store.owner(source.owner_id);
    if (!state || state.state === 'frozen') return false;
    const guards = [{ table: 'sources' as const, where: guard }, { table: 'owners' as const, where: { owner_id: source.owner_id, revision: state.revision } }];
    try {
      const data = await cipher.open<{ lines: BunshinLine[]; typed: string | null }>(source.owner_id, 'source:' + source.id, source.body_cipher);
      if (!source.given_kind && data.lines.length && !generate) return false;
      // 空きが無ければ、モデルを呼ばずに失敗の道へ送る（pending のまま残すと、毎回モデルを呼び続ける）。
      if (!source.given_kind && data.lines.length && !await spaceFor(source.owner_id)) throw full();
      const fromModel = source.given_kind ? [] : await (generate ? bunshinExtract(generate, data.lines) : Promise.resolve([]));
      const found = source.given_kind && data.typed !== null
        ? [{ text: data.typed, kind: source.given_kind, confirmed: true }]
        : fromModel.map(({ quote, kind, line }) => ({ text: quote, kind, confirmed: data.lines.find(({ n }) => n === line)?.speaker === 'owner' }));
      const items = found.slice(0, await spaceFor(source.owner_id)); // 入る分だけ入れる。
      if (found.length && !items.length) throw full();
      const statements = await Promise.all(items.map(async (item): Promise<BunshinPut> => {
        const id = uuid();
        const privateForced = Number(bunshinPrivate(item.text));
        return { table: 'statements', fields: {
          id, owner_id: source.owner_id, source_id: source.id, kind: item.kind,
          text_cipher: await cipher.seal(source.owner_id, 'statement:' + id, item.text),
          said_at: source.recorded_at, state: item.confirmed ? 'new' : 'candidate', created_at: time, updated_at: time,
          audience: privateForced ? '[]' : source.audience, private_forced: privateForced,
        } };
      }));
      const written = await store.atomic([...statements, { table: 'sources', where: guard, fields: {
        state: statements.length ? 'done' : 'empty', processed_at: time, body_cipher: null, statements: statements.length,
      } }], guards, store.remaining(source.owner_id, statements.length));
      // 数えた後に空きが減って書けなかった時も、失敗に数える。
      if (!written && await spaceFor(source.owner_id) < statements.length) throw full();
      return written;
    } catch (error) {
      if (error instanceof NoahAgentError) throw error;
      if (error instanceof BunshinBudgetOut) { // pending のまま。失敗の回数に数えない。
        budget.out = true;
        return false;
      }
      const attempts = source.attempts + 1;
      const failed = attempts >= L.sourceRetries;
      await store.atomic([{ table: 'sources', where: guard, fields: failed
        ? { attempts, state: 'failed', processed_at: time, body_cipher: null } : { attempts } }], guards);
      return false;
    }
  }

  // 印を取れた時だけ、材料を 1 件進める。印が取れない時は、ほかの合図が進めているので飛ばす。
  async function takeSource(id: string, owner: string, budget: BunshinBudgetTurn = { out: false }) {
    const until = await store.claimSource(id, now()).catch(() => null);
    if (until === null) return false;
    let done = false;
    try {
      const source = await store.source(id, owner);
      done = source ? await processSource(source, now(), budget) : false;
      return done;
    } finally {
      if (!done) await store.releaseSource(id, until, now()).catch(() => false);
    }
  }

  async function checkNext(owner: string, time: number, auto: boolean) {
    const day = dayOf(time);
    if (auto) await store.skipPrevious(owner, day);
    const prior = await store.check(owner);
    if (prior || (auto && await store.today(owner, day))) return prior;
    const statements = await store.statements(owner);
    const pick = bunshinPickCheck(statements.map(({ id, kind, state, other_id, said_at, confirmed_at }) =>
      ({ id, kind, state, otherId: other_id, saidAt: said_at, confirmedAt: confirmed_at })), time);
    if (!pick) return null;
    const id = uuid();
    const guards = statements.filter(({ id }) => id === pick.statementId || id === pick.otherId).map((row) =>
      ({ table: 'statements' as const, where: statementGuard(row) }));
    const added = await store.atomic([{ table: 'checks', fields: {
      id, owner_id: owner, day, auto: Number(auto), kind: pick.kind, statement_id: pick.statementId, other_id: pick.otherId, state: 'open', created_at: time,
    } }], guards);
    if (auto && added) await Promise.resolve().then(() => notify(owner, 'bunshin-check:' + id)).catch(() => undefined);
    return store.check(owner);
  }

  async function view(owner: string, ownerScope: string, time: number) {
    const pairs = await Promise.all((await store.pairs(owner, time)).map(async (row) => {
      const side = row.owner_id === owner ? 'owner' : 'asker';
      const label = side === 'owner' ? row.owner_label_cipher : row.asker_label_cipher;
      return { id: row.id, side, state: row.state, label: label ? await cipher.open<string>(owner, 'label:' + row.id, label) : '',
        expiresAt: row.expires_at, revision: row.revision };
    }));
    const settings = await store.owner(owner);
    const limits = { sourceChars: L.sourceChars, questionChars: L.questionChars, undoChars: L.undoChars, noteChars: L.noteChars, labelChars: L.labelChars };
    const asked = await shadow.asked(owner, time);
    if (!settings) return { open: true, ownerScope, limits, pairs, asked, me: null };
    const isFrozen = settings.state === 'frozen';
    const found = !isFrozen ? await store.statements(owner) : [];
    const listed = new Map((isFrozen ? [] : await store.points(owner)).map((row) => [row.statement_id, row]));
    const batchable = isFrozen ? new Set<string>() : await store.batchable(owner);
    const summary = await Promise.all((isFrozen ? [] : await store.recent(owner)).map(async (row) => ({
      id: row.id, text: await textOf(row), kind: row.kind, state: row.state, saidAt: row.said_at,
      freshness: bunshinFreshness(row.kind, row.said_at, row.confirmed_at, time),
      audience: list(row.audience), privateForced: row.private_forced === 1, dictionary: listed.has(row.id), revision: row.revision,
    })));
    // まとめて押せる候補は、見ないまま押す事が無いように、全部を返す。1 つずつの候補は、今までどおり 30 件まで。
    const waiting = found.filter(({ state }) => state === 'candidate');
    const single = waiting.filter(({ id }) => !batchable.has(id)).slice(0, L.listRows);
    const candidates = await Promise.all([...waiting.filter(({ id }) => batchable.has(id)), ...single].map(async (row) =>
      ({ id: row.id, text: await textOf(row), reading: await points.readingOf(listed.get(row.id)), kind: row.kind, saidAt: row.said_at, revision: row.revision,
        batch: batchable.has(row.id) ? { conversation: row.source_id, day: bunshinJapanDay(row.said_at) } : null })));
    const check = !isFrozen ? await store.check(owner) : null;
    const one = check && found.find(({ id }) => id === check.statement_id);
    const two = check?.other_id ? found.find(({ id }) => id === check.other_id) : null;
    const last = !isFrozen ? await store.lastSource(owner) : null;
    const gates = await store.gates(owner);
    const openings = provisionalOpen ? await store.openings(owner) : [];
    return { open: true, ownerScope, limits, pairs, asked, me: {
      answerAvailable: answerOpen, provisionalAvailable: provisionalOpen,
      gates: bunshinGateTopics.map((topic) => {
        const row = gates.find((gate) => gate.topic === topic);
        const opening = openings.find((item) => item.topic === topic);
        return { topic, decided: row?.decided_open === 1, provisional: row?.provisional_open === 1, revision: row?.revision ?? 0,
          decidedReason: row?.decided_closed_reason ?? null, provisionalReason: row?.provisional_closed_reason ?? null,
          ...(provisionalOpen ? { early: row?.provisional_open === 1 && bunshinOpenedEarly(opening), earlyAvailable: bunshinCanOpenEarly({
            topic, setting: true, owner: settings.answer_decided === 1 && settings.answer_provisional === 1, gate: row, opening }) } : {}) };
      }),
      ...(isFrozen ? { waiting: [], rates: [], given: [], provisionals: [] } : await shadow.ownerView(owner, time)),
      state: settings.state, restReason: settings.rest_reason, minRate: settings.min_rate, revision: settings.revision,
      answerDecided: settings.answer_decided === 1, answerProvisional: settings.answer_provisional === 1, revokeWindowMs: settings.revoke_window_ms,
      reading: Boolean(found.some(({ state }) => state === 'new') || (!isFrozen && await store.pending(owner))),
      counts: {
        active: found.filter(({ state }) => state === 'active').length,
        held: found.filter(({ state }) => state === 'held').length,
        candidate: found.filter(({ state }) => state === 'candidate').length,
        aging: found.filter((row) => row.state === 'active' && bunshinFreshness(row.kind, row.said_at, row.confirmed_at, time) === 'aging').length,
        stale: found.filter((row) => row.state === 'active' && bunshinFreshness(row.kind, row.said_at, row.confirmed_at, time) === 'stale').length,
      },
      ...(isFrozen ? {} : { dictionary: await points.status(owner) }),
      wordsUntil: bunshinWordsUntil(found), candidates, statements: summary,
      check: check && one ? { id: check.id, kind: check.kind, text: await textOf(one), saidAt: one.said_at, otherText: two ? await textOf(two) : null,
        otherSaidAt: two?.said_at ?? null, revision: check.revision } : null,
      lag: bunshinLag(!isFrozen ? await store.history(owner) : []), lastSource: last && sourceView(last),
    } };
  }

  // 発言の辞書の論点を、写しに合わせる形の ingest（W-noah-proxy-3）。ほかの形の欄とは混ぜない。
  async function ingestPoints(settings: BunshinOwner, input: Record<string, unknown>, time: number) {
    if (input.kind !== 'conversation' || input.consent !== true || ['onlyOwner', 'givenKind', 'body', 'recordedAt'].some((key) => input[key] !== undefined)) fail('材料と同意を確認してください。');
    const result = await points.sync(settings, input, await audienceOf(input.audience ?? [], settings.owner_id, time), time);
    await compareNew(settings.owner_id, time).catch(() => undefined);
    return result;
  }

  async function ingest(owner: string, input: Record<string, unknown>, time: number) {
    if (input.madeAt !== undefined || input.ids !== undefined) fail('材料と同意を確認してください。');
    if (!['typed', 'transcript', 'conversation'].includes(input.kind as string) || input.consent !== true ||
      typeof input.body !== 'string' || (input.onlyOwner !== undefined && typeof input.onlyOwner !== 'boolean')) fail('材料と同意を確認してください。');
    const body = input.body as string;
    const parts = body.split(/\r?\n/u);
    if (!body.trim() || length(body) > L.sourceChars || parts.length > L.sourceLines || parts.some((line) => length(line) > L.lineChars)) fail('材料が長すぎます。');
    // 会話の書き出しと書き起こしは、前の日の物かもしれない。日時が無い物を今日の言葉にすると、古い考えが新しい考えに勝つので、断る。
    if (input.recordedAt == null && input.kind !== 'typed') fail('話した日時を入れてください。');
    const recordedAt = input.recordedAt ?? time;
    if (typeof recordedAt !== 'number' || !Number.isSafeInteger(recordedAt) || recordedAt < 0 || recordedAt > time + 300_000) fail('記録した時刻を確認してください。');
    const kind = input.kind as BunshinSourceKind;
    const given = input.givenKind;
    if (given !== undefined && (kind !== 'typed' || !bunshinKinds.includes(given as BunshinStatementKind) || !bunshinQuoteAllowed(body.trim()))) fail('言葉の種類と長さを確認してください。');
    const audience = await audienceOf(input.audience ?? [], owner, time);
    const hash = await sha256Hex(body);
    const repeated = async () => await store.matchingSource(owner, hash);
    const previous = await repeated();
    if (previous) return { ...sourceView(previous), state: 'duplicate' as const };
    if (await store.liveCount(owner) >= L.statementsPerOwner) fail('言葉がいっぱいです。使わない言葉を取り下げてください。', 409);
    const settings = await store.owner(owner);
    if (!settings || settings.state === 'frozen') return changed();
    const { lines, dropped } = bunshinParseLines(body, kind === 'typed' || input.onlyOwner === true);
    const id = uuid();
    const added = await store.atomic([{ table: 'sources', fields: {
      id, owner_id: owner, kind, given_kind: (given as BunshinStatementKind | undefined) ?? null, body_sha256: hash,
      body_cipher: await cipher.seal(owner, 'source:' + id, { lines, typed: given === undefined ? null : body.trim() }),
      audience, consent: 1, recorded_at: recordedAt as number, received_at: time, state: 'pending', dropped_lines: dropped,
    } }, ...(kind === 'conversation' ? [{ table: 'source_speakers' as const, fields: { source_id: id, speakers: bunshinSpeakerCount(body) } }] : [])], [{ table: 'owners', where: { owner_id: owner, revision: settings.revision } }]);
    if (!added) {
      const duplicate = await repeated();
      if (duplicate) return { ...sourceView(duplicate), state: 'duplicate' as const };
      changed();
    }
    const row = await store.source(id, owner);
    if (!row) return notFound();
    if (lines.reduce((total, line) => total + length(line.text), 0) <= L.syncChars) {
      await takeSource(id, owner);
      await compareNew(owner, time).catch(() => undefined);
    }
    return sourceView((await store.source(id, owner)) ?? row);
  }

  async function statementEdit(owner: string, input: Record<string, unknown>, time: number) {
    const row = await store.statement(asId(input.statementId), owner);
    if (!row) return notFound();
    if (row.revision !== input.revision || !row.text_cipher) return changed();
    const point = await store.point(row.id, owner);
    let fields: BunshinPut['fields'];
    switch (input.op) {
      case 'confirm':
        if (row.state !== 'candidate') return changed();
        fields = { state: 'new' }; break; // 言った人を確かめただけなので、新しさは言った日から数える（R-noah-proxy-11）。
      case 'reject':
        // 辞書の言葉は、確かめた後でも「自分の言葉ではない」と言える。文を直す・消す口ではない。
        if (row.state !== 'candidate' && !point) return changed();
        fields = { state: 'rejected', text_cipher: null, other_id: null }; break;
      case 'withdraw':
        if (point) return fail('辞書から来た言葉は、辞書の側で直してください。', 409);
        fields = { state: 'withdrawn', text_cipher: null, other_id: null }; break;
      case 'share':
        if (input.allowPrivate !== undefined && typeof input.allowPrivate !== 'boolean') fail('見せる相手を確認してください。');
        fields = { audience: await audienceOf(input.audience, owner, time), private_forced: input.allowPrivate === true ? 0 : row.private_forced };
        if (fields.private_forced && fields.audience !== '[]') return changed();
        break;
      default: return fail('操作を確認してください。');
    }
    const related = row.state === 'held' && (input.op === 'withdraw' || input.op === 'reject') && row.other_id ? await store.statement(row.other_id, owner) : null;
    const puts = [updateStatement(row, time, fields)];
    if (point && (input.op === 'confirm' || input.op === 'reject')) puts.push({ table: 'statement_points', where: { statement_id: row.id, owner_id: owner },
      fields: input.op === 'confirm' ? { speaker: 'owner', updated_at: time } : { speaker: 'other', reading_cipher: null, updated_at: time } });
    const guards = [{ table: 'statements' as const, where: statementGuard(row) }];
    if (related?.state === 'held' && related.other_id === row.id) {
      puts.push(updateStatement(related, time, { state: 'new', other_id: null }));
      guards.push({ table: 'statements', where: statementGuard(related) });
    }
    if (!await store.atomic(puts, guards)) return changed();
    if (input.op === 'confirm' || related) await compareNew(owner, time).catch(() => undefined);
  }

  async function checkAnswer(owner: string, input: Record<string, unknown>, time: number) {
    const check = await store.check(owner);
    if (!check || check.id !== asId(input.checkId)) return notFound();
    if (check.revision !== input.revision) return changed();
    const row = await store.statement(check.statement_id, owner);
    const other = check.other_id ? await store.statement(check.other_id, owner) : null;
    if (!row || (check.kind === 'conflict' && (!other || row.state !== 'held' || other.state !== 'held'
      || row.other_id !== other.id || other.other_id !== row.id))) return changed();
    const answer = input.answer;
    const accepted = check.kind === 'aging' ? ['same', 'gone'] : ['new', 'old', 'neither'];
    if (typeof answer !== 'string' || !accepted.includes(answer)) return fail('答えを確認してください。');
    if (check.kind === 'aging' && row.state !== 'active') return changed();
    const active = (item: BunshinStatement) => updateStatement(item, time, { state: 'active', confirmed_at: time, usable_at: time, other_id: null });
    // 辞書から来た言葉は、ここで文を消さない。使わない印だけを付ける（文を直す・消すのは辞書の側）。
    const listed = new Set((await store.points(owner)).map(({ statement_id }) => statement_id));
    const discard = (item: BunshinStatement, replaced: boolean, keep = replaced || listed.has(item.id)) => updateStatement(item, time, { state: keep ? 'superseded' : 'withdrawn', other_id: null, text_cipher: keep ? item.text_cipher : null });
    const puts: BunshinPut[] = [active(row)];
    if (check.kind === 'aging' && answer === 'gone') puts[0] = discard(row, false);
    if (other) {
      puts[0] = answer === 'new' ? active(row) : discard(row, answer === 'old');
      puts.push(answer === 'old' ? active(other) : discard(other, answer === 'new'));
    }
    puts.push({ table: 'checks', where: checkGuard(check), fields: { state: 'answered', answer, answered_at: time, revision: check.revision + 1 } });
    const guards = [{ table: 'checks' as const, where: checkGuard(check) },
      ...[row, ...(other ? [other] : [])].map((item) => ({ table: 'statements' as const, where: statementGuard(item) }))];
    if (!await store.atomic(puts, guards)) return changed();
  }

  function labelOf(value: unknown) {
    const label = typeof value === 'string' ? value.trim() : '';
    if (!label || length(label) > L.labelChars) fail('呼び名を確認してください。');
    return label;
  }

  async function invitation(owner: string, input: Record<string, unknown>, time: number) {
    const label = labelOf(input.label);
    const id = uuid(), code = newCode();
    if (!/^[0-9a-f]{32}$/.test(code)) throw new Error('Invalid invitation generator');
    const added = await store.invite({
      id, owner_id: owner, state: 'invited', invite_sha256: await sha256Hex(code), invited_at: time, expires_at: time + L.inviteTtlMs,
      owner_label_cipher: await cipher.seal(owner, 'label:' + id, label),
    }, owner, time);
    if (!added) return changed();
    return code;
  }

  async function acceptPair(asker: string, input: Record<string, unknown>, time: number) {
    if (typeof input.code !== 'string' || !/^[0-9a-f]{32}$/.test(input.code)) return missingInvite();
    const label = labelOf(input.label);
    await shadow.notifyRevoked(await store.expirePairs(time));
    const hash = await sha256Hex(input.code);
    const pair = await store.issuedInvite(hash, time);
    if (!pair) return missingInvite();
    if (pair.owner_id === asker) return fail('自分の招待は使えません。');
    const owner = await store.owner(pair.owner_id);
    if (!owner || owner.state === 'frozen') return missingInvite();
    if (await store.activePair(pair.owner_id, asker, time)) return changed();
    const where = { id: pair.id, owner_id: pair.owner_id, revision: pair.revision, invite_sha256: hash };
    const added = await store.atomic([{ table: 'pairs', where, fields: {
      state: 'active', asker_id: asker, accepted_at: time, expires_at: time + L.pairTtlMs, invite_sha256: null,
      asker_label_cipher: await cipher.seal(asker, 'label:' + pair.id, label), revision: pair.revision + 1,
    } }], [{ table: 'pairs', where }, { table: 'owners', where: { owner_id: owner.owner_id, revision: owner.revision } }]);
    if (!added) {
      if (await store.activePair(pair.owner_id, asker, time) && await store.issuedInvite(hash, time)) return changed();
      return missingInvite();
    }
  }

  async function endPair(owner: string, input: Record<string, unknown>, time: number) {
    const pair = await store.pair(asId(input.pairId), owner);
    if (!pair) return notFound();
    if (pair.revision !== input.revision || pair.state === 'ended' || pair.expires_at <= time) return changed();
    const revoked = await store.endPair(pair, owner, time);
    if (!revoked) return changed();
    await shadow.notifyRevoked(revoked);
  }

  async function ownerSettings(row: BunshinOwner, action: string, input: Record<string, unknown>, time: number) {
    if (row.revision !== input.revision || row.state === 'frozen') return changed();
    const where = { owner_id: row.owner_id, revision: row.revision };
    const fields: BunshinPut['fields'] = { revision: row.revision + 1, updated_at: time };
    if (action === 'settings') {
      if (input.minRate !== undefined) {
        if (typeof input.minRate !== 'number' || !Number.isInteger(input.minRate) || input.minRate < L.minRateFloor || input.minRate > 100) return fail('当たりの線を確認してください。');
        fields.min_rate = input.minRate;
      }
      if (input.answerDecided !== undefined) {
        if (typeof input.answerDecided !== 'boolean') return fail('段階を確認してください。');
        if (input.answerDecided && !answerOpen) return changed();
        fields.answer_decided = Number(input.answerDecided);
        if (!input.answerDecided) fields.answer_provisional = 0;
      }
      if (input.answerProvisional !== undefined) {
        if (typeof input.answerProvisional !== 'boolean') return fail('段階を確認してください。');
        if (input.answerProvisional && (!provisionalOpen || (fields.answer_decided ?? row.answer_decided) !== 1)) return changed();
        fields.answer_provisional = Number(input.answerProvisional);
      }
      if (input.revokeWindowMs !== undefined) {
        const duration = input.revokeWindowMs;
        if (typeof duration !== 'number' || duration < L.revokeWindowMinMs || duration > L.revokeWindowMaxMs || duration % L.revokeWindowMinMs !== 0) {
          return fail('取り消しの時間を確認してください。');
        }
        fields.revoke_window_ms = duration;
      }
      if (Object.keys(fields).length === 2) return fail('設定する項目を確認してください。');
    } else if (action === 'rest') {
      fields.state = 'resting'; fields.rest_reason = 'owner';
    } else {
      fields.state = 'on'; fields.rest_reason = null; fields.last_seen_at = time;
    }
    if (!await store.atomic([{ table: 'owners', where, fields }], [{ table: 'owners', where }])) return changed();
  }

  async function gateChange(row: BunshinOwner, input: Record<string, unknown>, time: number) {
    const which = input.which;
    if ((which !== 'decided' && which !== 'provisional') || typeof input.open !== 'boolean' ||
      !(which === 'decided' ? bunshinGateTopics : bunshinProvisionalTopics).some((topic) => topic === input.topic)) {
      return fail('種類と段階を確認してください。');
    }
    const early = input.early === true;
    if (input.early !== undefined && (!early || which !== 'provisional' || !input.open)) return fail('種類と段階を確認してください。');
    const topic = input.topic as BunshinGateTopic;
    const gate = await store.gate(row.owner_id, topic);
    if ((gate?.revision ?? 0) !== input.revision) return changed();
    const available = which === 'decided' ? answerOpen : provisionalOpen;
    const needed = which === 'decided' ? L.samplesDecided : L.samplesProvisional;
    const opening = which === 'provisional' ? await store.opening(row.owner_id, topic) : null;
    if (early) {
      if (!bunshinCanOpenEarly({ topic, setting: provisionalOpen, owner: row.answer_decided === 1 && row.answer_provisional === 1, gate, opening })) return changed();
    } else if (input.open && (!available || !bunshinCanOpen(bunshinRate(await store.rating(row.owner_id, topic, which)), row.min_rate, needed))) {
      return fail('当たりの線に届いていません。', 409);
    }
    const ownerGuard = { table: 'owners' as const, where: { owner_id: row.owner_id, revision: row.revision } };
    // 自動で閉じた印は、本人が閉じ直しても残す（消すと、初めから開ける道が通ってしまう）。割合で開けた時だけ消える。
    const autoReason = which === 'provisional' && gate?.provisional_closed_reason !== 'owner' ? gate?.provisional_closed_reason : null;
    const fields = { [which + '_open']: Number(input.open), [which + '_closed_reason']: input.open ? null : autoReason ?? 'owner', updated_at: time };
    const where = gate && { owner_id: row.owner_id, topic, revision: gate.revision };
    const put: BunshinPut = where ? { table: 'gates', where, fields: { ...fields, revision: where.revision + 1 } }
      : { table: 'gates', fields: { ...fields, owner_id: row.owner_id, topic } };
    const puts = [put], guards: NonNullable<Parameters<typeof store.atomic>[1]> = where ? [ownerGuard, { table: 'gates', where }] : [ownerGuard];
    // 開けた理由。閉じた時は変えない（閉じている間は使わない）。割合で開けた時は、初めから開けた印を消す。
    if (early || (input.open && bunshinOpenedEarly(opening))) {
      const reason = { opened_by: early ? 'owner_early' : 'rate', opened_at: time };
      const openingWhere = opening && { owner_id: row.owner_id, topic, opened_by: opening.opened_by };
      if (openingWhere) guards.push({ table: 'gate_openings', where: openingWhere });
      puts.push(openingWhere ? { table: 'gate_openings', where: openingWhere, fields: reason }
        : { table: 'gate_openings', fields: { ...reason, owner_id: row.owner_id, topic } });
    }
    if (!await store.atomic(puts, guards)) return changed();
  }

  async function changeStop(operator: string, action: 'freeze' | 'unfreeze', input: Record<string, unknown>, time: number) {
    if (!await deps.isOperator(operator) || typeof input.ownerScope !== 'string' || !input.ownerScope) return notFound();
    let after = '';
    for (;;) {
      const rows = await store.ownerPage(after);
      for (const row of rows) {
        if (await ownerScopeFor(row.owner_id) !== input.ownerScope) continue;
        if (row.revision !== input.revision || (action === 'freeze') === (row.state === 'frozen')) return changed();
        const where = { owner_id: row.owner_id, revision: row.revision };
        const frozen = action === 'freeze';
        if (!await store.atomic([{ table: 'owners', where, fields: {
          state: frozen ? 'frozen' : 'resting', rest_reason: frozen ? null : 'owner', revision: row.revision + 1, updated_at: time,
        } }], [{ table: 'owners', where }])) return changed();
        return;
      }
      if (rows.length < 200) return notFound();
      after = rows[rows.length - 1].owner_id;
    }
  }

  async function handle(request: Request) {
    try {
      if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      const owner = await deps.authenticate(request);
      const scope = await ownerScopeFor(owner);
      const time = now();
      if (request.method === 'GET') {
        await shadow.settle(time, owner);
        const settings = await store.owner(owner);
        if (settings) {
          await store.seen(owner, time);
          if (settings.state !== 'frozen') await checkNext(owner, time, true);
        }
        return json(await view(owner, scope, time));
      }
      if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') fail('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== scope) fail('アカウントが変わりました。', 409);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) fail('JSONを送ってください。', 415);
      const body: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, L.bodyBytes)));
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('入力を確認してください。');
      const input = body as Record<string, unknown>;
      const action = input.action as keyof typeof keys;
      if (typeof action !== 'string' || !Object.hasOwn(keys, action) ||
        Object.keys(input).some((key) => key !== 'action' && !(keys[action] as readonly string[]).includes(key))) return fail('操作と項目を確認してください。');
      let inviteCode: string | undefined;
      let result: Awaited<ReturnType<typeof ingest>> | Awaited<ReturnType<typeof ingestPoints>> | undefined;
      let asked: Awaited<ReturnType<typeof shadow.ask>> | undefined;
      if (action === 'ask') asked = await shadow.ask(owner, asId(input.pairId), input, time);
      else if (action === 'verdict') await shadow.verdict(owner, asId(input.questionId), input, time);
      else if (action === 'undo') await shadow.undo(owner, asId(input.questionId), input, time);
      else if (action === 'withdraw') await shadow.withdraw(owner, asId(input.questionId), input.revision, time);
      else if (action === 'freeze' || action === 'unfreeze') await changeStop(owner, action, input, time);
      else if (action === 'accept') await acceptPair(owner, input, time);
      else if (action === 'pair.end') await endPair(owner, input, time);
      else if (action === 'create') {
        if (input.consent !== true) return fail('同意を確認してください。');
        if (!await store.atomic([{ table: 'owners', fields: {
          owner_id: owner, state: 'on', consent_version: NOAH_BUNSHIN_CONSENT_VERSION, consented_at: time,
          last_seen_at: time, created_at: time, updated_at: time,
        } }])) return changed();
      } else {
        const state = await store.owner(owner);
        if (!state) return notFound();
        if (state.state === 'frozen') return changed();
        switch (action) {
          case 'invite': inviteCode = await invitation(owner, input, time); break;
          case 'ingest': result = input.points === undefined ? await ingest(owner, input, time) : await ingestPoints(state, input, time); break;
          case 'statement.batch':
            await points.settle(state, input, time);
            await compareNew(owner, time).catch(() => undefined);
            break;
          case 'statement.set': await statementEdit(owner, input, time); break;
          case 'check.answer': await checkAnswer(owner, input, time); break;
          case 'check.next': await checkNext(owner, time, false); break;
          case 'gate': await gateChange(state, input, time); break;
          case 'seen': {
            if (!Array.isArray(input.questionIds) || input.questionIds.length > L.listRows) return fail('質問を確認してください。');
            const ids = [...new Set(input.questionIds.map(asId))];
            if (ids.length) await store.seeGiven(owner, ids, time);
            break;
          }
          case 'panic': {
            if (state.revision !== input.revision) return changed();
            const revoked = await store.panic(owner, state.revision, time);
            if (!revoked) return changed();
            await shadow.notifyRevoked(revoked);
            break;
          }
          default: await ownerSettings(state, action, input, time);
        }
      }
      return json({ ...await view(owner, scope, time), ...(inviteCode ? { inviteCode } : {}), ...(result ? { ingest: result } : {}), ...(asked ? { asked } : {}) });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力を確認してください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
      return json({ error: '読み書きできませんでした。' }, 503);
    }
  }

  async function tick() {
    const time = now();
    const [revoked, rested] = await Promise.allSettled([store.expirePairs(time), store.restIdle(time), store.expireQuestions(time)]);
    if (revoked.status === 'fulfilled') await shadow.notifyRevoked(revoked.value);
    await shadow.settle(time).catch(() => undefined);
    if (rested.status === 'fulfilled') await Promise.allSettled(rested.value.map(({ owner_id }) =>
      Promise.resolve().then(() => notify(owner_id, 'bunshin-idle:' + dayOf(time)))));
    let processed = 0;
    const budget: BunshinBudgetTurn = { out: !generate };
    const takeDue = async (givenOnly: boolean) => {
      for (const { id, owner_id } of await store.due(now(), givenOnly)) {
        if (now() - time >= INTAKE.sourcesMs || (budget.out && !givenOnly)) break;
        const done = await takeSource(id, owner_id, budget).catch(() => false);
        if (done) processed++;
      }
    };
    if (!budget.out) await takeDue(false);
    if (budget.out) await takeDue(true); // 枠が無い回は、種類つき（モデルが要らない）の材料だけを取り直して進める。
    for (const { owner_id, waiting } of await store.newOwners()) {
      if (now() - time >= INTAKE.compareMs) break;
      const compared = await compareNew(owner_id, now(), budget).then(() => true, () => false);
      // 1 回で全員を見られない時と、失敗した時だけ、残った人を後ろへ回す（全員を見られる時は書かない）。
      if (!compared || waiting > INTAKE.tickMax) await store.passNew(owner_id, now()).catch(() => false);
    }
    return { processed };
  }
  return { open: true, handle, tick };
}
