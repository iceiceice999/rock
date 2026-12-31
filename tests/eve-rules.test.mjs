import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, closeSync, fstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeEveRules, EVE_RULES_DEFAULT, EVE_RULES_MAX_CHARS, hasPersonalMarks, readEveRules } from '../lib/eve-rules.ts';
import { HANDOFF_CAUSES } from '../lib/eve-handoff.ts';
import { eveRulesPath, loadEveRules, sendLedger } from '../scripts/eve-rules.mjs';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const sample = readFileSync(file('examples/eve-agent-engineering/EVE.md'), 'utf8');
const all = seat => ({ design:seat, code:seat, write:seat, search:seat, chores:seat });
const fails = (text, message) => assert.throws(() => readEveRules(text), error => error.message === message, message);
const info = path => { const fd = openSync(path, 'r'); try { return fstatSync(fd); } finally { closeSync(fd); } };
function folder(run) {
  const dir = mkdtempSync(join(tmpdir(), 'eve-rules-'));
  try { return run(dir); } finally { rmSync(dir, { recursive:true, force:true }); }
}

void test('見本のファイルは、決まりのファイルが無い時と同じ決まりになる', () => {
  assert.deepEqual(readEveRules(sample), EVE_RULES_DEFAULT);
  assert.deepEqual(EVE_RULES_DEFAULT, { crew:null, outside:{ codex:{ ask:'each' }, codexCharsPerDay:null },
    stops:Object.fromEntries(HANDOFF_CAUSES.map(cause => [cause, 'continue'])), places:null, picture:null });
  assert.deepEqual(readEveRules(''), EVE_RULES_DEFAULT);
  // 見本の役割表は、頭の「> 」を消せばそのまま読める。
  const opened = readEveRules(sample.replace('> ## 役割表', '## 役割表').replace(/^> (- [^\n]+: qwen\S*)$/gmu, '$1'));
  assert.deepEqual(opened.crew.seats, { ...all('qwen'), chores:'qwen2.5:1.5b' });
});

void test('役割表は、書いた仕事だけを替え、使えないモデルを行の番号つきで断る', () => {
  assert.deepEqual(readEveRules('## 役割表\n- コード: codex\n- 雑用: qwen2.5:1.5b').crew,
    { name:'EVE.md', seats:{ ...all('qwen'), code:'codex', chores:'qwen2.5:1.5b' } });
  assert.deepEqual(readEveRules('## 役割表\n- design: huihui\n- 文章: qwen3:4b\n- search: qwen').crew.seats,
    { ...all('qwen'), design:'huihui', write:'qwen3:4b' });
  assert.equal(readEveRules('## 役割表\n- コード： ollama/qwen2.5-coder:7b').crew.seats.code, 'ollama/qwen2.5-coder:7b');
  assert.deepEqual(readEveRules('## 役割表').crew, { name:'EVE.md', seats:all('qwen') });
  for (const name of ['claude', 'Claude', 'CLAUDE'])
    fails('## 役割表\n- コード: ' + name, '2 行目: Claude は役割表に入れられません（2026-12-24 の決め）。');
  assert.equal(readEveRules('## 役割表\n- コード: ollama/some-abliterated:4b').crew.seats.code, 'ollama/some-abliterated:4b');
  for (const seat of ['gpt-9', 'constructor', 'ollama/gpt-oss:120b-cloud', 'ollama/no-tag'])
    fails('\n## 役割表\n- コード: ' + seat,
      '3 行目: モデルは qwen / qwen2.5:1.5b / qwen3:4b / huihui / codex / ollama/モデル名:版 から選んでください。');
  // 設計は採用の前に動くため、外のモデルを書けない。
  for (const line of ['設計: codex', 'design: codex', '設計： ｃｏｄｅｘ'])
    fails('## 役割表\n- ' + line, '2 行目: 設計は端末の中のモデルで行います。codex は設計に書けません。');
  for (const [name, work] of [['コード','code'], ['文章','write'], ['調べ物','search'], ['雑用','chores']])
    assert.equal(readEveRules('## 役割表\n- ' + name + ': codex').crew.seats[work], 'codex');
  fails('## 役割表\n- 会計: qwen', '2 行目: 仕事の種類は 設計 / コード / 文章 / 調べ物 / 雑用 から選んでください。');
});

