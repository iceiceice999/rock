/**
 * What this PC can do for the agent (codex/tasks/277 F): Node, memory,
 * Ollama and its models, reading words and pictures from small samples,
 * Spotlight, and one short question to the model. Each row is
 * { name, ok: true | false | null, detail }; null means "this OS does not use it".
 * Nothing is sent off this PC; the model is the one on 127.0.0.1.
 */
import { release } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isNoahUnfilteredModelName } from './model-catalog.mjs';
import { modelSizeGB, notLocalMessage } from './record.mjs';
import { pageImage, readExcerpt } from './extract.mjs';
import { chooseSavedModel, memoryForModels, memoryGB, modelCapabilities, modelClient, ollamaStatus } from './model.mjs';
import { spotlightFacts } from './scan.mjs';
import { ensureState, stateDirectory, tmpDirectory } from './state.mjs';

// The same words as the tools (tools/files.mjs modelProblem); kept here so doctor stays free of the tool code.
function modelProblemText(error, tag) {
  if (error.code === 'MODEL_NOT_LOCAL') return notLocalMessage(error.tag ?? tag);
  if (error.code === 'MODEL_MISSING') return `選んだ AI（${error.recommend ?? tag}）は、この PC の Ollama に入っていません。`;
  return `この Mac の AI を起動してください。判定の AI を動かす Ollama が、${error.recommend ?? tag} について答えませんでした。`;
}

export const SAMPLES = fileURLToPath(new URL('./samples/', import.meta.url));
const SAMPLE_WORDS = 'CIRCLE WELCOME PARTY';
const QUESTION_SCHEMA = Object.freeze({ type: 'object', properties: { answer: { type: 'string', enum: ['yes', 'no'] } }, required: ['answer'] });

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => (timer = setTimeout(() => reject(new Error('TIMEOUT')), ms)))]).finally(() => clearTimeout(timer));
}

/**
 * @returns {Promise<{ rows: {name: string, ok: boolean|null, detail: string}[], model: object }>}
 */
