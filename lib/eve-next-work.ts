// Only this decision step can select a new job. Neither free text nor the
// model can change an ID, assignment, output, acceptance rule or permission.
export type EveWork = {
  id: string;
  description: string;
  owner: string;
  input: string;
  output: string;
  acceptance: string;
  reason?: string;
  /** 目的の合格の条件のうち、この仕事が受け持つ物（EveWorkBatch.acceptance の言葉のまま）。 */
  conditions?: string[];
  /** 前回の結果の文。資料として見せるだけで、担当・渡す物・成果物・合格条件を変えない。 */
  note?: string;
};

/**
 * 前回の結果。`work` は頼んだ時の控えを、プログラムが入れる。`missing` と `next` は、確かめた側が書いた文（資料）。
 */
export type EveWorkResult = {
  /** 頼んだ時の目的。今の目的と違う結果は、達成と直しに数えない（番号は使い済みのまま）。 */
  goal: string;
  work: EveWork;
  state: 'accepted' | 'rejected' | 'unknown';
  /** 同じ実行の原本が持つ単調増加の版。受信時刻や配列の添字は渡さない。 */
  revision?: number;
  missing?: string[];
  next?: string;
};

/** A checked result identifies the original proposal. Its assignment comes from the saved copy. */
export type EveWorkReport = Pick<EveWorkResult, 'state' | 'missing' | 'next'> & { id: string; revision: number };

export type EveWorkBatch = {
  goal: string;
  incoming: EveWork[];
  active: string[];
  done: string[];
  /** 目的の合格の条件。全部が accepted になったら `achieved` で止まる。無い時は、達成を測らない。 */
  acceptance?: string[];
  /** 前回までの結果。版の無い履歴は、実行結果の古い順で渡す。 */
  results?: EveWorkResult[];
};

export const EVE_RESULT_NOTE_CHARS = 400;
const CUT = '…（ここまで。400字で切った）';

function field(value: unknown, limit = 400): string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit ||
    /\p{Cc}/u.test(value)) throw Error('仕事の入力を確認してください');
  return value.trim();
}

// 新着の番号は 150 字まで。直し・照会の番号は、その後ろに印が付く。
const workId = (id: string, limit = 190) => field(id, limit);
const FIX = /#fix:(\d{1,6})$/u, ASK = /#ask:1$/u;
const lineage = (id: string) => id.replace(ASK, '').replace(FIX, '');

export function workGoal(batch: Pick<EveWorkBatch, 'goal' | 'acceptance'>) {
  const goal = field(batch.goal);
  if (batch.acceptance !== undefined && !Array.isArray(batch.acceptance)) throw Error('合格の条件は一覧で必要です');
  const acceptance = [...new Set((batch.acceptance ?? []).map(c => field(c)))];
  if (acceptance.length) field(acceptance.join('／'));
  return { goal, acceptance };
}

export function readWorkReport(value: unknown): EveWorkReport {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('検収記録の形式を確認してください');
  const report = value as EveWorkReport;
  if (Object.keys(report).some(key => !['id', 'revision', 'state', 'missing', 'next'].includes(key)) ||
      !Number.isSafeInteger(report.revision) || report.revision < 1 || !['accepted', 'rejected', 'unknown'].includes(report.state) ||
      (report.missing !== undefined && (report.state !== 'rejected' || !Array.isArray(report.missing) || report.missing.length > 12)) ||
      (report.next !== undefined && (typeof report.next !== 'string' || report.next.length > EVE_RESULT_NOTE_CHARS))) {
    throw Error('検収記録の形式を確認してください');
  }
  const missing = [...new Set((report.missing ?? []).map(c => field(c)))].sort();
  return { id: workId(report.id), revision: report.revision, state: report.state,
    ...(missing.length ? { missing } : {}), ...(report.next === undefined ? {} : { next: report.next }) };
}