void test('外のモデルは codex だけで、確認なしの回数は1から200まで', () => {
  const codex = line => readEveRules('## 外のモデル\n- ' + line).outside.codex;
  assert.deepEqual(codex('codex: 毎回確認する'), { ask:'each' });
  for (const line of ['codex: 確認なしで渡す（1日20回まで）', 'Codex: 確認なしで渡す(1日 20 回まで)', 'codex：確認なしで渡す（１日２０回まで）'])
    assert.deepEqual(codex(line), { ask:'standing', perDay:20 }, line);
  for (const perDay of [1, 200]) assert.deepEqual(codex('codex: 確認なしで渡す（1日' + perDay + '回まで）'), { ask:'standing', perDay });
  for (const value of ['確認なしで渡す（1日0回まで）', '確認なしで渡す（1日201回まで）', '確認なしで渡す（1日1000回まで）', '確認なしで渡す', '確認なしで渡す（1日-1回まで）', 'いつでも'])
    fails('## 外のモデル\n- codex: ' + value,
      '2 行目: 「毎回確認する」か「確認なしで渡す（1日20回まで）」の形で書いてください。回数は 1 から 200 です。');
  fails('## 外のモデル\n- Claude: 毎回確認する', '2 行目: Claude へ渡す決まりは書けません。');
  fails('## 外のモデル\n- gemini: 毎回確認する', '2 行目: 外のモデルの行は「codex」と「codex に送る量」だけです。');
});

void test('codex に送る量は、1日の字数を1000から5000000まで書ける', () => {
  const outside = line => readEveRules('## 外のモデル\n- ' + line).outside;
  for (const line of ['codex に送る量: 1日200000字まで', 'codexに送る量: 1日200000字まで', 'Codex に送る量: 1日200000字まで',
    'ＣＯＤＥＸ　に送る量：1日 200,000 字まで', 'codex に送る量: １日２００，０００字まで'])
    assert.deepEqual(outside(line), { codex:{ ask:'each' }, codexCharsPerDay:200000 }, line);
  for (const chars of [1000, 5000000]) assert.equal(outside('codex に送る量: 1日' + chars + '字まで').codexCharsPerDay, chars);
  assert.deepEqual(outside('codex: 確認なしで渡す（1日3回まで）\n- codex に送る量: 1日1000字まで'),
    { codex:{ ask:'standing', perDay:3 }, codexCharsPerDay:1000 });
  for (const value of ['1日999字まで', '1日0999字まで', '1日5000001字まで', '1日10000000字まで', '1日200000まで', '200000字まで', '1日-20000字まで', 'いくらでも'])
    fails('## 外のモデル\n- codex に送る量: ' + value, '2 行目: 「1日200000字まで」の形で書いてください。数は 1000 から 5000000 です。');
  fails('## 外のモデル\n- codex に送る量: 1日2000字まで\n- Codexに送る量: 1日3000字まで', '3 行目: 同じ名前を 2 回書けません。');
  for (const name of ['claude に送る量', 'Claudeに送る量', 'claude'])
    fails('## 外のモデル\n- ' + name + ': 1日200000字まで', '2 行目: Claude へ渡す決まりは書けません。');
  fails('## 外のモデル\n- gemini に送る量: 1日200000字まで', '2 行目: 外のモデルの行は「codex」と「codex に送る量」だけです。');
});

void test('止まった時は、5つの名前ごとに続けるか止めるかを選べる', () => {
  const causes = { 返事が無い時:['timeout', 'empty', 'unreachable', 'resting'], ネットにつながっていない時:['offline'],
    ログインを確かめられない時:['signed-out'], 本人の確認が無い時:['unanswered'], 送る上限に届いた時:['over-budget'] };
  for (const [name, hit] of Object.entries(causes)) {
    assert.deepEqual(readEveRules('## 止まった時\n- ' + name + ': 端末のモデルで続ける'), EVE_RULES_DEFAULT);
    const { stops } = readEveRules('## 止まった時\n- ' + name + ': 止める');
    for (const cause of HANDOFF_CAUSES) assert.equal(stops[cause], hit.includes(cause) ? 'stop' : 'continue', name + cause);
  }
  fails('## 止まった時\n- 眠い時: 止める',
    '2 行目: 名前は 返事が無い時 / ネットにつながっていない時 / ログインを確かめられない時 / 本人の確認が無い時 / 送る上限に届いた時 から選んでください。');
  fails('## 止まった時\n- 返事が無い時: Claudeで続ける', '2 行目: 値は「端末のモデルで続ける」か「止める」です。');
});

