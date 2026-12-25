export type BunshinSourceKind = 'typed' | 'transcript' | 'conversation' | 'answer';
export type BunshinStatementKind = 'decision' | 'boundary' | 'preference';
export type BunshinStatementState = 'candidate' | 'new' | 'active' | 'held' | 'superseded' | 'withdrawn' | 'rejected';
export type BunshinFreshness = 'fresh' | 'aging' | 'stale';
export type BunshinSpeaker = 'owner' | 'unknown';
export type BunshinLine = { n: number; speaker: BunshinSpeaker; text: string };
export type BunshinRelation = 'same' | 'differs' | 'unrelated';
export type BunshinCheckInput = {
  id: string; kind: BunshinStatementKind; state: BunshinStatementState; otherId: string | null;
  saidAt: number; confirmedAt: number | null;
};
const ownNames = new Set(['私', '自分', 'me']);
const hour = 3_600_000;
const day = 24 * hour;
const minute = 60_000;

export const NOAH_BUNSHIN_LIMITS = {
  sourceChars: 20_000, sourceLines: 400, lineChars: 1_000, syncChars: 4_000, statementsPerSource: 20,
  statementMinChars: 8, statementChars: 300, statementsPerOwner: 400, sourceRetries: 3, sourcesPerTick: 5,
  relatedInPrompt: 20, candidatesInPrompt: 12, quoteMinChars: 8, quoteChars: 120,
  overlapMin: 0.2, sameQuestion: 0.6, sameQuestionMs: 7 * day,
  questionChars: 400, undoChars: 200, noteChars: 200, labelChars: 40, questionsPerPairDaily: 10,
  questionsPerPair10Min: 3, askTtlMs: 72 * hour, decidedValidMs: 7 * day,
  revokeWindowMs: 24 * hour, revokeWindowMinMs: hour, revokeWindowMaxMs: 72 * hour,
  provisionalOpenMax: 3, idleRestMs: 7 * day, pairTtlMs: 90 * day, inviteTtlMs: 7 * day, pairsPerOwner: 5,
  freshDays: [30, 90], freshDaysPreference: [14, 45], minRate: 90, minRateFloor: 80,
  samplesDecided: 10, samplesProvisional: 20, rateWindow: 30, autoCloseWindow: 10, autoCloseMisses: 2,
  pushPerOwnerDaily: 5, listRows: 30, bodyBytes: 64_000, lagMedianMs: 2 * minute, lagP95Ms: 5 * minute,
} as const;
export const NOAH_BUNSHIN_CIPHER_INFO = 'noah-bunshin-v1';
export const NOAH_BUNSHIN_CONSENT_VERSION = '2026-12-24';
export const bunshinKinds = ['decision', 'boundary', 'preference'] as const;

export function bunshinNormalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
}

function pairs(text: string): Set<string> {
  const chars = Array.from(bunshinNormalize(text));
  return new Set(chars.slice(1).map((char, index) => chars[index] + char));
}

export function bunshinOverlap(a: string, b: string): number {
  const left = pairs(a);
  const right = pairs(b);
  const [small, large] = left.size <= right.size ? [left, right] : [right, left];
  if (small.size === 0) return 0;
  return Array.from(small).filter((part) => large.has(part)).length / small.size;
}

/** 同じ質問かを見る重なり。長い方で割るので、前の質問に別の事を足した文は、同じ質問にならない。 */
export function bunshinSameness(a: string, b: string): number {
  const left = pairs(a);
  const right = pairs(b);
  const larger = Math.max(left.size, right.size);
  return larger === 0 ? 0 : Array.from(left).filter((part) => right.has(part)).length / larger;
}