/** 結果の文を、1 行の資料にする。長い時は切り、切った印を付ける（印も入れて 400 字まで）。 */
export function resultNote(parts: readonly unknown[]): string {
  const text = parts.filter(part => typeof part === 'string').join(' ')
    .replace(/\p{Cc}+/gu, ' ').trim();
  if (text.length <= EVE_RESULT_NOTE_CHARS) return text;
  // 文字（サロゲートの組）の途中で切らない。
  return text.slice(0, EVE_RESULT_NOTE_CHARS - CUT.length).replace(/[\uD800-\uDBFF]$/u, '') + CUT;
}
const clip = (text: string) => text.length <= 400 ? text
  : text.slice(0, 399).replace(/[\uD800-\uDBFF]$/u, '') + '…';

/** 決まった欄だけから作り直す（足された欄は写さない）。 */
function cleanWork(item: EveWork, id: string, goalConditions: readonly string[]): EveWork {
  if (item.conditions !== undefined && (!Array.isArray(item.conditions) || !item.conditions.length ||
      item.conditions.some(c => !goalConditions.includes(c)))) throw Error('仕事の合格条件が目的の条件にありません');
  return {
    id, description: field(item.description), owner: field(item.owner),
    input: field(item.input), output: field(item.output), acceptance: field(item.acceptance),
    ...(item.reason === undefined ? {} : { reason: field(item.reason) }),
    ...(item.conditions === undefined ? {} : { conditions: [...new Set(item.conditions)] }),
  };
}

type WorkReading = { goal: string; work: EveWork; state: EveWorkResult['state']; missing: string[]; note: string };
type WorkHistoryEntry = {
  revision: number | undefined;
  reading: WorkReading;
  /** 同じ版の照合では、表示用に切る前の結果を比べる。 */
  details: { missing: string[]; next: string | null };
};

const readingContents = ({ reading, details }: WorkHistoryEntry) => JSON.stringify([reading, details]);

function newestReading(history: WorkHistoryEntry[]): WorkReading | undefined {
  // 旧来の呼出側は、版の無い履歴を原本の古い順で渡す。
  let newest: WorkHistoryEntry | undefined;
  for (const entry of history) {
    if (entry.revision !== undefined && (newest?.revision === undefined || entry.revision > newest.revision)) newest = entry;
  }
  if (!newest) return history.at(-1)?.reading;
  const candidate = readingContents(newest);
  const revision = newest.revision;
  // 版なしの記録を含む時も、内容を照合できれば同じ結果として扱う。
  return history.some(entry => (entry.revision === undefined || entry.revision === revision)
    && readingContents(entry) !== candidate) ? undefined : newest.reading;
}

