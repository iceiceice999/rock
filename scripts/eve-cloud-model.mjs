// Short, fixed probes on the same runner and model builds as the upcoming job.
// No repository content, model-generated rationale, or previous answers enter a probe.
import { chooseShelfModel } from '../lib/eve-model-shelf.ts';

const probes = {
  page: {
    owner: [
      [
        'Next.js: redirect() throws and never returns. function Page(){redirect("/news")} Is a return needed?\nA: no\nB: yes\nC: must return false',
        'A',
      ],
      [
        'JSX: import Card from "./card"; function Page(){return <Card/>} Which component is imported?\nA: List\nB: Page\nC: Card',
        'C',
      ],
    ],
    reviewer: [
      [
        'Review: a link to /home now points to /help. What changed?\nA: color\nB: destination\nC: font',
        'B',
      ],
      [
        'A disabled submit button must remain disabled while saving. Which JSX preserves that?\nA: disabled={saving}\nB: disabled={!saving}\nC: disabled={false}',
        'A',
      ],
    ],
  },
  code: {
    owner: [
      [
        'JavaScript: import { redirect } from "next/navigation"; function Page(){redirect("/");} The imported redirect never returns. What is correct?\nA: valid as written\nB: missing import\nC: missing return',
        'A',
      ],
      [
        'JavaScript: Which condition accepts integers 0 through 9 inclusive and rejects all other integers?\nA: n > 0 && n < 9\nB: n < 0 || n > 9\nC: n >= 0 && n <= 9',
        'C',
      ],
    ],
    reviewer: [
      [
        'Review this JavaScript change from n >= 1 to n > 1. Which input changes the result?\nA: 2\nB: 1\nC: 0',
        'B',
      ],
      [
        'Review: replace x ?? 1 with x || 1 in JavaScript. Which input would fail a regression test for preserving zero?\nA: 0\nB: 1\nC: null',
        'A',
      ],
    ],
  },
  writing: {
    owner: [
      [
        '「保存が完了しました」を短い日本語に直す。意味が同じなのはどれ？\nA: 保存に失敗しました\nB: 保存しました\nC: 保存しています',
        'B',
      ],
      [
        '「再試行するには、もう一度ボタンを押してください」のボタン名に最も適切なものは？\nA: もう一度試す\nB: 取り消す\nC: 送信済み',
        'A',
      ],
    ],
    reviewer: [
      [
        '原文は「毎週月曜に配信」。校正案「毎週金曜に配信」で変わったのはどれ？\nA: 配信先\nB: 配信時刻\nC: 配信の曜日',
        'C',
      ],
      [
        '「2件まで選べます」の書き換えで、選べる上限が変わるものはどれ？\nA: 3件まで選択できます\nB: 最大2件です\nC: 上限は2件です',
        'A',
      ],
    ],
  },
};
const answerSchema = {
  type: 'object',
  additionalProperties: false,
  properties: { answer: { type: 'string', enum: ['A', 'B', 'C'] } },
  required: ['answer'],
};

async function measure(questions, infer, now, charges) {
  let usage = { input: 0, output: 0 };
  let passed = 0;
  const times = [];
  for (const [prompt, expected] of questions) {
    const before = charges.length;
    const start = now();
    const result = await infer(
      'Select one correct answer. Return only JSON with the letter A, B or C in "answer".',
      prompt,
      answerSchema,
    );
    times.push(now() - start);
    // Each probe has a nonempty prompt and answer. Never rank a partial count.
    const charge = charges[before];
    if (
      usage &&
      charges.length === before + 1 &&
      [charge.input, charge.output].every(
        (n) =>
          Number.isSafeInteger(n) && n > 0 && n <= Number.MAX_SAFE_INTEGER / 4,
      )
    ) {
      usage.input += charge.input;
      usage.output += charge.output;
    } else usage = null;
    if (
      !result ||
      Object.keys(result).length !== 1 ||
      !answerSchema.properties.answer.enum.includes(result.answer)
    )
      throw Error('Invalid probe response');
    if (result.answer === expected) passed++;
  }
  // Two observations. Exclude model download and warm-up from response times.
  return {
    passed,
    total: questions.length,
    usage,
    medianMs: Math.ceil((times[0] + times[1]) / 2),
  };
}

