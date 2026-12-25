// 問いのファイル（questions.jsonl）を作る。材料は、Noah の棚に出している道具の名前と 1 行の説明だけ。
// 測った後に作り直すと、前の結果と比べられなくなる（問いのハッシュが変わる）。
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SOURCE = 'data/noah-tool-plain-ja.json';
const sourceUrl = new URL('../../' + SOURCE, import.meta.url);
export const questionsUrl = new URL('./questions.jsonl', import.meta.url);
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

const STYLES = ['小学生にもわかる言葉で', 'はじめて使う人に電話で話すつもりで'];
export const RUBRIC = [
  { say: '「入れると」という言葉が入っている', test: (s) => s.includes('入れると') },
  { say: '算用数字か英字が入っている', test: (s) => /[0-9A-Za-z]/.test(s) },
  { say: '読点（、）が入っている', test: (s) => s.includes('、') },
];

/** 棚の 50 系列から、道具を 4 つずつ取る。順番は系列の名前の順で、いつ作っても同じ。 */
export function passages(raw) {
  const { series } = JSON.parse(raw);
  const out = [];
  for (const id of Object.keys(series).sort()) {
    const picked = [];
    for (const [entry] of Object.values(series[id])) {
      const { name, line } = entry ?? {};
      if (!name || !line || name.length > 24 || line.length > 45 || !/^[^。\n]+。$/.test(line)) continue;
      if (/[@/]|https?:|鍵|トークン|パスワード/.test(name + line)) continue;
      if (picked.some((p) => p.name === name || p.line === line)) continue;
      picked.push({ name, line });
      if (picked.length === 4) break;
    }
    if (picked.length === 4) out.push({ series: id, items: picked });
    if (out.length === 50) break;
  }
  if (out.length !== 50) throw new Error('公開の説明が足りません。');
  return out;
}

export function buildQuestions(raw) {
  const list = passages(raw);
  const pad = (n) => String(n).padStart(3, '0');
  const questions = [];
  list.forEach(({ series, items }, i) => {
    STYLES.forEach((style, s) => questions.push({
      id: `rephrase-${pad(i * 2 + s + 1)}`, kind: 'rephrase', length: 'long', maxTokens: 200, series,
      prompt: `次の 4 つの道具の説明を、${style}言い換えてください。書いていない事を足さないでください。\n\n${items.map((x) => `・${x.name}: ${x.line}`).join('\n')}`,
      expected: null,
    }));
    const target = items[i % 4];
    questions.push({
      id: `extract-${pad(i + 1)}`, kind: 'extract', length: 'short', maxTokens: 50, series,
      prompt: `次の一覧から、「${target.name}」の説明を、1 文字も変えずに抜き出してください。説明の文だけを答えてください。\n\n${items.map((x) => `・${x.name}: ${x.line}`).join('\n')}`,
      expected: target.line,
    });
    const scored = items[(i + 1) % 4].line;
    questions.push({
      id: `score-${pad(i + 1)}`, kind: 'score', length: 'short', maxTokens: 50, series,
      prompt: `次の文を、3 つの物差しで調べてください。\n\n文: ${scored}\n\n${RUBRIC.map((r, n) => `${n + 1}. ${r.say}`).join('\n')}\n\n物差しの順に「はい」か「いいえ」を、「・」でつないで、それだけを答えてください。例: はい・いいえ・はい`,
      expected: RUBRIC.map((r) => (r.test(scored) ? 'はい' : 'いいえ')).join('・'),
    });
  });
  const header = { schema: 'noah-llm-lot-questions/1', source: SOURCE, sourceSha256: sha256(raw), count: questions.length };
  return [header, ...questions].map((x) => JSON.stringify(x)).join('\n') + '\n';
}

export function loadQuestions(text = readFileSync(questionsUrl, 'utf8')) {
  const [header, ...questions] = text.trimEnd().split('\n').map((l) => JSON.parse(l));
  if (header.schema !== 'noah-llm-lot-questions/1' || header.count !== questions.length) throw new Error('問いのファイルが読めません。');
  return { header, questions, sha256: sha256(text) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(questionsUrl, buildQuestions(readFileSync(sourceUrl, 'utf8')));
}
