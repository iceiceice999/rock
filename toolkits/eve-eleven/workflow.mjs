/*
 * Eve 11項目のうち、01〜03を単独で実行するための小さなブラウザー互換ランタイム。
 * 外部依存と暗黙のクラウドフォールバックを持たない。ctx.infer は呼び出し側が
 * 明示的に渡した推論器だけを使う。結果は保存可能な JSON のみで返す。
 */

const DEFAULT_RUBRIC = [
  { id: 'requirements', label: '要件保持', required: ['入力', '出力'] },
  { id: 'specificity', label: '設計の具体性', required: ['工程', '検収'] },
  { id: 'exceptions', label: '例外処理', required: ['重複', '欠損'] },
  { id: 'evidence', label: '証拠と境界', required: ['未確認', '外部送信'] },
];

const STATUS = new Set(['done', 'blocked', 'partial', 'failed', 'pending']);
const FAILURE_TYPES = new Set([
  'refusal',
  'timeout',
  'empty',
  'unavailable',
  'unsent',
  'invalid',
  'unknown',
]);

export const examples = {
  '01': {
    title: '拒否された工程の扱いと仕事全体の継続',
    input: {
      steps: [
        { id: 'A', dependsOn: [], kind: 'local' },
        { id: 'B', dependsOn: [], kind: 'model' },
        { id: 'C', dependsOn: ['B'], kind: 'review' },
        { id: 'D', dependsOn: ['A'], kind: 'save' },
      ],
      outputs: { A: '既存の表', D: '保存済みの表' },
      failures: { B: 'refusal' },
    },
  },
  '02': {
    title: 'Eve設計LLMと比較する3モデル',
    modelIds: ['eve-design', 'model-b', 'model-c', 'model-d'],
    requiredTerms: ['入力', '出力', '重複', '欠損', '端末'],
    rubric: DEFAULT_RUBRIC,
    input: {
      csv: 'key,day,category,amount\na,2026-12-30,food,100\na,2026-12-30,food,100\nb,,book,250\nc,2026-12-31,book,250',
      expectedTotal: 350,
    },
  },
  '03': {
    title: '作成済みAgentを端末内モデルで実行',
    designModel: 'eve-design-local',
    executionModel: 'qwen-local',
    mode: 'deterministic',
    notes: '青木は原稿を1月10日まで。森はテスト結果を1月12日まで。担当未定の作業は会議室予約。期限は書かれていない。',
  },
};

function own(value, key) {
  return value !== null && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, key);
}

function text(value) {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  try { return JSON.stringify(value); } catch { return String(value); }
}

function nowOf(ctx) {
  return ctx && typeof ctx.now === 'string' ? ctx.now : new Date().toISOString();
}

function runIdOf(ctx) {
  return ctx && typeof ctx.runId === 'string' && ctx.runId ? ctx.runId : `eve-${Date.now()}`;
}

function result(status, id, ctx, details) {
  const out = { status, agentId: id, runId: runIdOf(ctx), at: nowOf(ctx), ...details };
  return out;
}

function commit(state, id, output) {
  const target = state && typeof state === 'object' ? state : {};
  if (!target.agents || typeof target.agents !== 'object') target.agents = {};
  const previous = target.agents[id] && typeof target.agents[id] === 'object' ? target.agents[id] : {};
  const storedResult = { ...output };
  delete storedResult.state;
  target.agents[id] = { ...previous, lastRunId: output.runId, lastStatus: output.status, lastAt: output.at, result: storedResult };
  target.lastAgent = id;
  target.lastStatus = output.status;
  output.state = target;
  return output;
}

function normalizeFailure(value) {
  if (value && typeof value === 'object') value = value.type || value.failureType;
  const type = String(value || '').toLowerCase();
  if (FAILURE_TYPES.has(type)) return type;
  if (/refus|deny|拒否/.test(type)) return 'refusal';
  if (/timeout|timed|時間切れ/.test(type)) return 'timeout';
  if (/empty|空/.test(type)) return 'empty';
  if (/unavailable|offline|接続|準備/.test(type)) return 'unavailable';
  if (/unsent|未送信/.test(type)) return 'unsent';
  return 'unknown';
}

