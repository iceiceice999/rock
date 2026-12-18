// Build a private text Agent from a short, non-sensitive brief, using only the Mac.
// The model proposes text fields. It cannot choose a file, a registration target or tools.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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

export async function develop(
  brief,
  target,
  {
    root = join(homedir(), 'Library', 'Application Support', 'Noah', 'agents'),
    runner = operationRunner({ localOnly: true }, { trace: () => {} }),
    register = registerBuild,
    signal = AbortSignal.timeout(360000),
  } = {},
) {
  destination(target);
  const request = brief.trim();
  if (
    !request ||
    request.length > 800 ||
    /[\p{Cc}]|(?:[0-9０-９][\s－-]?){12}|[^\s@]+@[^\s@]+/u.test(request)
  )
    throw Error('個人情報を除き、依頼を800文字以内の一行にしてください。');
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
      'Eve　このMacで文章を扱うAgentを作ります。個人情報・実際の顧客資料は入れないでください。',
    );
    const brief = await reader.question('どんな仕事をさせますか　');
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
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    reader.close();
  }
}