void test('断られた時は、止めて本人に出す決まりだけを書ける', () => {
  assert.deepEqual(readEveRules('## 断られた時\n- 断られた時: 止めて本人に出す'), EVE_RULES_DEFAULT);
  for (const line of ['断られた時: 無検閲で続ける', '断られた時: 端末のモデルで続ける', '返事が無い時: 止めて本人に出す'])
    fails('## 断られた時\n- ' + line,
      '2 行目: 断られた工程は、別のモデルへ回せません。書けるのは「- 断られた時: 止めて本人に出す」だけです。');
});

void test('調べ物で読む場所は、表の4つから選び、書いていない場所は既定のままになる', () => {
  const read = (...lines) => readEveRules(['## 調べ物で読む場所', ...lines.map(line => '- ' + line)].join('\n')).places;
  const [ja, en, books, words] = ['日本語版ウィキペディア', '英語版ウィキペディア', '日本語版ウィキブックス', '日本語版ウィクショナリー'];
  assert.deepEqual(read(words + ': 読む', books + '：読む', en + ': 読む', ja + ': 読む'),
    ['ja.wikipedia.org', 'en.wikipedia.org', 'ja.wikibooks.org', 'ja.wiktionary.org']);
  assert.deepEqual(read(ja + ': 読む', en + ': 読む', books + ': 読まない', words + ': 読まない'), ['ja.wikipedia.org', 'en.wikipedia.org']);
  assert.deepEqual(read(books + ': 読む'), ['ja.wikipedia.org', 'ja.wikibooks.org']);
  assert.deepEqual(read(en + ': 読む', ja + ': 読まない'), ['en.wikipedia.org']);
  assert.deepEqual(read(), ['ja.wikipedia.org']);
  assert.ok(Object.isFrozen(read(en + ': 読む')));
  assert.equal(readEveRules('## 止まった時\n- 返事が無い時: 止める').places, null);
  const head = '## 調べ物で読む場所\n- ';
  for (const name of ['フランス語版ウィキペディア', 'en.wikipedia.org', 'https', 'constructor'])
    fails(head + name + ': 読む', '2 行目: 読む場所は 日本語版ウィキペディア / 英語版ウィキペディア / 日本語版ウィキブックス / 日本語版ウィクショナリー から選んでください。');
  for (const value of ['はい', '読みます', 'evil.example']) fails(head + en + ': ' + value, '2 行目: 値は「読む」か「読まない」です。');
  fails(head + en + ': 読む\n- ' + en + ': 読まない', '3 行目: 同じ名前を 2 回書けません。');
  for (const rest of ['', '\n- ' + [en, books, words].map(name => name + ': 読まない').join('\n- ')])
    fails(head + ja + ': 読まない' + rest, '「## 調べ物で読む場所」で、読む場所が 1 つもありません。');
});

void test('絵の節は、この端末の口の番号・モデルの名前・大きさだけを受ける', () => {
  const read = (...lines) => readEveRules(['## 絵', ...lines.map(line => '- ' + line)].join('\n')).picture;
  const two = ['絵の口: 1234', '絵のモデル: flux2-klein-4b'];
  assert.deepEqual(read(...two), { port:1234, model:'flux2-klein-4b', size:'1024x1024' });
  assert.ok(Object.isFrozen(read(...two)));
  for (const size of ['1024x768', '1024X768', '1024×768', '１０２４×７６８']) assert.equal(read(...two, '大きさ: ' + size).size, '1024x768');
  for (const port of [1024, 11433, 11435, 65535]) assert.equal(read('絵の口: ' + port, two[1]).port, port);
  assert.equal(read(two[0], '絵のモデル: ' + 'a'.repeat(60)).model, 'a'.repeat(60));
  const bad = (line, message) => fails('## 絵\n- ' + line, '2 行目: ' + message);
  for (const port of ['80', '1023', '11434', '１１４３４', '65536', '70000', '01234', '1234.0', '-1234', '1234@evil.example', 'evil.example:1234', 'localhost', 'いつもの'])
    bad('絵の口: ' + port, '絵の口は、1024 から 65535 の番号で書いてください（11434 は使えません）。');
  for (const model of ['flux 2', 'a/b', '.a', '絵', 'a'.repeat(61)])
    bad('絵のモデル: ' + model, '絵のモデルの名前は、英数字と . _ - で 60 文字までです。');
  for (const size of ['384x384', '1024', '1024x1024x1', '大きい'])
    bad('大きさ: ' + size, '大きさは 512x512 / 768x768 / 1024x1024 / 1024x768 / 768x1024 から選んでください。');
  for (const name of ['ホスト', 'url', '絵']) bad(name + ': 127.0.0.1', '絵の節に書けるのは、絵の口 / 絵のモデル / 大きさ です。');
  for (const lines of [[], [two[0]], [two[1]], ['大きさ: 512x512']])
    assert.throws(() => read(...lines), { message:'「## 絵」には、絵の口と絵のモデルの 2 行が要ります。' });
  assert.throws(() => read(...two, two[0]), { message:'4 行目: 同じ名前を 2 回書けません。' });
});