export async function runDoctor({
  platform = process.platform,
  env = process.env,
  fetchImpl = fetch,
  exec,
  totalGB,
  availableGB,
  nodeVersion = process.versions.node,
  samples = SAMPLES,
  dir = stateDirectory(env),
  askTimeoutMs = 40_000,
  clock = () => performance.now(),
} = {}) {
  const memory = totalGB ?? memoryGB();
  const free = availableGB ?? (totalGB === undefined ? await memoryForModels({ env, fetchImpl, platform, ...(exec ? { exec } : {}) }) : null);
  const rows = [];
  const add = (name, ok, detail) => rows.push({ name, ok, detail });
  const mac = platform === 'darwin';
  const execOption = exec ? { exec } : {};

  add('Node の版', Number(nodeVersion.split('.')[0]) >= 20, `${nodeVersion}（20 以上が要ります）`);
  add('OS', true, `${platform} ${release()}`);
  add('メモリー', true, `${memory} GB${free === null ? '' : `（今、判定の AI に使えるのは ${free} GB）`}`);
  const status = await ollamaStatus({ env, fetchImpl });
  add('Ollama', status.running, status.running ? `動いています（${status.version}）` : 'この Mac の AI を起動してください。Ollama が動いていません。入っていなければ https://ollama.com/download から入れてください');
  add('入っているモデル', status.running ? status.installed.length > 0 : false, status.installed.length ? status.installed.join('、') : 'ありません');
  // A model on Ollama's cloud would send the file out; it is named here and never used (277 J-1).
  const remote = status.remote ?? [];
  if (remote.length) add('クラウドの AI', true, `Ollama に、クラウドで動く AI が ${remote.length} 個あります（${remote.slice(0, 3).join('、')}）。この Agent は使いません。`);
  const pick = await chooseSavedModel({ dir, totalGB: memory, availableGB: free, installed: status.installed });
  const capabilities = pick.use ? await modelCapabilities(pick.use, { env, fetchImpl }) : [];
  const vision = capabilities.includes('vision');
  add(
    '選ばれるモデル',
    Boolean(pick.use),
    pick.use
      ? `${pick.use}（画像を${vision ? '読める' : '読めない'}）${pick.better ? `。もっと合う物: ${pick.better}（約 ${modelSizeGB(pick.better)} GB）` : ''}${pick.note ? `。${pick.note}` : ''}`
      : pick.status === 'insufficient'
        ? `${pick.message}。${pick.hint ?? ''}`
        : `この PC には ${pick.recommend}（約 ${modelSizeGB(pick.recommend)} GB）が合います。ollama pull ${pick.recommend}`,
  );

  for (const [label, name] of [['txt', 'sample.txt'], ['docx', 'sample.docx'], ['pdf', 'sample.pdf']]) {
    const excerpt = await readExcerpt(join(samples, name), name, { platform, ...execOption });
    const ok = excerpt.text.includes(SAMPLE_WORDS);
    add(`文字の読み取り（${label}）`, ok, ok ? `読めました（${excerpt.method}）` : `読めませんでした（${excerpt.method}）`);
  }

  await ensureState(dir, 'tmp');
  for (const [label, name, macOnly] of [['pdf', 'sample.pdf', false], ['png', 'sample.png', false], ['docx', 'sample.docx', true]]) {
    if (macOnly && !mac) {
      add(`中身の絵（${label}）`, null, 'この OS では使いません（Mac の Quick Look だけ）');
      continue;
    }
    const picture = await pageImage(join(samples, name), name, { platform, tmpDir: tmpDirectory(dir), ...execOption });
    add(`中身の絵（${label}）`, Boolean(picture), picture ? `作れました（${picture.bytes} バイト）` : '作れませんでした');
  }

  if (mac) {
    const facts = await spotlightFacts(join(samples, 'sample.pdf'), { platform, ...execOption });
    add('Spotlight の事実', typeof facts === 'object', Object.keys(facts).length ? Object.keys(facts).join('、') : '読めました（記録なし）');
  } else add('Spotlight の事実', null, 'この OS では使いません（Mac だけ）');

  let asked = { ok: false, detail: '判定の AI がありません' };
  if (pick.use && status.running) {
    try {
      const client = await modelClient(`ollama:${pick.use}`, { env, fetchImpl });
      const started = clock();
      const reply = await withTimeout(
        client.ask([{ role: 'system', content: '質問に JSON だけで答えます。' }, { role: 'user', content: '「CIRCLE WELCOME PARTY 2019-04-05」は、サークルの新歓の案内ですか。' }], { schema: QUESTION_SCHEMA }),
        askTimeoutMs,
      );
      const seconds = ((clock() - started) / 1000).toFixed(1);
      const answer = JSON.parse(reply)?.answer;
      asked = ['yes', 'no'].includes(answer) ? { ok: true, detail: `決めた形で返りました（${seconds} 秒）` } : { ok: false, detail: `決めた形で返りませんでした（${seconds} 秒）` };
    } catch (error) {
      asked = { ok: false, detail: ['MODEL_NOT_LOCAL', 'MODEL_MISSING', 'OLLAMA_NOT_RUNNING'].includes(error?.code) ? modelProblemText(error, pick.use) : `答えがありませんでした（${String(error?.message ?? error).slice(0, 40)}）` };
    }
  }
  add('AI への短い 1 問', asked.ok, asked.detail);

  return {
    rows,
    model: {
      running: status.running,
      version: status.version,
      // The page offers these to the person; an unfiltered model is not a candidate.
      installed: status.installed.filter((name) => !isNoahUnfilteredModelName(name)),
      remote,
      ...pick,
      ...(status.running ? {} : { status: 'not-running', message: 'この Mac の AI を起動してください', hint: null }),
      sizeGB: modelSizeGB(pick.recommend),
      vision,
    },
  };
}

/** The rows as a Japanese table for the terminal. */
export function doctorText(result) {
  const mark = (ok) => (ok === true ? 'できる' : ok === false ? 'できない' : '使わない');
  return result.rows.map((row) => `${mark(row.ok).padEnd(4, '　')}  ${row.name}: ${row.detail}`).join('\n');
}