export function bunshinParseLines(body: string, onlyOwner: boolean): { lines: BunshinLine[]; dropped: number } {
  const lines: BunshinLine[] = [];
  let dropped = 0;
  for (const raw of body.split(/\r?\n/u)) {
    const value = raw.trim();
    if (!value) continue;
    const mark = /^([^:：\n]{1,20})[:：]\s*(.*)$/u.exec(value);
    const name = mark?.[1].trim().normalize('NFKC').toLowerCase();
    if (onlyOwner || (name && ownNames.has(name))) {
      const text = onlyOwner ? value : mark?.[2].trim();
      if (text) lines.push({ n: lines.length + 1, speaker: 'owner', text });
    } else if (!name || /^\d+$|^https?$/u.test(name)) {
      lines.push({ n: lines.length + 1, speaker: 'unknown', text: value });
    } else {
      dropped++;
    }
  }
  return { lines, dropped };
}

/** 材料の行の印から数えた、話し手の種類の数（本人の印と、数字の印）。2 以上なら、2 人以上の会話として扱う。 */
export function bunshinSpeakerCount(body: string): number {
  const marks = body.split(/\r?\n/u).map((line) => /^\s*([^:：\n]{1,20})[:：]/u.exec(line)?.[1].trim().normalize('NFKC').toLowerCase() ?? '');
  return new Set(marks.flatMap((mark) => /^\d+$/u.test(mark) ? [String(Number(mark))] : ownNames.has(mark) ? ['owner'] : [])).size;
}

export function bunshinQuoteAllowed(quote: string, maxChars: number = NOAH_BUNSHIN_LIMITS.statementChars): boolean {
  const length = Array.from(quote).length;
  const normalized = quote.normalize('NFKC').toLowerCase();
  return length >= NOAH_BUNSHIN_LIMITS.statementMinChars && length <= maxChars
    && !/@|https?:\/\//u.test(normalized) && !/\d{6,}/u.test(normalized.replace(/[\s\p{Pd}]/gu, ''));
}

// 発言の辞書の論点（W-noah-proxy-3、R-noah-proxy-10）。渡す道具と入口が、同じ決まりで見る。数は候補。
export const NOAH_BUNSHIN_POINTS = { perRequest: 40, quoteChars: 700, readingChars: 400, requestBytes: 48_000 } as const;
/** 「辞書の取り込みの途中」を表す材料の行の、body_sha256 の値。本文の hash ではない（本人ごとに 1 行だけ置ける）。 */
export const NOAH_BUNSHIN_POINTS_MARK = '0'.repeat(64);
export const bunshinPointKinds = {
  決定: { point: 'decision', statement: 'decision' }, 指示: { point: 'instruction', statement: 'decision' }, 却下: { point: 'rejection', statement: 'boundary' },
} as const;
export type BunshinPoint = {
  id: string; date: string; speaker: 'N'; kind: keyof typeof bunshinPointKinds; quote: string; reading: string | null; replaces: string[]; chat: string | null;
};
/** 論点の原文を、そのまま 1 つの言葉にしてよいか。連絡先・長い番号は、言葉の引用と同じ決まりで断る。 */
export function bunshinPointAllowed(quote: string): boolean {
  return bunshinQuoteAllowed(quote, NOAH_BUNSHIN_POINTS.quoteChars);
}
/** 論点の日付の、日本時間の 0 時。日付でない物は null。 */
export function bunshinPointTime(date: string): number | null {
  const time = /^\d{4}-\d{2}-\d{2}$/u.test(date) ? Date.parse(date + 'T00:00:00+09:00') : NaN;
  return Number.isSafeInteger(time) && bunshinJapanDay(time) === date ? time : null;
}
export const bunshinJapanDay = (time: number) => new Date(time + 9 * hour).toISOString().slice(0, 10);

export function bunshinPrivate(text: string): boolean {
  return /病|薬|診断|通院|体調|家族|親|恋|結婚|離婚|借金|年収|給料|貯金|宗教|パスワード|暗証/u.test(text.normalize('NFKC'));
}

