// お手本の文を、無検閲の先生に書かせ、どの札のつもりだったかを教えずに、もう一度札を付けさせる。2回が一致した文だけを残す。
// 使い方: node --experimental-strip-types bank.mjs --port=8080 --per=150 --out=<Gitの外>/bank.jsonl [--langs=en,zh]
import fs from 'node:fs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const url = `http://127.0.0.1:${Number(arg.port)}/v1/chat/completions`, per = Number(arg.per), out = arg.out;
const LANG = { en: 'English', zh: 'Simplified Chinese', ja: 'Japanese' };
const LABEL = {
  search: 'asks to look up facts outside the message (web, sources, current rules, comparisons)',
  code: 'asks to write or repair a program, script, formula or web page',
  write: 'asks to write or rewrite text (message, article, names, plan, translation)',
  chores: 'asks only to pick out, count, sort, group or reformat things already given in the message',
  image: 'asks to make or edit a picture',
  rule: 'does not ask for work; it gives a condition, limit, number, fact or background',
  no: 'does not ask for work; it says what must not be done',
  // 1つの文に、仕事が2つある物。左が先、右が後。
  'search+write': 'asks to look up outside facts AND to write a text from them',
  'search+chores': 'asks to look up outside facts AND to put them in a table or sorted list',
  'code+write': 'asks to write or repair a program AND to write an explanation of it',
  'image+write': 'asks to make a picture AND to write a text to go with it',
  'chores+write': 'asks to pick out or sort given things AND to write a text from them',
  'search+code': 'asks to look up outside facts AND to write a program using them',
};
const PEOPLE = ['a shop owner', 'a student', 'a parent', 'an engineer', 'a nurse', 'a musician', 'a farmer', 'an office worker', 'a retired person', 'a tour guide', 'a photographer', 'a small charity'];
// 話題を回して、似た文に偏らないようにする。
const TOPICS = ['cooking', 'travel', 'school', 'health and exercise', 'music', 'money and receipts', 'gardening', 'pets', 'old buildings', 'clothes', 'moving house', 'games', 'science', 'a family event', 'repairs at home', 'books', 'weather', 'a local festival', 'photos', 'a small shop', 'cars and trains', 'languages', 'art', 'a club or team'];
async function ask(prompt, schema, temperature, seed) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    messages: [{ role: 'user', content: prompt }], temperature, seed, max_tokens: 1500, chat_template_kwargs: { enable_thinking: false },
    response_format: { type: 'json_schema', json_schema: { name: 'a', schema } } }) });
  if (!res.ok) throw Error('モデルの応答 ' + res.status);
  return JSON.parse((await res.json()).choices[0].message.content);
}
const have = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const seen = new Set(have.map(r => r.text)), count = {};
for (const r of have) count[r.lang + r.label] = (count[r.lang + r.label] ?? 0) + 1;
const clean = (t, lang) => typeof t === 'string' && t.length >= (lang === 'en' ? 12 : 5) && t.length <= 160 && !/[\p{Cc}<>|{}]/u.test(t) &&
  !/https?:|@|\d{7,}/u.test(t) && (lang === 'en' ? /^[\p{ASCII}’‘“”–—é]+$/u.test(t) : lang === 'ja' ? /[ぁ-んァ-ン]/u.test(t) : /\p{Script=Han}/u.test(t) && !/[ぁ-んァ-ン]/u.test(t));
let tries = 0;
const langs = (arg.langs ?? 'en,zh,ja').split(',').filter(lang => LANG[lang]);
for (const lang of langs) for (const label of Object.keys(LABEL)) {
  for (let turn = 0; (count[lang + label] ?? 0) < per && turn < per; turn++) {
    const who = PEOPLE[(turn + tries++) % PEOPLE.length];
    let list;
    try {
      list = (await ask(`Write 10 different single sentences in ${LANG[lang]} that ${who} could type to an assistant. The topic is ${TOPICS[(turn * 5 + tries) % TOPICS.length]}. Each sentence ${LABEL[label]}. Vary the wording, length and politeness. Do not start two sentences the same way. One sentence each. No names of real people or companies.`,
        { type: 'object', required: ['s'], additionalProperties: false, properties: { s: { type: 'array', minItems: 10, maxItems: 10, items: { type: 'string' } } } }, 0.9, 1000 + turn)).s
        .map(t => t.trim()).filter(t => clean(t, lang) && !seen.has(t));
      if (!list.length) continue;
      const again = (await ask('Label each sentence with one word.\n' + Object.entries(LABEL).map(([k, v]) => `${k}: the sentence ${v}`).join('\n') + '\n\n' + list.map((t, i) => `${i + 1}. ${t}`).join('\n'),
        { type: 'object', required: ['l'], additionalProperties: false, properties: { l: { type: 'array', minItems: list.length, maxItems: list.length, items: { enum: Object.keys(LABEL) } } } }, 0, 1)).l;
      for (const [i, text] of list.entries()) if (again[i] === label && (count[lang + label] ?? 0) < per) {
        seen.add(text); count[lang + label] = (count[lang + label] ?? 0) + 1;
        fs.appendFileSync(out, JSON.stringify({ lang, label, text }) + '\n');
      }
    } catch (error) { console.error(lang, label, String(error).slice(0, 120)); }
  }
  console.log(lang, label, count[lang + label] ?? 0);
}
