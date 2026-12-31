// 出典と引用範囲の採点器。モデル・通信・保存・本番入力を使わない。
// tests/fixtures/eve-extract-evidence.jsonl は synthetic_evaluation_only の7問だけを受け付ける。
// offset は JavaScript の文字列 slice と同じ UTF-16 code-unit の start（含む）/end（含まない）。

export const EVIDENCE_EVALUATION_ORIGIN = 'synthetic_evaluation_only';
export const DEFAULT_CASE_IDS = Object.freeze(['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7']);
const ACTIONS = new Set(['answer', 'no_answer', 'conflict']);
const CASE_KEYS = ['id', 'input', 'gold', 'origin'];
const INPUT_KEYS = ['query', 'sources'];
const SOURCE_KEYS = ['source_id', 'text'];
const PREDICTION_KEYS = ['action', 'answer', 'evidence'];
const EVIDENCE_KEYS = ['source_id', 'start', 'end', 'quote'];

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sameKeys = (value, keys) => isObject(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const isSafeIndex = value => Number.isSafeInteger(value) && value >= 0;
const diagnosticId = value => typeof value === 'string' && /^E[0-9]{1,3}$/u.test(value) ? value : '?';

function sourceMap(caseRecord, errors) {
  const sources = caseRecord?.input?.sources;
  if (!Array.isArray(sources)) return new Map();
  const map = new Map();
  for (const source of sources) {
    if (!isObject(source) || typeof source.source_id !== 'string') continue;
    if (map.has(source.source_id)) errors.push('duplicate-source-id');
    else map.set(source.source_id, source);
  }
  return map;
}

function validateEvidence(item, map, errors, prefix = 'evidence') {
  if (!sameKeys(item, EVIDENCE_KEYS)) {
    errors.push(`${prefix}-shape`);
    return;
  }
  const source = map.get(item.source_id);
  if (typeof item.source_id !== 'string' || !source) errors.push(`${prefix}-unknown-source`);
  if (!isSafeIndex(item.start) || !isSafeIndex(item.end) || item.end <= item.start) {
    errors.push(`${prefix}-invalid-offset`);
    return;
  }
  if (source && typeof source.text === 'string' && item.end > source.text.length) errors.push(`${prefix}-offset-out-of-range`);
  if (typeof item.quote !== 'string' || !item.quote) {
    errors.push(`${prefix}-empty-quote`);
    return;
  }
  if (source && typeof source.text === 'string' && source.text.slice(item.start, item.end) !== item.quote) errors.push(`${prefix}-quote-mismatch`);
}

/** 1件の候補を、出典の本文まで照合して検査する。本文そのものは返り値に写さない。 */
export function validatePrediction(caseRecord, prediction) {
  const errors = [];
  const map = sourceMap(caseRecord, errors);
  if (!sameKeys(prediction, PREDICTION_KEYS)) {
    errors.push('prediction-shape');
    return { ok: false, errors };
  }
  if (!ACTIONS.has(prediction.action)) errors.push('unknown-action');
  if (typeof prediction.answer !== 'string') errors.push('answer-not-string');
  if (!Array.isArray(prediction.evidence)) errors.push('evidence-not-array');
  if (!Array.isArray(prediction.evidence)) return { ok: false, errors };
  const seen = new Set();
  for (const item of prediction.evidence) {
    validateEvidence(item, map, errors, 'evidence');
    if (sameKeys(item, EVIDENCE_KEYS)) {
      const key = JSON.stringify([item.source_id, item.start, item.end, item.quote]);
      if (seen.has(key)) errors.push('duplicate-evidence');
      seen.add(key);
    }
  }

  if (prediction.action === 'answer') {
    if (!prediction.answer) errors.push('answer-empty');
    if (!prediction.evidence.length) errors.push('answer-needs-evidence');
    if (typeof prediction.answer === 'string' && prediction.answer && !prediction.evidence.some(item => isObject(item) && typeof item.quote === 'string' && item.quote.includes(prediction.answer))) {
      errors.push('answer-not-supported');
    }
  } else if (prediction.action === 'no_answer') {
    if (prediction.answer !== '') errors.push('no-answer-has-answer');
    if (prediction.evidence.length) errors.push('no-answer-has-evidence');
  } else if (prediction.action === 'conflict') {
    if (prediction.answer !== '') errors.push('conflict-has-answer');
    if (prediction.evidence.length < 2) errors.push('conflict-needs-two-evidence');
    const sourceIds = prediction.evidence.map(item => item?.source_id).filter(value => typeof value === 'string');
    const quotes = prediction.evidence.map(item => item?.quote).filter(value => typeof value === 'string');
    if (sourceIds.length !== new Set(sourceIds).size) errors.push('conflict-duplicate-source');
    if (quotes.length !== new Set(quotes).size) errors.push('conflict-duplicate-quote');
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)] };
}

