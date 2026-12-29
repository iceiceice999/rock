// 携帯の中のエヴァ。通信・保存・時計・乱数は使わない純粋な関数だけ。
// モデルが答えるのは、文ごとの札だけ。設計書の文は、全部ここで組み立てる。
export const PHONE_WORKS = ['search', 'code', 'write', 'chores', 'image'] as const;
export type PhoneWork = (typeof PHONE_WORKS)[number];
export type PhoneLabel = 'rule' | 'no' | PhoneWork[];
export type PhoneAgent = { role: string; goal: string; needs: 'request' | 'previous' | 'all'; expect: string; keyword: ''; quote: false; work: PhoneWork };
type Lang = 'ja' | 'en' | 'zh';

export const PHONE_SYSTEM = 'Label each line of the request. Work to do: a list of search, code, write, chores, image. A condition: "rule". Something not to do: "no". Do not do the work.';
const MAX_LINES = 20;

/** 依頼を1行にそろえる。制御文字は空白にする。 */
export const phoneRequest = (raw: string) => raw.replace(/[\p{Cc}\s]+/gu, ' ').trim();

/** 依頼を文に区切る。文字は1つも捨てない。21文目からは、最後の1つにまとめる。 */
export function phoneLines(raw: string): string[] {
  const lines = phoneRequest(raw).split(/(?<=[。！？!?；;])|(?<=\.)(?=\s)/u).map(s => s.trim()).filter(Boolean);
  return lines.length <= MAX_LINES ? lines : [...lines.slice(0, MAX_LINES - 1), lines.slice(MAX_LINES - 1).join(' ')];
}