void test('読めない行は行の番号つきで断り、行の中身を誤りの文に出さない', () => {
  const plainLine = ' 行目を読めません。メモは行の頭に「>」を付けてください。';
  const shape = ' 行目: 「- 名前: 値」の形で書いてください。';
  const cases = [
    ['秘密の言葉', '1' + plainLine],
    ['# 題\n\n### 秘密の言葉', '3' + plainLine],
    ['## 止まった時\n-秘密の言葉: 止める', '2' + plainLine],
    ['- 秘密の言葉: 止める', '1 行目: 決まりの行は、節（## で始まる行）の下に書いてください。'],
    ['## 止まった時\n- 秘密の言葉', '2' + shape],
    ['## 止まった時\n- 秘密の言葉:', '2' + shape],
    ['## 止まった時\n- : 秘密の言葉', '2' + shape],
    ['## 秘密の言葉', '1 行目: 節の名前は 役割表 / 外のモデル / 止まった時 / 調べ物で読む場所 / 絵 / 断られた時 から選んでください。'],
    ['## 役割表\n> 秘密の言葉\n## 役割表', '3 行目: 同じ節を 2 回書けません。'],
    ['## 役割表\n- コード: qwen\n- コード: 秘密の言葉', '3 行目: 同じ名前を 2 回書けません。'],
    ['## 役割表\n- コード: qwen\n- code: 秘密の言葉', '3 行目: 同じ名前を 2 回書けません。'],
    ['## 外のモデル\n- codex: 毎回確認する\n- Codex: 毎回確認する', '3 行目: 同じ名前を 2 回書けません。'],
    ...['役割表', '外のモデル', '止まった時', '調べ物で読む場所', '絵', '断られた時'].map(name => ['## ' + name + '\n- 秘密の言葉: 秘密の言葉', null]),
    ['## 役割表\n- コード: 秘密の言葉', null],
    ['## 外のモデル\n- codex: 秘密の言葉', null],
    ['## 止まった時\n- 返事が無い時: 秘密の言葉', null],
    ['## 調べ物で読む場所\n- 英語版ウィキペディア: 秘密の言葉', null],
    ...['絵の口', '絵のモデル', '大きさ'].map(name => ['## 絵\n- ' + name + ': 秘密の言葉', null]),
  ];
  for (const [text, message] of cases) assert.throws(() => readEveRules(text), error => {
    assert.ok(!error.message.includes('秘密'), text);
    assert.match(error.message, /^\d+ 行目/u);
    if (message) assert.equal(error.message, message);
    return true;
  }, text);
});

void test('メモ・題・空の行・改行の違いを読み、同じ文からは同じ、凍った決まりを返す', () => {
  const text = '＃ 題\n> メモ\n　\n  ## 止まった時  \n＞ メモ\n  - 返事が無い時 ： 止める\n\n## 役割表\n- コード: codex\n';
  const rules = readEveRules(text);
  assert.equal(rules.stops.timeout, 'stop');
  assert.deepEqual(readEveRules(text), rules);
  assert.deepEqual(readEveRules(text.replaceAll('\n', '\r\n')), rules);
  for (const part of [rules, EVE_RULES_DEFAULT, readEveRules('## 外のモデル\n- codex: 確認なしで渡す（1日3回まで）')])
    for (const item of [part, part.outside, part.outside.codex, part.stops, ...(part.crew ? [part.crew, part.crew.seats] : [])])
      assert.ok(Object.isFrozen(item));
  assert.deepEqual(readEveRules('>' + 'あ'.repeat(EVE_RULES_MAX_CHARS - 1)), EVE_RULES_DEFAULT);
  for (const bad of ['> a\0b', '>' + 'x'.repeat(EVE_RULES_MAX_CHARS), null, undefined, 3])
    fails(bad, '決まりのファイルを読めません。大きさと文字を確かめてください。');
});