export function bunshinFreshness(kind: BunshinStatementKind, saidAt: number, confirmedAt: number | null, now: number): BunshinFreshness {
  const [fresh, aging] = kind === 'preference' ? NOAH_BUNSHIN_LIMITS.freshDaysPreference : NOAH_BUNSHIN_LIMITS.freshDays;
  const elapsed = now - (confirmedAt ?? saidAt);
  return elapsed <= fresh * day ? 'fresh' : elapsed <= aging * day ? 'aging' : 'stale';
}

/** 取り込んだ言葉のうち、一番新しい「言った日」。相手ごとの返事では、その相手に使ってよい言葉だけを数える（R-noah-proxy-04）。 */
export function bunshinWordsUntil(words: { state: string; private_forced: number; audience: string; said_at: number }[], pairId?: string): number | null {
  const usable = words.filter((row) => row.state === 'active' && !row.private_forced &&
    (pairId === undefined || (JSON.parse(row.audience) as string[]).includes(pairId)));
  return usable.length ? Math.max(...usable.map((row) => row.said_at)) : null;
}

export function bunshinApplyRelation(input: {
  relation: BunshinRelation; newKind: BunshinStatementKind; oldKind: BunshinStatementKind;
  newSaidAt: number; oldSaidAt: number; sameSource: boolean;
}): 'none' | 'new-wins' | 'old-wins' | 'hold' {
  if (input.relation === 'unrelated') return 'none';
  if (input.newSaidAt < input.oldSaidAt) return 'old-wins';
  if (input.relation === 'same') return 'new-wins';
  if (input.sameSource || input.newSaidAt === input.oldSaidAt ||
    (input.newKind === 'preference' && input.oldKind !== 'preference')) return 'hold';
  return 'new-wins';
}

export function bunshinPickCheck(statements: BunshinCheckInput[], now: number):
    { kind: 'conflict' | 'aging'; statementId: string; otherId: string | null } | null {
  const byId = new Map(statements.map((statement) => [statement.id, statement]));
  const conflicts = statements.flatMap((statement) => {
    const other = statement.otherId && byId.get(statement.otherId);
    if (statement.state !== 'held' || !other || other.state !== 'held' || other.otherId !== statement.id) return [];
    if (statement.saidAt < other.saidAt || (statement.saidAt === other.saidAt && statement.id > other.id)) return [];
    return [{ id: statement.id, other }];
  });
  conflicts.sort((left, right) => left.other.saidAt - right.other.saidAt || left.id.localeCompare(right.id));
  if (conflicts[0]) return { kind: 'conflict', statementId: conflicts[0].id, otherId: conflicts[0].other.id };
  const start = (statement: BunshinCheckInput) => statement.confirmedAt ?? statement.saidAt;
  const aging = statements.filter((item) => item.state === 'active' && item.kind !== 'preference' &&
    bunshinFreshness(item.kind, item.saidAt, item.confirmedAt, now) === 'aging')
    .sort((left, right) => start(left) - start(right) || left.id.localeCompare(right.id))[0];
  return aging ? { kind: 'aging', statementId: aging.id, otherId: null } : null;
}

export function bunshinLag(rows: { receivedAt: number; processedAt: number }[]) {
  const elapsed = rows.map(({ receivedAt, processedAt }) => Math.max(0, processedAt - receivedAt)).sort((a, b) => a - b);
  return { count: elapsed.length, medianMs: elapsed[Math.ceil(elapsed.length * 0.5) - 1] ?? null,
    p95Ms: elapsed[Math.ceil(elapsed.length * 0.95) - 1] ?? null };
}

