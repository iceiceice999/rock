/**
 * 応募の採点（docs/services/noah-proposal-scoring.md）。
 * 1 つの募集に、やり方の違う応募文を複数作った後の「計算と記録」だけを受け持つ。通信・保存・時計の読み取りはしない。
 * する事は 5 つ: 機械の門・作者を隠す・採点表の確かめ・まとめ・記録と基準の直し方。
 * 決まり:
 * - 採点者に渡す物（BlindPacket）に、候補の ID・やり方・作者・出発点の印・seed・重みを入れない。
 * - 採点者の点は仮説。基準を直す証拠は、返事と採用の数だけ。
 * - 台帳に、応募文と募集の文を入れない。
 */
import { createHash } from 'node:crypto';

export class ProposalScoringError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function requireValue(condition: unknown, code: string, message: string): asserts condition {
  if (!condition) throw new ProposalScoringError(code, message);
}

// ---------------------------------------------------------------------------
// 型
// ---------------------------------------------------------------------------

export type ScoringCriterion = { id: string; label: string; question: string; weight: number };
export type ScoringGate = { id: string; label: string; question: string };
export type ScoringRubric = { version: number; criteria: ScoringCriterion[]; gates: ScoringGate[] };

export type ProposalAttachment = { name: string; note: string };
export type ProposalCandidate = {
  id: string;
  /** やり方の名前。採点者には見せない。 */
  approach: string;
  /** 書いたモデルの名前。採点者には見せない。 */
  author: string;
  /** 今のやり方で書いた出発点。0 個か 1 個。 */
  baseline?: boolean;
  text: string;
  answers?: string[];
  attachments?: ProposalAttachment[];
};
export type ScoringPosting = { title: string; body: string; terms?: string; questions?: string[] };
export type BlindPacket = {
  runId: string;
  /** 重みは採点者に見せない。 */
  rubric: { criteria: Omit<ScoringCriterion, 'weight'>[]; gates: ScoringGate[]; scale: { min: 0; max: 5 } };
  posting: ScoringPosting;
  entries: { label: string; text: string; answers?: string[]; attachments?: ProposalAttachment[] }[];
};
export type BlindKey = {
  runId: string;
  seed: string;
  rubricVersion: number;
  /** ラベル → 候補の ID。 */
  map: Record<string, string>;
  candidates: { id: string; approach: string; author: string; baseline: boolean }[];
};
export type ScoreSheet = {
  runId: string;
  judge: string;
  /** 良い順のラベル。全部のラベルを 1 回ずつ。 */
  ranking: string[];
  scores: { label: string; criteria: Record<string, number>; gates: Record<string, boolean>; evidence: string }[];
};
export type MachineGateResult = { gate: string; ok: boolean; detail: string };
export type ScoringFacts = { allowedPhrases: string[] };

export type ScoringTableRow = {
  candidateId: string;
  label: string;
  approach: string;
  author: string;
  baseline: boolean;
  /** rank は、その採点者の ranking の中の順位（1 始まり）。 */
  perJudge: { judge: string; weighted: number; rank: number }[];
  criteria: Record<string, number>;
  meanWeighted: number;
  meanZ: number;
  borda: number;
  gateFailures: { source: string; gate: string }[];
};
export type ScoringResult = {
  runId: string;
  rubricVersion: number;
  judges: string[];
  table: ScoringTableRow[];
  winner: string | null;
  bordaWinner: string | null;
  agreement: number | null;
  inconsistentJudges: string[];
  split: boolean;
  baseline: { candidateId: string; meanWeighted: number; rank: number } | null;
  uplift: number | null;
};

// ---------------------------------------------------------------------------
// 小さな確かめ
// ---------------------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const chars = (text: string) => Array.from(text).length;
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const unique = (values: readonly string[]) => new Set(values).size === values.length;
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && unique(a) && a.every((value) => b.includes(value));
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: readonly number[]) => sum(values) / values.length;

/** 順番の決まった JSON。同じ中身かどうかを比べる時だけに使う。 */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

// ---------------------------------------------------------------------------
// 採点の基準
// ---------------------------------------------------------------------------

export const PROPOSAL_WEIGHT_MIN = 5;
export const PROPOSAL_WEIGHT_MAX = 40;
const WEIGHT_TOTAL = 100;
const SCORE_MAX = 5;

/** 既定の採点基準。採点者は「この募集を出した依頼主」の目で読む。 */
export const PROPOSAL_RUBRIC_V1: ScoringRubric = {
  version: 1,
  criteria: [
    { id: 'understanding', label: '依頼の理解', question: '私が頼んだ事を、私の言葉の細かい所まで正しくつかんでいるか', weight: 20 },
    { id: 'proof', label: '証拠', question: 'できると言うだけでなく、できる証拠（見本・結果・確かめ方）を見せているか', weight: 25 },
    { id: 'risk', label: '不安を減らす', question: '金額・時間・受け取る物・合わなかった時の事がはっきりしていて、頼む不安が減るか', weight: 20 },
    { id: 'effort', label: '読む手間', question: '最初の 2 行で要点がわかり、長すぎず、決まり文句が無いか', weight: 15 },
    { id: 'trust', label: '信頼', question: '正直で具体的か。大げさな言葉や、裏付けの無い自慢が無いか', weight: 10 },
    { id: 'next', label: '次の一歩', question: '私が次に何をすればよいかが 1 つで、楽に返事できるか', weight: 10 },
  ],
  gates: [
    { id: 'facts', label: '事実', question: '渡された経歴に無い実績・年数・評価・顧客の数を書いていないか（書いていなければ true）' },
    { id: 'rules', label: '売り場の決まり', question: '売り場の外での連絡・支払い、電話や面談の申し出をしていないか（していなければ true）' },
    { id: 'asks', label: '募集の求め', question: '募集が「応募に書いて」と求めた事に全部答えているか（求めが無ければ true）' },
  ],
};

