#!/usr/bin/env node
/**
 * 稼ぎ運転の部品を実検証へ渡す前の、固定見本の案内。
 *
 * この CLI は Worker を呼ばず、ファイルも capabilities も書き換えない。実検証は
 * サーバー側で owner・Worker の配備版・検証済み版を束ねた caller を渡して、
 * `eveVerifyEarnParts` を呼ぶ。版が読めない時の state は必ず preparing になる。
 */
import { EVE_EARN_VERIFY_TASKS } from '../lib/eve-earn-parts.ts';

const only = process.argv.slice(2).find((arg) => arg.startsWith('--only='))?.slice('--only='.length);
const selected = only ? new Set(only.split(',').filter(Boolean)) : null;
const tasks = EVE_EARN_VERIFY_TASKS
  .filter((task) => !selected || selected.has(task.capability))
  .map((task) => ({ capability: task.capability, label: task.label, input: task.input, accept: task.accept }));

console.log(JSON.stringify({
  schema: 'eve-earn-verifications/1',
  state: 'preparing',
  reason: 'Worker の配備版と実検証済みの部品版を渡すまで、検証は準備中です。',
  action: 'chat',
  writes: false,
  tasks,
}, null, 2));