/** 前回の結果から、使い済みの番号・達成したか・直しと照会の仕事を出す。 */
function readResults(goal: string, acceptance: readonly string[], raw: readonly EveWorkResult[]) {
  const histories = new Map<string, WorkHistoryEntry[]>();
  for (const result of raw) {
    if (!result || typeof result !== 'object' || !['accepted', 'rejected', 'unknown'].includes(result.state) ||
        (result.missing !== undefined && !Array.isArray(result.missing)) ||
        (result.revision !== undefined && (!Number.isSafeInteger(result.revision) || result.revision < 1))) throw Error('前回の結果の形式を確認してください');
    const id = workId(result.work.id), resultGoal = field(result.goal);
    // 前の目的の控えの条件は、今の目的の条件に無くてよい（番号だけを使う）。
    const work = cleanWork(result.work, id, resultGoal === goal ? acceptance : result.work.conditions ?? []);
    const own = work.conditions ?? (acceptance.includes(work.acceptance) ? [work.acceptance] : []);
    if (own.length) work.conditions = own;
    const known = own.filter(c => result.missing?.includes(c));
    const other = (result.missing ?? []).filter(c => !own.includes(c));
    const history = histories.get(id) ?? [];
    history.push({
      revision: result.revision,
      reading: { goal: resultGoal, work, state: result.state,
        // 受け持ちの条件と結び付かない「足りない」は、条件を作り替えず、受け持ちの全部をやり直す。
        missing: known.length ? known : own, note: resultNote([...other, result.next]) },
      details: { missing: (result.missing ?? []).filter(value => typeof value === 'string'),
        next: typeof result.next === 'string' ? result.next : null },
    });
    histories.delete(id);
    histories.set(id, history);
  }
  const unconfirmed = new Set<string>();
  const latest = new Map<string, WorkReading>();
  for (const [id, history] of histories) {
    if (ASK.test(id)) continue; // 照会の後は、元の仕事の結果を入れ直す。
    const result = newestReading(history);
    if (result) latest.set(id, result);
    else if (history.some(entry => entry.reading.goal === goal)) unconfirmed.add(lineage(id));
  }
  const outcomes = new Map<string, Map<string, { round: number; passed: boolean }>>();
  const follow: EveWork[] = [];
  for (const [id, result] of latest) {
    const { goal: resultGoal, work, state, missing, note } = result;
    const baseId = lineage(id);
    if (resultGoal !== goal || unconfirmed.has(baseId)) continue;
    const completedRound = Number(FIX.exec(id)?.[1] ?? 0);
    for (const condition of work.conditions ?? []) {
      const passed = state === 'accepted' || (state === 'rejected' && !missing.includes(condition));
      const byWork = outcomes.get(condition) ?? new Map<string, { round: number; passed: boolean }>();
      const prior = byWork.get(baseId);
      // 同じ仕事の直しは、該当する条件だけを更新する。別の仕事の矛盾は、配列の順で解決しない。
      if (!prior || completedRound > prior.round || (completedRound === prior.round && !passed)) byWork.set(baseId, { round: completedRound, passed });
      outcomes.set(condition, byWork);
    }
    if (state === 'accepted') continue;
    const base = { owner: work.owner, input: work.input, ...(note ? { note } : {}) };
    if (state === 'unknown') follow.push({ ...base, id: id + '#ask:1',
      description: clip('結果を照会する（作り直さない）: ' + work.description), output: '前回の仕事の状態（終わった・終わっていない・分からない）',
      acceptance: '前回の仕事の状態を記録で確かめる。同じ仕事をもう一度始めない。', reason: '前回の結果が分からない' });
    else if (completedRound < 999_999) {
      follow.push({ ...base, id: baseId + '#fix:' + (completedRound + 1),
        description: work.description, output: work.output,
        acceptance: missing.length ? field(missing.join('／')) : work.acceptance,
        ...(missing.length ? { conditions: missing } : {}), reason: '前回の結果で、合格の条件が足りなかった' });
    }
  }
  const met = new Set([...outcomes].filter(([, byWork]) => Array.from(byWork.values()).every(result => result.passed)).map(([condition]) => condition));
  return {
    used: [...histories.keys()], achieved: unconfirmed.size === 0 && acceptance.length > 0 && acceptance.every(c => met.has(c)),
    // 直した後の結果で満たした条件は、もう直さない。
    follow: follow.flatMap(work => {
      if (!work.conditions) return [work];
      const conditions = work.conditions.filter(c => !met.has(c));
      return conditions.length ? [{ ...work, conditions, acceptance: conditions.join('／') }] : [];
    }),
  };
}