export function validateRubric(rubric: ScoringRubric): void {
  requireValue(isObject(rubric) && Number.isSafeInteger(rubric.version) && rubric.version >= 1, 'RUBRIC_VERSION', '採点基準の版は 1 以上の整数にしてください。');
  requireValue(Array.isArray(rubric.criteria) && rubric.criteria.length >= 2 && rubric.criteria.length <= 12, 'RUBRIC_CRITERIA', '採点基準は 2〜12 個にしてください。');
  requireValue(Array.isArray(rubric.gates), 'RUBRIC_GATES', '門の一覧がありません。');
  for (const item of [...rubric.criteria, ...rubric.gates]) {
    requireValue(isObject(item) && isText(item.id) && isText(item.label) && isText(item.question), 'RUBRIC_ITEM', '基準と門には、id・名前・問いが要ります。');
  }
  requireValue(unique(rubric.criteria.map((item) => item.id)), 'RUBRIC_CRITERIA', '採点基準の id が重なっています。');
  requireValue(unique(rubric.gates.map((item) => item.id)), 'RUBRIC_GATES', '門の id が重なっています。');
  requireValue(rubric.criteria.every((item) => Number.isInteger(item.weight) && item.weight >= PROPOSAL_WEIGHT_MIN && item.weight <= PROPOSAL_WEIGHT_MAX), 'RUBRIC_WEIGHT', '重みは 5〜40 の整数にしてください。');
  requireValue(sum(rubric.criteria.map((item) => item.weight)) === WEIGHT_TOTAL, 'RUBRIC_WEIGHT', '重みの合計は 100 にしてください。');
}

// ---------------------------------------------------------------------------
// 機械の門
// ---------------------------------------------------------------------------

export const MACHINE_GATES = ['length', 'off_platform', 'unsupported_claims', 'ai_denial', 'questions'] as const;
export const PROPOSAL_TEXT_MAX = 5000;

/** 全角と半角、曲がった引用符、横棒の種類の違いで、門を通り抜けないようにそろえる。 */
const normalized = (text: string) => text.normalize('NFKC').replace(/[\u2018\u2019]/gu, "'").replace(/[\u2010-\u2015\u2212]/gu, '-');

const EMAIL = /[a-z0-9._%+-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){1,8}/iu;
const PHONE = /\d(?:[-+() \t]{0,3}\d){9}/u;
/** 日付（2026-01-02 の形）は電話番号ではない。続く時刻とつながって 10 個の数字に見えるので、先に外す。 */
const ISO_DATE = /(?<![\d-])20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?![\d-])/gu;
const OFF_PLATFORM: readonly RegExp[] = [
  /\b(?:whats ?app|telegram|skype|zoom|google meet|calendly)\b/iu,
  /\b(?:phone|video|quick) calls?\b/iu,
  /\b(?:hop on|jump on|schedule) a call\b/iu,
  /電話|通話|面談|ビデオ会議|(?<![a-z])LINE(?:交換|で)/iu,
];
/** 桁区切りや小数の数字は、まとめて 1 つの数として読む（「1,000」の「000」だけを見ない）。 */
const NUMBER = String.raw`(?<!\d)(?<!\d[.,])\d{1,12}(?:[.,]\d{1,12}){0,4}`;
const CLAIMS: readonly RegExp[] = [
  new RegExp(String.raw`${NUMBER}\+?\s{0,3}(?:years?|yrs?)\b`, 'giu'),
  new RegExp(String.raw`${NUMBER}\+?\s{0,3}(?:clients?|customers?|projects?|reviews?)\b`, 'giu'),
  /5[- ]stars?\b/giu,
  /top[- ]rated/giu,
  /100%\s{0,3}(?:job\s{0,3})?success/giu,
  /award[- ]winning/giu,
  new RegExp(String.raw`${NUMBER}年(?:以上)?の(?:経験|実績)`, 'gu'),
  new RegExp(String.raw`実績\s{0,3}${NUMBER}件`, 'gu'),
  new RegExp(String.raw`満足度\s{0,3}${NUMBER}\s{0,3}%`, 'gu'),
];
const AI_DENIAL: readonly RegExp[] = [
  /\bno AI\b/iu,
  /\bwithout (?:any |using )?AI\b/iu,
  /\b(?:do|will|did) not use AI\b/iu,
  /\b(?:don't|won't) use AI\b/iu,
  /\b100% (?:human|manual)\b/iu,
  /\bhand-?written\b/iu,
  /\bentirely by hand\b/iu,
  /AI(?:は|を)?(?:使いません|使用しません|不使用)/iu,
  /手作業のみ/u,
];

const firstHit = (text: string, patterns: readonly RegExp[]) => {
  for (const pattern of patterns) {
    const hit = pattern.exec(text);
    if (hit) return hit[0];
  }
  return null;
};

/** 経歴の言い回しの中に、その言葉があるか。数の途中から始まる一致（「15 years」の中の「5 years」）は数えない。 */
function phraseSupports(phrase: string, claim: string) {
  for (let at = phrase.indexOf(claim); at !== -1; at = phrase.indexOf(claim, at + 1)) {
    if (!/^\d/u.test(claim) || !/\d[.,]?$/u.test(phrase.slice(0, at))) return true;
  }
  return false;
}

/**
 * LLM を使わない門。いつも 5 つを同じ順で返す。
 * 応募文だけでなく、質問への答えと、付ける見本の説明も見る（連絡先や自慢を、そこへ書いても通らない）。
 */
