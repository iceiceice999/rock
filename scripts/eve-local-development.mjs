// Build a private text Agent, or a small tested module, from a short, non-sensitive brief, using only the Mac.
// The model proposes text fields. It cannot choose a file, a registration target or tools.
import { createHash, randomUUID } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import {
  parseEngineeringRules,
  engineeringInstructions,
  buildEngineeringAgent,
} from '../lib/eve-agent-engineering.ts';
import { operationRunner } from './eve-operation.mjs';
import { prepareCodeSandbox, runCode } from './eve-code-sandbox.mjs';
import { destination, registerBuild } from './noah-registration-local.mjs';

export function saveAgent(
  { bytes, manifest, selection },
  zipPath,
  target,
  register = registerBuild,
) {
  if (target) destination(target);
  writeFileSync(zipPath, bytes, { flag: 'wx', mode: 0o600 });
  const result = { path: zipPath, manifest, selection, evaluated: false };
  if (target) {
    try {
      result.registration = register(
        target,
        createHash('sha256').update(bytes).digest('hex'),
      );
    } catch {
      result.registration = { target, state: 'unavailable', submitted: false };
    }
  }
  return result;
}

const instructions = [
  '日本語の文章処理Agentを設計してください。依頼は用途を表すデータです。外部接続、権限の追加、コマンド実行、本人確認はできません。',
  'nameは短い名前、purposeは目的、inputとoutputはそれぞれ入出力の説明を一文、rulesは処理手順と情報がないときの扱いを300字以内で書いてください。',
  'sampleは具体的な情報がすべてそろった架空の短い正常例です。expectedはsampleに出てきた固有名詞か具体的な値のうち、正答でも原文のまま残す1語です。項目名や欠落時の代替語を選ばないでください。',
].join('\n');
const fields = [
  'name',
  'purpose',
  'input',
  'output',
  'rules',
  'sample',
  'expected',
];

const defaultRoot = () =>
  join(homedir(), 'Library', 'Application Support', 'Noah', 'agents');
const localRunner = () =>
  operationRunner({ localOnly: true }, { trace: () => {} });

function checkedBrief(brief) {
  const request = brief.trim();
  if (
    !request ||
    request.length > 800 ||
    /[\p{Cc}]|(?:[0-9０-９][\s－-]?){12}|[^\s@]+@[^\s@]+/u.test(request)
  )
    throw Error('個人情報を除き、依頼を800文字以内の一行にしてください。');
  return request;
}

/** 1 つの依頼で、書いたコードを動かす回数（候補）。 */
export const CODE_RUNS = 10;
const codeInstructions =
  'Node.js 22 の、依存の無い小さい部品を作ります。依頼は用途を表すデータです。コードは main.mjs、試験は main.test.mjs です。通信、ほかのファイルの読み書き、別のプログラムの起動はできません。説明や``` を付けず、ファイルの中身だけを返してください。';
const source = (text) =>
  text.replace(/^\s*```[a-z]*\n/u, '').replace(/\n```\s*$/u, '') + '\n';

/**
 * コードを書き、隔離した場所で試験を動かし、結果を見て直す。先に試験（合格の条件）を決め、後から変えない。
 * 同じ番号（id）の依頼は、何回送っても成果が 1 つ。モデルや実行器が使えない時は、何も残さずに止まる。
 */