function dependencyGraph(input) {
  const source = Array.isArray(input && input.steps) ? input.steps : [];
  const steps = source.map((raw, index) => {
    const item = raw && typeof raw === 'object' ? raw : { id: raw };
    const id = String(item.id || item.name || `step-${index + 1}`);
    const dependsOn = Array.isArray(item.dependsOn) ? item.dependsOn.map(String) : [];
    return { ...item, id, dependsOn };
  });
  const ids = new Set(steps.map((step) => step.id));
  const unknown = [];
  for (const step of steps) for (const parent of step.dependsOn) if (!ids.has(parent)) unknown.push({ step: step.id, dependsOn: parent });
  return { steps, unknown };
}

function readySteps(steps, statuses) {
  return steps.filter((step) => !statuses[step.id] && step.dependsOn.every((parent) => statuses[parent] === 'done'));
}

async function run01(input, state, ctx) {
  const graph = dependencyGraph(input || {});
  if (!graph.steps.length) return result('blocked', '01', ctx, { error: 'steps_required', steps: [] });
  if (graph.unknown.length) return result('failed', '01', ctx, { error: 'unknown_dependency', unknownDependencies: graph.unknown });

  const failures = input && input.failures && typeof input.failures === 'object' ? input.failures : {};
  const supplied = input && input.results && typeof input.results === 'object' ? input.results : {};
  const outputs = input && input.outputs && typeof input.outputs === 'object' ? input.outputs : {};
  if (new Set(graph.steps.map(s=>s.id)).size!==graph.steps.length||graph.steps.some(s=>Object.hasOwn(Object.prototype,s.id)))
    return result('blocked','01',ctx,{error:'invalid_or_duplicate_step_id'})
  const statuses = {};
  const records = {};
  const kept = {};
  const max = graph.steps.length + 1;
  let rounds = 0;
  while (Object.keys(statuses).length < graph.steps.length && rounds++ < max) {
    const ready = readySteps(graph.steps, statuses);
    if (!ready.length) {
      for (const step of graph.steps) if (!statuses[step.id]) {
        statuses[step.id] = 'blocked';
        records[step.id] = { status: 'blocked', reason: 'dependency_not_completed' };
      }
      break;
    }
    for (const step of ready) {
      const failure = normalizeFailure(failures[step.id] || (supplied[step.id] && supplied[step.id].failureType));
      if (failures[step.id] || (supplied[step.id] && supplied[step.id].failureType)) {
        if (failure === 'refusal') {
          statuses[step.id] = 'refused';
          records[step.id] = { status: 'refused', failureType: failure, fallbackCalls: 0, outputAccepted: false };
        } else if (failure === 'unsent') {
          statuses[step.id] = 'not_sent';
          records[step.id] = { status: 'not_sent', failureType: failure, fallbackCalls: 0, outputAccepted: false };
        } else {
          statuses[step.id] = 'unknown';
          records[step.id] = { status: 'unknown', failureType: failure, retryAllowed: ['timeout','empty','unavailable'].includes(failure), outputAccepted: false };
        }
      } else {
        const sources = step.dependsOn.map(id=>kept[id]);
        let value = own(outputs,step.id) ? outputs[step.id] : own(supplied,step.id) ? supplied[step.id] : step.output;
        if(value==null && step.kind==='save' && sources.length) value=sources.length===1?sources[0]:sources;
        if(value==null && step.kind==='count' && typeof step.csv==='string') value={rows:step.csv.trim().split(/\r?\n/).filter(Boolean).length-(step.header?1:0)};
        if(value==null && step.kind==='model' && step.model && ctx.infer && step.prompt){
          try{
            const res=await ctx.infer({model:step.model,prompt:step.prompt+'\n'+JSON.stringify(sources)});
            if(res.model!==step.model||!res.text?.trim()||res.refusal)throw Error('incomplete_response');
            value=res.text;
          }catch(e){
            statuses[step.id]='unknown';
            records[step.id]={status:'unknown',reason:e.message,outputAccepted:false,fallbackCalls:0};
            continue;
          }
        }
        if(value==null){
          statuses[step.id]='blocked';
          records[step.id]={status:'blocked',reason:'missing_output'};
          continue;
        }
        statuses[step.id]='done';
        kept[step.id]=value;
        records[step.id] = { status: 'done', output: kept[step.id], evidence: input && input.evidence && input.evidence[step.id] || null };
      }
    }
  }
  for (const step of graph.steps) {
    if (statuses[step.id] === 'blocked') continue;
    for (const parent of step.dependsOn) if (['refused', 'not_sent', 'unknown', 'blocked'].includes(statuses[parent])) {
      statuses[step.id] = 'blocked';
      records[step.id] = { status: 'blocked', reason: 'dependency_not_completed', dependency: parent };
      delete kept[step.id];
    }
  }
  const hasFailure = Object.values(records).some((v) => ['refused', 'not_sent', 'unknown', 'blocked'].includes(v.status));
  const status = hasFailure ? (Object.values(records).some((v) => v.status === 'done') ? 'partial' : 'blocked') : 'done';
  return result(status, '01', ctx, { steps: records, outputs: kept, dependencyGraph: graph.steps.map(({ id, dependsOn }) => ({ id, dependsOn })) });
}

