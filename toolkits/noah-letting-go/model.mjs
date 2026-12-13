/**
 * Asks a language model to answer the questions of
 * docs/noah/letting-go-philosophy.md about one file.
 *
 * The default model runs on this machine (Ollama on 127.0.0.1), so the
 * file's words never leave it. A cloud model (Anthropic) is used only when
 * the person turned it on with `allowCloud`, because the excerpt is sent out.
 * The model only answers; record.mjs `classify` decides the split.
 */
import { JUDGE_VERSION, QUESTIONS, normaliseAnswers, shortText } from './record.mjs';

export const DEFAULT_LOCAL_MODEL = 'ollama:qwen2.5:7b-instruct';
const OLLAMA_HOSTS = ['127.0.0.1', 'localhost', '[::1]'];

export const SYSTEM_PROMPT = `あなたは「手放す物を見分ける」Agent の判定係です。本人のパソコンにある 1 つのファイルについて、決まった問いに答えます。
決める事は「この物の中に、今の本人がいるか」です。古い・開いていない、だけでは理由にしません。

問い（答えは決まった値だけ）:
- q1: ${QUESTIONS.q1} → "yes" | "no" | "unknown"
  本人が書いた・作った・写っている・本人が選んで集めた・本人に宛てられた物なら yes。大量に配られた物（チラシ・パンフレット・広告・公開の資料）は no。
- q2: ${QUESTIONS.q2} → "lived" | "not-taken" | "neither" | "unknown"
  実際に参加した・決めた・作った事の跡なら lived。入らなかったサークル、行かなかった説明会、申し込まなかった募集の資料のように、本人がその道を生きていないなら not-taken。どちらでもない道具（説明書など）は neither。
- q3: ${QUESTIONS.q3} → "yes" | "no" | "unknown"
  下の「今のわたし」の、今している事・まだ生きている計画に役立つなら yes。終わった事にだけ関わるなら no。
- q4: ${QUESTIONS.q4} → "yes" | "no" | "unknown"
  公開の資料・説明書・インストーラー・配布物なら yes。本人だけが持つ一つしかない物なら no。
- q5: ${QUESTIONS.q5} → "yes" | "no" | "unknown"
  税・会計・契約・身分・資格・健康・医療・他の人の個人情報・預かり物なら yes。
- q6: ${QUESTIONS.q6} → "yes" | "no" | "unknown"
  書かれた日付がすべて過ぎ、その日のためだけの物（説明会・募集・クーポン・イベント案内）なら yes。行ったイベントの記録は no。
- q8: ${QUESTIONS.q8} → "keep" | "discard" | "unknown"

決まり:
- わからない時は "unknown"。推測で "no" にしない。
- 本人を責める言葉、本人の気持ちを決めつける言葉を書かない。
- reason は、本人が読んで納得できる日本語の 1 文（80 字まで）。どの問いが決め手かがわかるように書く。
- question は、迷った時に本人へ聞く 1 文（60 字まで）。迷っていなければ空の文字。
- 出力は JSON だけ: {"q1":..,"q2":..,"q3":..,"q4":..,"q5":..,"q6":..,"q8":..,"reason":"..","question":".."}`;

/** The person's card, as the model reads it. */
export function profileText(profile) {
  const lines = [];
  const add = (label, list) => {
    if (list?.length) lines.push(`${label}: ${list.join(' / ')}`);
  };
  if (profile?.name) lines.push(`呼び名: ${profile.name}`);
  add('今している事', profile?.doingNow);
  add('まだ生きている計画', profile?.livePlans);
  add('大事な人', profile?.people);
  add('もう終わった事', profile?.finished);
  add('手放してよい物の例', profile?.letGoExamples);
  add('絶対に残す物の例', profile?.keepExamples);
  return lines.length ? lines.join('\n') : '（まだ書かれていません。q3 は "unknown" にする）';
}

