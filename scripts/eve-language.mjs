import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { compileEve, planEve } from '../lib/eve-language.ts';
import { checkEveAnswer, runEve, parseEveJson } from '../lib/eve-language-run.ts';

const help = [
  'node scripts/eve-language.mjs check FILE.eve',
  'node scripts/eve-language.mjs plan FILE.eve',
  'node scripts/eve-language.mjs run FILE.eve INPUT.json [--replay ANSWERS.json | --model MODEL]',
  'node scripts/eve-language.mjs verify FILE.eve INPUT.json OUTPUT.json',
].join('\n');

function read(file) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > 1024 * 1024) throw Error('1 MiB以内の通常ファイルを指定してください。');
    const bytes = Buffer.alloc(info.size);
    if (readSync(fd, bytes) !== info.size) throw Error('ファイルを読み直してください。');
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } finally {
    closeSync(fd);
  }
}

function json(file) {
  return parseEveJson(read(file));
}

async function main([mode, file, ...args]) {
  if (mode === '--help') return console.log(help);
  if (!file || !['check','plan','run','verify'].includes(mode)) throw Error(help);
  const source = read(file);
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
    const replay = json(args[2]);
    if (!replay || typeof replay !== 'object' || Array.isArray(replay) ||
        Object.keys(replay).some(k => !program.skills.some(s => s.name === k && s.via === 'agent')))
      throw Error('再生する回答には宣言済みのagent担当名を指定してください。');
    propose = async ({ skill }) => {
      if (!Object.hasOwn(replay, skill)) throw Error('担当の記録なし');
      return replay[skill];
    };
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