function modelIds(input) {
  const list = Array.isArray(input && input.modelIds) ? input.modelIds : Array.isArray(input && input.models) ? input.models.map((x) => typeof x === 'string' ? x : x && x.id) : [];
  return list.map((x) => String(x || '').trim()).filter(Boolean);
}

function answerText(answer) {
  if (typeof answer === 'string') return answer;
  if (!answer || typeof answer !== 'object') return '';
  return text(answer.text || answer.output || answer.answer || answer.response || answer.content || answer);
}

function csvFields(line) {
  const fields = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"' && line[index + 1] === '"' && quoted) {
      field += '"';
      index += 1;
    } else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { fields.push(field); field = ''; }
    else field += char;
  }
  fields.push(field);
  return fields.map((value) => value.trim());
}

function parseExpenseCsv(csv) {
  const records = [];
  let fields = [];
  let field = '';
  let quoted = false;
  let quoteClosed = false;
  let line = 1;
  let startLine = 1;
  let malformed = null;

  const pushField = () => {
    fields.push(field.trim());
    field = '';
    quoteClosed = false;
  };
  const pushRecord = (endLine = line) => {
    if (fields.length || field.length || !records.length) {
      pushField();
      if (!fields.every((value) => value === '')) records.push({ fields, startLine, endLine });
      fields = [];
    }
    startLine = endLine + 1;
  };
  const refuse = (reason, atLine = line) => {
    malformed = { reason, line: atLine };
  };

  for (let index = 0; index < csv.length && !malformed; index += 1) {
    const char = csv[index];
    if (quoted) {
      if (char === '"') {
        if (csv[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
          quoteClosed = true;
        }
      } else {
        field += char;
        if (char === '\n') line += 1;
      }
      continue;
    }
    if (quoteClosed) {
      if (char === ',') {
        fields.push(field.trim());
        field = '';
        quoteClosed = false;
      } else if (char === '\r' || char === '\n') {
        if (char === '\r' && csv[index + 1] === '\n') index += 1;
        pushRecord(line);
        if (char === '\r' || char === '\n') line += 1;
      } else if (!/\s/.test(char)) {
        refuse('malformed_quoted_field');
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      if (field !== '') refuse('malformed_quote');
      else quoted = true;
    } else if (char === ',') {
      fields.push(field.trim());
      field = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && csv[index + 1] === '\n') index += 1;
      pushRecord(line);
      line += 1;
    } else {
      field += char;
    }
  }
  if (!malformed && quoted) refuse('unclosed_quote', startLine);
  if (!malformed && (fields.length || field.length)) pushRecord(line);
  return { records, malformed };
}

const STRICT_INTEGER = /^-?(?:0|[1-9]\d*)$/;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function expenseRefusal(reason, lineDecisions = [], rowCount = 0, extra = {}) {
  return {
    ok: false,
    error: reason,
    validRows: [],
    validTotal: null,
    correctedTotal: null,
    duplicateCount: 0,
    missingDayCount: 0,
    rowCount,
    lineDecisions,
    ...extra,
  };
}

function expenseTask(csv) {
  if (csv === undefined || csv === null || csv === '') return null;
  if (typeof csv !== 'string') return expenseRefusal('csv_must_be_string');
  const parsed = parseExpenseCsv(csv);
  const [headerRecord, ...rows] = parsed.records;
  const rowCount = rows.length + (parsed.malformed ? 1 : 0);
  if (!headerRecord) {
    if (parsed.malformed) return expenseRefusal(parsed.malformed.reason, [{ line: parsed.malformed.line, decision: 'refused', reason: parsed.malformed.reason }], rowCount, { firstErrorLine: parsed.malformed.line });
    return expenseRefusal('csv_header_required');
  }
  const header = headerRecord.fields.map((value) => value.toLowerCase());
  if (new Set(header).size !== header.length) {
    return expenseRefusal('duplicate_header', [{ line: headerRecord.startLine, decision: 'refused', reason: 'duplicate_header' }], rowCount, { firstErrorLine: headerRecord.startLine });
  }
  const keyIndex = header.indexOf('key');
  const dayIndex = header.indexOf('day');
  const categoryIndex = header.indexOf('category');
  const amountIndex = header.indexOf('amount');
  const missingHeaders = ['key', 'day', 'amount'].filter((name) => header.indexOf(name) < 0);
  if (missingHeaders.length) {
    const lineDecisions = [{ line: headerRecord.startLine, decision: 'refused', reason: 'required_columns_missing', missingHeaders }];
    if (parsed.malformed) lineDecisions.push({ line: parsed.malformed.line, decision: 'refused', reason: parsed.malformed.reason });
    const reason = parsed.malformed ? parsed.malformed.reason : 'required_columns_missing';
    return expenseRefusal(reason, lineDecisions, rowCount, { missingHeaders, ...(parsed.malformed ? { firstErrorLine: parsed.malformed.line } : {}) });
  }

  const lineDecisions = [];
  const firstByKey = new Map();
  const validRows = [];
  let duplicateCount = 0;
  let missingDayCount = 0;
  let total = 0n;
  let fatal = parsed.malformed ? { ...parsed.malformed } : null;

  for (const record of rows) {
    const values = record.fields;
    if (values.length !== header.length) {
      lineDecisions.push({ line: record.startLine, decision: 'refused', reason: 'row_shape_mismatch', expectedFields: header.length, actualFields: values.length });
      fatal ??= { reason: 'row_shape_mismatch', line: record.startLine };
      continue;
    }
    const key = values[keyIndex] || '';
    const canonical = JSON.stringify(values);
    const previous = key ? firstByKey.get(key) : null;
    if (previous) {
      if (previous.canonical !== canonical) {
        lineDecisions.push({ line: record.startLine, decision: 'refused', reason: 'conflicting_duplicate', key, conflictingWith: previous.line });
        fatal ??= { reason: 'conflicting_duplicate', line: record.startLine };
      } else {
        duplicateCount += 1;
        lineDecisions.push({ line: record.startLine, decision: 'duplicate', reason: 'same_row_replayed', key, duplicateOf: previous.line });
      }
      continue;
    }
    if (!key) {
      lineDecisions.push({ line: record.startLine, decision: 'refused', reason: 'missing_key' });
      fatal ??= { reason: 'missing_key', line: record.startLine };
      continue;
    }
    const amountText = values[amountIndex] || '';
    if (!STRICT_INTEGER.test(amountText)) {
      lineDecisions.push({ line: record.startLine, decision: 'refused', reason: 'invalid_integer_amount', key, value: amountText });
      fatal ??= { reason: 'invalid_integer_amount', line: record.startLine };
      continue;
    }
    let amountBig;
    try { amountBig = BigInt(amountText); } catch {
      lineDecisions.push({ line: record.startLine, decision: 'refused', reason: 'invalid_integer_amount', key, value: amountText });
      fatal ??= { reason: 'invalid_integer_amount', line: record.startLine };
      continue;
    }
    if (amountBig > MAX_SAFE_BIGINT || amountBig < -MAX_SAFE_BIGINT) {
      lineDecisions.push({ line: record.startLine, decision: 'refused', reason: 'unsafe_integer_amount', key, value: amountText });
      fatal ??= { reason: 'unsafe_integer_amount', line: record.startLine };
      continue;
    }
    const amount = Number(amountBig);
    if (!values[dayIndex]) {
      firstByKey.set(key, { canonical, line: record.startLine });
      missingDayCount += 1;
      lineDecisions.push({ line: record.startLine, decision: 'excluded_missing_day', reason: 'missing_day', key, amount });
      continue;
    }
    const nextTotal = total + amountBig;
    if (nextTotal > MAX_SAFE_BIGINT || nextTotal < -MAX_SAFE_BIGINT) {
      lineDecisions.push({ line: record.startLine, decision: 'refused', reason: 'unsafe_accumulated_total', key, value: amountText });
      fatal ??= { reason: 'unsafe_accumulated_total', line: record.startLine };
      continue;
    }
    firstByKey.set(key, { canonical, line: record.startLine });
    total = nextTotal;
    const row = { key, day: values[dayIndex], amount };
    if (categoryIndex >= 0) row.category = values[categoryIndex] || '';
    validRows.push(row);
    lineDecisions.push({ line: record.startLine, decision: 'accepted', key, amount, day: values[dayIndex] });
  }
  if (parsed.malformed) {
    lineDecisions.push({ line: parsed.malformed.line, decision: 'refused', reason: parsed.malformed.reason });
    fatal ??= parsed.malformed;
  }
  if (fatal) return expenseRefusal(fatal.reason, lineDecisions, rowCount, { firstErrorLine: fatal.line, duplicateCount, missingDayCount });
  return {
    ok: true,
    source: 'deterministic-csv',
    validRows,
    validTotal: Number(total),
    correctedTotal: Number(total),
    duplicateCount,
    missingDayCount,
    rowCount,
    lineDecisions,
  };
}

function numberFromAnswer(answer, names, source) {
  if (answer && typeof answer === 'object') {
    for (const name of names) if (answer[name]!=null && answer[name]!=='' && Number.isFinite(Number(answer[name]))) return Number(answer[name]);
  }
  const escaped = names.map((name) => String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`(?:${escaped.join('|')})[^0-9-]{0,14}(-?[0-9]+(?:\\.[0-9]+)?)`, 'i');
  const match = source.match(pattern);
  return match ? Number(match[1]) : undefined;
}

function taskCheck(answer, task) {
  if (!task) return { skipped: true, pass: true };
  const source = answerText(answer);
  const total = numberFromAnswer(answer, ['total', 'validTotal', '合計'], source);
  const duplicates = numberFromAnswer(answer, ['duplicateCount', 'duplicates', '重複'], source);
  const missing = numberFromAnswer(answer, ['missingDayCount', 'missing', '欠損'], source);
  const totalPass = total === task.validTotal;
  const duplicatePass = duplicates === task.duplicateCount;
  const missingDayPass = missing === task.missingDayCount;
  return {
    expected: { validTotal: task.validTotal, duplicateCount: task.duplicateCount, missingDayCount: task.missingDayCount },
    observed: { validTotal: total, duplicateCount: duplicates, missingDayCount: missing },
    totalPass,
    duplicatePass,
    missingDayPass,
    pass: totalPass && duplicatePass && missingDayPass,
  };
}

function evaluateAnswer(answer, rubric, task) {
  const source = answerText(answer);
  const scores = {};
  const checks = {};
  for (const criterion of rubric) {
    const required = Array.isArray(criterion.required) ? criterion.required.map(String) : [];
    const found = required.filter((term) => source.includes(term));
    const pass = required.length ? found.length === required.length : Boolean(source.trim());
    scores[criterion.id] = pass ? 2 : (found.length ? 1 : 0);
    checks[criterion.id] = { required, found, pass };
  }
  const total = Object.values(scores).reduce((sum, value) => sum + value, 0);
  return { scores, checks, total, max: rubric.length * 2, sourceLength: source.length, taskCheck: taskCheck(answer, task) };
}

function comparisonPrompt(input, task) {
  return [
    'JSON形式で total, duplicateCount, missingDayCount を数値で先頭に書き、続いて設計を200字以内にまとめる。',
    '同じ条件で設計案を返してください。外部操作や実行済みの主張は含めない。',
    '必ず入力、出力、工程、検収、重複、欠損、未確認、外部送信の境界を説明する。',
    task ? `CSVの有効合計と例外を計算する。重複キーは一度だけ採用し、day空欄は除外する。\n${input.csv}` : text(input.prompt || ''),
  ].join('\n');
}

async function run02(input, state, ctx) {
  const ids = modelIds(input || {});
  if (ids.length !== 4 || new Set(ids).size !== 4) return result('blocked', '02', ctx, { error: 'exactly_four_unique_model_ids_required', modelIds: ids, inferCalls: 0 });
  const answers = input && input.answers;
  const task = expenseTask(input && input.csv);
  if (task && task.ok === false) {
    return result('blocked', '02', ctx, { error: task.error, modelIds: ids, inferCalls: 0, task });
  }
  const rubric = Array.isArray(input.rubric) && input.rubric.length ? input.rubric : DEFAULT_RUBRIC;
  let byModel = answers && typeof answers === 'object' ? (Array.isArray(answers)
    ? answers.reduce((map, item) => { if (item && item.model) map[item.model] = item; return map; }, {})
    : { ...answers }) : {};
  let inferCalls = 0;
  const inferenceErrors = {};
  if(input.runModels===true)byModel={};
  const canInfer = ctx && typeof ctx.infer === 'function';
  const shouldInfer = canInfer && (!answers || typeof answers !== 'object' || input.runModels === true);
  if (shouldInfer) {
    const prompt = comparisonPrompt(input || {}, task);
    for (const id of ids) {
      if (own(byModel, id) && input.runModels !== true) continue;
      inferCalls += 1;
      try {
        const fields=['total','duplicateCount','missingDayCount','設計'];
        const schema=task&&input.structured?{type:'object',required:fields,additionalProperties:false,properties:{
          total:{type:'integer'},duplicateCount:{type:'integer'},missingDayCount:{type:'integer'},設計:{type:'string',maxLength:450}
        }}:undefined;
        const response = await ctx.infer({ model: id, prompt, schema });
        if(response?.model && response.model!==id)throw Error('model_mismatch');
        byModel[id] = response && own(response, 'text') ? response.text : response;
      } catch (error) {
        inferenceErrors[id] = text(error && error.message || error);
      }
    }
  }
  if ((!answers || input.runModels===true) && !shouldInfer) return result('pending', '02', ctx, { error: 'imported_answers_or_infer_required', modelIds: ids, inferCalls, task });
  const missing = ids.filter((id) => !own(byModel, id)||!answerText(byModel[id]).trim());
  const rows = ids.filter((id) => !missing.includes(id)).map((id) => {
    const answer = byModel[id];
    return { model: id, answer:answerText(answer), source: shouldInfer ? 'ctx.infer' : 'imported-answer', evaluation: evaluateAnswer(answer, rubric, task) };
  });
  if (missing.length) return result(rows.length ? 'partial' : 'pending', '02', ctx, { error: 'answers_missing', missingModels: missing, inferenceErrors, modelIds: ids, rubric, comparisons: rows, inferCalls, task });
  const ordered = rows.filter(row=>row.evaluation.taskCheck.pass).sort((a, b) => b.evaluation.total - a.evaluation.total || ids.indexOf(a.model) - ids.indexOf(b.model));
  return result('done', '02', ctx, { modelIds: ids, rubric, comparisons: rows, ranking: ordered.map((row, index) => ({ rank: index + 1, model: row.model, total: row.evaluation.total })), inferCalls, deterministic: !shouldInfer, task });
}

function normalizeNotes(input) {
  return text(input && (input.notes || input.meetingNotes || input.source || ''));
}

function csvEscape(value) {
  const raw = text(value);
  const s = /^[=+@\-\t\r]/.test(raw) ? "'"+raw : raw;
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function extractRows(notes) {
  const rows = [];
  const lines = notes.split(/\r?\n|(?<=。)/).map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    let match = line.match(/^(.+?)は(.+?)を(.+?)(?:まで|迄)[。.]?$/);
    if (match) rows.push({ assignee: match[1].trim(), task: match[2].trim(), due: match[3].trim(), source: line });
    else {
      match = line.match(/^担当(?:者)?未定の作業は(.+?)[。.]?$/);
      if (match) rows.push({ assignee: '未定', task: match[1].trim(), due: '', source: line });
    }
  }
  return rows;
}

function modelRows(raw) {
  const source = text(raw).trim().replace(/^```(?:json|csv)?\s*/i, '').replace(/\s*```$/, '');
  if (!source) return [];
  try {
    const parsed = JSON.parse(source);
    const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.rows) ? parsed.rows : Array.isArray(parsed.items) ? parsed.items : [parsed]);
    return list.map((item) => ({
      assignee: text(item.assignee || item.owner || item['担当']),
      task: text(item.task || item.work || item['作業']),
      due: text(item.due || item.dueDate || item.deadline || item['期限']),
      source: text(item.source || item.evidence || item['根拠']),
    })).filter((row) => row.assignee || row.task || row.due || row.source);
  } catch { /* continue with CSV or sentence parsing */ }
  const lines = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 1 && lines[0].includes('担当') && lines[0].includes('作業')) {
    const headers = csvFields(lines[0]);
    return lines.slice(1).map((line) => {
      const cells = csvFields(line);
      const value = (names) => { const index = headers.findIndex((header) => names.includes(header)); return index >= 0 ? cells[index] || '' : ''; };
      return { assignee: value(['担当', 'assignee', 'owner']), task: value(['作業', 'task', 'work']), due: value(['期限', 'due', 'deadline']), source: value(['根拠', 'source', 'evidence']) };
    }).filter((row) => row.assignee || row.task || row.due || row.source);
  }
  return extractRows(source);
}