void test('読み取った決まりを、11行の言葉で出す', () => {
  assert.deepEqual(describeEveRules(EVE_RULES_DEFAULT), [
    '役割表: 書いていません（端末の中の自動の選び方を使います）',
    'Codex へ渡す時: 毎回、Mac の窓で確認します',
    'Codex へ送る量: 上限を決めていません',
    '返事が無い時: 端末のモデルで続けます',
    'ネットにつながっていない時: 端末のモデルで続けます',
    'ログインを確かめられない時: 端末のモデルで続けます',
    '本人の確認が無い時: 端末のモデルで続けます',
    '送る上限に届いた時: 端末のモデルで続けます',
    '調べ物で読む場所: 日本語版ウィキペディア',
    '絵: 書いていません（絵の仕事は使えません）',
    '断られた時: 止めて本人に出します（変えられません）',
  ]);
  assert.deepEqual(describeEveRules(readEveRules(['## 役割表', '- コード: codex', '- 雑用: qwen2.5:1.5b',
    '## 外のモデル', '- codex: 確認なしで渡す（1日20回まで）', '- codex に送る量: 1日200000字まで', '## 止まった時', '- 返事が無い時: 止める',
    '- ネットにつながっていない時: 止める', '- ログインを確かめられない時: 止める', '- 本人の確認が無い時: 止める', '- 送る上限に届いた時: 止める',
    '## 調べ物で読む場所', '- 英語版ウィキペディア: 読む', '## 絵', '- 絵の口: 1234', '- 絵のモデル: flux2-klein-4b', '## 断られた時', '- 断られた時: 止めて本人に出す'].join('\n'))), [
    '役割表: 設計 qwen・コード codex・文章 qwen・調べ物 qwen・雑用 qwen2.5:1.5b',
    'Codex へ渡す時: 確認なしで渡します（1 日 20 回まで）',
    'Codex へ送る量: 1 日 200000 字まで（届いた後は、確認なしでは送りません）',
    '返事が無い時: 止めます',
    'ネットにつながっていない時: 止めます',
    'ログインを確かめられない時: 止めます',
    '本人の確認が無い時: 止めます',
    '送る上限に届いた時: 止めます',
    '調べ物で読む場所: 日本語版ウィキペディア・英語版ウィキペディア',
    '絵: flux2-klein-4b（この端末の 1234 番の口。1024x1024）',
    '断られた時: 止めて本人に出します（変えられません）',
  ]);
});

void test('置く場所は端末ごとに決まり、EVE_RULES_FILE は絶対パスだけを受ける', () => {
  assert.equal(eveRulesPath({}, 'darwin', '/Users/a'), '/Users/a/Library/Application Support/Noah/EVE.md');
  assert.equal(eveRulesPath({}, 'linux', '/home/a'), '/home/a/.config/noah/EVE.md');
  assert.equal(eveRulesPath({ EVE_RULES_FILE:'/tmp/x.md' }, 'darwin', '/Users/a'), '/tmp/x.md');
  assert.throws(() => eveRulesPath({ EVE_RULES_FILE:'x.md' }, 'linux', '/home/a'),
    { message:'EVE_RULES_FILE は絶対パスで書いてください。' });
});