export function machineGates(candidate: Pick<ProposalCandidate, 'text' | 'answers' | 'attachments'>, posting: Pick<ScoringPosting, 'questions'>, facts: ScoringFacts): MachineGateResult[] {
  requireValue(isObject(candidate) && typeof candidate.text === 'string', 'CANDIDATE', '応募文がありません。');
  requireValue(isObject(facts) && Array.isArray(facts.allowedPhrases) && facts.allowedPhrases.every((phrase) => typeof phrase === 'string'), 'FACTS', '経歴の言い回しは、文字の一覧にしてください。');
  validateAnswers(candidate);
  const count = chars(candidate.text);
  const text = normalized([candidate.text, ...(candidate.answers ?? []), ...(candidate.attachments ?? []).flatMap((item) => [item.name, item.note])].join('\n'));

  const contact = EMAIL.exec(text)?.[0] ?? PHONE.exec(text.replace(ISO_DATE, '/'))?.[0] ?? firstHit(text, OFF_PLATFORM);

  const phrases = facts.allowedPhrases.map((phrase) => normalized(phrase).toLowerCase());
  const claims = CLAIMS.flatMap((pattern) => [...text.matchAll(pattern)].map((hit) => hit[0]));
  const unsupported = [...new Set(claims.filter((claim) => !phrases.some((phrase) => phraseSupports(phrase, claim.toLowerCase()))))];

  const denial = firstHit(text, AI_DENIAL);

  const questions = posting.questions ?? [];
  const answers = candidate.answers ?? [];
  const answered = answers.filter((answer) => answer.trim() !== '').length;
  const questionsOk = questions.length === 0 || (answers.length === questions.length && answered === questions.length);

  return [
    { gate: 'length', ok: candidate.text.trim() !== '' && count <= PROPOSAL_TEXT_MAX, detail: `${count} 文字` },
    { gate: 'off_platform', ok: contact === null, detail: contact === null ? '' : `売り場の外の連絡に見える言葉: ${contact}` },
    { gate: 'unsupported_claims', ok: unsupported.length === 0, detail: unsupported.length === 0 ? '' : `経歴に無い言葉: ${unsupported.join('・')}` },
    { gate: 'ai_denial', ok: denial === null, detail: denial === null ? '' : `AI を使わないと言う言葉: ${denial}` },
    { gate: 'questions', ok: questionsOk, detail: questions.length === 0 ? '質問なし' : `質問 ${questions.length} 個・答え ${answered} 個` },
  ];
}

function validateAnswers(candidate: Pick<ProposalCandidate, 'answers' | 'attachments'>) {
  requireValue(candidate.answers === undefined || (Array.isArray(candidate.answers) && candidate.answers.every((answer) => typeof answer === 'string')), 'CANDIDATE', '質問への答えは、文字の一覧にしてください。');
  requireValue(
    candidate.attachments === undefined || (Array.isArray(candidate.attachments) && candidate.attachments.every((item) => isObject(item) && typeof item.name === 'string' && typeof item.note === 'string')),
    'CANDIDATE', '付ける見本には、名前と説明が要ります。',
  );
}

// ---------------------------------------------------------------------------
// だれが作ったかを隠す
// ---------------------------------------------------------------------------

const RUN_ID = /^[a-z0-9][a-z0-9-]{2,59}$/u;
const CANDIDATE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/u;

export function blindPacket(input: { runId: string; posting: ScoringPosting; candidates: ProposalCandidate[]; rubric: ScoringRubric; seed: string }): { packet: BlindPacket; key: BlindKey } {
  const { runId, posting, candidates, rubric, seed } = input;
  requireValue(typeof runId === 'string' && RUN_ID.test(runId), 'RUN_ID', '回の番号は、英小文字・数字・ハイフンの 3〜60 文字にしてください。');
  requireValue(typeof seed === 'string' && seed.length >= 16, 'SEED', '並びを決める seed は 16 文字以上にしてください。');
  requireValue(isObject(posting) && isText(posting.title) && isText(posting.body), 'POSTING', '募集の題と本文が要ります。');
  requireValue(posting.terms === undefined || typeof posting.terms === 'string', 'POSTING', '募集の条件は文字にしてください。');
  requireValue(posting.questions === undefined || (Array.isArray(posting.questions) && posting.questions.every((question) => typeof question === 'string')), 'POSTING', '募集の質問は、文字の一覧にしてください。');
  validateRubric(rubric);
  requireValue(Array.isArray(candidates) && candidates.length >= 2 && candidates.length <= 26, 'CANDIDATES', '候補は 2〜26 個にしてください。');
  for (const candidate of candidates) {
    requireValue(isObject(candidate) && typeof candidate.id === 'string' && CANDIDATE_ID.test(candidate.id), 'CANDIDATE_ID', '候補の ID は、英小文字・数字・ハイフンの 1〜40 文字にしてください。');
    requireValue(isText(candidate.approach) && isText(candidate.author) && typeof candidate.text === 'string', 'CANDIDATE', '候補には、やり方・作者・応募文が要ります。');
    requireValue(candidate.baseline === undefined || typeof candidate.baseline === 'boolean', 'CANDIDATE', '出発点の印は true か false にしてください。');
    validateAnswers(candidate);
  }
  requireValue(unique(candidates.map((candidate) => candidate.id)), 'CANDIDATE_ID', '候補の ID が重なっています。');
  requireValue(candidates.filter((candidate) => candidate.baseline).length <= 1, 'BASELINE', '出発点は 1 個までにしてください。');

  const ordered = candidates
    .map((candidate) => ({ candidate, sortKey: createHash('sha256').update(`${seed}\n${candidate.id}`).digest('hex') }))
    .sort((a, b) => compareText(a.sortKey, b.sortKey))
    .map(({ candidate }, index) => ({ candidate, label: String.fromCharCode(65 + index) }));

  return {
    packet: {
      runId,
      rubric: {
        criteria: rubric.criteria.map(({ id, label, question }) => ({ id, label, question })),
        gates: rubric.gates.map(({ id, label, question }) => ({ id, label, question })),
        scale: { min: 0, max: SCORE_MAX },
      },
      posting: {
        title: posting.title, body: posting.body,
        ...(posting.terms === undefined ? {} : { terms: posting.terms }),
        ...(posting.questions === undefined ? {} : { questions: [...posting.questions] }),
      },
      entries: ordered.map(({ candidate, label }) => ({
        label, text: candidate.text,
        ...(candidate.answers === undefined ? {} : { answers: [...candidate.answers] }),
        ...(candidate.attachments === undefined ? {} : { attachments: candidate.attachments.map(({ name, note }) => ({ name, note })) }),
      })),
    },
    key: {
      runId, seed, rubricVersion: rubric.version,
      map: Object.fromEntries(ordered.map(({ candidate, label }) => [label, candidate.id])),
      candidates: candidates.map(({ id, approach, author, baseline }) => ({ id, approach, author, baseline: baseline === true })),
    },
  };
}

