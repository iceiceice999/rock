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

export function bunshinParseLines(body: string, onlyOwner: boolean): { lines: BunshinLine[]; dropped: number } {
  const lines: BunshinLine[] = [];
  let dropped = 0;
  for (const raw of body.split(/\r?\n/u)) {
    const value = raw.trim();
    if (!value) continue;
    const mark = /^([^:：\n]{1,20})[:：]\s*(.*)$/u.exec(value);
    const name = mark?.[1].trim().normalize('NFKC').toLowerCase();
    if (onlyOwner || name === '私' || name === '自分' || name === 'me') {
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

export function bunshinQuoteAllowed(quote: string): boolean {
  const length = Array.from(quote).length;
  const normalized = quote.normalize('NFKC').toLowerCase();
  return length >= NOAH_BUNSHIN_LIMITS.statementMinChars && length <= NOAH_BUNSHIN_LIMITS.statementChars
    && !/@|https?:\/\//u.test(normalized) && !/\d{6,}/u.test(normalized.replace(/[\s\p{Pd}]/gu, ''));
}

export function bunshinPrivate(text: string): boolean {
  return /病|薬|診断|通院|体調|家族|親|恋|結婚|離婚|借金|年収|給料|貯金|宗教|パスワード|暗証/u.test(text.normalize('NFKC'));
}

export function bunshinFreshness(kind: BunshinStatementKind, saidAt: number, confirmedAt: number | null, now: number): BunshinFreshness {
  const [fresh, aging] = kind === 'preference' ? NOAH_BUNSHIN_LIMITS.freshDaysPreference : NOAH_BUNSHIN_LIMITS.freshDays;
  const elapsed = now - (confirmedAt ?? saidAt);
  return elapsed <= fresh * day ? 'fresh' : elapsed <= aging * day ? 'aging' : 'stale';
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
