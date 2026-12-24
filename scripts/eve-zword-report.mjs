import { createHash } from 'node:crypto';
import { runEve } from '../lib/eve-language-run.ts';
import { startSpiderInspection, recordSpiderBuildReview } from '../lib/spider-workflow.ts';

const program = `eve 1 agent BuildComparison {
  goal "固定したビルドとSpiderの対象を照合し、解析した範囲を説明する"
  prove job -> baseline, candidate, scope, coverage, observations, retest, completeEvidence?
  budget 1
  skill verify via resolve cost 1 gives baseline, candidate, scope, coverage, observations, retest, completeEvidence
}`;

export function beginComparison() {
  return startSpiderInspection(crypto.randomUUID());
}

export async function explainComparison(job, inputs, report, elapsed) {
  const [old, candidate] = inputs;
  const apk = old.kind === 'apk';
  const scope = apk
    ? 'APK内のDEXのみ'
    : old.kind === 'rootfs'
      ? 'OSイメージ内のrockdのみ'
      : '単体ビルドのrockd';
  let observations = '解析が完了しなかったため変更の有無は未確認です。';
  let retest = '対象と解析環境を再確認してください。';
  if (report.counts) {
    const c = report.counts;
    const same = report.sameBytes ? 'rockdのバイト列は一致。' : 'rockdのバイト列は異なります。';
    observations =
      same +
      ' 解析できた範囲で対応候補' +
      c.matched +
      '組、変更候補' +
      c.changed +
      '組、追加候補' +
      c.added +
      '件、削除候補' +
      c.removed +
      '件、対応が曖昧なグループ' +
      c.ambiguous_groups +
      '件。';
    retest = report.testGroups.includes('persistence')
      ? '状態保存の変更候補があります。rocktestの強制終了後の復旧、書込み失敗、再起動時のカウンターを優先確認してください。'
      : 'rocktestで要求処理と再起動後の状態を確認してください。';
  } else if (report.status === 'dex_only') {
    const describe = (x) =>
      x.classes +
      'クラス、' +
      x.methods +
      'メソッド中、完了' +
      x.complete +
      '、部分' +
      x.partial +
      '、非対応' +
      x.unsupported +
      '、失敗' +
      x.failed +
      '、保留' +
      x.pending;
    observations = '旧版は' + describe(report.old) + '。候補版は' + describe(report.new) + '。';
    retest = 'Androidの動作、権限、署名を別に確認してください。';
  }
  // Absence is computed from the host verdict. A value from the binary cannot fill it.
  const subject = (files) => createHash('sha256').update(JSON.stringify(files)).digest('hex');
  const facts = { job: job.id, baseline: subject(old.files), candidate: subject(candidate.files) };
  const observed = report.subjects;
  if (!observed && (report.counts || report.sweeps)) throw new Error('missing evidence');
  const rows = [
    facts,
    {
      job: job.id,
      baseline: observed ? subject(observed[0]) : null,
      candidate: observed ? subject(observed[1]) : null,
      scope,
      coverage: report.status,
      observations,
      retest,
      completeEvidence: report.status === 'complete' && !report.coverageLimited ? report.diffId : null,
    },
  ];
  const trial = await runEve(program, rows);
  if (!trial.output || trial.evaluated !== false) throw new Error('report unavailable');
  const row = trial.output[0];
  const recorded = recordSpiderBuildReview(job, elapsed, old.kind !== 'rootfs');
  const note =
    report.status === 'partial'
      ? '関数の解析に未確認の範囲があります。'
      : report.coverageLimited
        ? '検査範囲に制限があります。'
        : '';
  return {
    schema: 'rock-zword-review/1',
    engine: '0.2.3',
    inputs,
    spider: report,
    work: { id: recorded.id, status: recorded.status, record: recorded.events.at(-1) },
    eve: {
      status: trial.status,
      evaluated: false,
      text: row.scope + '。' + row.observations + note + row.retest,
    },
    jev: 'not_evaluated',
    releaseApproved: false,
    deviceTested: false,
  };
}