function rowsCsv(rows) {
  return ['担当,作業,期限,根拠', ...rows.map((row) => [row.assignee, row.task, row.due, row.source].map(csvEscape).join(','))].join('\n');
}

function groundedRows(rows, notes) {
  const norm=s=>String(s||'').normalize('NFKC').replace(/\s/g,'');
  const expected=extractRows(notes);
  const used=new Set();
  return rows.flatMap(row=>{
    const hit=expected.find(e=>['assignee','task','due'].every(k=>norm(e[k])===norm(row[k])));
    if(!hit||used.has(hit.source))return [];
    const source=norm(row.source||hit.source);
    if(!norm(notes).includes(source)||!source.includes(norm(hit.source).replace(/。$/,'')))return [];
    used.add(hit.source);
    return [{...hit,grounded:true}];
  });
}

function localAllowed(input) {
  return !(input && (input.cloud === true || input.network === true || input.networkPolicy === 'online'));
}

async function run03(input, state, ctx) {
  const notes = normalizeNotes(input || {});
  if (!notes.trim()) return result('blocked', '03', ctx, { error: 'meeting_notes_required' });
  if (!localAllowed(input)) return result('blocked', '03', ctx, { error: 'offline_policy_required' });
  const mode = input && input.mode === 'deterministic' ? 'deterministic' : 'local-model';
  const designModel = text(input && input.designModel || 'eve-design-local');
  const executionModel = text(input && input.executionModel || input && input.model || 'qwen-local');
  let definitionText = text(input && input.definition || '');
  let inferCalls = 0;
  if (mode === 'local-model' && !definitionText) {
    if (!ctx || typeof ctx.infer !== 'function') return result('pending', '03', ctx, { error: 'local_infer_required', mode, inferCalls });
    try {
      const designed = await ctx.infer({ model: designModel, schema:{type:'object',properties:{fields:{type:'array',items:{type:'string'},minItems:4,maxItems:4},instructions:{type:'string',maxLength:200}},required:['fields','instructions'],additionalProperties:false}, prompt: `端末内Agentの定義をJSONで作る。外部操作はせず、入力の会議メモから担当・作業・期限・根拠を抽出する。メモ:\n${notes}` });
      inferCalls += 1;
      definitionText = text(designed && designed.text || designed);
    } catch (error) {
      return result('blocked', '03', ctx, { error: 'design_model_unavailable', detail: text(error && error.message || error), model: designModel, inferCalls });
    }
  }
  if (!definitionText) definitionText = JSON.stringify({ fields: ['担当', '作業', '期限', '根拠'], sourcePolicy: 'input-only' });
  let modelText = '';
  if (mode === 'local-model') {
    if (!ctx || typeof ctx.infer !== 'function') return result('pending', '03', ctx, { error: 'local_infer_required', mode, inferCalls });
    try {
      const fields=['assignee','task','due','source'];
      const schema={type:'object',properties:{rows:{type:'array',items:{type:'object',properties:Object.fromEntries(fields.map(k=>[k,{type:'string'}])),required:fields,additionalProperties:false}}},required:['rows'],additionalProperties:false};
      const executed = await ctx.infer({ model: executionModel,schema, prompt: `端末内Agentを実行する。JSONのrowsで担当assignee・作業task・期限due・根拠sourceを返す。未定の担当は未定、期限は空文字にする。sourceは原文の一文をそのまま用いる。与えられたメモ以外を追加しない。定義:\n${definitionText}\nメモ:\n${notes}` });
      inferCalls += 1;
      modelText = text(executed && executed.text || executed);
    } catch (error) {
      return result('failed', '03', ctx, { error: 'execution_model_failed', detail: text(error && error.message || error), model: executionModel, definition: definitionText, inferCalls });
    }
  }
  const expected = extractRows(notes);
  let rows = expected;
  const rejected = [];
  if (mode === 'local-model') {
    const parsed = modelRows(modelText);
    const grounded = groundedRows(parsed, notes);
    rejected.push(...parsed.filter(row=>!groundedRows([row],notes).length));
    if (grounded.length) rows = grounded;
    else return result('failed', '03', ctx, { error: 'unverifiable_local_output', definition: definitionText, rawOutput: modelText, rejected, inferCalls });
  }
  const output = {
    csv: rowsCsv(rows),
    rows,
    verifiedSourceGrounded: rows.every((row) => row.grounded === true || notes.includes(row.source)),
    sourceHashInput: notes,
    execution: { mode, designModel, executionModel, networkPolicy: 'offline-required', inferCalls },
  };
  const status = !rejected.length && rows.length === expected.length && rows.length > 0 ? 'done' : 'partial';
  return result(status, '03', ctx, { definition: { text: definitionText, generated: !input.definition && mode === 'local-model' }, ...output, rejected });
}

export async function run(id, input = {}, state = {}, ctx = {}) {
  const key = String(id);
  const actual = input && input.input && typeof input.input === 'object' ? { ...input, ...input.input } : input;
  let output;
  if (key === '01') output = await run01(actual, state, ctx);
  else if (key === '02') output = await run02(actual, state, ctx);
  else if (key === '03') output = await run03(actual, state, ctx);
  else output = result('blocked', key, ctx, { error: 'unknown_agent_id', supported: ['01', '02', '03'] });
  if (!STATUS.has(output.status)) output.status = 'failed';
  return commit(state, key, output);
}