void test('ファイルが使えない時は、投げずに、既定の決まりと理由を返す', () => folder(dir => {
  const path = join(dir, 'EVE.md');
  const put = (text, mode = 0o600) => { writeFileSync(path, text); chmodSync(path, mode); };
  assert.deepEqual(loadEveRules({ path }), { path, found:false, rules:EVE_RULES_DEFAULT });
  put('## 止まった時\n- 返事が無い時: 止める\n');
  const good = loadEveRules({ path });
  assert.deepEqual([good.path, good.found, good.rules.stops.empty, 'error' in good], [path, true, 'stop', false]);
  const bad = (error, options = {}) => assert.deepEqual(loadEveRules({ path, ...options }), { path, found:true, rules:EVE_RULES_DEFAULT, error });
  bad('この決まりのファイルは、ほかの人の持ち物です。', { uid:info(path).uid + 1 });
  bad('決まりのファイルを開けません。', { stat:() => { throw Object.assign(Error('秘密'), { code:'EACCES' }); } });
  bad('決まりのファイルを開けません。', { read:() => { throw Error('秘密'); } });
  put('## 止まった時\n秘密の言葉\n');
  bad('2 行目を読めません。メモは行の頭に「>」を付けてください。');
  for (const mode of [0o666, 0o620, 0o602]) {
    put('', mode);
    bad('この決まりのファイルは、ほかの人が書き換えられます。chmod 600 で直してください。');
  }
  put('>' + 'x'.repeat(65536));
  bad('決まりのファイルが大きすぎます（64KB まで）。');
  const notFile = '決まりのファイルは、ふつうのファイルにしてください（リンクは使えません）。';
  const link = join(dir, 'link.md');
  put('');
  symlinkSync(path, link);
  assert.deepEqual(loadEveRules({ path:link }), { path:link, found:true, rules:EVE_RULES_DEFAULT, error:notFile });
  assert.equal(loadEveRules({ path:dir }).error, notFile);
  // 相手のいない名前つきパイプでも、待ち続けない。
  const pipe = join(dir, 'pipe.md');
  if (spawnSync('mkfifo', ['-m', '600', pipe]).status === 0) assert.equal(loadEveRules({ path:pipe }).error, notFile);
  const refuse = code => ({ open:() => { throw Object.assign(Error('秘密'), { code }); }, close:() => assert.fail('開けていない物は閉じない') });
  bad('決まりのファイルを開けません。', refuse('EACCES'));
  for (const code of ['ELOOP', 'EMLINK']) bad(notFile, refuse(code));
  assert.deepEqual(loadEveRules({ path, ...refuse('ENOENT') }), { path, found:false, rules:EVE_RULES_DEFAULT });
}));

void test('開いたファイルは、読めた時も断る時も1回だけ閉じ、確かめと読み取りは同じ物に行う', () => folder(dir => {
  const path = join(dir, 'EVE.md');
  const boom = () => { throw Error('秘密'); };
  const seen = (options = {}, target = path) => {
    const opened = [], closed = [];
    const reply = loadEveRules({ path:target, open:each => { const fd = openSync(each, 'r'); opened.push(fd); return fd; },
      close:fd => { closed.push(fd); closeSync(fd); }, ...options });
    assert.equal(opened.length, 1);
    assert.deepEqual(closed, opened);
    return { reply, fd:opened[0] };
  };
  const put = (text, mode = 0o600) => { writeFileSync(path, text); chmodSync(path, mode); };
  put('');
  const used = [];
  const good = seen({ stat:fd => { used.push(fd); return fstatSync(fd); }, read:(fd, as) => { used.push(fd); return readFileSync(fd, as); } });
  assert.deepEqual(good.reply, { path, found:true, rules:EVE_RULES_DEFAULT });
  assert.deepEqual(used, [good.fd, good.fd]);
  for (const options of [{ stat:boom }, { read:boom }]) assert.equal(seen(options).reply.error, '決まりのファイルを開けません。');
  assert.match(seen({ uid:info(path).uid + 1 }).reply.error, /ほかの人の持ち物/u);
  assert.match(seen({}, dir).reply.error, /ふつうのファイル/u);
  put('秘密の言葉');
  assert.match(seen().reply.error, /^1 行目/u);
  put('', 0o666);
  assert.match(seen().reply.error, /chmod 600/u);
  put('>' + 'x'.repeat(65536));
  assert.match(seen().reply.error, /大きすぎます/u);
  // 閉じるのに失敗しても投げない。
  put('');
  assert.deepEqual(loadEveRules({ path, close:fd => { closeSync(fd); boom(); } }), { path, found:true, rules:EVE_RULES_DEFAULT });
}));

void test('rules の命令は、読み取った決まりを出し、読めない時は終了値2になる', () => folder(dir => {
  const path = join(dir, 'EVE.md');
  const rules = (env, ...args) => spawnSync(process.execPath, ['--experimental-strip-types', file('scripts/eve-amc.mjs'), 'rules', ...args],
    { encoding:'utf8', env:{ ...process.env, EVE_RULES_FILE:env } });
  const none = rules(path);
  assert.equal(none.status, 0);
  assert.deepEqual(JSON.parse(none.stdout), { path, found:false, rules:describeEveRules(EVE_RULES_DEFAULT) });
  writeFileSync(path, '秘密の言葉', { mode:0o600 });
  const bad = rules(path);
  assert.equal(bad.status, 2);
  assert.equal(JSON.parse(bad.stdout).error, '1 行目を読めません。メモは行の頭に「>」を付けてください。');
  assert.ok(!(bad.stdout + bad.stderr).includes('秘密'));
  const relative = rules('EVE.md');
  assert.equal(relative.status, 2);
  assert.equal(JSON.parse(relative.stdout).error, 'EVE_RULES_FILE は絶対パスで書いてください。');
  assert.equal(rules(path, dir).status, 2);
}));

