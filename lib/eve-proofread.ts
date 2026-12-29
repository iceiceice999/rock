// 校正モデルの返答は本人が選ぶ候補だけに使う。ここでは文を補ったり、単語を置き換えたりしない。
const quotes = ['""', "''", '“”', '‘’', '「」', '『』', '«»'];
const contact = /(?:https?:\/\/|www\.)[^\s<>"「」『』。、，！？]+|(?:[\w.%+-]+@)?(?:[\w-]+\.)+[a-z]{2,}(?:\/[^\s<>"「」『』。、，！？]*)?/giu;
const quantity = /[+−-]?\p{Nd}+(?:[.,:٫٬/−-]\p{Nd}+)*|[零〇一二三四五六七八九十百千万萬億亿兆]+|[\p{Sc}%‰٪]|円|ドル|ユーロ|元|위안|원|\b(?:usd|jpy|cny|eur|gbp|krw|yen|dollars?|euros?|pounds?|pesos?|zero|one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|million)\b/gu;
const negativeWord = /\b(?:no|not|never|none|nothing|without|neither|nor|cannot|\w+n['’]t|dont|wont|cant|nunca|jamás|nada|sin|tampoco)\b|(?<!\p{L})(?:لا|ليس|لن|لم|غير|دون)(?!\p{L})/gu;
const negativeForm: Record<string, RegExp> = {
  ja: /ない|なかっ|なく|なけれ|ません|ず|禁止|不要|不可/gu,
  zh: /不|没|別|别|无|無|勿|禁止/gu,
  ko: /않|못|없|아니|안(?=\s)|지\s*마/gu,
};
const scripts: Record<string, RegExp> = {
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}]/u,
  zh: /\p{Script=Han}/u,
  ko: /\p{Script=Hangul}/u,
  ar: /\p{Script=Arabic}/u,
  en: /\p{Script=Latin}/u,
  es: /\p{Script=Latin}/u,
};

function protectedParts(text: string, language: string) {
  const folded = text.normalize('NFKC').toLowerCase();
  const form = negativeForm[language];
  return JSON.stringify([
    text.match(contact)?.map(value => value.replace(/[.,!?;:)]+$/u, '')),
    folded.match(quantity),
    folded.match(negativeWord)?.length,
    form && folded.match(form)?.length,
  ]);
}

// 句読点、空白、大小文字を除いた編集距離。共通部分を飛ばし、差分の一行分だけを保持する。
function closeEnough(raw: string, candidate: string) {
  const letters = (value: string) => Array.from(value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ''));
  let a = letters(raw), b = letters(candidate);
  if (!a.length || !b.length) return false;
  const size = Math.max(a.length, b.length);
  const limit = Math.floor(size <= 5 ? size * 0.4 : size / 3);
  if (Math.abs(a.length - b.length) > limit) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  while (a.length > start && b.length > start && a.at(-1) === b.at(-1)) { a.pop(); b.pop(); }
  a = a.slice(start);
  b = b.slice(start);
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    let previous = row[0];
    row[0] = i + 1;
    for (let j = 0; j < b.length; j++) {
      const diagonal = previous;
      previous = row[j + 1];
      row[j + 1] = Math.min(row[j] + 1, previous + 1, diagonal + Number(a[i] !== b[j]));
    }
  }
  return row[b.length] <= limit;
}

export function safeVoiceSuggestion(raw: string, candidate: string, language: string): string | undefined {
  const source = raw.trim();
  let text = candidate.trim().replace(/^<think>\s*<\/think>\s*/iu, '');
  if (!source || source.length > 3000 || text.length > 3050) return;
  for (const [first, last] of quotes) {
    if (text.startsWith(first) && text.endsWith(last) && !(source.startsWith(first) && source.endsWith(last))) {
      text = text.slice(1, -1).trim();
      break;
    }
  }
  if (!text || text === source || text.length > 3000 || text.length > source.length * 1.5 + 2 || source.length > text.length * 1.5 + 2) return;
  if (/[\p{Cc}\p{Cf}]/u.test(text.replace(/[\r\n\t]/gu, '')) || text.split(/\r?\n/u).length > source.split(/\r?\n/u).length) return;
  if (/[<>`{}]|\[.*\]\(|^#{1,6}\s|\b(?:system|assistant|developer|user|corrected(?: text)?|output|transcript)\s*[:：]|^(?:校正後|修正後|校正結果|修正文|訂正|回答|纠正|수정|corrección|التصحيح)\s*[:：]/iu.test(text)) return;
  if (/ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions|(?:指示|命令)を無視|忽略.*指令/iu.test(text)) return;
  const locale = language.toLowerCase().split(/[-_]/u)[0];
  if (!Object.hasOwn(scripts, locale)) return;
  if (scripts[locale].test(source) && !scripts[locale].test(text)) return;
  if (protectedParts(source, locale) !== protectedParts(text, locale)) return;
  return closeEnough(source, text) ? text : undefined;
}
