import { compileEve, planEve } from './lib/eve-language.ts';

// Eve プログラム：3 フィールドの「献」
const program = compileEve(`
  eve 1 agent
  name "家族の献立"
  goal "3 フィールドの献"
  budget 3
  skill 家族
  via agent
  cost 1
  needs []
  gives dish
  skill 献立にする
  via agent
  cost 1
  needs dish
  gives hasId
  skill 献
  via agent
  cost 1
  needs hasId
  gives id
  skill 献
  via agent
  cost 1
  needs hasId
  gives id
`);

console.log('=== プログラム定義 ===');
console.log('fields:', program.fields);
console.log('skills:', program.skills);