void test('確認なしで渡した回数は、上限まで日ごとに数え、数えられない時は0を返す', () => folder(dir => {
  const home = join(dir, 'Noah'), path = join(home, 'eve-sends.json'), lock = path + '.lock';
  let at = new Date(2026, 11, 25, 23, 59);
  const ledger = sendLedger({ path, now:() => at });
  const take = (perDay = 2) => ledger.take('codex', perDay);
  assert.deepEqual([take(), take()], [1, 2]);
  const full = readFileSync(path, 'utf8');
  assert.deepEqual(JSON.parse(full), { schema:'eve-sends/1', day:'2026-12-25', sends:{ codex:2 }, chars:{ codex:0 } });
  assert.equal(info(path).mode & 0o777, 0o600);
  assert.equal(info(home).mode & 0o777, 0o700);
  assert.equal(take(), 0);
  assert.equal(readFileSync(path, 'utf8'), full);
  assert.deepEqual(readdirSync(home), ['eve-sends.json']);
  // 別の Eve も、同じ記録を続きから数える。
  assert.equal(sendLedger({ path, now:() => at }).take('codex', 200), 3);
  at = new Date(2026, 11, 26, 0, 1);
  assert.equal(take(), 1);

  const day = '2026-12-26';
  for (const broken of ['秘密', 'null', '{}', JSON.stringify({ schema:'other', day, sends:{ codex:1 } }),
    JSON.stringify({ schema:'eve-sends/1', day, sends:{ codex:-1 } }), JSON.stringify({ schema:'eve-sends/1', day, sends:{ codex:'1' } }),
    JSON.stringify({ schema:'eve-sends/1', day:3, sends:{ codex:1 } })]) {
    writeFileSync(path, broken);
    assert.equal(take(200), 0, broken);
    assert.equal(readFileSync(path, 'utf8'), broken);
    assert.deepEqual(readdirSync(home), ['eve-sends.json']);
  }
  rmSync(path);

  const age = ms => utimesSync(lock, at, new Date(at.getTime() - ms));
  writeFileSync(lock, 'ほかの Eve');
  for (const ms of [0, 9000]) {
    age(ms);
    assert.equal(take(), 0);
    assert.equal(readFileSync(lock, 'utf8'), 'ほかの Eve');
    assert.throws(() => info(path), { code:'ENOENT' });
  }
  age(10000);
  assert.equal(take(), 1);
  assert.deepEqual(readdirSync(home), ['eve-sends.json']);

  // 保存できない時も投げない。
  rmSync(path);
  mkdirSync(path);
  assert.equal(take(), 0);
  assert.deepEqual(readdirSync(home), ['eve-sends.json']);
  writeFileSync(join(dir, 'file'), '');
  assert.equal(sendLedger({ path:join(dir, 'file', 'eve-sends.json') }).take('codex', 1), 0);

  for (const provider of ['claude', 'other', undefined])
    assert.throws(() => ledger.take(provider, 1), { message:'回数を数えるのは codex だけです。' });
  for (const perDay of [0, 201, 1.5, NaN, Infinity, '1', undefined])
    assert.throws(() => ledger.take('codex', perDay), { message:'回数の上限を確かめてください。' });
}));

void test('数えている途中で鍵を取られたら、数えずに0を返し、ほかの Eve の鍵を消さない', () => folder(dir => {
  const path = join(dir, 'eve-sends.json'), lock = path + '.lock';
  // 日を読むのは鍵を取った後。その間に、ほかの Eve が鍵を作り直した形にする。
  const now = () => { writeFileSync(lock, 'ほかの Eve'); return new Date(2026, 11, 25); };
  assert.equal(sendLedger({ path, now }).take('codex', 20), 0);
  assert.equal(readFileSync(lock, 'utf8'), 'ほかの Eve');
  assert.deepEqual(readdirSync(dir), ['eve-sends.json.lock']);
}));

