// 携帯のブラウザーの中だけで Qwen を動かし、速さを測る。配るのは share.mjs。
import { Wllama, LoggerWithoutDebug } from '@wllama/wllama';
import { NOAH_PHONE_MODELS } from '../../lib/noah-model-catalog.mjs';
import { fetchNoahModel, modelFetchProblem } from '../../lib/noah-model-fetch.mjs';
import { measurePhoneRun, phoneLlmVerdict } from '../../lib/eve-phone-llm.ts';
import { browserModelStore, dropOtherModels } from './store.mjs';

const model = NOAH_PHONE_MODELS[0], $ = id => document.getElementById(id);
const REASONS = { 'not-measured':'まだ測っていません。', old:'前に測ってから日がたちました。もう一度測ってください。', model:'モデルの版が変わりました。もう一度測ってください。',
  'first-char':'この携帯では、最初の 1 文字が出るまでが遅すぎます。', speed:'この携帯では、字の出る速さが足りません。' };
let store, engine, stop, verdict = { ok:false, reason:'not-measured' };

const show = bytes => { $('bar').value = bytes / model.bytes; $('got').textContent = `${(bytes / 1e6).toFixed(0)} / ${(model.bytes / 1e6).toFixed(0)} MB`; };
const buttons = ready => { $('get').disabled = ready || !!stop; $('pause').disabled = !stop; $('drop').disabled = !!stop; $('measure').disabled = !ready; $('design').disabled = !ready || !verdict.ok; };
const network = () => { const type = navigator.connection?.type; return type === 'cellular' ? 'cellular' : type === 'wifi' || type === 'ethernet' ? 'wifi' : 'unknown'; };
const free = async () => { try { const { quota, usage } = await navigator.storage.estimate(); return quota - usage; } catch { return null; } };

async function get() {
  const problem = modelFetchProblem({ model, have:await store.size(), freeBytes:await free(), network:network(), wifiConfirmed:$('wifi').checked });
  if (problem) { $('got').textContent = problem.message; return; }
  stop = new AbortController(); buttons(false);
  let note = '', ready = false;
  const run = () => fetchNoahModel({ model, url:'./model.gguf', store, signal:stop.signal, onProgress:show });
  try {
    if (navigator.locks) await navigator.locks.request('noah-llm-trial', { ifAvailable:true }, lock => { if (!lock) throw Error('別のタブで取り込んでいます。'); return run(); });
    else await run();
    ready = true;
    await dropOtherModels(model.digest); // 新しい版の確かめが済んだ後だけ、古い版を消す。
    note = '入りました。';
  } catch (error) { note = stop.signal.aborted ? '止めました。もう一度押すと、続きから取り込みます。' : error.name === 'QuotaExceededError' ? '端末の空きが足りません。' : error.message; }
  stop = undefined; buttons(ready); $('got').textContent += '　' + note;
}

async function ask(content, maxTokens, onText) {
  if (!engine) {
    engine = new Wllama({ default:new URL('./wllama.wasm', location.href).href }, { logger:LoggerWithoutDebug, suppressNativeLog:true });
    try { await engine.loadModel([await store.blob()], { n_ctx:1024 }); } catch (error) { engine = undefined; throw error; }
  }
  const pieces = [], startedAt = performance.now();
  await engine.createChatCompletion({ messages:[{ role:'system', content:'あなたは Eve です。日本語で、短く具体的に答えます。' }, { role:'user', content }],
    max_tokens:maxTokens, temperature:0, stream:true,
    onData:chunk => { const text = chunk.choices?.[0]?.delta?.content ?? ''; if (text) { pieces.push({ at:performance.now(), text }); onText?.(pieces.map(p => p.text).join('')); } } });
  return { startedAt, pieces };
}
const battery = async () => { try { return (await navigator.getBattery()).level; } catch { return null; } };

async function measure() {
  $('measure').disabled = true; $('verdict').textContent = '測っています…';
  try {
    const before = await battery();
    await ask('「はい」とだけ答えてください。', 4); // モデルを読む時間を、最初の 1 文字の時間に入れない。
    const { startedAt, pieces } = await ask('会議メモを整理する手順を、3 つ書いてください。', 96), after = await battery(), run = measurePhoneRun(startedAt, pieces);
    const result = run && { ...run, modelDigest:model.digest, measuredAt:Date.now(), batteryDrop:before === null || after === null ? null : Math.max(0, before - after), memoryBytes:performance.memory?.usedJSHeapSize ?? null };
    verdict = phoneLlmVerdict(result, model.digest, Date.now());
    const rows = result ? [['最初の 1 文字まで', `${(result.firstCharMs / 1000).toFixed(1)} 秒`], ['1 秒に出る字', `${result.charsPerSecond.toFixed(1)} 字`],
      ['電池の減り', result.batteryDrop === null ? 'この携帯では測れません' : `${(result.batteryDrop * 100).toFixed(0)} %`],
      ['頁が使うメモリ', result.memoryBytes === null ? 'この携帯では測れません' : `${(result.memoryBytes / 1e6).toFixed(0)} MB（モデルの約 398 MB は別）`]] : [];
    $('numbers').replaceChildren(...rows.flatMap(row => row.map((text, i) => Object.assign(document.createElement(i ? 'dd' : 'dt'), { textContent:text }))));
    $('verdict').textContent = verdict.ok ? 'この携帯の中で動かせます。' : `${REASONS[verdict.reason]}本人の別の端末かクラウドで動かします。`;
  } catch (error) { $('verdict').textContent = `測れませんでした。${error.message}`; }
  buttons(true);
}
async function design() {
  $('design').disabled = true; $('answer').textContent = '考えています…';
  try { await ask(`次の Agent を設計してください。「名前」「受け取る物」「手順」「渡す物」を 1 行ずつ書きます。\n作りたい物: ${$('goal').value}`, 220, text => { $('answer').textContent = text; }); }
  catch (error) { $('answer').textContent = `動かせませんでした。${error.message}`; }
  buttons(true);
}

$('get').onclick = get; $('pause').onclick = () => stop?.abort(); $('measure').onclick = measure; $('design').onclick = design;
$('drop').onclick = async () => { await engine?.exit(); engine = undefined; await store.reset(); verdict = { ok:false, reason:'not-measured' }; show(0); buttons(false); };
store = await browserModelStore(model.digest);
show(await store.size()); buttons(await store.verified());