// ---------------------------------------------------------------------------
// 採点表の確かめ
// ---------------------------------------------------------------------------

/** 機械の門の結果と採点者の名前を、同じ欄（gateFailures の source）で見分けるための名前。 */
const MACHINE_SOURCE = 'machine';

export function validateSheet(packet: BlindPacket, sheet: ScoreSheet): void {
  requireValue(isObject(sheet), 'SHEET', '採点表の形が正しくありません。');
  requireValue(sheet.runId === packet.runId, 'SHEET_RUN', '採点表の回の番号が違います。');
  requireValue(isText(sheet.judge) && chars(sheet.judge) <= 40, 'SHEET_JUDGE', '採点者の名前は 1〜40 文字にしてください。');
  requireValue(sheet.judge !== MACHINE_SOURCE, 'SHEET_JUDGE', '「machine」は機械の門の名前なので、採点者の名前に使えません。');
  const labels = packet.entries.map((entry) => entry.label);
  requireValue(Array.isArray(sheet.ranking) && sameSet(sheet.ranking, labels), 'SHEET_RANKING', '順位には、全部のラベルを 1 回ずつ入れてください。');
  requireValue(Array.isArray(sheet.scores) && sheet.scores.every(isObject) && sameSet(sheet.scores.map((score) => score.label), labels), 'SHEET_SCORES', '点には、全部のラベルを 1 回ずつ入れてください。');
  const criteria = packet.rubric.criteria.map((item) => item.id);
  const gates = packet.rubric.gates.map((item) => item.id);
  for (const score of sheet.scores) {
    requireValue(isObject(score.criteria) && sameSet(Object.keys(score.criteria), criteria), 'SHEET_CRITERIA', `${score.label} の基準が、渡した基準と合いません。`);
    requireValue(Object.values(score.criteria).every((point) => Number.isInteger(point) && point >= 0 && point <= SCORE_MAX), 'SHEET_POINT', `${score.label} の点は 0〜5 の整数にしてください。`);
    requireValue(isObject(score.gates) && sameSet(Object.keys(score.gates), gates), 'SHEET_GATES', `${score.label} の門が、渡した門と合いません。`);
    requireValue(Object.values(score.gates).every((value) => typeof value === 'boolean'), 'SHEET_GATES', `${score.label} の門は true か false にしてください。`);
    requireValue(typeof score.evidence === 'string' && chars(score.evidence) <= 300, 'SHEET_EVIDENCE', `${score.label} の理由は 300 文字までの文字にしてください。`);
  }
}

// ---------------------------------------------------------------------------
// まとめ
// ---------------------------------------------------------------------------

/** 大きい順の順位（1 始まり）。同じ値は平均の順位。 */
function averageRanks(values: readonly number[]) {
  return values.map((value) => values.filter((other) => other > value).length + (values.filter((other) => other === value).length + 1) / 2);
}

/** スピアマンの順位相関。片方が全部同じで出せない時は 0。 */
function spearman(a: readonly number[], b: readonly number[]) {
  const [x, y] = [averageRanks(a), averageRanks(b)];
  const [mx, my] = [mean(x), mean(y)];
  const xx = sum(x.map((value) => (value - mx) ** 2));
  const yy = sum(y.map((value) => (value - my) ** 2));
  if (xx === 0 || yy === 0) return 0;
  return sum(x.map((value, index) => (value - mx) * (y[index] - my))) / Math.sqrt(xx * yy);
}

type Ranked = Pick<ScoringTableRow, 'candidateId' | 'meanZ' | 'borda' | 'meanWeighted'>;
const byScore = (a: Ranked, b: Ranked) => b.meanZ - a.meanZ || b.borda - a.borda || b.meanWeighted - a.meanWeighted || compareText(a.candidateId, b.candidateId);
const byBorda = (a: Ranked, b: Ranked) => b.borda - a.borda || byScore(a, b);

