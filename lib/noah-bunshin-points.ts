// 発言の辞書の写し（W-noah-proxy-3、R-noah-proxy-10）。正本は辞書。ここは、渡された論点に写しを合わせるだけで、文を書きかえる口は持たない。
import { NoahAgentError } from './noah-agent-upload.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import type { BunshinOwner, BunshinPointRow, BunshinPut, BunshinStatement, NoahBunshinStore } from './noah-bunshin-store.ts';
import {
  bunshinOverlap, bunshinPointAllowed, bunshinPointKinds, bunshinPointTime, bunshinPrivate, NOAH_BUNSHIN_LIMITS as L, NOAH_BUNSHIN_POINTS as P,
  type BunshinPoint,
} from './noah-bunshin.ts';

const pointKeys = ['id', 'date', 'speaker', 'kind', 'quote', 'reading', 'replaces', 'chat'];
const live = new Set(['candidate', 'new', 'active', 'held']);
const fail = (message: string, status = 400): never => { throw new NoahAgentError(message, status); };
const changed = () => fail('記録が変わりました。読み直してください。', 409);
const wrong = () => fail('辞書のファイルを確認してください。');
const isId = (value: unknown): value is string => typeof value === 'string' && /^[^\s\p{C}]{1,100}$/u.test(value);
const isIds = (value: unknown, max: number): value is string[] =>
  Array.isArray(value) && value.length <= max && value.every(isId) && new Set(value).size === value.length;

function readPoint(value: unknown, ids: Set<string>, now: number): BunshinPoint & { saidAt: number } {
  const row = value as Record<string, unknown> | null;
  // 話し手が N（本人が打った）でない物と、知らない欄（private など）がある物は、受け取らない。
  if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some((key) => !pointKeys.includes(key)) ||
    !isId(row.id) || !ids.has(row.id) || row.speaker !== 'N' || typeof row.kind !== 'string' || !Object.hasOwn(bunshinPointKinds, row.kind) ||
    typeof row.quote !== 'string' || row.quote !== row.quote.trim() || !bunshinPointAllowed(row.quote) ||
    !(row.reading === null || (typeof row.reading === 'string' && Array.from(row.reading).length <= P.readingChars)) ||
    !isIds(row.replaces, 20) || !(row.chat === null || isId(row.chat))) return wrong();
  const saidAt = typeof row.date === 'string' ? bunshinPointTime(row.date) : null;
  if (saidAt === null || saidAt > now) return wrong();
  return { ...row as BunshinPoint, saidAt };
}

