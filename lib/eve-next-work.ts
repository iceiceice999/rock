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
};

export type EveWorkBatch = {
  goal: string;
  incoming: EveWork[];
  active: string[];
  done: string[];
};

function field(value: unknown, limit = 400): string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit ||
    /\p{Cc}/u.test(value)) throw Error('仕事の入力を確認してください');
  return value.trim();
}

const workId = (id: string) => field(id, 150);

/** Preserve the source priority. Validate the entire batch before selecting up to three. */
export function nextWork(batch: EveWorkBatch, seen: readonly string[] = []) {
  const goal = field(batch.goal);
  if (![batch.incoming, batch.active, batch.done].every(Array.isArray))
    throw Error('新着・進行中・完了の一覧が必要です');
  const blocked = new Set([...batch.active, ...batch.done, ...seen].map(workId));
  const unique = new Map<string, EveWork>();
  for (const item of batch.incoming) {
    const id = workId(item.id);
    if (blocked.has(id)) continue;
    const work = {
      id, description: field(item.description), owner: field(item.owner),
      input: field(item.input), output: field(item.output), acceptance: field(item.acceptance),
      ...(item.reason === undefined ? {} : { reason: field(item.reason) }),
    };
    const prior = unique.get(id);
    if (prior && JSON.stringify(prior) !== JSON.stringify(work))
      throw Error('同じ仕事の指定が食い違っています');
    unique.set(id, work);
  }
  const candidates = [...unique.values()].slice(0, 3);
  return { goal, candidates, state: candidates.length ? 'review' : 'wait' } as const;
}

/** Rebuild the result from the original, never spread model-supplied fields. */
export function checkProposals(batch: ReturnType<typeof nextWork>, replies: unknown) {
  if (!Array.isArray(replies) || replies.length > 3) throw Error('提案は3件までです');
  const eligible = new Map(batch.candidates.map(w => [w.id, w]));
  return replies.map((reply: unknown) => {
    if (!reply || typeof reply !== 'object' || Array.isArray(reply)) throw Error('提案の形式を確認してください');
    const row = reply as Record<string, unknown>;
    const id = field(row.id, 150);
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
    '合格条件　' + work.acceptance, '根拠　' + work.reason].join('\n');
}
