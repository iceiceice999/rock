// 文字の重なりに、確認した正誤の差から学ぶ小さな補正を加える実験。
// オフライン専用。担当の実行、権限の判定、モデルの保存はしない。
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function grams(text) {
  const chars = Array.from(text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  const tokens = new Set();
  for (let i = 0; i < chars.length; i++) {
    tokens.add(chars[i]);
    if (i) tokens.add(chars[i - 1] + chars[i]);
  }
  return tokens;
}

function features(query, card) {
  const q = grams(query), c = grams(card), v = new Map();
  let common = 0;
  const weight = 1 / Math.sqrt(Math.max(c.size, 1));
  for (const token of c) {
    v.set('card/' + token, weight);
    if (q.has(token)) { common++; v.set('both/' + token, weight); }
  }
  v.set('cosine', common / Math.sqrt(Math.max(1, q.size * c.size)));
  return v;
}

function score(weights, vector) {
  let value = 0;
  for (const [key, n] of vector) value += n * (weights.get(key) ?? 0);
  return value;
}

function pairs(rows) {
  const comparisons = [];
  for (const { query, pos, neg } of rows) {
    if (!query || !Array.isArray(pos) || !Array.isArray(neg) || !pos.length || !neg.length) throw Error('正例と誤候補が必要です。');
    for (const yes of pos) for (const no of neg) {
      const diff = features(query, yes);
      for (const [k, n] of features(query, no)) diff.set(k, (diff.get(k) ?? 0) - n);
      comparisons.push({ diff, weight: 1 / (pos.length * neg.length) });
    }
  }
  return comparisons;
}

export function trainProbe(train) {
  const examples = pairs(train);
  if (!examples.length) throw Error('学習例がありません。');
  const weights = new Map([['cosine', 1]]);
  // 固定回数の一括勾配法。正例が複数ある依頼も1件分、検証用の例は使わない。
  for (let step = 0; step < 40; step++) {
    const gradient = new Map();
    for (const { diff, weight } of examples) {
      const scale = weight / (1 + Math.exp(score(weights, diff))) / train.length;
      for (const [k, n] of diff) gradient.set(k, (gradient.get(k) ?? 0) + scale * n);
    }
    for (const [k, n] of gradient) weights.set(k, (weights.get(k) ?? 0) + n);
  }
  return (query, card) => score(weights, features(query, card));
}

export const overlap = (query, card) => features(query, card).get('cosine');

export function evaluateProbe(valid, rank) {
  let win = 0, tie = 0, loss = 0;
  for (const { query, pos, neg } of valid) {
    // 同点を、ファイル内で正例が先に並ぶという理由で正解にしない。
    const gap = Math.max(...pos.map(t => rank(query, t))) - Math.max(...neg.map(t => rank(query, t)));
    if (!Number.isFinite(gap)) throw Error('順位を比較できません。');
    if (Math.abs(gap) < 1e-10) tie++;
    else if (gap > 0) win++;
    else loss++;
  }
  return { win, tie, loss };
}

// 同じ候補で、依頼だけを変えると正誤が逆になる組を別集計する。
// 同一方向の言い換えが複数あれば、すべてで成功したときだけその組を数える。
export function oppositePairs(rows, rank) {
  const groups = new Map();
  const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  for (const row of rows) {
    const a = JSON.stringify([...row.pos].sort(compare)), b = JSON.stringify([...row.neg].sort(compare));
    if (a === b) throw Error('同じ候補を正例と誤候補の両方には使えません。');
    const key = JSON.stringify([a, b].sort(compare));
    const group = groups.get(key) ?? { directions: new Set(), correct: true };
    group.directions.add(a);
    if (!evaluateProbe([row], rank).win) group.correct = false;
    groups.set(key, group);
  }
  const paired = [...groups.values()].filter(group => group.directions.size === 2);
  return { pairs: paired.length, bothCorrect: paired.filter(group => group.correct).length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir) throw Error('rank-probe.mjs <prepare-reviewed 出力フォルダ>');
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const read = part => {
    const path = 'rank/' + part + '.jsonl';
    const text = readFileSync(join(dir, path), 'utf8');
    if (manifest.version !== 1 || createHash('sha256').update(text).digest('hex') !== manifest.hashes[path]) {
      throw Error('準備した時と内容が違います。');
    }
    return text.trim().split('\n').map(line => JSON.parse(line));
  };
  const train = read('train');
  const rank = trainProbe(train);
  const valid = read('valid');
  // 候補文の癖だけで正解できるとき、依頼を理解した証拠にはならない。
  console.log(JSON.stringify({ train: train.length, valid: valid.length,
    overlap: evaluateProbe(valid, overlap), trained: evaluateProbe(valid, rank),
    withoutQuery: evaluateProbe(valid, (_, card) => rank('', card)),
    opposite: oppositePairs(valid, rank) }, null, 2));
}