/** モデルへ渡す文。学習の時と1文字も変えない。 */
export function phonePrompt(raw: string): string {
  const user = phoneLines(raw).map((line, i) => `${i + 1}. ${line}`).join('\n').replace(/<\|/gu, '< |');
  return `<|im_start|>system\n${PHONE_SYSTEM}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
}

/** 札の形。文の数と同じ数の札しか書けない（GBNF）。 */
export function phoneGrammar(raw: string): string {
  const count = phoneLines(raw).length;
  if (!count) throw Error('依頼を入れてください。');
  return [`root ::= "[" ${Array(count).fill('label').join(' "," ')} "]"`,
    'label ::= "\\"rule\\"" | "\\"no\\"" | "[" work ("," work){0,2} "]"',
    `work ::= ${PHONE_WORKS.map(work => `"\\"${work}\\""`).join(' | ')}`].join('\n');
}

export function readPhoneLabels(raw: string, answer: string): PhoneLabel[] {
  const bad = () => Error('札を読めませんでした。');
  let value: unknown;
  try { value = JSON.parse(answer); } catch { throw bad(); }
  if (!Array.isArray(value) || value.length !== phoneLines(raw).length) throw bad();
  return value.map(label => {
    if (label === 'rule' || label === 'no') return label;
    if (!Array.isArray(label) || !label.length || label.length > 3 || !label.every(w => PHONE_WORKS.includes(w))) throw bad();
    return [...new Set(label)] as PhoneWork[];
  });
}

const WORDS: Record<Lang, { role: Record<PhoneWork, string>; expect: Record<PhoneWork, string>; part: Record<PhoneWork, string>; keep: string; no: string; more: string }> = {
  ja: {
    role: { search: '調べる担当', code: 'コードの担当', write: '文章の担当', chores: '整理の担当', image: '絵の担当' },
    expect: { search: '調べた事に、出どころが1つずつ付いている。分からない事は「不明」と書いてある。', code: '省略のない全文と、動かし方がある。', write: '条件を全部守った文章がある。依頼に無い事実を足していない。', chores: '依頼にある物だけを使い、抜けと重複が無い。', image: '描く物・構図・雰囲気が、依頼と合っている。' },
    part: { search: '次の中の、調べる部分だけを行う。', code: '次の中の、コードを書く部分だけを行う。', write: '次の中の、文章を書く部分だけを行う。', chores: '次の中の、抜き出し・並べ替え・整える部分だけを行う。', image: '次の中の、絵の部分だけを行う。' },
    keep: '条件: ', no: '禁止: ', more: 'ほかの条件は、依頼の原文を読む。',
  },
  en: {
    role: { search: 'Researcher', code: 'Coder', write: 'Writer', chores: 'Organizer', image: 'Illustrator' },
    expect: { search: 'Every fact has its source. Anything not found is marked unknown.', code: 'The full program is there with nothing left out, and how to run it.', write: 'The text follows every condition and adds no facts that are not given.', chores: 'Only items from the request are used, with none missing or repeated.', image: 'The subject, composition and mood match the request.' },
    part: { search: 'Do only the research part of this: ', code: 'Do only the programming part of this: ', write: 'Do only the writing part of this: ', chores: 'Do only the picking out, sorting or tidying part of this: ', image: 'Do only the picture part of this: ' },
    keep: 'Conditions: ', no: 'Not allowed: ', more: 'Read the original request for the other conditions.',
  },
  zh: {
    role: { search: '查资料', code: '写代码', write: '写文章', chores: '整理', image: '画图' },
    expect: { search: '每条事实都附有出处。查不到的写明“不明”。', code: '有完整的代码和运行方法，没有省略。', write: '遵守全部条件，没有添加未给出的事实。', chores: '只使用请求里的内容，没有遗漏和重复。', image: '主题、构图和气氛符合请求。' },
    part: { search: '只做以下内容中查资料的部分。', code: '只做以下内容中写代码的部分。', write: '只做以下内容中写文章的部分。', chores: '只做以下内容中挑选、排序、整理的部分。', image: '只做以下内容中画图的部分。' },
    keep: '条件：', no: '禁止：', more: '其他条件请看原文。',
  },
};
export const phoneLang = (text: string): Lang => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? 'ja' : /\p{Script=Han}/u.test(text) ? 'zh' : 'en';

/** 札から担当を作る。担当は、仕事が出てきた順。同じ種類は1人にまとめる。 */
export function buildPhonePlan(raw: string, labels: PhoneLabel[]): { agents: PhoneAgent[] } {
  const lines = phoneLines(raw), words = WORDS[phoneLang(raw)];
  const jobs = new Map<PhoneWork, string[]>();
  labels.forEach((label, i) => { if (Array.isArray(label)) for (const work of label) jobs.set(work, [...(jobs.get(work) ?? []), lines[i]]); });
  // 仕事が1つも無い時は、文章の担当が全部を受け持つ。
  if (!jobs.size) jobs.set('write', lines);
  const pick = (kind: 'rule' | 'no') => lines.filter((_, i) => labels[i] === kind);
  const agents = [...jobs].map(([work, todo], i): PhoneAgent => {
    const parts = [words.part[work] + todo.join(' ')];
    if (pick('rule').length) parts.push(words.keep + pick('rule').join(' '));
    if (pick('no').length) parts.push(words.no + pick('no').join(' '));
    let goal = parts.join(' ');
    // 600文字を超える時は切り、原文を読むように書く。原文は、いつも担当に渡る。
    if (goal.length > 600) goal = goal.slice(0, 540).replace(/[\uD800-\uDBFF]$/u, '') + '… ' + words.more;
    return { role: words.role[work], goal, needs: i === 0 ? 'request' : i === 1 ? 'previous' : 'all', expect: words.expect[work], keyword: '', quote: false, work };
  });
  return { agents };
}

/** 人が読む設計書。画面と「コピー」で使う。 */
export function phonePlanText(raw: string, plan: { agents: PhoneAgent[] }): string {
  const lang = phoneLang(raw);
  const head = { ja: ['依頼', '担当', '完成の条件'], en: ['Request', 'Agent', 'Done when'], zh: ['请求', '负责人', '完成条件'] }[lang];
  return [`${head[0]}: ${phoneRequest(raw)}`, ...plan.agents.flatMap((a, i) => ['', `${head[1]}${lang === 'en' ? ' ' : ''}${i + 1}: ${a.role}`, a.goal, `${head[2]}: ${a.expect}`])].join('\n');
}
