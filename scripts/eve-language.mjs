import { read, json, replayProposer } from './eve-language-files.mjs';
import { compileEve, planEve } from '../lib/eve-language.ts';
import { compileTeam, runTeam } from '../lib/eve-team.ts';
import { checkEveAnswer, runEve } from '../lib/eve-language-run.ts';
import { previewSpace, withSpace } from './eve-space.mjs';

const help = [
  'npm run eve -- kit [名前]   表示を探す・試す・待ち時間に設定する',
  'npm run eve -- space [moon|eclipse|saturn|black-hole|comet|landing]',
  '待ち時間の表示　EVE_SPACE=plain で静止、off で非表示',
  'node scripts/eve-language.mjs studio OUTPUT.html',
  'node scripts/eve-language.mjs design "GOAL" [--model MODEL]',
  'node scripts/eve-language.mjs design-table INSTRUCTION.txt --model MODEL',
  'node scripts/eve-language.mjs check FILE.eve',
  'node scripts/eve-language.mjs plan FILE.eve',
  'node scripts/eve-language.mjs run TEAM.eve [--replay ANSWERS.json]',
  'node scripts/eve-language.mjs run FILE.eve INPUT.json [--replay ANSWERS.json | --model MODEL]',
  'node scripts/eve-language.mjs verify FILE.eve INPUT.json OUTPUT.json',
].join('\n');

async function main([mode, file, ...args]) {
  if (mode === 'kit') return (await import('./eve-kit.mjs')).runKit(file === undefined ? [] : [file, ...args]);
  if (mode === 'space') return previewSpace(file === undefined ? [] : [file, ...args]);
  if (mode === '--help') return console.log(help);
  if (mode === 'studio' && file?.endsWith('.html') && !args.length) {
    const { writeFile } = await import('node:fs/promises');
    const { buildWorkshop } = await import('./eve-workshop.mjs');
    return writeFile(file, await buildWorkshop(), { flag:'wx', mode:0o600 });
  }
  if (!file || !['check','plan','run','verify','design','design-table'].includes(mode)) throw Error(help);
  if (mode === 'design') {
    if (args.length && (args.length !== 2 || args[0] !== '--model')) throw Error(help);
    const { designTeam } = await import('./eve-team-design.mjs');
    return console.log(await withSpace('moon', '担当を設計中', display =>
      designTeam(file, args[1] ?? 'auto', { onEngine:e => display.log('設計　' + e.model + '　' + e.reason) })));
  }
  const source = read(file);
  if (mode === 'design-table') {
    if (args.length !== 2 || args[0] !== '--model') throw Error(help);
    const { designAgent } = await import('./eve-language-local.mjs');
    return console.log(await withSpace('eclipse', '表を設計中', () => designAgent(source, args[1])));
  }
  const output = value => console.log(JSON.stringify(value, null, 2));
  if (/^\s*(?:#[^\n]*\n\s*)*eve\s+2\b/u.test(source)) {
    const team = compileTeam(source);
    if (mode === 'check' && !args.length) return output(team);
    if (mode === 'plan' && !args.length) return output(team.children.map(child => ({
      role:child.role, name:child.name, for:child.goal, from:child.inputs, expect:child.expect, tries:child.tries,
    })));
    if (mode !== 'run' || (args.length && (args.length !== 2 || args[0] !== '--replay'))) throw Error(help);
    const replies = args.length ? json(args[1]) : undefined;
    if (args.length && (!replies || typeof replies !== 'object' || Array.isArray(replies) ||
      Object.entries(replies).some(([name,values]) => !team.children.some(c=>c.scheme==='think' &&
        c.name === name && Array.isArray(values) && values.length <= c.tries && values.every(v=>typeof v==='string')))))
      throw Error('推論担当名ごとに試行順の文字列を配列で指定してください。');
    const replay = replies ? async ({child,attempt}) => {
      if (!Object.hasOwn(replies,child.name) || attempt > replies[child.name].length) throw Error('模擬回答なし');
      return replies[child.name][attempt-1];
    } : undefined;
    const result = await withSpace('saturn', '分担して実行中', display => { display.files(file, ...args.slice(1)); return runTeam(source, replay); }, () => 'review');
    if (result.status === 'waiting') process.exitCode = 3;
    return output(result);
  }
  const program = compileEve(source);
  if (mode === 'check' && !args.length) return output(program);
  if (mode === 'plan' && !args.length) return output(planEve(program));
  if (mode === 'verify' && args.length === 2) {
    const result = checkEveAnswer(source, json(args[0]), json(args[1]));
    if (!result.matched) process.exitCode = 1;
    else if (result.doubts.length) process.exitCode = 3;
    return output(result);
  }
  if (mode !== 'run' || (args.length !== 1 && args.length !== 3)) throw Error(help);
  const data = json(args[0]);
  const result = await withSpace('black-hole', '資料を照合中', async display => {
    display.files(file, args[0]);
    let propose;
    if (args[1] === '--replay') {
      display.files(args[2]);
      propose = replayProposer(program, json(args[2]));
    } else if (args[1] === '--model') {
      const { localProposer } = await import('./eve-language-local.mjs');
      propose = await localProposer(args[2]);
    } else if (args.length !== 1) throw Error(help);
    return runEve(source, data, propose);
  }, r => r.status === 'matched' ? 'done' : r.status === 'review' ? 'review' : 'error');
  if (result.status === 'blocked') process.exitCode = 1;
  else if (result.status === 'review') process.exitCode = 3;
  output(result);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