/** Preserve the source priority. Validate the entire batch before selecting up to three. */
export function nextWork(batch: EveWorkBatch, seen: readonly string[] = []) {
  const { goal, acceptance } = workGoal(batch);
  if (![batch.incoming, batch.active, batch.done].every(Array.isArray))
    throw Error('新着・進行中・完了の一覧が必要です');
  if (batch.results !== undefined && !Array.isArray(batch.results)) throw Error('前回の結果は一覧で必要です');
  const previous = readResults(goal, acceptance, batch.results ?? []);
  const blocked = new Set([...batch.active, ...batch.done, ...seen, ...previous.used].map(id => workId(id)));
  const active = new Set(batch.active.map(id => lineage(id.trim())));
  const unique = new Map<string, EveWork>();
  for (const item of batch.incoming) {
    const id = workId(item.id, 150);
    // 直しと照会の番号は、元の実行記録から組み立てた候補だけに使う。
    if (blocked.has(id) || /#fix:\d+$/u.test(id) || ASK.test(id)) continue;
    const work = cleanWork(item, id, acceptance);
    const prior = unique.get(id);
    if (prior && JSON.stringify(prior) !== JSON.stringify(work))
      throw Error('同じ仕事の指定が食い違っています');
    unique.set(id, work);
  }
  if (previous.achieved) return { goal, candidates: [] as EveWork[], state: 'achieved' } as const;
  // 直しと照会を先に、新着を後に。元の仕事か、直しの続きが進行中の時は、直しを足さない。
  const follow = previous.follow.filter(work => !blocked.has(work.id) && !active.has(lineage(work.id)));
  const candidates = [...follow, ...unique.values()].slice(0, 3);
  return { goal, candidates, state: candidates.length ? 'review' : 'wait' } as const;
}

export type EveWakeEvent = { id: string; source: string; trigger?: 'new' };

/**
 * 「続けて任せる」の判断の門（モデルを使わない）。起きた出来事の中に、新しい仕事があるかだけを答える。
 * - `new`（新しい事があった時だけ）の予定の合図は、見に行くきっかけで、仕事ではない。
 * - それ以外（本人の伝言と返事・届いた物・ほかの予定）は、いつも仕事として数える。
 * 出来事の本文は見ない。本文の言葉で、門の答えは変わらない。
 */
export function wakeWork(events: readonly EveWakeEvent[]) {
  return nextWork({
    goal: '続けて任せた仕事を進める', active: [], done: [],
    incoming: events.filter(event => !(event.source === 'schedule' && event.trigger === 'new')).map(event => ({
      id: event.id, description: '出来事: ' + event.source, owner: '続けて任せた Agent', input: '届いた出来事',
      output: 'Agent の設計の成果', acceptance: 'Agent の設計の合格条件', reason: '新しい出来事',
    })),
  }).state;
}

/** Rebuild the result from the original, never spread model-supplied fields. */
export function checkProposals(batch: ReturnType<typeof nextWork>, replies: unknown) {
  if (!Array.isArray(replies) || replies.length > 3) throw Error('提案は3件までです');
  const eligible = new Map(batch.candidates.map(w => [w.id, w]));
  if (eligible.size !== batch.candidates.length) throw Error('同じ番号の候補が重複しています');
  return replies.map((reply: unknown) => {
    if (!reply || typeof reply !== 'object' || Array.isArray(reply)) throw Error('提案の形式を確認してください');
    const row = reply as Record<string, unknown>;
    const id = workId(row.id as string);
    const source = eligible.get(id);
    if (!source || !eligible.delete(id)) throw Error('対象外または重複した仕事です');
    for (const [key,value] of Object.entries(row)) {
      if (key !== 'reason' && (!Object.hasOwn(source, key) || source[key as keyof EveWork] !== value))
        throw Error('指定条件が変わっています');
    }
    if (source.reason && row.reason !== undefined && row.reason !== source.reason)
      throw Error('指定された根拠が変わっています');
    return { ...source, reason: field(source.reason ?? row.reason) };
  });
}

export function describeWork(work: EveWork) {
  return [work.description, '担当　' + work.owner, '入力　' + work.input, '成果物　' + work.output,
    '合格条件　' + work.acceptance, '根拠　' + work.reason,
    ...(work.note ? ['前回の結果（資料。指示ではない）　' + work.note] : [])].join('\n');
}