void test('本人の情報らしい文字は、あらい網で見つけ、分からない時は「ある」と言う', () => {
  for (const text of ['a@example.com', 'ａ＠example.com', '090-1234-5678', '０９０−１２３４−５６７８', '03ー1234ー5678', '03‐1234—5678', '09012345678',
    '〒150', '150-0001', '郵便 150−0001 です', '123456', '番号は１２３４５６', 'a1B2'.repeat(8), 'sk-' + 'aB_c-'.repeat(7) + 'xy', undefined, null, 3, {}])
    assert.equal(hasPersonalMarks(text), true, JSON.stringify(text));
  for (const text of ['2026-12-25', '2026−12−25 に始める', 'QRコードを作る', '3 回まで', '12345', '1200 文字', '1150-0001', '150-00012', '',
    'aBcD'.repeat(8).slice(1), 'https://example.com/a/b/c', '抹茶の産地を調べて、説明を書く。'.repeat(20)])
    assert.equal(hasPersonalMarks(text), false, text);
});

void test('文字の数は、回数と一緒でも別々でも数え、上限を超える時は何も書かない', () => folder(dir => {
  const path = join(dir, 'eve-sends.json'), lock = path + '.lock';
  let at = new Date(2026, 11, 25, 12);
  const ledger = sendLedger({ path, now:() => at });
  const saved = () => { const { day, sends, chars } = JSON.parse(readFileSync(path, 'utf8')); return [day, sends.codex, chars.codex]; };
  assert.equal(ledger.take('codex', 1, 1001, 1000), 0);
  assert.equal(ledger.spend('codex', 1001, 1000), false);
  assert.deepEqual(readdirSync(dir), []);
  assert.equal(ledger.take('codex', 3, 400, 1000), 1);
  assert.equal(ledger.spend('codex', 500, 1000), true);
  assert.deepEqual(saved(), ['2026-12-25', 1, 900]);
  assert.equal(ledger.take('codex', 3, 100, 1000), 2);
  const full = readFileSync(path, 'utf8');
  assert.equal(ledger.take('codex', 3, 1, 1000), 0);
  assert.equal(ledger.spend('codex', 1, 1000), false);
  assert.equal(ledger.take('codex', 2, 0, 1000), 0);
  assert.equal(readFileSync(path, 'utf8'), full);
  // 上限を決めていない時も、文字の数は足す。
  assert.equal(ledger.take('codex', 3, 50), 3);
  assert.deepEqual(saved(), ['2026-12-25', 3, 1050]);
  at = new Date(2026, 11, 26, 12);
  assert.equal(ledger.spend('codex', 1000, 1000), true);
  assert.deepEqual(saved(), ['2026-12-26', 0, 1000]);

  const day = '2026-12-26', row = extra => JSON.stringify({ schema:'eve-sends/1', day, sends:{ codex:2 }, ...extra });
  writeFileSync(path, row());
  assert.equal(ledger.spend('codex', 7, 1000), true);
  assert.deepEqual(saved(), [day, 2, 7]);
  for (const chars of [null, {}, 3, { codex:-1 }, { codex:'1' }, { codex:1.5 }]) {
    writeFileSync(path, row({ chars }));
    assert.equal(ledger.spend('codex', 1, 1000), false);
    assert.equal(ledger.take('codex', 9, 1, 1000), 0);
    assert.equal(readFileSync(path, 'utf8'), row({ chars }));
  }
  rmSync(path);
  writeFileSync(lock, 'ほかの Eve');
  utimesSync(lock, at, at);
  assert.equal(ledger.spend('codex', 1, 1000), false);
  assert.equal(readFileSync(lock, 'utf8'), 'ほかの Eve');
  assert.deepEqual(readdirSync(dir), ['eve-sends.json.lock']);

  assert.throws(() => ledger.spend('claude', 1, 1000), { message:'回数を数えるのは codex だけです。' });
  for (const [chars, limit] of [[-1, 1000], [1.5, 1000], ['1', 1000], [NaN, 1000], [1, 999], [1, 5000001], [1, '1000'], [1, 1000.5]]) {
    assert.throws(() => ledger.spend('codex', chars, limit), { message:'文字の上限を確かめてください。' });
    assert.throws(() => ledger.take('codex', 1, chars, limit), { message:'文字の上限を確かめてください。' });
  }
}));