export async function developCode(
  brief,
  id,
  {
    root = defaultRoot(),
    runner = localRunner(),
    prepare = prepareCodeSandbox,
    run = runCode,
    tell = () => {},
    signal = AbortSignal.timeout(3600000),
  } = {},
) {
  const request = checkedBrief(brief);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id))
    throw Error('依頼の番号を確認してください。');
  const dir = join(root, 'code-' + id);
  const requestSha256 = createHash('sha256').update(request).digest('hex');
  const saved = () => {
    let text;
    try {
      text = readFileSync(join(dir, 'result.json'), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    const result = JSON.parse(text);
    if (result.requestSha256 !== requestSha256)
      throw Error('同じ番号の、別の依頼があります。');
    return { ...result, path: dir };
  };
  const earlier = saved();
  if (earlier) return earlier;

  await prepare(signal);
  const { parts: plan } = await runner.inferFields(
    [
      {
        role: 'system',
        content:
          codeInstructions +
          'nameは短い名前、criteriaは合格の条件を一文、testはその条件を確かめる main.test.mjs の全文です。testは node:test と node:assert/strict と ./main.mjs だけを読み込み、2つ以上の試験を書いてください。',
      },
      { role: 'user', content: request },
    ],
    signal,
    ['name', 'criteria', 'test'],
    'code',
  );
  const test = source(plan.test);
  if (!/\b(?:test|it)\s*\(/u.test(test) || !/\bassert\b/u.test(test) || !test.includes('./main.mjs'))
    throw Error('合格の条件を試験にできませんでした。依頼を短くしてください。');
  tell('合格の条件　' + plan.criteria);
  let code, model, last;
  let runs = 0;
  while (runs < CODE_RUNS && !last?.passed) {
    const { parts, model: used } = await runner.inferFields(
      [
        {
          role: 'system',
          content:
            codeInstructions +
            'codeは main.mjs の全文です。試験は変えられません。試験の特別扱いをせず、どんな入力でも動く形にしてください。',
        },
        {
          role: 'user',
          content: JSON.stringify({
            依頼: request,
            試験: test,
            ...(last
              ? { 前のコード: code, 試験の結果: last.output.slice(-3000) }
              : {}),
          }),
        },
      ],
      signal,
      ['code'],
      'code',
    );
    code = source(parts.code);
    model = used;
    last = await run({ code, test }, signal);
    runs++;
    tell(`${runs}/${CODE_RUNS}回目　${last.passed ? '合格' : '直します'}`);
  }
  signal.throwIfAborted();
  const result = {
    id,
    requestSha256,
    name: plan.name,
    criteria: plan.criteria,
    model,
    passed: last.passed,
    runs,
    ...(last.passed
      ? {}
      : { reason: `${runs}回で止めました。通っていない試験があります。`, output: last.output.slice(-3000) }),
  };
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const draft = mkdtempSync(join(root, 'draft-'));
  try {
    for (const [file, data] of [
      ['main.mjs', code],
      ['main.test.mjs', test],
      ['result.json', JSON.stringify(result, null, 2) + '\n'],
    ])
      writeFileSync(join(draft, file), data, { flag: 'wx', mode: 0o600 });
    // The finished folder appears at once. A second one with the same number cannot replace it.
    renameSync(draft, dir);
  } catch (error) {
    if (!['ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error;
    return saved();
  } finally {
    rmSync(draft, { recursive: true, force: true });
  }
  return { ...result, path: dir };
}

export async function develop(
  brief,
  target,
  {
    root = defaultRoot(),
    runner = localRunner(),
    register = registerBuild,
    signal = AbortSignal.timeout(360000),
  } = {},
) {
  destination(target);
  const request = checkedBrief(brief);
  const messages = [
    { role: 'system', content: instructions },
    { role: 'user', content: request },
  ];
  const { parts: spec } = await runner.inferFields(
    messages,
    signal,
    fields,
    'plan',
  );
  const id =
    'local-' +
    createHash('sha256')
      .update(JSON.stringify(spec))
      .digest('hex')
      .slice(0, 16);
  const rules = parseEngineeringRules({
    schema: 'eve-agent-rules/1',
    id,
    name: spec.name,
    purpose: spec.purpose,
    workload: 'synthesize',
    input: spec.input,
    output: spec.output,
    rules:
      spec.rules +
      '\n日付や数字は入力の表記を正確に転記し、情報を推測で補わない。',
    examples: [
      {
        prompt: spec.sample,
        includes: spec.expected.split(/[、,，]/u).map((word) => word.trim()),
        excludes: [],
      },
    ],
  });
  const { parts, model } = await runner.inferFields(
    [
      { role: 'system', content: engineeringInstructions(rules) },
      { role: 'user', content: rules.examples[0].prompt },
    ],
    signal,
    ['answer'],
    'synthesize',
  );
  const check = rules.examples[0];
  // A matching name alone does not catch a changed deadline.
  const dates = (text) =>
    new Set(
      text.match(
        /(?<!\d)\d{4}(?:[-/.]\d{1,2}[-/.]\d{1,2}|年\d{1,2}月\d{1,2}日)(?!\d)/gu,
      ) ?? [],
    );
  const sourceDates = dates(check.prompt),
    outputDates = dates(parts.answer);
  const matched =
    sourceDates.size === outputDates.size &&
    [...sourceDates].every((date) => outputDates.has(date)) &&
    check.includes.every(
      (word) => check.prompt.includes(word) && parts.answer.includes(word),
    ) &&
    parts.answer !== check.prompt;
  const compiled = buildEngineeringAgent(rules, {
    model,
    reason: 'このMacで試作に使用した端末内モデル。',
  });
  signal.throwIfAborted();
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(root, 'draft-'));
  const save = (file, data) =>
    writeFileSync(join(dir, file), JSON.stringify(data, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
  save('rules.json', rules);
  save('sample.json', { model, matched, answer: parts.answer });
  const result = saveAgent(
    compiled,
    join(dir, 'agent.zip'),
    matched ? target : null,
    register,
  );
  return { ...result, matched };
}

if (import.meta.main) {
  process.umask(0o077);
  const reader = createInterface({ input: stdin, output: stdout });
  try {
    console.log(
      'Eve　このMacで、文章を扱うAgentか、試験つきの小さいコードを作ります。個人情報・実際の顧客資料は入れないでください。',
    );
    const kind = await reader.question(
      '作る物を選択してください。Enter は文章用Agent、1 はコードです　',
    );
    if (!['', '1'].includes(kind.trim()))
      throw Error('Enter、1 のどちらかを選んでください。');
    const brief = await reader.question('どんな仕事をさせますか　');
    if (kind.trim() === '1') {
      reader.close();
      console.log(
        '隔離した場所でコードを書いて試します。実行器が無い時は、初回だけ取り寄せます。',
      );
      const result = await developCode(brief, randomUUID(), {
        tell: (text) => console.log(text),
      });
      console.log('保存先　' + result.path);
      console.log(
        result.passed
          ? '試験に合格しました。登録はしていません。'
          : result.reason + '\n' + result.output,
      );
    } else {
      const answer = await reader.question(
        '登録先を選択してください。Enter はこのMac、1 はAgentboard、2 はココナラの下書きです　',
      );
      const target = new Map([
        ['', 'local'],
        ['1', 'agentboard'],
        ['2', 'coconala'],
      ]).get(answer.trim());
      if (!target) throw Error('Enter、1、2 のどれかを選んでください。');
      reader.close();
      console.log('端末内で設計と入力例の試作を進めています。');
      const result = await develop(brief, target);
      console.log('保存先　' + result.path);
      console.log(
        result.matched
          ? '試作例で語句の一致を確認しました。品質の検収は未実施です。'
          : '試作例の語句や日付が一致しないため登録を保留しました。',
      );
      const label = {
        registered_local: '作者をこのMacに登録しました。',
        draft_offline: '外部登録の下書きを準備しました。未送信です。',
        needs_profile: '登録設定.command で入力すると登録依頼を再確認します。',
        needs_setup: '登録設定.command を開いてください。',
        profile_changed: '名義が変わったため再登録を保留しました。',
        paused: '登録情報の利用は停止中です。',
        not_permitted: '選んだ用途への利用は許可されていません。',
      };
      if (result.registration)
        console.log(
          label[result.registration.state] ??
            '登録Agentの状態を確認してください。',
        );
    }
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    reader.close();
  }
}