function choose(scores, stage, work, owner) {
  const label =
    { page: 'ページ', code: 'コード', writing: '文章' }[work] +
    (stage === 'owner' ? '修正' : '検収');
  const rows = scores.flatMap(({ id, [stage]: score }) =>
    !score?.passed
      ? []
      : [
          {
            modelRef: id,
            ownerKind: 'own',
            examPassed: true,
            examScoreBps: Math.floor((10000 * score.passed) / score.total),
            medianSeconds: Math.ceil(score.medianMs / 1000),
            tokens: score.usage ? score.usage.input + score.usage.output : null,
            // No production acceptances, charges or sponsorship are inferred from probes.
            accepted30d: 0,
            attempts30d: 0,
            costMilliYen30d: 0,
            sponsorTier: 0,
          },
        ],
  );
  const best = chooseShelfModel(rows, { sponsorOpen: false }).chosen;
  if (!best)
    throw Error(
      `Eve が${label}に使えるモデルはありません。全候補が計測未完了または正答なしです。`,
    );
  const sameScore = rows.filter(
    (row) => row.examScoreBps === best.examScoreBps,
  );
  const separate = sameScore.filter((row) => row.modelRef !== owner?.id);
  const pool = separate.length ? separate : sameScore;
  const measured = pool.filter((row) => row.tokens !== null);
  const minTokens = Math.min(...measured.map((row) => row.tokens));
  const efficient = measured.length
    ? measured.filter((row) => row.tokens === minTokens)
    : pool;
  const fastest = efficient.includes(best)
    ? best
    : chooseShelfModel(efficient, { sponsorOpen: false }).chosen;
  const tied = efficient.filter(
    (row) => row.medianSeconds === fastest.medianSeconds,
  );
  const id = (
    tied.find(
      (row) => row.modelRef.includes('-coder-') === (work !== 'writing'),
    ) ?? fastest
  ).modelRef;
  const { passed, total, medianMs, usage } = scores.find(
    (row) => row.id === id,
  )[stage];
  const tokens = usage
    ? `入力${usage.input}・出力${usage.output}トークン`
    : 'トークン数は未計測';
  const why =
    pool.length < sameScore.length
      ? '同点で作業担当と異なるモデルを優先'
      : sameScore.length === 1
        ? '正答数が最多'
        : measured.length === 1
          ? '同点で消費量を確認できたモデルを優先'
          : efficient.length === 1
            ? '同点で消費トークンが最少'
            : tied.length === 1
              ? '同点で応答が最短'
              : work !== 'writing'
                ? '同点・同じ秒数でコード特化を優先'
                : '同点・同じ秒数で汎用モデルを優先';
  return {
    id,
    reason: `${label}の例題で${passed}/${total}問正答、${tokens}、応答中央値${medianMs}ms。${why}。`,
  };
}

export async function selectCloudModels({
  models,
  withModel,
  directory,
  work,
  now = () => performance.now(),
}) {
  if (typeof work !== 'string' || !Object.hasOwn(probes, work))
    throw Error('Eve の比較対象は page、code、writing です。');
  if (new Set(models.map((m) => m.id)).size !== models.length)
    throw Error('候補のモデル名が重複しています。');
  const scores = [];
  for (const { id } of models) {
    try {
      const charges = [];
      const result = await withModel(
        directory,
        id,
        async (infer) => ({
          owner: await measure(probes[work].owner, infer, now, charges),
          reviewer: await measure(probes[work].reviewer, infer, now, charges),
        }),
        {
          maxTokens: 48,
          onUsage: (row) =>
            charges.push({ input: row?.input, output: row?.output }),
        },
      );
      scores.push({ id, ...result });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      // Never copy a download error, prompt or malformed output into the ledger.
      const unavailable = { passed: 0, total: 2, medianMs: null, usage: null };
      scores.push({ id, owner: unavailable, reviewer: unavailable });
    }
  }
  const owner = choose(scores, 'owner', work);
  const reviewer = choose(scores, 'reviewer', work, owner);
  return { owner, reviewer, scores };
}