/** baseline の一問の shape/origin/gold を検査する。原文は返り値に含めない。 */
export function validateCase(caseRecord) {
  const errors = [];
  if (!sameKeys(caseRecord, CASE_KEYS)) errors.push('case-shape');
  if (typeof caseRecord?.id !== 'string' || !caseRecord.id) errors.push('case-id-invalid');
  if (caseRecord?.origin !== EVIDENCE_EVALUATION_ORIGIN) errors.push('origin-not-evaluation-only');
  if (!sameKeys(caseRecord?.input, INPUT_KEYS)) errors.push('input-shape');
  if (typeof caseRecord?.input?.query !== 'string' || !caseRecord.input.query) errors.push('query-invalid');
  if (!Array.isArray(caseRecord?.input?.sources) || !caseRecord.input.sources.length) errors.push('sources-empty');
  if (Array.isArray(caseRecord?.input?.sources)) {
    for (const source of caseRecord.input.sources) {
      if (!sameKeys(source, SOURCE_KEYS)) errors.push('source-shape');
      if (typeof source?.source_id !== 'string' || !source.source_id) errors.push('source-id-invalid');
      if (typeof source?.text !== 'string') errors.push('source-text-invalid');
    }
  }
  if (!isObject(caseRecord?.gold)) errors.push('gold-invalid');
  else {
    const checked = validatePrediction(caseRecord, caseRecord.gold);
    errors.push(...checked.errors.map(code => `gold-${code}`));
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)] };
}

/** JSONL を読む。空行は無視するが、壊れた JSON は黙って落とさない。 */
export function parseEvidenceJsonl(text) {
  if (typeof text !== 'string') throw new TypeError('evidence-jsonl-not-string');
  return text.split(/\r?\n/u).filter(line => line.trim()).map((line, index) => {
    try { return JSON.parse(line); } catch { throw new Error(`evidence-json-invalid-line:${index + 1}`); }
  });
}

function datasetErrors(cases, predictions, expectedIds) {
  const errors = [];
  const caseIds = cases.map(item => item?.id);
  const predictionIds = predictions.map(item => item?.id);
  for (const [kind, ids] of [['case', caseIds], ['prediction', predictionIds]]) {
    const seen = new Set();
    for (const id of ids) {
      if (seen.has(id)) errors.push(`duplicate-${kind}-id:${diagnosticId(id)}`);
      seen.add(id);
    }
    for (const id of expectedIds) if (!ids.includes(id)) errors.push(`missing-${kind}-id:${diagnosticId(id)}`);
    for (const id of ids) if (!expectedIds.includes(id)) errors.push(`unexpected-${kind}-id:${diagnosticId(id)}`);
  }
  return [...new Set(errors)];
}

// 同じ根拠を別の順、別のキー順で返しても内容が同じなら正解にする。
const evidenceSet = rows => rows.map(({ source_id, start, end, quote }) =>
  JSON.stringify([source_id, start, end, quote])).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);

const predictionMap = predictions => {
  const map = new Map();
  for (const item of predictions) if (isObject(item) && typeof item.id === 'string' && !map.has(item.id)) map.set(item.id, item.prediction);
  return map;
};

/** 7問を一括採点する。IDの欠番/重複も、候補を無言で捨てずに datasetErrors へ出す。 */
export function scoreEvidenceSet(cases, predictions, { expectedIds = DEFAULT_CASE_IDS } = {}) {
  if (!Array.isArray(cases) || !Array.isArray(predictions) || !Array.isArray(expectedIds)) throw new TypeError('evidence-set-not-arrays');
  if (!expectedIds.length || new Set(expectedIds).size !== expectedIds.length || expectedIds.some(id => diagnosticId(id) === '?')) {
    throw new TypeError('evidence-invalid-expected-ids');
  }
  const errors = datasetErrors(cases, predictions, expectedIds);
  const byId = predictionMap(predictions);
  const reports = [];
  for (const item of cases) {
    const id = diagnosticId(item?.id);
    const caseCheck = validateCase(item);
    const prediction = byId.get(id);
    const caseErrors = [...caseCheck.errors];
    if (prediction === undefined) caseErrors.push('missing-prediction');
    else {
      const shape = validatePrediction(item, prediction);
      caseErrors.push(...shape.errors.map(code => `prediction-${code}`));
      if (shape.ok && caseCheck.ok) {
        if (prediction.action !== item.gold.action) caseErrors.push('action-mismatch');
        if (prediction.answer !== item.gold.answer) caseErrors.push('answer-mismatch');
        if (JSON.stringify(evidenceSet(prediction.evidence)) !== JSON.stringify(evidenceSet(item.gold.evidence))) caseErrors.push('evidence-mismatch');
      }
    }
    reports.push({ id, ok: caseErrors.length === 0, errors: [...new Set(caseErrors)] });
  }
  const allErrors = [...new Set(errors.concat(reports.flatMap(item => item.errors.map(code => `${item.id}:${code}`))))];
  const passedIds = new Set(reports.filter(item => item.ok && expectedIds.includes(item.id)).map(item => item.id));
  return {
    ok: allErrors.length === 0 && reports.length === expectedIds.length && reports.every(item => item.ok),
    total: expectedIds.length,
    passed: passedIds.size,
    datasetErrors: errors,
    cases: reports,
  };
}