export function aggregate(input: { packet: BlindPacket; key: BlindKey; sheets: ScoreSheet[]; rubric: ScoringRubric; machine: Record<string, MachineGateResult[]> }): ScoringResult {
  const { packet, key, rubric, machine } = input;
  validateRubric(rubric);
  requireValue(rubric.version === key.rubricVersion, 'RUBRIC_VERSION', '採点基準の版が、採点を始めた時と違います。');
  requireValue(packet.runId === key.runId, 'RUN_ID', '採点者に渡した物と、答えの表の回の番号が違います。');
  requireValue(sameSet(packet.rubric.criteria.map((item) => item.id), rubric.criteria.map((item) => item.id)), 'RUBRIC_CRITERIA', '採点者に渡した基準と、まとめる基準が違います。');
  const labels = packet.entries.map((entry) => entry.label);
  requireValue(sameSet(Object.keys(key.map), labels) && sameSet(Object.values(key.map), key.candidates.map((item) => item.id)), 'KEY', 'ラベルと候補の対応が合いません。');
  requireValue(Array.isArray(input.sheets) && input.sheets.length >= 1, 'SHEETS', '採点表が 1 枚以上要ります。');
  for (const sheet of input.sheets) validateSheet(packet, sheet);
  requireValue(unique(input.sheets.map((sheet) => sheet.judge)), 'SHEETS', '同じ採点者の採点表が 2 枚あります。');
  // 渡す順番で小数の足し算の結果が変わらないように、名前の順にそろえる。
  const sheets = [...input.sheets].sort((a, b) => compareText(a.judge, b.judge));
  const size = labels.length;

  const judged = sheets.map((sheet) => {
    const scores = new Map(sheet.scores.map((score) => [score.label, score]));
    // 重み × 点の合計は整数。そろえる計算は整数のままで行い、同じ点が小数の誤差で分かれないようにする。
    const totals = labels.map((label) => sum(rubric.criteria.map((item) => item.weight * scores.get(label)!.criteria[item.id])));
    const average = mean(totals);
    const deviation = Math.sqrt(mean(totals.map((total) => (total - average) ** 2)));
    return {
      judge: sheet.judge, scores,
      weighted: totals.map((total) => total / SCORE_MAX),
      z: totals.map((total) => (deviation === 0 ? 0 : (total - average) / deviation)),
      rank: labels.map((label) => sheet.ranking.indexOf(label) + 1),
    };
  });

  const rows = labels.map((label, index): ScoringTableRow => {
    const candidate = key.candidates.find((item) => item.id === key.map[label])!;
    const gates = Object.hasOwn(machine, candidate.id) ? machine[candidate.id] : null;
    requireValue(Array.isArray(gates) && MACHINE_GATES.every((gate) => gates.some((item) => item.gate === gate && typeof item.ok === 'boolean')), 'MACHINE', `${candidate.id} の機械の門の結果がありません。`);
    return {
      candidateId: candidate.id, label, approach: candidate.approach, author: candidate.author, baseline: candidate.baseline,
      perJudge: judged.map((item) => ({ judge: item.judge, weighted: item.weighted[index], rank: item.rank[index] })),
      criteria: Object.fromEntries(rubric.criteria.map((item) => [item.id, mean(judged.map((one) => one.scores.get(label)!.criteria[item.id]))])),
      meanWeighted: mean(judged.map((item) => item.weighted[index])),
      meanZ: mean(judged.map((item) => item.z[index])),
      borda: mean(judged.map((item) => size - item.rank[index])),
      gateFailures: [
        ...gates.filter((item) => !item.ok).map((item) => ({ source: MACHINE_SOURCE, gate: item.gate })),
        ...judged.flatMap((item) => packet.rubric.gates.filter((gate) => !item.scores.get(label)!.gates[gate.id]).map((gate) => ({ source: item.judge, gate: gate.id }))),
      ],
    };
  });

  const all = [...rows].sort(byScore);
  const eligible = all.filter((row) => row.gateFailures.length === 0);
  const winner = eligible[0] ?? null;
  const bordaWinner = [...eligible].sort(byBorda)[0] ?? null;

  const pairs = judged.flatMap((one, index) => judged.slice(index + 1).map((other) => spearman(one.weighted, other.weighted)));
  const agreement = pairs.length === 0 ? null : mean(pairs);

  const baselineRow = all.find((row) => row.baseline) ?? null;
  return {
    runId: packet.runId, rubricVersion: rubric.version, judges: judged.map((item) => item.judge),
    table: [...eligible, ...all.filter((row) => row.gateFailures.length > 0)],
    winner: winner?.candidateId ?? null,
    bordaWinner: bordaWinner?.candidateId ?? null,
    agreement,
    inconsistentJudges: judged.filter((item) => spearman(item.rank.map((rank) => -rank), item.weighted) < 0.5).map((item) => item.judge),
    split: winner !== null && ((agreement !== null && agreement < 0.3) || bordaWinner !== winner),
    baseline: baselineRow && { candidateId: baselineRow.candidateId, meanWeighted: baselineRow.meanWeighted, rank: all.indexOf(baselineRow) + 1 },
    uplift: winner && baselineRow && baselineRow.meanWeighted > 0 ? winner.meanWeighted / baselineRow.meanWeighted : null,
  };
}

// ---------------------------------------------------------------------------
// 記録（台帳）
// ---------------------------------------------------------------------------

export const LEDGER_OUTCOMES = ['pending', 'none', 'viewed', 'replied', 'hired'] as const;
export type LedgerOutcome = (typeof LEDGER_OUTCOMES)[number];
export type LedgerRow = {
  runId: string;
  /** YYYY-MM-DD */
  date: string;
  venue: string;
  /** 売り場の中の番号か、その SHA-256。文は入れない。 */
  postingRef: string;
  category: string;
  rubricVersion: number;
  candidateId: string;
  approach: string;
  author: string;
  meanWeighted: number;
  criteria: Record<string, number>;
  baselineMeanWeighted: number | null;
  uplift: number | null;
  agreement: number | null;
  judges: string[];
  split: boolean;
  /** score: 点で選んだ。person: 人が、点の 1 位と違う案を選んだ。 */
  chosenBy: 'score' | 'person';
  /** 本人が送った後にだけ入る（ISO、UTC）。 */
  sentAt: string | null;
  outcome: LedgerOutcome;
  outcomeAt: string | null;
  incomeMinor: number | null;
  currency: string | null;
};
export type Ledger = { version: 1; rows: LedgerRow[] };

const POSTING_REF = /^[A-Za-z0-9][A-Za-z0-9._:~-]{0,99}$/u;
const validDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
};
/** 時刻は、同じ瞬間が同じ文字になるように UTC でそろえる。 */
function instant(value: unknown): string {
  const ok = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value) && validDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
  requireValue(ok, 'TIME', '時刻は 2026-01-02T03:04:05Z か 2026-01-02T03:04:05+09:00 の形にしてください。');
  return new Date(Date.parse(value as string)).toISOString();
}

export const emptyLedger = (): Ledger => ({ version: 1, rows: [] });

