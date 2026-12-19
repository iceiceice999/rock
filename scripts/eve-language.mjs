import { read, json, replayProposer } from './eve-language-files.mjs';
import { compileEve, planEve } from '../lib/eve-language.ts';
import { checkEveAnswer, runEve } from '../lib/eve-language-run.ts';

const help = [
  'node scripts/eve-language.mjs design INSTRUCTION.txt --model MODEL',
  'node scripts/eve-language.mjs check FILE.eve',
  'node scripts/eve-language.mjs plan FILE.eve',
  'node scripts/eve-language.mjs run FILE.eve INPUT.json [--replay ANSWERS.json | --model MODEL]',
  'node scripts/eve-language.mjs verify FILE.eve INPUT.json OUTPUT.json',
].join('\n');

async function main([mode, file, ...args]) {
  if (mode === '--help') return console.log(help);
  if (!file || !['check','plan','run','verify','design'].includes(mode)) throw Error(help);
  const source = read(file);
  if (mode === 'design') {
    if (args.length !== 2 || args[0] !== '--model') throw Error(help);
    const { designAgent } = await import('./eve-language-local.mjs');
    return console.log(await designAgent(source, args[1]));
  }
  const program = compileEve(source);
  const output = value => console.log(JSON.stringify(value, null, 2));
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
  let propose;
  if (args[1] === '--replay') {
    propose = replayProposer(program, json(args[2]));
  } else if (args[1] === '--model') {
    const { localProposer } = await import('./eve-language-local.mjs');
    propose = await localProposer(args[2]);
  } else if (args.length !== 1) throw Error(help);
  const result = await runEve(source, data, propose);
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