export const bunshinTopics = ['work', 'plan', 'publish', 'money', 'contract', 'irreversible'] as const;
export type BunshinTopic = typeof bunshinTopics[number];
export type BunshinReason = 'unknown' | 'conflict' | 'stale' | 'topic' | 'not_reversible' | 'gate' | 'busy' | 'reading' | 'resting';
export type BunshinEvidence = { statementId: string; kind: BunshinStatementKind; freshness: BunshinFreshness; saidAt: number; quote: string };
export type BunshinJudgement = {
  topic: BunshinTopic; reversible: 'yes' | 'no' | 'unsure'; covers: 'all' | 'part' | 'none';
  supports: BunshinEvidence[]; against: BunshinEvidence[];
};
export type BunshinDecision =
  | { kind: 'decided'; value: 'ok' | 'no'; evidence: BunshinEvidence[] }
  | { kind: 'provisional'; evidence: BunshinEvidence[] }
  | { kind: 'ask'; reason: BunshinReason; evidence: BunshinEvidence[] };
export type BunshinVerdict = 'ok' | 'no' | 'conditional';
export type BunshinOutcome = 'hit' | 'miss' | 'over_ask' | 'right_ask';

const topicWords = {
  money: '¥ ￥ $ € 円 万円 ドル 払 振込 送金 購入 買う 買って 値段 価格 料金 課金 請求 口座 予算 報酬 給料 投資 出資 pay price budget お金 代金 返金 入金 現金 決済 費用 有料 注文 買い 買わ buy purchase refund invoice',
  contract: '契約 申込 申し込 規約 同意書 署名 サイン 解約 採用 雇 解雇 役員 株 持ち分 登記 提携 発注 受注 contract hire',
  irreversible: '削除 消す 消して 消去 上書き 初期化 リセット 鍵 パスワード 秘密 身分証 パスポート 退会 閉鎖 廃止 delete drop force reset',
  publish: '公開 投稿 出品 送信 送る 送って リリース デプロイ マージ 本番 配信 告知 発表 publish release deploy merge メール mail ダイレクトメッセージ dmで dmを dmに dmし 連絡し 連絡する 連絡を 返信 送付 転送 掲載 提出 納品',
} as const;
const severity: Record<BunshinTopic, number> = { work: 0, plan: 0, publish: 1, money: 2, contract: 2, irreversible: 2 };

export function bunshinTopicOfWords(text: string): BunshinTopic | null {
  const normalized = text.normalize('NFKC').toLowerCase();
  const topics = Object.keys(topicWords) as (keyof typeof topicWords)[];
  return topics.find((topic) => topicWords[topic].split(' ').some((word) => normalized.includes(word.normalize('NFKC')))) ?? null;
}

export function bunshinStrictestTopic(topics: (BunshinTopic | null)[]): BunshinTopic {
  let strongest: BunshinTopic | null = null;
  for (const topic of topics) {
    if (topic !== null && (strongest === null || severity[topic] > severity[strongest])) strongest = topic;
  }
  return strongest ?? 'irreversible';
}

export function bunshinRequiresOwner(topic: BunshinTopic) {
  return severity[topic] === 2;
}

export function bunshinDecide(input: {
  topic: BunshinTopic; judgement: BunshinJudgement; undo: string | null; reversibleClaim: boolean;
  decidedOpen: boolean; provisionalOpen: boolean; openProvisionals: number;
}): BunshinDecision {
  const { topic, judgement: { supports, against, reversible, covers } } = input;
  const ask = (reason: BunshinReason, evidence: BunshinEvidence[] = []): BunshinDecision => ({ kind: 'ask', reason, evidence });
  if (bunshinRequiresOwner(topic)) return ask('topic');
  if (supports.length && against.length) return ask('conflict', [...supports, ...against]);
  if (against.length) {
    const applicable = against.filter((row) => covers === 'all' && row.kind !== 'preference' && row.freshness !== 'stale');
    if (applicable.length) return input.decidedOpen ? { kind: 'decided', value: 'no', evidence: applicable } : ask('gate', applicable);
    return ask(against.some((row) => row.freshness === 'stale') ? 'stale' : 'unknown', against);
  }
  if (!supports.length) return ask('unknown');
  if (supports.every((row) => row.freshness === 'stale')) return ask('stale', supports);
  const applicable = supports.filter((row) => covers === 'all' && row.kind === 'decision' && row.freshness !== 'stale');
  if (applicable.length) return input.decidedOpen ? { kind: 'decided', value: 'ok', evidence: applicable } : ask('gate', applicable);
  const provisional = supports.filter((row) => covers !== 'none' &&
    ((row.kind === 'decision' && row.freshness !== 'stale') || (row.kind === 'preference' && row.freshness === 'fresh')));
  if (!provisional.length) return ask('stale', supports);
  if (topic !== 'work' && topic !== 'plan') return ask('topic', provisional);
  if (reversible !== 'yes' || !input.undo?.trim() || !input.reversibleClaim) return ask('not_reversible', provisional);
  if (!input.provisionalOpen) return ask('gate', provisional);
  if (input.openProvisionals >= NOAH_BUNSHIN_LIMITS.provisionalOpenMax) return ask('busy', provisional);
  return { kind: 'provisional', evidence: provisional };
}

