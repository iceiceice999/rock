/**
 * Eve の「中国語で調べる」依頼を、外部通信なしで準備する純粋関数。
 *
 * ここでは検索語を作るだけで、検索・引用の取得・コードの取込み・権限付与はしない。
 * 未知の日本語を推測で中国語へ訳すと、検索語と出典の境界が失われるため、missing に残す。
 */

export type EveResearchSource = { url: string; title: string };
export type EveResearchPreparation = {
  queries: string[];
  sources: EveResearchSource[];
  missing: string[];
};

export const EVE_ACTION_RESEARCH_REF = 'eve-action:chinese-public-research';

// 長い語を先に置く。ここにない日本語を「翻訳できた」とは扱わない。
const TOPIC_MAP: ReadonlyArray<readonly [string, string]> = [
  ['ゲーム広告の収益モデル', '游戏广告 盈利模式'],
  ['広告収益モデル', '广告收入模式'],
  ['収益モデル', '盈利模式'],
  ['ゲーム広告', '游戏广告'],
  ['ゲーム市場', '游戏市场'],
  ['ゲーム', '游戏'],
  ['広告', '广告'],
  ['収益化', '变现'],
  ['収益', '收入'],
  ['市場', '市场'],
  ['競合', '竞争对手'],
  ['購買心理', '购买心理'],
  ['消費者', '消费者'],
  ['マーケティング', '营销'],
  ['事例', '案例'],
  ['料金', '价格'],
  ['価格', '价格'],
  ['市場規模', '市场规模'],
  ['広告費', '广告费用'],
];

const REQUEST_WORDS = /中国語|中文|中国語圏|簡体字/u;
const RESEARCH_WORDS = /調べ|調査|リサーチ|検索|探し|情報|資料|出典|市場分析|知りたい/u;
const TRANSLATION_ONLY = /翻訳|訳して|和訳|英訳/u;
const URL_RE = /https?:\/\/[^\s)\]}>」』]+/giu;
const HAN = /\p{Script=Han}/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const PRESERVED_TOKEN = /(?:GPT[-\s]?\d+(?:\.\d+)?[A-Za-z0-9.-]*|[A-Za-z][A-Za-z0-9.+#_-]{1,63})/gu;
const EMAIL_RE = /[\w.!#$%&'*+/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+/gu;
const SENSITIVE_RE = /\b(?:sk|rk|pk|ghp|github_pat|xox[baprs]|AIza)[-_A-Za-z0-9]{8,}\b|\b[A-Fa-f0-9]{24,}\b|\b[A-Za-z0-9_-]{40,}\b/gu;
const SENSITIVE_QUERY_KEY = /token|secret|password|passwd|auth|authorization|api[_-]?key|session|cookie|email/iu;
const SAFE_PROPER_NAMES = new Set([
  'Android', 'Apple', 'Anthropic', 'Bilibili', 'ChatGPT', 'Claude', 'DeepSeek', 'DMM', 'Discord', 'eSIM', 'FANZA',
  'Gemini', 'Google', 'Instagram', 'LINE', 'Llama', 'Meta', 'OpenAI', 'Qwen', 'Roblox', 'Steam', 'TikTok', 'Unity',
  'YouTube', 'iOS', 'X',
]);
const MODEL_NAME = /^(?:GPT|Qwen|Claude|Gemini|Llama|DeepSeek|ChatGPT|Mistral|Mixtral|Phi|GLM|InternLM|Whisper|Ollama)[-_ .]?[A-Za-z0-9.-]*\d[A-Za-z0-9.-]*$/iu;

function cleanUrl(value: string): string {
  return value.replace(/[.,!?、。，：；]+$/gu, '');
}

function safeSourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) return false;
    return [...url.searchParams.keys()].every((key) => !SENSITIVE_QUERY_KEY.test(key));
  } catch {
    return false;
  }
}

function chineseLabel(value: string): boolean {
  return HAN.test(value) && !KANA.test(value);
}

