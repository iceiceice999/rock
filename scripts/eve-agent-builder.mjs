import { saveAgent } from './eve-local-development.mjs';
import { destination } from './noah-registration-local.mjs';
import { readFileSync } from 'node:fs';
import { eveCatalogEntry, eveCombinationFiles } from '../lib/eve-combination-catalog.ts';
import { defineCombination } from '../lib/eve-combination.ts';
import { eveLineageTable, eveRecordParents } from '../lib/eve-agent-lineage.ts';
import { noahGenomeVerify } from '../lib/noah-genome.ts';
import { noahCombinationGenomeRef, noahGenomesFromLineage } from '../lib/noah-genome-lineage.ts';

function readCombination(path) {
  return defineCombination(JSON.parse(readFileSync(path, 'utf8')));
}

async function buildPart(rulesPath, zipPath, target) {
  const { buildEngineeringAgent, parseEngineeringRules } = await import('../lib/eve-agent-engineering.ts');
  const rules = parseEngineeringRules(JSON.parse(readFileSync(rulesPath, 'utf8')));
  return saveAgent(buildEngineeringAgent(rules), zipPath, target);
}

function buildDraft(draft, earlier) {
  const byRef = new Map();
  for (const item of [...earlier, draft]) {
    const ref = noahCombinationGenomeRef(item.id, item.version);
    if (byRef.has(ref)) throw new Error(`同じ組み合わせ・版が既にあります: ${ref}`);
    byRef.set(ref, item);
  }
  const latest = earlier.reduce((version, item) =>
    item.id === draft.id ? Math.max(version, item.version) : version, 0);
  if (draft.version !== latest + 1) {
    throw new Error(`下書きの版は ${latest + 1} です。更新なら現行版の JSON も渡してください。`);
  }
  // The lineage table only links parents it can resolve. Reject missing records before building it.
  for (const item of byRef.values()) {
    if (item.version > 1) {
      const previous = noahCombinationGenomeRef(item.id, item.version - 1);
      if (!byRef.has(previous)) throw new Error(`前の版が見つかりません: ${previous}`);
    }
    for (const parent of item.parents ?? []) {
      const ref = noahCombinationGenomeRef(parent.id, parent.version);
      if (!byRef.has(ref)) throw new Error(`親の版が見つかりません: ${ref}`);
    }
  }

  const combination = eveRecordParents(draft, earlier);
  const records = noahGenomesFromLineage(eveLineageTable([...earlier, combination]));
  if (records.problems.length) throw new Error(records.problems.join('\n'));
  const genome = records.combination(combination.id, combination.version);
  if (!genome) throw new Error('子の遺伝子記録を作れませんでした。');
  const problems = records.all().flatMap((record) =>
    noahGenomeVerify(record, records.lookup).map(({ message }) => `${record.ref}: ${message}`));
  if (problems.length) throw new Error(problems.join('\n'));

  const { status, problems: combinationProblems } = eveCatalogEntry(combination);
  return { combination, genome, structuralCheck: { status, problems: combinationProblems } };
}

try {
  const [first, ...args] = process.argv.slice(2);
  let result;
  if (first === '--conversation') {
    if (args.length !== 2 && !(args.length === 4 && args[2] === '--examples'))
      throw Error('使い方　node scripts/eve-agent-builder.mjs --conversation <会話.json> <新しいフォルダ> [--examples <例題.json>]');
    const { trialConversation } = await import('./eve-conversation-trial.mjs');
    result = await trialConversation(args[0], args[1], args[3]);
    if (!result.matched) process.exitCode = 1;
  } else if (first === '--rules') {
    const target = args.length === 4 && args[2] === '--register' ? destination(args[3]) : undefined;
    if (args.length !== 2 && !target) throw new Error('使い方: node scripts/eve-agent-builder.mjs --rules <設計票.json> <出力.zip> [--register local|agentboard|coconala]');
    result = await buildPart(args[0], args[1], target);
  } else {
    if (!first) throw new Error('使い方: node scripts/eve-agent-builder.mjs <下書き.json> [<以前のローカル案.json> ...]');
    result = buildDraft(readCombination(first), [...eveCombinationFiles(), ...args.map(readCombination)]);
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