export function createBunshinPoints(deps: { store: NoahBunshinStore; cipher: NoahSnsCipher; uuid: () => string }) {
  const { store, cipher, uuid } = deps;
  const readingAad = (id: string) => 'reading:' + id;
  const textOf = (row: BunshinStatement) => row.text_cipher
    ? cipher.open<string>(row.owner_id, 'statement:' + row.id, row.text_cipher) : Promise.resolve('');
  const readingOf = (row: BunshinPointRow | undefined) => row?.reading_cipher
    ? cipher.open<string>(row.owner_id, readingAad(row.statement_id), row.reading_cipher) : Promise.resolve(null);

  /** 渡された論点に、写しを合わせる。ids は、今の辞書から渡す番号の全部。ids に無い番号は、写しでも使わなくなる。 */
  async function sync(settings: BunshinOwner, input: Record<string, unknown>, audience: string, now: number) {
    const owner = settings.owner_id;
    const { madeAt, ids, points } = input;
    if (typeof madeAt !== 'number' || !Number.isSafeInteger(madeAt) || madeAt < 0 || madeAt > now + 300_000 ||
      !isIds(ids, L.statementsPerOwner) || !Array.isArray(points) || points.length > P.perRequest) return wrong();
    const allowed = new Set(ids);
    const given = points.map((point) => readPoint(point, allowed, now));
    if (new Set(given.map(({ id }) => id)).size !== given.length) return wrong();

    const removed = await store.keepPoints(owner, settings.revision, ids, madeAt, now);
    if (removed === null) {
      return (await store.points(owner)).some((row) => row.made_at > madeAt)
        ? fail('前に渡した辞書より古いファイルです。道具を流し直してください。', 409) : changed();
    }
    const known = new Map((await store.points(owner)).map((row) => [row.point_id, row]));
    const puts: BunshinPut[] = [];
    const guards: NonNullable<Parameters<typeof store.atomic>[1]> = [{ table: 'owners', where: { owner_id: owner, revision: settings.revision } }];
    const sources = new Map<string, { id: string; count: number; statements: number | null }>();
    let room = Math.max(0, L.statementsPerOwner - await store.liveCount(owner));
    let size = 0, added = 0, updated = 0, left = 0;

    // 材料の行は、会話 1 つに 1 つ（会話の印が無い時は、日付 1 つに 1 つ）。流し直しても増えない。
    async function sourceFor(point: BunshinPoint) {
      const hash = await sha256Hex('noah-bunshin-points\n' + (point.chat === null ? 'date:' + point.date : 'chat:' + point.chat));
      let source = sources.get(hash);
      if (!source) {
        const row = await store.matchingSource(owner, hash);
        source = { id: row?.id ?? uuid(), count: 0, statements: row?.statements ?? null };
        sources.set(hash, source);
      }
      source.count++;
      return source.id;
    }

    for (const point of given) {
      const row = known.get(point.id);
      if (row?.speaker === 'other') continue; // 本人が「ちがいます」と言った番号は、流し直しても戻さない。
      const before = row ? await store.statement(row.statement_id, owner) : null;
      if (row && !before) return changed();
      const { point: pointKind, statement: kind } = bunshinPointKinds[point.kind];
      const fields = { point_kind: pointKind, replaces: JSON.stringify(point.replaces), updated_at: now };
      if (row && before?.text_cipher && before.kind === kind && before.said_at === point.saidAt && await textOf(before) === point.quote) {
        const sameReading = await readingOf(row) === point.reading;
        if (sameReading && row.point_kind === pointKind && row.replaces === fields.replaces) continue;
        puts.push({ table: 'statement_points', where: { statement_id: row.statement_id, owner_id: owner }, fields: { ...fields,
          reading_cipher: point.reading === null ? null : await cipher.seal(owner, readingAad(row.statement_id), point.reading) } });
        updated++;
        continue;
      }
      // 文が変わった番号は、言葉の行を作り直す。前の文を根拠にした返事が、id を通して生き残らないように。
      const needsRoom = !before || !live.has(before.state);
      if (needsRoom && !room) {
        left++;
        // 入らなくても、前の文は残さない。
        if (before?.text_cipher) {
          guards.push({ table: 'statements', where: { id: before.id, owner_id: owner, revision: before.revision } });
          puts.push({ table: 'statements', where: { id: before.id, owner_id: owner }, fields: {
            state: 'withdrawn', text_cipher: null, other_id: null, updated_at: now, revision: before.revision + 1 } });
        }
        continue;
      }
      if (needsRoom) { room--; size++; }
      const id = uuid();
      const privateForced = Number(bunshinPrivate(point.quote));
      const reading = point.reading === null ? null : await cipher.seal(owner, readingAad(id), point.reading);
      if (before) {
        guards.push({ table: 'statements', where: { id: before.id, owner_id: owner, revision: before.revision } });
        puts.push({ table: 'statements', where: { id: before.id, owner_id: owner }, fields: {
          state: 'withdrawn', text_cipher: null, other_id: null, updated_at: now, revision: before.revision + 1 } });
        const other = before.state === 'held' && before.other_id ? await store.statement(before.other_id, owner) : null;
        if (other?.state === 'held' && other.other_id === before.id) {
          guards.push({ table: 'statements', where: { id: other.id, owner_id: owner, revision: other.revision } });
          puts.push({ table: 'statements', where: { id: other.id, owner_id: owner }, fields: {
            state: 'new', other_id: null, updated_at: now, revision: other.revision + 1 } });
        }
      }
      puts.push({ table: 'statements', fields: {
        id, owner_id: owner, source_id: await sourceFor(point), kind, text_cipher: await cipher.seal(owner, 'statement:' + id, point.quote),
        said_at: point.saidAt, state: row?.speaker === 'owner' ? 'new' : 'candidate', created_at: now, updated_at: now,
        audience: privateForced ? '[]' : before?.audience ?? audience, private_forced: privateForced,
      } });
      puts.push(row ? { table: 'statement_points', where: { statement_id: row.statement_id, owner_id: owner }, fields: { ...fields, statement_id: id, reading_cipher: reading } }
        : { table: 'statement_points', fields: { ...fields, statement_id: id, owner_id: owner, point_id: point.id, reading_cipher: reading, made_at: madeAt } });
      if (before && before.state !== 'withdrawn') updated++; else added++;
    }
    for (const [hash, source] of sources) {
      const receipt = { state: 'done', received_at: now, processed_at: now, statements: (source.statements ?? 0) + source.count };
      puts.push(source.statements === null
        ? { table: 'sources', fields: { ...receipt, id: source.id, owner_id: owner, kind: 'conversation', body_sha256: hash, audience, consent: 1, recorded_at: now } }
        : { table: 'sources', where: { id: source.id, owner_id: owner, statements: source.statements }, fields: receipt });
    }
    if (puts.length && !await store.atomic(puts, guards, store.remaining(owner, size))) return changed();
    return { state: 'done' as const, statements: added, droppedLines: 0, points: { added, updated, removed, left } };
  }

  /** 辞書どうしの関係は、辞書が決める。だから、辞書でない言葉と近くない物は、モデルで比べずに、まとめて使えるようにする。 */
  async function activate(owner: string, now: number) {
    const rows = await store.statements(owner);
    if (!rows.some(({ state }) => state === 'new')) return;
    const points = new Set((await store.points(owner)).map(({ statement_id }) => statement_id));
    const fresh = rows.filter(({ id, state }) => state === 'new' && points.has(id));
    if (!fresh.length) return;
    const others = await Promise.all(rows.filter(({ id, state }) => state !== 'candidate' && !points.has(id)).map(textOf));
    const texts = await Promise.all(fresh.map(textOf));
    const ready = fresh.filter((_, index) => others.every((text) => bunshinOverlap(texts[index], text) < L.overlapMin));
    if (ready.length) await store.activate(owner, ready.map(({ id }) => id), now, store.consistent(owner, rows));
  }

  /** 「私の言葉です」を、1 回でまとめて受ける。外した物は「ちがいます」になる。 */
  async function settle(settings: BunshinOwner, input: Record<string, unknown>, now: number) {
    const list = (value: unknown) => Array.isArray(value) && value.length <= L.statementsPerOwner && value.every((item) => {
      const row = item as { id?: unknown; revision?: unknown } | null;
      return row && typeof row === 'object' && isId(row.id) && Number.isSafeInteger(row.revision) && Object.keys(row).length === 2;
    }) ? value as { id: string; revision: number }[] : fail('言葉を確認してください。');
    const confirm = list(input.confirm), reject = list(input.reject);
    const ids = [...confirm, ...reject].map(({ id }) => id);
    if (!ids.length || new Set(ids).size !== ids.length) return fail('言葉を確認してください。');
    if (!await store.settleCandidates(settings.owner_id, settings.revision, confirm, reject, now)) return changed();
  }

  return { sync, activate, settle, readingOf };
}