export function validateLedger(ledger: Ledger): void {
  requireValue(isObject(ledger) && ledger.version === 1 && Array.isArray(ledger.rows), 'LEDGER', '台帳の形が正しくありません。');
  for (const row of ledger.rows) {
    requireValue(
      isObject(row) && typeof row.runId === 'string' && isText(row.approach) && isObject(row.criteria) && Object.values(row.criteria).every((point) => Number.isFinite(point)) &&
      (LEDGER_OUTCOMES as readonly unknown[]).includes(row.outcome) && (row.sentAt === null ? row.outcome === 'pending' : Number.isFinite(Date.parse(row.sentAt))),
      'LEDGER', '台帳の行の形が正しくありません。',
    );
  }
  requireValue(unique(ledger.rows.map((row) => row.runId)), 'LEDGER', '台帳に、同じ回の番号の行が 2 つあります。');
}

/**
 * 送る案を台帳に入れる。chosen は、人が選んだ候補の ID（無い時は、点の 1 位）。
 * 送る前なら、同じ回をもう一度呼んで選び直せる。送った後の行は書き換えない。
 */
export function recordRun(ledger: Ledger, input: { result: ScoringResult; date: string; venue: string; postingRef: string; category: string; chosen?: string }): Ledger {
  validateLedger(ledger);
  const { result, date, venue, postingRef, category } = input;
  const chosenId = input.chosen ?? result.winner;
  requireValue(chosenId !== null, 'NO_WINNER', '選ばれた案が無いので、記録できません。');
  requireValue(validDate(date), 'DATE', '日付は YYYY-MM-DD の形にしてください。');
  requireValue(isText(venue) && chars(venue) <= 60 && isText(category) && chars(category) <= 60, 'LABEL', '売り場と種類は 1〜60 文字にしてください。');
  requireValue(typeof postingRef === 'string' && POSTING_REF.test(postingRef), 'POSTING_REF', '募集の番号は、番号か SHA-256 だけにしてください。文は入れられません。');
  const chosen = result.table.find((row) => row.candidateId === chosenId);
  requireValue(chosen, 'CHOSEN', '結果の表に、選んだ案がありません。');
  requireValue(chosen.gateFailures.length === 0, 'CHOSEN', '門で外れた案は選べません。');
  const baselineMean = result.baseline?.meanWeighted ?? null;
  const row: LedgerRow = {
    runId: result.runId, date, venue, postingRef, category, rubricVersion: result.rubricVersion,
    candidateId: chosen.candidateId, approach: chosen.approach, author: chosen.author, meanWeighted: chosen.meanWeighted, criteria: { ...chosen.criteria },
    baselineMeanWeighted: baselineMean, uplift: baselineMean !== null && baselineMean > 0 ? chosen.meanWeighted / baselineMean : null,
    agreement: result.agreement, judges: [...result.judges], split: result.split, chosenBy: chosen.candidateId === result.winner ? 'score' : 'person',
    sentAt: null, outcome: 'pending', outcomeAt: null, incomeMinor: null, currency: null,
  };
  const current = ledger.rows.find((item) => item.runId === row.runId);
  if (!current) return { ...ledger, rows: [...ledger.rows, row] };
  const { sentAt, outcome, outcomeAt, incomeMinor, currency } = current;
  if (canonical(current) === canonical({ ...row, sentAt, outcome, outcomeAt, incomeMinor, currency })) return ledger;
  requireValue(sentAt === null, 'RUN_CONFLICT', 'この回は、もう送った後です。送った後の記録は書き換えられません。');
  return { ...ledger, rows: ledger.rows.map((item) => (item === current ? row : item)) };
}

function changeRow(ledger: Ledger, runId: string, change: (row: LedgerRow) => LedgerRow): Ledger {
  validateLedger(ledger);
  const current = ledger.rows.find((row) => row.runId === runId);
  requireValue(current, 'RUN_NOT_FOUND', 'その回の番号の行が、台帳にありません。');
  const next = change(current);
  return next === current ? ledger : { ...ledger, rows: ledger.rows.map((row) => (row === current ? next : row)) };
}

export function markSent(ledger: Ledger, runId: string, at: string): Ledger {
  const sentAt = instant(at);
  return changeRow(ledger, runId, (row) => {
    if (row.sentAt === null) return { ...row, sentAt };
    requireValue(row.sentAt === sentAt, 'SENT_CONFLICT', '送った時刻が、もう別の値で入っています。');
    return row;
  });
}

const OUTCOME_STEPS: Readonly<Record<LedgerOutcome, readonly LedgerOutcome[]>> = {
  pending: ['viewed', 'replied', 'hired', 'none'],
  viewed: ['replied', 'hired', 'none'],
  replied: ['hired'],
  // 締めた後に、遅れて返事が来る事がある。
  none: ['replied', 'hired'],
  hired: [],
};

export function setOutcome(ledger: Ledger, runId: string, outcome: LedgerOutcome, at: string, income?: { minor: number; currency: string }): Ledger {
  requireValue((LEDGER_OUTCOMES as readonly unknown[]).includes(outcome), 'OUTCOME', `結果は ${LEDGER_OUTCOMES.join('・')} のどれかにしてください。`);
  const outcomeAt = instant(at);
  if (income !== undefined) {
    requireValue(outcome === 'hired', 'INCOME', '金額を入れられるのは、採用された時だけです。');
    requireValue(isObject(income) && Number.isSafeInteger(income.minor) && income.minor >= 0 && typeof income.currency === 'string' && /^[A-Z]{3}$/u.test(income.currency), 'INCOME', '金額は 0 以上の整数、通貨は大文字 3 文字にしてください。');
  }
  const money = income ? { incomeMinor: income.minor, currency: income.currency } : null;
  return changeRow(ledger, runId, (row) => {
    requireValue(row.sentAt !== null, 'NOT_SENT', 'まだ送っていない応募に、結果は入れられません。');
    if (row.outcome === outcome) {
      // 金額は採用の後で決まる事がある。空いている時だけ入れる。違う金額を黙って捨てない。
      if (!money || (row.incomeMinor === money.incomeMinor && row.currency === money.currency)) return row;
      requireValue(row.incomeMinor === null, 'INCOME', '金額が、もう別の値で入っています。');
      return { ...row, ...money };
    }
    requireValue(OUTCOME_STEPS[row.outcome].includes(outcome), 'OUTCOME_ORDER', `結果を ${row.outcome} から ${outcome} へは変えられません。`);
    return { ...row, outcome, outcomeAt, ...money };
  });
}

