// 見本の文がある時のカード。使い方: node --experimental-strip-types render.mjs <型 a|b|c|d|all> <Agent fitcard|idphoto|lifescenario|pakki|all> [pr]
import { mkdirSync, writeFileSync } from 'node:fs';
import { render, OUT } from './lib.mjs';
import { agent, KEYS } from './data.mjs';
import { TYPES } from './types.mjs';
const [, , typeArg = 'all', agentArg = 'fitcard', prArg] = process.argv;
const types = typeArg === 'all' ? Object.keys(TYPES) : [typeArg];
const agents = agentArg === 'all' ? KEYS : [agentArg];
mkdirSync(OUT, { recursive: true });
for (const key of agents) for (const t of types) {
  const started = Date.now();
  const { png } = await render(TYPES[t](agent(key), { pr: prArg === 'pr' }));
  const file = `${OUT}/card-${t}-${key}${prArg === 'pr' ? '-pr' : ''}.png`;
  writeFileSync(file, png);
  console.log(file, png.length, 'bytes', Date.now() - started, 'ms');
}
