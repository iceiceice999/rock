import { readBuild, inspectBuilds, toolHash, ReviewUnavailable } from './spider-zword-host.mjs';
import { beginComparison, explainComparison } from './eve-zword-report.mjs';

// Explicit local terminal entry only. No server, paid action or model dispatch.
async function main(args) {
  if (args.length !== 5 || args[0] !== '--local') {
    console.error(
      'npm run rockstar:zword -- --local OLD_DIR OLD_MANIFEST_SHA256 NEW_DIR NEW_MANIFEST_SHA256',
    );
    return 2;
  }
  const job = beginComparison();
  const start = performance.now();
  const old = readBuild(args[1], args[2]);
  const candidate = readBuild(args[3], args[4]);
  if (old.kind !== candidate.kind) throw new Error('different inputs');
  const inputs = [old, candidate].map(({ manifest, kind, source, files }) => ({
    manifest,
    kind,
    source,
    files,
  }));
  let report;
  try {
    report = inspectBuilds(old, candidate);
  } catch (error) {
    // Do not persist raw exceptions, tool output or file names.
    report = {
      status: error instanceof ReviewUnavailable ? error.message : 'unverified',
      coverageLimited: true,
      outcome: 'needs_review',
    };
  }
  const review = await explainComparison(job, inputs, report, performance.now() - start);
  console.log(JSON.stringify({ ...review, engineSha256: toolHash }, null, 2));
  if (!report.counts && !report.sweeps) return 2;
  return review.eve.status === 'matched' && report.outcome === 'passed' ? 0 : 3;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch {
  console.error('比較を中止しました。対象の所有者、版、ハッシュ、入力形式を確認してください。');
  process.exitCode = 2;
}
