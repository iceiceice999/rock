// 携帯のブラウザーの中だけで Qwen を動かし、速さを測る。配るのは share.mjs。
import { Wllama, LoggerWithoutDebug } from '@wllama/wllama';
import { NOAH_PHONE_MODELS } from '../../lib/noah-model-catalog.mjs';
import { fetchNoahModel, modelFetchProblem } from '../../lib/noah-model-fetch.mjs';
import { PHONE_SLOW_NOTICE, measurePhoneRun, phoneLlmVerdict } from '../../lib/eve-phone-llm.ts';
import { browserModelStore, dropOtherModels } from './store.mjs';

const model = NOAH_PHONE_MODELS[0], $ = id => document.getElementById(id);
const store = await browserModelStore(model.digest);
const REASONS = { 'not-measured':'まだ測っていません。', old:'前に測ってから日がたちました。もう一度測ってください。', model:'モデルの版が変わりました。もう一度測ってください。',
  'first-char':'この携帯では、最初の 1 文字が出るまでが遅すぎます。', speed:'この携帯では、字の出る速さが足りません。' };
const SAVED = 'noah-phone-llm-measure', WIFI_ONLY = 'noah-phone-llm-wifi-only';
const saved = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 保存できなくても、この画面では使える。 */ } };
let engine, stop, working = false, verdict = { ok:false, reason:'not-measured' };

const show = bytes => { $('bar').value = bytes / model.bytes; $('got').textContent = `${(bytes / 1e6).toFixed(0)} / ${(model.bytes / 1e6).toFixed(0)} MB`; };
const buttons = ready => { $('get').disabled = ready || !!stop; $('pause').disabled = !stop; $('drop').disabled = !!stop || working; $('measure').disabled = !ready || working; $('design').disabled = !ready || working || !verdict.ok; };
const network = () => { const type = navigator.connection?.type; return type === 'cellular' ? 'cellular' : type === 'wifi' || type === 'ethernet' ? 'wifi' : 'unknown'; };
const free = async () => { try { const { quota, usage } = await navigator.storage.estimate(); return quota - usage; } catch { return null; } };
const problem = async have => modelFetchProblem({ model, have, freeBytes:await free(), network:network(), wifiOnly:$('wifi-only').checked, wifiConfirmed:$('wifi').checked, spaceConfirmed:$('space').checked });
async function rows() { $('wifi-row').hidden = !$('wifi-only').checked || network() !== 'unknown'; $('space-row').hidden = await free() !== null; }
function judge(measure) {
  verdict = phoneLlmVerdict(measure, model.digest, Date.now());
  const slow = ['first-char', 'speed'].includes(verdict.reason);
  $('verdict').textContent = verdict.ok ? 'この携帯の中で動かせます。'
    : slow ? `${PHONE_SLOW_NOTICE}。${REASONS[verdict.reason]}本人の別の端末（Mac・mii）を使ってください。クラウドへは、自動では送りません。` : REASONS[verdict.reason];
}

// 取り込みと消すのを、同時にしない。http の頁では locks が無いので、その時は store.mjs の transaction が守る。
const alone = run => navigator.locks ? navigator.locks.request('noah-llm-trial', { ifAvailable:true }, lock => { if (!lock) throw Error('別のタブで取り込んでいます。'); return run(); }) : run();
async function get() {
  if (stop) return;
  stop = new AbortController(); buttons(false);
  let note = '', ready = false;
  const run = () => fetchNoahModel({ model, url:'./model.gguf', store, signal:stop.signal, onProgress:show, guard:problem, dropOld:() => dropOtherModels(model.digest) });
  try {
    await alone(run);
    ready = true;
    note = '入りました。';
  } catch (error) { note = stop.signal.aborted ? '止めました。もう一度押すと、続きから取り込みます。' : error.name === 'QuotaExceededError' ? '端末の空きが足りません。' : error.message; }
  stop = undefined; buttons(ready); show(await store.size()); $('got').textContent += '　' + note;
}

async function ask(content, maxTokens, onText) {
  if (!engine) {
    engine = new Wllama({ default:new URL('./wllama.wasm', location.href).href }, { logger:LoggerWithoutDebug, suppressNativeLog:true,
      cacheManager:{} }); // 部品の持つ置き場所（OPFS）は http の頁に無い。モデルは store から渡すので、使わない。
    engine.setCompat({ wasm:new URL('./wllama-compat.wasm', location.href).href }); // iPhone 用。外の CDN から取らない。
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
  working = true; buttons(true); $('verdict').textContent = '測っています…';
  try {
    const before = await battery();
    await ask('「はい」とだけ答えてください。', 4); // モデルを読む時間を、最初の 1 文字の時間に入れない。
    const { startedAt, pieces } = await ask('会議メモを整理する手順を、3 つ書いてください。', 96), after = await battery(), run = measurePhoneRun(startedAt, pieces);
    const result = run && { ...run, modelDigest:model.digest, measuredAt:Date.now(), batteryDrop:before === null || after === null ? null : Math.max(0, before - after), memoryBytes:performance.memory?.usedJSHeapSize ?? null };
    const rows = result ? [['最初の 1 文字まで', `${(result.firstCharMs / 1000).toFixed(1)} 秒`], ['1 秒に出る字', `${result.charsPerSecond.toFixed(1)} 字`],
      ['電池の減り', result.batteryDrop === null ? 'この携帯では測れません' : result.batteryDrop < .01 ? '1 % より小さい' : `${(result.batteryDrop * 100).toFixed(0)} %`],
      ['頁が使うメモリ', result.memoryBytes === null ? 'この携帯では測れません' : `${(result.memoryBytes / 1e6).toFixed(0)} MB（モデルの約 398 MB は別）`]] : [];
    $('numbers').replaceChildren(...rows.flatMap(row => row.map((text, i) => Object.assign(document.createElement(i ? 'dd' : 'dt'), { textContent:text }))));
    save(SAVED, result); judge(result);
  } catch (error) { $('verdict').textContent = `測れませんでした。${error.message}`; }
  working = false; buttons(true);
}
async function design() {
  working = true; buttons(true); $('answer').textContent = '考えています…';
  try { await ask(`次の Agent を設計してください。「名前」「受け取る物」「手順」「渡す物」を 1 行ずつ書きます。\n作りたい物: ${$('goal').value}`, 220, text => { $('answer').textContent = text; }); }
  catch (error) { $('answer').textContent = `動かせませんでした。${error.message}`; }
  working = false; buttons(true);
}

$('get').onclick = get; $('pause').onclick = () => stop?.abort(); $('measure').onclick = measure; $('design').onclick = design;
$('drop').onclick = async () => {
  try { await alone(async () => { await engine?.exit(); engine = undefined; await store.reset(); }); show(0); buttons(false); }
  catch (error) { $('got').textContent = error.message; }
};
$('wifi-only').checked = saved(WIFI_ONLY) !== false; $('wifi-only').onchange = () => { save(WIFI_ONLY, $('wifi-only').checked); void rows(); };
navigator.connection?.addEventListener?.('change', rows);
await rows(); judge(saved(SAVED)); show(await store.size()); buttons(await store.size() === model.bytes && await store.verified());