/** The facts about one file, as the model reads them. The full path stays out; the folder names are kept. */
export function fileText(file, today) {
  const lines = [
    `今日: ${today}`,
    `置き場所: ${shortText(file.rel, 200)}`,
    `大きさ: ${file.size} バイト`,
    `最後に変えた日: ${file.modifiedAt?.slice(0, 10) ?? '不明'}`,
  ];
  if (file.createdAt) lines.push(`作った日: ${file.createdAt.slice(0, 10)}`);
  if (file.facts?.lastOpenedAt) lines.push(`最後に開いた日: ${file.facts.lastOpenedAt.slice(0, 10)}`);
  if (file.facts?.downloadedFrom?.length) lines.push(`ダウンロード元: ${file.facts.downloadedFrom.join(', ')}`);
  if (file.facts?.authors?.length) lines.push(`作者の記録: ${file.facts.authors.join(', ')}`);
  if (file.signals?.notTakenWords?.length) lines.push(`勧誘・配布の言葉: ${file.signals.notTakenWords.join('、')}`);
  if (file.signals?.dates?.length) lines.push(`中の日付: ${file.signals.dates.slice(-5).join(', ')}`);
  lines.push(`中身（${file.excerpt?.method ?? '未読'}）: ${file.excerpt?.text ? file.excerpt.text : '（読めていない）'}`);
  return lines.join('\n');
}

export function buildMessages(file, profile, today) {
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `今のわたし:\n${profileText(profile)}\n\nファイル:\n${fileText(file, today)}` },
  ];
}

/** Reads the first JSON object in the model's reply. */
export function parseReply(text) {
  const value = typeof text === 'string' ? text : '';
  const start = value.indexOf('{');
  const end = value.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const raw = JSON.parse(value.slice(start, end + 1));
    return {
      answers: normaliseAnswers(raw),
      reason: shortText(typeof raw.reason === 'string' ? raw.reason : '', 140),
      question: shortText(typeof raw.question === 'string' ? raw.question : '', 120),
    };
  } catch {
    return null;
  }
}

/**
 * Makes the `ask(messages) -> text` function for a model spec:
 * "ollama:<name>" (this machine), "anthropic:<name>" (cloud, needs allowCloud),
 * or "none". Returns null for "none".
 */
export function modelClient(spec, { allowCloud = false, env = process.env, fetchImpl = fetch } = {}) {
  if (!spec || spec === 'none') return null;
  const [provider, ...rest] = String(spec).split(':');
  const name = rest.join(':');
  if (!name) throw new Error('MODEL_NAME_MISSING');
  if (provider === 'ollama') {
    const base = new URL(env.SKY_OLLAMA_BASE_URL || 'http://127.0.0.1:11434');
    if (!OLLAMA_HOSTS.includes(base.hostname)) throw new Error('OLLAMA_MUST_BE_LOCAL');
    return {
      spec,
      local: true,
      async ask(messages) {
        const response = await fetchImpl(new URL('/api/chat', base), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model: name, messages, stream: false, format: 'json', options: { temperature: 0, seed: 7 } }),
          signal: AbortSignal.timeout(120_000),
        });
        if (!response.ok) throw new Error(`OLLAMA_${response.status}`);
        const body = await response.json();
        return body?.message?.content ?? '';
      },
    };
  }
  if (provider === 'anthropic') {
    if (!allowCloud) throw new Error('CLOUD_MODEL_NEEDS_CONSENT');
    const key = env.ANTHROPIC_API_KEY;
    if (!key) throw new Error('ANTHROPIC_API_KEY_MISSING');
    return {
      spec,
      local: false,
      async ask(messages) {
        const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
        const response = await fetchImpl('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({
            model: name,
            max_tokens: 400,
            temperature: 0,
            system,
            messages: messages.filter((m) => m.role !== 'system'),
          }),
          signal: AbortSignal.timeout(120_000),
        });
        if (!response.ok) throw new Error(`ANTHROPIC_${response.status}`);
        const body = await response.json();
        return (body?.content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('');
      },
    };
  }
  throw new Error('UNKNOWN_MODEL_PROVIDER');
}

/** Asks once, and once more if the reply is not valid JSON. Returns null when both fail. */
export async function askQuestions(client, file, profile, today) {
  const messages = buildMessages(file, profile, today);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const parsed = parseReply(await client.ask(messages));
      if (parsed) return { ...parsed, model: client.spec, judgeVersion: JUDGE_VERSION };
    } catch (error) {
      if (attempt === 1) return { error: String(error?.message ?? error).slice(0, 80) };
    }
  }
  return null;
}
