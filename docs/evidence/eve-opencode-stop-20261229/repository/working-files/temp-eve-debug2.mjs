// Eve のトークン解析デバッグ 2
import { lexEve } from './lib/eve-language.ts';

// 行頭スペースを 4 つ、改行を統一
const source = `
  eve 1
  name: 献立を決める
  goal: 献立 3 日分
  key: id
  -> id, dish, cookTime
  budget: 10
  fields: [ {name: id, optional: false}, {name: dish, optional: true} ]
  skills: [
    {name: 家族の好み，via: agent, cost: 5, needs: [], gives: ['dish']},
    {name: 献立にする，via: agent, cost: 2, needs: ['dish'], gives: ['id']},
  ]
`;

console.log('=== トークン解析デバッグ 2 ===');
try {
  const tokens = lexEve(source);
  console.log('トークン数:', tokens.length);
  console.log('主要なトークン:');
  for (let i = 0; i < Math.min(30, tokens.length); i++) {
    console.log(`  ${i}: "${tokens[i].text}" (${tokens[i].line}:${tokens[i].column})`);
  }
} catch (e) {
  console.log('エラー:', e.message);
}