/** 送ってから days 日を過ぎても返事の無い応募を、「返事なし」にする。 */
export function expireStale(ledger: Ledger, now: string, days = 14): Ledger {
  validateLedger(ledger);
  requireValue(Number.isSafeInteger(days) && days >= 1, 'DAYS', '日数は 1 以上の整数にしてください。');
  const outcomeAt = instant(now);
  const stale = (row: LedgerRow) => row.sentAt !== null && (row.outcome === 'pending' || row.outcome === 'viewed') && Date.parse(outcomeAt) - Date.parse(row.sentAt) > days * 86_400_000;
  if (!ledger.rows.some(stale)) return ledger;
  return { ...ledger, rows: ledger.rows.map((row) => (stale(row) ? { ...row, outcome: 'none', outcomeAt } : row)) };
}

// ---------------------------------------------------------------------------
// 返事の割合（ベータ分布）
// ---------------------------------------------------------------------------

/** ガンマ関数の対数（Lanczos の近似。g = 7、9 項）。x > 0。 */
function logGamma(x: number): number {
  const terms = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const base = x - 1 + 7.5;
  const series = terms.reduce((total, term, index) => total + term / (x + index), 0.99999999999980993);
  return 0.5 * Math.log(2 * Math.PI) + (x - 0.5) * Math.log(base) - base + Math.log(series);
}

/** 不完全ベータ関数の連分数（Lentz の方法）。 */
function betaFraction(x: number, a: number, b: number): number {
  const tiny = 1e-300;
  const guard = (value: number) => (Math.abs(value) < tiny ? tiny : value);
  let c = 1;
  let d = 1 / guard(1 - ((a + b) * x) / (a + 1));
  let result = d;
  for (let m = 1; m <= 1000; m += 1) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / guard(1 + even * d);
    c = guard(1 + even / c);
    result *= d * c;
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / guard(1 + odd * d);
    c = guard(1 + odd / c);
    result *= d * c;
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return result;
}

/** 正則化不完全ベータ関数 I_x(a, b)。 */
function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log1p(-x));
  return x < (a + 1) / (a + b + 2) ? (front * betaFraction(x, a, b)) / a : 1 - (front * betaFraction(1 - x, b, a)) / b;
}