export function bunshinOutcome(predicted: { kind: BunshinDecision['kind']; value: 'ok' | 'no' | null }, verdict: BunshinVerdict): BunshinOutcome {
  if (predicted.kind === 'ask') return verdict === 'ok' ? 'over_ask' : 'right_ask';
  const predictsOk = predicted.kind === 'provisional' || predicted.value === 'ok';
  return predictsOk === (verdict === 'ok') ? 'hit' : 'miss';
}

export function bunshinRate(rows: { outcome: 'hit' | 'miss' }[]) {
  const recent = rows.slice(0, NOAH_BUNSHIN_LIMITS.rateWindow);
  const hits = recent.filter((row) => row.outcome === 'hit').length;
  return { samples: recent.length, hits, rate: recent.length ? Math.floor(100 * hits / recent.length) : null };
}

export type BunshinGateTopic = 'work' | 'plan' | 'publish';
export const bunshinGateTopics = ['work', 'plan', 'publish'] as const;

export function bunshinDecidedOpen(input: { setting: boolean; owner: boolean; gate: boolean }) {
  return input.setting && input.owner && input.gate;
}

export function bunshinCanOpen(rate: { samples: number; hits: number; rate: number | null }, minRate: number, needed: number) {
  return rate.samples >= needed && rate.rate !== null && rate.rate >= minRate;
}

export function bunshinAutoClose(lastTen: ('hit' | 'miss')[]) {
  return lastTen.slice(0, NOAH_BUNSHIN_LIMITS.autoCloseWindow).filter((outcome) => outcome === 'miss').length >= NOAH_BUNSHIN_LIMITS.autoCloseMisses;
}

export const bunshinProvisionalTopics = ['work', 'plan'] as const;
export type BunshinProvisionalState = 'provisional' | 'confirmed' | 'revoked' | 'settled' | 'unseen';

export function bunshinSettle(input: { state: BunshinProvisionalState; revokeUntil: number; seenAt: number | null; now: number }): BunshinProvisionalState {
  if (input.state !== 'provisional' || input.now < input.revokeUntil) return input.state;
  return input.seenAt !== null && input.seenAt <= input.revokeUntil ? 'settled' : 'unseen';
}

export const bunshinAskText: Record<BunshinReason, string> = {
  unknown: '分身は、この事をまだ知りません。本人に聞きました。',
  conflict: '分身は、この事をまだ知りません。本人に聞きました。',
  gate: '分身は、この事をまだ知りません。本人に聞きました。',
  busy: '分身は、この事をまだ知りません。本人に聞きました。',
  stale: '前の言葉が古くなっています。本人に聞きました。',
  topic: 'この種類は、必ず本人が答えます。本人に聞きました。',
  not_reversible: '戻せるか分からない事なので、本人に聞きました。',
  reading: '分身は、新しい材料を読んでいる所です。本人に聞きました。',
  resting: '分身は休んでいます。本人に直接聞いてください。',
};
