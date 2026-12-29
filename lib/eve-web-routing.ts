import { isNoahUnfilteredModelName } from './noah-model-catalog.mjs';

export type EveWebProvider = 'codex' | 'claude' | 'openrouter';

// 相談文から決めるのは作業の種類だけ。接続状態と送信許可は呼び出し元で確認する。
// 設計案・手の実行・最新情報の確認は、いつもの Eve の流れに残す。
const keepInEve = [
  /エージェント|エイジェント|設計案|(?:前|さっき|この|その)の?設計|手順(?:を|の)?(?:作|つく|組|直|修正|づくり)|自動化|自動で|定期実行|繰り返し|くり返し|毎[朝昼晩日週月年]|ワークフロー|ボット|ツール|道具/u,
  /連携|予約|通知|送信|送って|送る|実行|投稿して|公開して|保存して|削除して|ファイルを開|ログインして|接続して/u,
  /最新|直近|今日|きょう|昨日|明日|今[週月年朝夜]|現在|今の|いまの|今時点|リアルタイム|ニュース|天気|相場|株価|検索|調べ|調査|リサーチ|出典|情報源|裏取り|ファクトチェック|サイトを開|ウェブで|ネットで|ブラウザ/u,
  /\b(?:(?:ai[- ]?)?agents?|agentic|bots?|automation|automat(?:e[ds]?|ing|ically)|workflows?|schedules?|scheduled|recurring|daily|weekly|monthly|reminders?|tools?|mcp|cron|notify|publish|send|execute|deploy|upload|download|delete)\b/i,
  /\b(?:run|open) (?:a |the |this )?(?:file|command|script|tool|app|website|url|link)\b|\b(?:each|every) (?:day|morning|night|week|month)\b|\b(?:previous|earlier|that|this) (?:design|workflow)\b/i,
  /https?:\/\/|\b(?:search|browse|research|google|lookup|latest|recent|current|currently|today|tomorrow|yesterday|news|weather|live|stocks?|prices?|sources?|citations?|up[ -]to[ -]date|real[ -]?time|fact[ -]?check|right now|look up|this (?:week|month|year))\b/i,
];

function taskOf(text: string) {
  if (/コード|実装|デバッグ|バグ|エラー|例外|不具合|リファクタ|正規表現|関数|プログラミング|スクリプト|アルゴリズム|技術的|\b(?:code|coding|debug\w*|bug\w*|error\w*|implement\w*|refactor\w*|regex|programming|algorithm\w*|functions?|typescript|javascript|python|rust|sql|html|css|api|stacktrace)\b/i.test(text)) return 'code';
  if (/要約|まとめて|まとめる|整理して|統合|比較|要点|\b(?:summari[sz]\w*|summary|synthesi[sz]\w*|compare|comparison|digest|tldr)\b/i.test(text)) return 'synthesize';
  if (/計画|プラン|戦略|企画|提案|段取り|方針|手順|優先順位|\b(?:plans?|planning|strateg\w*|proposal|roadmap|prioriti[sz]\w*)\b/i.test(text)) return 'plan';
  if (/分析|考察|推論|証明|検討|評価|判断|解説|数式|\b(?:analy[sz]\w*|analysis|reasoning|prove|proof|evaluate|critique|math)\b/i.test(text)) return 'analysis';
  if (/抽出|抜き出|取り出|\b(?:extract\w*|pull out)\b/i.test(text)) return 'extract';
  if (/整形|書式|並べ替|表に|形式に|変換|\b(?:reformat\w*|format|convert|json|csv|yaml|xml|markdown|sort)\b/i.test(text)) return 'reformat';
  if (/分類|仕分|振り分|ラベル|タグ付|\b(?:classif\w*|categories|categori[sz]\w*|tag|label)\b/i.test(text)) return 'classify';
  return 'write';
}

const technical = ['codex', 'claude', 'openrouter'] as const;
const editorial = ['claude', 'codex', 'openrouter'] as const;
const simple = ['openrouter', 'codex', 'claude'] as const;

export function eveWebRoute(text: string, providers: readonly EveWebProvider[]): { provider: EveWebProvider; task: string } | null {
  if (typeof text !== 'string' || text.length > 3000 || !Array.isArray(providers)) return null;
  const words = text.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu, '').trim();
  if (!words || keepInEve.some(rule => rule.test(words))) return null;
  const task = taskOf(words);
  const order = task === 'classify' && words.length <= 512 ? simple
    : ['code', 'extract', 'reformat', 'classify'].includes(task) ? technical : editorial;
  const provider = order.find(value => providers.includes(value));
  if (!provider) return null;
  const japanese = /[ぁ-んァ-ヶ一-龯]|\bJapanese\b/iu.test(words);
  return { provider, task: japanese ? task + '-ja' : task };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// 数値に丸めるとごく小さな有料単価が 0 に化ける。明示的にゼロの単価だけを通す。
function zero(value: unknown) {
  return value === 0 || (typeof value === 'string' && /^0(?:\.0+)?$/.test(value));
}

function freeChatId(model: unknown): string | null {
  if (!record(model)) return null;
  const { id, architecture, pricing, context_length: context } = model;
  if (typeof id !== 'string' || id.length > 160 || !/^\w[\w.-]*\/\w[\w.-]*:free$/.test(id) ||
      id.startsWith('openrouter/') ||
      isNoahUnfilteredModelName(id) || isNoahUnfilteredModelName(model.name) ||
      /(?:^|[-_/.])(?:embed\w*|rerank\w*|guard\w*|moderation|search|online|sonar|tools?|base)(?:[-_/.]|:)/i.test(id)) return null;
  if (!record(pricing) || !zero(pricing.prompt) || !zero(pricing.completion) ||
      ('request' in pricing && !zero(pricing.request)) || ('internal_reasoning' in pricing && !zero(pricing.internal_reasoning))) return null;
  if (typeof context !== 'number' || !Number.isSafeInteger(context) || context < 8192 || !record(architecture)) return null;
  const { input_modalities: input, output_modalities: output } = architecture;
  if (!Array.isArray(input) || !input.includes('text') || !Array.isArray(output) || output.length !== 1 || output[0] !== 'text') return null;
  return id;
}

// 候補の説明文は命令にも実測値にも使わない。候補を試すために相談を複数の相手へ送ることはない。
function fit(task: string, id: string) {
  const coding = /coder|coding|codestral|devstral|\bcode\b/i.test(id);
  const reasoning = /reason|thinking|\br1\b|gpt-oss|\bmath\b/i.test(id);
  const small = /mini|small|flash|nano|lite|\b[1-9]b\b/i.test(id);
  let score = /instruct|chat/i.test(id) ? 2 : 0;
  if (task.endsWith('-ja') && /japanese|japan|sakura|swallow|elyza|qwen|gemma/i.test(id)) score += 4;
  if (task.startsWith('code')) return score + (coding ? 16 : 0);
  if (coding) score -= 6;
  if (/^(?:analysis|plan|synthesize)/.test(task)) return score + (reasoning ? 12 : 0) - (small ? 2 : 0);
  if (reasoning) score -= 5;
  if (/^(?:classify|extract|reformat)/.test(task) && small) score += 8;
  return score;
}

export function eveFreeModel(task: string, models: unknown): string | null {
  if (typeof task !== 'string' || !record(models) || !Array.isArray(models.data)) return null;
  let best: string | null = null;
  let top = -Infinity;
  for (const model of models.data) {
    const id = freeChatId(model);
    if (!id) continue;
    const score = fit(task, id);
    if (score > top || (score === top && best !== null && id < best)) {
      best = id;
      top = score;
    }
  }
  return best;
}