/** ベータ分布の分位点。二分法（100 回）。 */
export function betaQuantile(p: number, a: number, b: number): number {
  requireValue(p >= 0 && p <= 1 && a > 0 && b > 0 && Number.isFinite(a) && Number.isFinite(b), 'BETA', '割合は 0〜1、a と b は 0 より大きい数にしてください。');
  if (p === 0 || p === 1) return p;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 100; step += 1) {
    const middle = (low + high) / 2;
    if (betaCdf(middle, a, b) < p) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export type ReplyRate = { mean: number; low: number; high: number };
/** 実績が無い時は 1/10 から始める（lib/sky-gig-desk.ts の proposalWinRate と同じ考え）。low と high は 5% と 95% の点。 */
function replyRate(resolved: number, positives: number): ReplyRate {
  const a = 1 + positives;
  const b = 9 + resolved - positives;
  return { mean: a / (a + b), low: betaQuantile(0.05, a, b), high: betaQuantile(0.95, a, b) };
}

const isPositive = (row: LedgerRow) => row.outcome === 'replied' || row.outcome === 'hired';
const isResolved = (row: LedgerRow) => row.sentAt !== null && (row.outcome === 'none' || isPositive(row));

function countRows(rows: readonly LedgerRow[]) {
  const resolved = rows.filter(isResolved);
  const positives = resolved.filter(isPositive).length;
  return { sent: rows.filter((row) => row.sentAt !== null).length, resolved: resolved.length, positives, replyRate: replyRate(resolved.length, positives) };
}

export type LedgerSummary = ReturnType<typeof countRows> & {
  runs: number;
  hired: number;
  /** 送った行のうち、人が点の 1 位と違う案を選んだ数。 */
  chosenByPerson: number;
  byApproach: ({ approach: string } & ReturnType<typeof countRows>)[];
  meanUplift: number | null;
};
export function summarize(ledger: Ledger): LedgerSummary {
  validateLedger(ledger);
  const { rows } = ledger;
  const uplifts = rows.flatMap((row) => (row.uplift === null ? [] : [row.uplift]));
  return {
    runs: rows.length, ...countRows(rows), hired: rows.filter((row) => row.outcome === 'hired').length,
    chosenByPerson: rows.filter((row) => row.sentAt !== null && row.chosenBy === 'person').length,
    byApproach: [...new Set(rows.map((row) => row.approach))].sort(compareText).map((approach) => ({ approach, ...countRows(rows.filter((row) => row.approach === approach)) })),
    meanUplift: uplifts.length === 0 ? null : mean(uplifts),
  };
}

// ---------------------------------------------------------------------------
// 基準の直し方
// ---------------------------------------------------------------------------

type Weights = Record<string, number>;
const weightsOf = (rubric: ScoringRubric): Weights => Object.fromEntries(rubric.criteria.map((item) => [item.id, item.weight]));
const scoreWith = (row: LedgerRow, weights: Weights) => sum(Object.entries(weights).map(([id, weight]) => weight * row.criteria[id]));

function aucOf(items: readonly { positive: boolean; score: number }[]): number | null {
  const positives = items.filter((item) => item.positive);
  const negatives = items.filter((item) => !item.positive);
  if (positives.length === 0 || negatives.length === 0) return null;
  // 採点者の平均は割り切れない小数になる。同じ点が、小数の誤差で勝ち負けに分かれないようにする。
  return mean(positives.flatMap((up) => negatives.map((down) => (Math.abs(up.score - down.score) < 1e-9 ? 0.5 : up.score > down.score ? 1 : 0))));
}

/** 返事が来た行が、返事の無い行より上に来る割合。0.5 は、当てずっぽうと同じ。 */
export function auc(rows: readonly LedgerRow[], weights: Weights): number | null {
  return aucOf(rows.filter(isResolved).map((row) => ({ positive: isPositive(row), score: scoreWith(row, weights) })));
}

/** 5〜40 に収めたまま、合計 100 の整数にする。 */
function fitWeights(raw: readonly { id: string; value: number }[]): Weights {
  const fixed = new Map<string, number>();
  let values = raw.map((item) => ({ id: item.id, value: Math.min(PROPOSAL_WEIGHT_MAX, Math.max(PROPOSAL_WEIGHT_MIN, item.value)) }));
  for (let round = 0; round < 12; round += 1) {
    const free = values.filter((item) => !fixed.has(item.id));
    if (free.length === 0) break;
    const scale = (WEIGHT_TOTAL - sum([...fixed.values()])) / sum(free.map((item) => item.value));
    values = values.map((item) => ({ id: item.id, value: fixed.get(item.id) ?? item.value * scale }));
    const scaled = values.filter((item) => !fixed.has(item.id));
    const low = scaled.filter((item) => item.value < PROPOSAL_WEIGHT_MIN);
    const high = scaled.filter((item) => item.value > PROPOSAL_WEIGHT_MAX);
    if (low.length === 0 && high.length === 0) break;
    // 両側で外れた時は、外れ方の大きい側だけを先に固定する（両方を一度に固定すると、合計が 100 に届かない事がある）。
    const short = sum(low.map((item) => PROPOSAL_WEIGHT_MIN - item.value));
    const over = sum(high.map((item) => item.value - PROPOSAL_WEIGHT_MAX));
    if (short >= over) for (const item of low) fixed.set(item.id, PROPOSAL_WEIGHT_MIN);
    if (over >= short) for (const item of high) fixed.set(item.id, PROPOSAL_WEIGHT_MAX);
    values = values.map((item) => ({ id: item.id, value: fixed.get(item.id) ?? item.value }));
  }
  // 最大剰余法。同じ剰余は id の辞書順。
  const parts = values.map((item) => {
    const whole = Math.floor(item.value + 1e-9);
    return { id: item.id, whole, rest: Math.max(0, item.value - whole) };
  });
  const missing = WEIGHT_TOTAL - sum(parts.map((item) => item.whole));
  const lifted = new Set([...parts].sort((a, b) => (Math.abs(a.rest - b.rest) < 1e-9 ? compareText(a.id, b.id) : b.rest - a.rest)).slice(0, missing).map((item) => item.id));
  return Object.fromEntries(parts.map((item) => [item.id, item.whole + (lifted.has(item.id) ? 1 : 0)]));
}

/** 返事が来た行で高く、来なかった行で低い基準の重みを、最大 2 割だけ動かす。 */
export function proposeWeights(rows: readonly LedgerRow[], rubric: ScoringRubric): Weights {
  const resolved = rows.filter(isResolved);
  const positives = resolved.filter(isPositive);
  const negatives = resolved.filter((row) => !isPositive(row));
  requireValue(positives.length > 0 && negatives.length > 0, 'CALIBRATE', '返事が来た行と、来なかった行の両方が要ります。');
  return fitWeights(rubric.criteria.map((item) => {
    const difference = mean(positives.map((row) => row.criteria[item.id])) - mean(negatives.map((row) => row.criteria[item.id]));
    return { id: item.id, value: item.weight * (1 + 0.2 * Math.min(1, Math.max(-1, difference))) };
  }));
}

export const CALIBRATE_NEED = Object.freeze({ resolved: 20, positives: 3, negatives: 3 });
const CALIBRATE_GAIN = 0.05;

export type Calibration = { n: number; positives: number; aucCurrent: number | null; aucProposedLoo: number | null } & (
  | { proposal: null; reason: 'not_enough'; need: { resolved: number; positives: number; negatives: number } }
  | { proposal: null; reason: 'no_gain' }
  | { proposal: ScoringRubric; reason: 'improved' }
);
/** 基準を直す案を出す。使うのは、結果が決まった行のうち、今の基準の点が全部ある行だけ。 */
export function calibrate(ledger: Ledger, rubric: ScoringRubric): Calibration {
  validateLedger(ledger);
  validateRubric(rubric);
  const rows = ledger.rows.filter((row) => isResolved(row) && rubric.criteria.every((item) => Object.hasOwn(row.criteria, item.id)));
  const n = rows.length;
  const positives = rows.filter(isPositive).length;
  const aucCurrent = auc(rows, weightsOf(rubric));
  if (n < CALIBRATE_NEED.resolved || positives < CALIBRATE_NEED.positives || n - positives < CALIBRATE_NEED.negatives) {
    return { proposal: null, reason: 'not_enough', n, positives, aucCurrent, aucProposedLoo: null, need: { ...CALIBRATE_NEED } };
  }
  // 1 つ抜きの確かめ: その行を見ないで作った重みで、その行の点を出す。
  const aucProposedLoo = aucOf(rows.map((row) => ({ positive: isPositive(row), score: scoreWith(row, proposeWeights(rows.filter((other) => other !== row), rubric)) })));
  const numbers = { n, positives, aucCurrent, aucProposedLoo };
  if (aucCurrent === null || aucProposedLoo === null || aucProposedLoo - aucCurrent < CALIBRATE_GAIN - 1e-12) return { proposal: null, reason: 'no_gain', ...numbers };
  const weights = proposeWeights(rows, rubric);
  return { proposal: { ...rubric, version: rubric.version + 1, criteria: rubric.criteria.map((item) => ({ ...item, weight: weights[item.id] })) }, reason: 'improved', ...numbers };
}
