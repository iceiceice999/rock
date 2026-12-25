/**
 * 自社の専門家を棚に置く前の確かめ（W-eve-model-shelf-7、R-eve-model-shelf-01・06）。通信も保存もしない純関数だけ。
 *
 * - 棚に置けるのは、今の例題の全問に通り、学習に使ったデータの出どころの記録がある物だけ。
 * - 最初の学習（round 1）は、公開のデータだけ。仕事の記録は 0 件。
 * - 2 回目からも、仕事の記録は、学習の入口の 8 つの条件（R-eve-own-llm-data-05）を全部通った束だけを、束の hash で書く。
 *   検収に合格しただけの記録は、書く欄が無い。
 * - 出どころの記録は data/eve-shelf-own-training.json。scripts/eve-shelf.mjs check と、リポジトリの台帳の試験が確かめる。
 */
import { EVE_LEARNING_STEPS } from './eve-learning-contract.ts';
import { shelfArray, shelfExactObject, shelfModelRef, shelfNoControl, shelfSha, type ShelfLedger } from './eve-shelf-ledger.ts';
import { NoahAgentError } from './noah-agent-upload.ts';

export const EVE_SHELF_OWN_TRAINING_SCHEMA = 'eve-shelf-own-training/1' as const;
export type ShelfOwnSource = { name: string; url: string; license: string; sha256: string };
export type ShelfOwnTraining = { modelRef: string; stepRef: string; round: number; publicSources: ShelfOwnSource[]; workBundles: string[] };

function shortText(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 200 || !shelfNoControl(value)) throw new NoahAgentError(`${label}は、制御文字の無い 1〜200 文字にしてください。`);
  return value;
}

/** 出どころの記録を読む。1 つでも合わなければ投げる。 */
export function readShelfOwnTraining(value: unknown): ShelfOwnTraining[] {
  const top = shelfExactObject(value, ['schema', 'models'], '学習の出どころ');
  if (top.schema !== EVE_SHELF_OWN_TRAINING_SCHEMA) throw new NoahAgentError(`学習の出どころの schema は ${EVE_SHELF_OWN_TRAINING_SCHEMA} にしてください。`);
  const seen = new Set<string>();
  return shelfArray(top.models, '学習の出どころ（models）', 0, 200).map((raw, i): ShelfOwnTraining => {
    const label = `学習の出どころ ${i + 1}`;
    const m = shelfExactObject(raw, ['modelRef', 'stepRef', 'round', 'publicSources', 'workBundles'], label);
    const modelRef = shelfModelRef(m.modelRef, `${label}の modelRef`);
    const step = EVE_LEARNING_STEPS.find(({ ref }) => ref === m.stepRef);
    if (!step) throw new NoahAgentError(`${label}の stepRef は ${EVE_LEARNING_STEPS.map(({ ref }) => ref).join('・')} のどれかにしてください。`);
    const key = JSON.stringify([modelRef, step.ref]);
    if (seen.has(key)) throw new NoahAgentError(`${label}: 同じモデル・工程の記録が 2 つあります。`);
    seen.add(key);
    if (typeof m.round !== 'number' || !Number.isSafeInteger(m.round) || m.round < 1) throw new NoahAgentError(`${label}の round（何回目の学習か）は 1 以上の整数にしてください。`);
    const publicSources = shelfArray(m.publicSources, `${label}の公開のデータ（publicSources）`, 1, 100).map((source, j): ShelfOwnSource => {
      const at = `${label}の公開のデータ ${j + 1}`;
      const s = shelfExactObject(source, ['name', 'url', 'license', 'sha256'], at);
      const url = shortText(s.url, `${at}の url`);
      if (!/^https:\/\/\S+$/.test(url)) throw new NoahAgentError(`${at}の url は https:// で始めてください。`);
      return { name: shortText(s.name, `${at}の name`), url, license: shortText(s.license, `${at}の license`), sha256: shelfSha(s.sha256, `${at}の sha256`) };
    });
    const workBundles = shelfArray(m.workBundles, `${label}の仕事の記録の束（workBundles）`, 0, 100).map((hash) => shelfSha(hash, `${label}の仕事の記録の束`));
    if (m.round === 1 && workBundles.length) throw new NoahAgentError(`${label}: 最初の学習に、仕事の記録は入れられません。公開のデータだけで学びます。`);
    return { modelRef, stepRef: step.ref, round: m.round, publicSources, workBundles };
  });
}

/** 自社の行のうち、棚に置けない物の理由。空なら、全部置ける。 */
export function shelfOwnProblems(ledger: ShelfLedger, training: readonly ShelfOwnTraining[]): string[] {
  return ledger.rows.filter((row) => row.ownerKind === 'own').flatMap((row) => {
    const name = `自社の行（工程「${row.stepRef}」・モデル「${row.modelRef}」）`, problems: string[] = [];
    const step = ledger.steps.find((s) => s.stepRef === row.stepRef);
    const passed = row.exam !== null && row.exam.examSetSha256 === step?.examSetSha256 && row.exam.passed === row.exam.total;
    if (!passed) problems.push(`${name}は、今の例題の全問に通った記録がありません。通るまで棚に置きません。`);
    if (!training.some((t) => t.modelRef === row.modelRef && t.stepRef === row.stepRef)) problems.push(`${name}は、学習に使ったデータの出どころの記録（data/eve-shelf-own-training.json）がありません。`);
    return problems;
  });
}
