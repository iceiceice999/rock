import { canonicalJson } from './noah-connect-requirements.ts';
import { noahRunCriteriaValid, noahRunCriterionTerms, noahRunExcerpt, type NoahPackageRun } from './noah-package-run.ts';

type Evidence = { askId: string; state: string; text: string; textSha256?: string };

/**
 * 同じ本人の保存原本から呼出側が再取得した証跡を照合する。
 * 判定は工程と指定文言の一致のみ。本文を理由に含めず、再実行・受領・支払いの権限を持たない。
 */
export function inspectNoahPackage(run: NoahPackageRun, evidence: Evidence[]): { passed: boolean; reasons: string[] } {
  const reasons = new Set<string>();
  if (run.state !== 'succeeded' || run.current !== run.steps.length || !run.steps.length || run.stopRequested) {
    reasons.add('incomplete_run');
  }

  const remaining = new Map<string, Evidence>();
  for (const item of evidence) {
    if (remaining.has(item.askId)) reasons.add('duplicate_evidence');
    remaining.set(item.askId, item);
  }

  const attempts = new Set<string>();
  let finalText = '';
  for (const [index, step] of run.steps.entries()) {
    const reject = (code: string) => reasons.add(`step_${index + 1}_${code}`);
    if (step.state !== 'succeeded' || step.wait !== null) reject('incomplete');
    if (step.kind === 'person') {
      // 本人が「済んだ」にした工程には Agent の依頼・成果がない。
      if (step.output !== null || step.attempts.length || step.candidates.length) reject('unexpected_agent');
      continue;
    }

    finalText = '';
    const { output } = step;
    const last = step.attempts.at(-1);
    for (const attempt of step.attempts) {
      if (attempt.askId) {
        if (attempts.has(attempt.askId)) reject('duplicate_attempt');
        attempts.add(attempt.askId);
      }
      if (attempt !== last && (attempt.state === 'running' || attempt.state === 'succeeded')) reject('ambiguous_attempt');
    }
    if (step.kind !== 'agent' || !output?.askId || last?.state !== 'succeeded' || last.askId !== output.askId
      || last.candidate !== step.candidate || !step.candidates[step.candidate]) {
      reject('unmatched_attempt');
      continue;
    }

    const record = remaining.get(output.askId);
    remaining.delete(output.askId);
    if (record?.state !== 'succeeded' || typeof record.text !== 'string' || !record.text.trim()) {
      reject('missing_result');
      continue;
    }
    const { excerpt, truncated } = noahRunExcerpt(record.text);
    if (excerpt !== output.excerpt || truncated !== output.truncated
      || (output.textSha256 !== undefined && (!output.textSha256 || record.textSha256 !== output.textSha256))) {
      reject('changed_result');
      continue;
    }
    finalText = record.text;
  }

  if (remaining.size) reasons.add('unexpected_evidence');
  if (!finalText) reasons.add('missing_final_result');
  if (run.criteria !== undefined) {
    if (!noahRunCriteriaValid(run.criteria) || !Array.isArray(run.criteria)) reasons.add('criteria_not_met');
    else {
      const groups = run.criteria.map(noahRunCriterionTerms);
      const rows = finalText.split(/\r?\n/u);
      const grouped = groups.filter((terms): terms is string[] => terms !== null && terms.length > 1);
      const malformed = groups.some((terms) => terms === null);
      const singleMissing = groups.some((terms) => terms?.length === 1 && !finalText.includes(terms[0]));
      const matches = grouped.map((terms) => rows.map((row, index) => terms.every((term) => row.includes(term)) ? index : -1).filter((index) => index >= 0));
      const ownerByRow = new Map<number, number>();
      const assign = (group: number, seen: Set<number>): boolean => {
        for (const row of matches[group]) {
          if (seen.has(row)) continue;
          seen.add(row);
          const owner = ownerByRow.get(row);
          if (owner === undefined || assign(owner, seen)) { ownerByRow.set(row, group); return true; }
        }
        return false;
      };
      const distinct = matches.every((_, group) => assign(group, new Set()));
      if (malformed || singleMissing || matches.some((rowsForGroup) => rowsForGroup.length === 0) || !distinct) reasons.add('criteria_not_met');
    }
  }
  return { passed: reasons.size === 0, reasons: [...reasons] };
}

/** 手元で同じ課題を同じ回数試した記録の集計。外部操作も検収記録の更新もしない。 */
export function evaluateNoahPackageTrials(cases: readonly (readonly { run: NoahPackageRun; evidence: Evidence[] }[])[]) {
  const k = cases[0]?.length;
  if (!k) throw new Error('empty_trials');
  const seen = new Set<string>();
  const failures = { execution: 0, evidence: 0, criteria: 0 };
  let any = 0, all = 0, first = 0, retried = 0;
  for (const trials of cases) {
    if (trials.length !== k) throw new Error('unequal_trial_counts');
    const baseline = trials[0].run;
    let passes = 0;
    for (const [index, { run, evidence }] of trials.entries()) {
      if (run.packageId !== baseline.packageId || run.packageRevision !== baseline.packageRevision
        || JSON.stringify(run.criteria) !== JSON.stringify(baseline.criteria)
        || canonicalJson(run.input) !== canonicalJson(baseline.input)) throw new Error('different_task');
      if (run.state === 'running' || run.state === 'waiting') throw new Error('unfinished_trial');
      if (run.steps.some(step => step.attempts.length > 1)) retried++;
      for (const step of run.steps) for (const attempt of step.attempts) {
        if (!attempt.askId) continue;
        if (seen.has(attempt.askId)) throw new Error('reused_attempt');
        seen.add(attempt.askId);
      }
      const result = inspectNoahPackage(run, evidence);
      if (result.passed) {
        passes++;
        if (index === 0) first++;
      } else if (result.reasons.includes('incomplete_run')) failures.execution++;
      else if (result.reasons.every(reason => reason === 'criteria_not_met')) failures.criteria++;
      else failures.evidence++;
    }
    if (passes) any++;
    if (passes === k) all++;
  }
  return { cases: cases.length, k, first: first / cases.length, atLeastOnce: any / cases.length,
    everyTime: all / cases.length, retried, failures };
}