/** Read only explicitly labelled Chinese sources; never fetches or infers page contents. */
function readSources(text: string): { sources: EveResearchSource[]; hadUrl: boolean } {
  const sources: EveResearchSource[] = [];
  const urls = [...text.matchAll(URL_RE)].map((match) => cleanUrl(match[0]));
  for (const url of urls) {
    const at = text.indexOf(url);
    const before = text.slice(Math.max(0, at - 120), at);
    const after = text.slice(at + url.length, at + url.length + 120);
    // Markdown [中文标题](url)、中文标题: url、url（中文标题）を許す。
    const label = /\[([^\]]+)\]\s*\($/u.exec(before)?.[1]
      ?? /(?:^|[\s,，;；:：])([^\n]{1,80})\s*[:：]\s*$/u.exec(before)?.[1]
      ?? /^\s*[（(]([^）)\n]{1,80})[）)]/u.exec(after)?.[1];
    if (label && chineseLabel(label.trim()) && safeSourceUrl(url) && !EMAIL_RE.test(label) && !SENSITIVE_RE.test(label)) {
      const title = label.trim();
      if (!sources.some((source) => source.url === url)) sources.push({ url, title });
    }
    EMAIL_RE.lastIndex = 0;
    SENSITIVE_RE.lastIndex = 0;
  }
  return { sources, hadUrl: urls.length > 0 };
}

function preservedTokens(text: string): string[] {
  const out: string[] = [];
  const safeText = text.replace(EMAIL_RE, ' ').replace(SENSITIVE_RE, ' ');
  for (const token of safeText.match(PRESERVED_TOKEN) ?? []) {
    const value = token.replace(/\s+/gu, '');
    const isModel = MODEL_NAME.test(value) && /^[A-Za-z][A-Za-z0-9.+#_ -]{1,31}$/u.test(value);
    if ((SAFE_PROPER_NAMES.has(value) || isModel) && !out.includes(value)) out.push(value);
  }
  return out;
}

function topicParts(text: string, sourceTitles: readonly string[] = []): { mapped: string[]; unknown: string[]; proper: string[] } {
  let rest = text.replace(URL_RE, ' ').replace(EMAIL_RE, ' ').replace(SENSITIVE_RE, ' ');
  const proper = preservedTokens(rest);
  for (const token of proper) rest = rest.replaceAll(token, ' ');
  for (const title of sourceTitles) rest = rest.replaceAll(title, ' ');
  const found: Array<{ index: number; end: number; target: string }> = [];
  for (const [source, target] of TOPIC_MAP) {
    let index = rest.indexOf(source);
    while (index >= 0) {
      found.push({ index, end: index + source.length, target });
      index = rest.indexOf(source, index + source.length);
    }
  }
  const mapped: string[] = [];
  for (const match of found.sort((a, b) => a.index - b.index || b.end - a.end)) {
    const covered = found.some((other) => other !== match && other.index <= match.index && other.end >= match.end && (other.index < match.index || other.end > match.end));
    if (covered) continue;
    if (!mapped.includes(match.target)) mapped.push(match.target);
    rest = rest.slice(0, match.index) + ' '.repeat(match.end - match.index) + rest.slice(match.end);
  }
  // 命令の定型句・助詞だけを消す。残った日本語は未対応として返し、勝手に訳さない。
  rest = rest
    .replace(/中国語圏|簡体字|中国語|中文|調査して|リサーチして|検索して|探して|調べて|調べる|リサーチ|検索|探して|探す|市場分析|について|ください|知りたい|教えて|お願いします|お願い|欲しい|ほしい|情報|資料|出典|する|して|たい|から|まで|で|に|の|を|は|が|と|へ|て/gu, ' ')
    .replace(/[「」『』、。・,，:：;；!?！？()（）「」\x5B\x5D{}]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  const unknown = rest ? [rest] : [];
  return { mapped, unknown, proper };
}

/**
 * 日本語の明示的な「中国語で調べる」依頼だけを準備する。
 * 戻り値が null の場合は、この入口の対象外（通常の会話・翻訳など）。
 */
export function prepareEveResearch(text: string): EveResearchPreparation | null {
  if (typeof text !== 'string' || !text.trim() || !REQUEST_WORDS.test(text) || !RESEARCH_WORDS.test(text) || (TRANSLATION_ONLY.test(text) && !/調べ|調査|検索|リサーチ/gu.test(text))) return null;
  const { sources, hadUrl } = readSources(text);
  const { mapped, unknown, proper } = topicParts(text, sources.map((source) => source.title));
  const queries: string[] = [];
  if (mapped.length) queries.push([...new Set([...mapped, ...proper])].join(' '));
  const missing = unknown.map((value) => `未対応の日本語（翻訳せず保留）: ${value}`);
  if (!mapped.length) missing.push('中国語の中心話題が未対応（固有名だけでは検索しない）');
  if (!sources.length) missing.push(hadUrl ? '中国語のタイトル付きHTTPS出典が必要（URLだけは引用しない）' : '中国語の原典URLと出典タイトルが未提供（保留）');
  return { queries, sources, missing };
}
