/**
 * 「仕事を作る」の、SNS の会社の公式の決まりの表と、工程の門（W-noah-job-create-6、R-noah-job-create-02・05）。
 *
 * 頁を読んで確かめた行だけを allowed・forbidden にする。頁・読んだ日・引用は、読んだ時の物だけを書く（記憶から書かない）。
 * 読めていない行は unknown のまま置き、その工程は本人がする。
 */
export type NoahCreateOfficialTopic = 'auto-post' | 'auto-reply' | 'ai-label' | 'account-count' | 'account-create';
export type NoahCreateOfficialRule = {
  topic: NoahCreateOfficialTopic;
  verdict: 'allowed' | 'forbidden' | 'unknown';
  /** 公式の頁の URL（https）。 */
  page: string | null;
  /** 頁を読んだ日（YYYY-MM-DD）。 */
  readOn: string | null;
  /** 頁の原文の短い引用。 */
  quote: string | null;
};

/** 順に: 自動の投稿・自動の返事・AI の表示・1 人が持てるアカウントの数・アカウントを作る事。 */
export const NOAH_CREATE_OFFICIAL_TOPICS: readonly NoahCreateOfficialTopic[] = ['auto-post', 'auto-reply', 'ai-label', 'account-count', 'account-create'];
/** 引用の長さの上限（字）。候補の数字。 */
export const NOAH_CREATE_OFFICIAL_QUOTE_MAX = 200;

const unread = (topic: NoahCreateOfficialTopic): NoahCreateOfficialRule => ({ topic, verdict: 'unknown', page: null, readOn: null, quote: null });

/**
 * provider ごとの表。instagram の 5 行は、2026-12-26 に公式の頁を読んだ後も unknown のまま。
 * どの行も、条件が付くか、頁が問いに答えていないか、頁が読めなかった。読んだ頁と引用は docs/services/noah-create-influencer.md にある。
 */
export const NOAH_CREATE_OFFICIAL_RULES: Readonly<Record<'instagram', readonly NoahCreateOfficialRule[]>> = {
  instagram: NOAH_CREATE_OFFICIAL_TOPICS.map(unread),
};

const isPage = (value: string | null): boolean => typeof value === 'string' && URL.canParse(value) && new URL(value).protocol === 'https:';
const isDay = (value: string | null): boolean => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().startsWith(value);
};
const isQuote = (value: string | null): boolean => typeof value === 'string' && value.trim() !== '' && value.length <= NOAH_CREATE_OFFICIAL_QUOTE_MAX;

/**
 * 工程をだれがするか。'auto' = Agent が自動でする、'owner' = 本人がする、'never' = 作らない・動かさない。
 * 仮の決め: 同じ topic の行が 2 つ以上ある時は守る側に倒す（1 つでも forbidden なら 'never'、ほかは 'owner'）。
 */
export function noahCreateOfficialGate(rules: readonly NoahCreateOfficialRule[], topic: NoahCreateOfficialTopic): 'auto' | 'owner' | 'never' {
  const rows = rules.filter((rule) => rule.topic === topic);
  if (rows.some((rule) => rule.verdict === 'forbidden')) return 'never';
  const [rule] = rows;
  return rows.length === 1 && rule.verdict === 'allowed' && isPage(rule.page) && isDay(rule.readOn) ? 'auto' : 'owner';
}

/** 自動の投稿か、アカウントを作る事が禁じられている時は、この種類はまるごとできない。別の種類へ入れ替える。入れ替え先はここでは選ばない。 */
export function noahCreateOfficialMustReplace(rules: readonly NoahCreateOfficialRule[]): boolean {
  return (['auto-post', 'account-create'] as const).some((topic) => noahCreateOfficialGate(rules, topic) === 'never');
}

export type NoahCreateOfficialProblem = { topic: string; problem: 'missing' | 'duplicate' | 'unknown-topic' | 'verdict' | 'page' | 'read-on' | 'quote' };

/** 表の形の検査。空なら正しい。unknown の行は、頁・読んだ日・引用が空でもよいが、書いてあるなら形が正しい事。 */
export function checkNoahCreateOfficialRules(rules: readonly NoahCreateOfficialRule[]): NoahCreateOfficialProblem[] {
  const problems: NoahCreateOfficialProblem[] = [];
  for (const topic of NOAH_CREATE_OFFICIAL_TOPICS) {
    const count = rules.filter((rule) => rule.topic === topic).length;
    if (count !== 1) problems.push({ topic, problem: count === 0 ? 'missing' : 'duplicate' });
  }
  for (const { topic, verdict, page, readOn, quote } of rules) {
    if (!NOAH_CREATE_OFFICIAL_TOPICS.includes(topic)) problems.push({ topic, problem: 'unknown-topic' });
    if (!['allowed', 'forbidden', 'unknown'].includes(verdict)) problems.push({ topic, problem: 'verdict' });
    const mayBeEmpty = verdict === 'unknown';
    if (!(mayBeEmpty && page === null) && !isPage(page)) problems.push({ topic, problem: 'page' });
    if (!(mayBeEmpty && readOn === null) && !isDay(readOn)) problems.push({ topic, problem: 'read-on' });
    if (!(mayBeEmpty && quote === null) && !isQuote(quote)) problems.push({ topic, problem: 'quote' });
  }
  return problems;
}
