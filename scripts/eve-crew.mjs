// 役割表のモデルを1つ呼ぶ。断られた時と理由の分からない失敗では、別のモデルへ回さない。
// 外のモデル（codex）から返事が無い時だけ、計画に書いた端末内の通常版で、同じ工程を1回続ける。
import { CREW_WORK, CREW_WORK_LABEL, approvedUnfiltered, checkCrew, crewEngine, isLocalUnfiltered, pickUnfiltered } from '../lib/eve-crew.ts';
import { isNoahUnfilteredModelName, NOAH_UNFILTERED_CONSENT } from '../lib/noah-model-catalog.mjs';
import { WORK_OPERATION } from '../lib/eve-operation-model.ts';
import { EVE_HANDOFF_TIMEOUTS, handoffChars, handoffStep, handoffTimeoutMs, SILENT_CAUSES } from '../lib/eve-handoff.ts';
import { DEFAULT_SEARCH_HOSTS, SEARCH_PLACES, usualSearchHosts, validSearchHosts } from '../lib/eve-search-places.ts';
import { parseEveJson } from '../lib/eve-language-run.ts';
import { cliDraft, commandWithin, inventory, outsideReady, REFUSAL } from './eve-operation.mjs';
import { isDraw } from '../lib/eve-team.ts';
import { loadEveRules, rulesWarning, sendLedger } from './eve-rules.mjs';
import { selectedModel, selectEngine } from './eve-language-local.mjs';

const LIMIT = 590000;
// A crew step has ten minutes in all, so code may wait longer here than in a one-shot command.
export const CREW_HANDOFF_TIMEOUTS = { ...EVE_HANDOFF_TIMEOUTS, code:300000 };
const bare = digest => String(digest).replace(/^sha256:/u, '');

// Only local owner settings grant use. A saved plan, a model response or a server inventory cannot grant it.
function grants() {
  try { return JSON.parse(process.env.EVE_APPROVED_UNFILTERED_MODELS ?? '[]'); }
  catch { return []; }
}
const permitted = (name, digest) => approvedUnfiltered(name, digest, grants());
const consentedHuihui = item => item?.consent === NOAH_UNFILTERED_CONSENT && typeof item.alias === 'string' && !!item.alias;
const uniqueName = (installed, name) => installed.filter(m => m.name === name).length === 1;

export async function seatEngine(crew, work, options = {}) {
  const seat = checkCrew(crew).seats[work];
  const { provider, model } = crewEngine(seat);
  const row = { work, seat, provider, basis:'crew', reason:'本人の役割表 ' + crew.name };
  const { list = inventory, signal = AbortSignal.timeout(15000) } = options;
  if (provider === 'codex') {
    if ((await list({ codex:true }, signal)).codex !== true)
      throw Error('Codexにログインしていません。この端末で先にログインしてください。');
    // Pinned with the plan, so the owner approves the model that may continue. None installed: the step just stops.
    const fallback = await selectEngine(WORK_OPERATION[work], 'auto', { ...options, longOutput:true })
      .then(picked => ({ model:picked.model, digest:picked.digest }), () => null);
    return { ...row, model, digest:null, fallback };
  }
  if (model === 'auto') {
    const picked = await selectEngine(WORK_OPERATION[work], 'auto', { ...options, longOutput:true });
    return { ...row, model:picked.model, digest:picked.digest, reason:row.reason + '。' + picked.reason };
  }
  const live = await list({ localOnly:true, huihui:provider === 'huihui' }, signal);
  if (model === 'unfiltered') {
    const picked = pickUnfiltered(work, live.installed, live.maxModelBytes, grants());
    if (!picked) throw Error('この端末に、本人が許可した無検閲のモデルがありません。モデル名と版の許可を確認してください。');
    return { ...row, model:picked.model, digest:bare(picked.digest), reason:row.reason + '。' + picked.reason };
  }
  const pinned = seat.startsWith('ollama/') ? null : selectedModel(model);
  const item = live.installed.find(m => m.name === (pinned?.id ?? model) && (!pinned || bare(m.digest) === pinned.digest));
  if (isLocalUnfiltered(model) && (!permitted(model, item?.digest) || !uniqueName(live.installed, model)))
    throw Error('この無検閲モデルの名前と版に対する本人の許可がありません。');
  if (provider === 'huihui' && !consentedHuihui(item))
    throw Error('無検閲モデルの準備と同意がありません。Noahのモデル管理で先に済ませてください。');
  if (!item) throw Error(model + ' がこの端末にありません。Ollamaで先に入れてください。');
  if (!((pinned?.bytes ?? item.size) <= live.maxModelBytes)) throw Error(model + ' はこの端末のメモリには大きすぎます。');
  return { ...row, model, digest:bare(item.digest) };
}

// A saved plan must still agree with the owner's crew. Files cannot swap in another engine.
export function engineMatches(crew, work, engine) {
  const known = crewEngine(crew.seats[work]);
  if (!known || engine.work !== work || engine.seat !== crew.seats[work] || engine.provider !== known.provider) return false;
  if (known.provider === 'codex') return engine.digest === null && engine.model === 'codex' &&
    (engine.fallback == null || (engine.fallback.model !== 'huihui' &&
      engine.fallback.digest === selectedModel(engine.fallback.model).digest));
  if (known.model === 'unfiltered' || isLocalUnfiltered(known.model))
    return (known.model === 'unfiltered' || known.model === engine.model) &&
      /^[0-9a-f]{64}$/u.test(engine.digest) && permitted(engine.model, engine.digest);
  if (known.model === 'auto' ? engine.model === 'huihui' : engine.model !== known.model) return false;
  return engine.seat.startsWith('ollama/') ? /^[0-9a-f]{64}$/u.test(engine.digest)
    : engine.digest === selectedModel(engine.model).digest;
}

export async function crewStatus(crew, options) {
  return Promise.all(CREW_WORK.map(async work => {
    const row = { work, label:CREW_WORK_LABEL[work], seat:crew.seats[work] };
    try { return { ...row, ready:true, model:(await seatEngine(crew, work, options)).model }; }
    catch (error) { return { ...row, ready:false, reason:error.message }; }
  }));
}

const refused = () => Object.assign(Error('モデルが断りました。'), { refused:true });

async function localReply(engine, messages, schema, signal, { list = inventory, transport = fetch }) {
  // The exact version in the approved plan, before and after the answer.
  async function handle() {
    const live = await list({ localOnly:true, huihui:engine.provider === 'huihui' }, signal);
    const id = engine.provider === 'huihui' ? selectedModel('huihui').id : engine.model;
    const item = live.installed.find(m => m.name === id && bare(m.digest) === engine.digest);
    if (!item || (engine.provider === 'huihui' && (!consentedHuihui(item) || engine.digest !== selectedModel('huihui').digest)))
      throw Error('計画と違う版です。');
    if (engine.provider === 'huihui') return item.alias;
    if (engine.seat === 'unfiltered' || isNoahUnfilteredModelName(id)) {
      if (!permitted(id, engine.digest) || !uniqueName(live.installed, id)) throw Error('この無検閲モデルの利用許可がありません。');
    }
    return item.name;
  }
  const model = await handle();
  const thinks = engine.model === 'qwen3:4b';
  try { return await say(thinks); }
  catch (error) {
    // It thought until the limit and never answered (2026-12-28, real run: 3,800 tokens and still going).
    // The same model on this device answers once more without thinking. Nothing is sent anywhere else.
    if (!thinks || !error.cut || signal.aborted) throw error;
    return say(false);
  }
  async function say(think) {
  // Without thinking this model writes its reasoning into the answer unless the shape is fixed.
  const quick = thinks && !think && !schema;
  const shape = quick ? { type:'object', properties:{ 回答:{ type:'string' } }, required:['回答'], additionalProperties:false } : schema;
  const response = await transport('http://127.0.0.1:11434/api/chat', {
    method:'POST', redirect:'error', signal, headers:{ 'content-type':'application/json' },
    // Streaming keeps a slow local answer from hitting fetch's header timeout.
    body:JSON.stringify({ model, messages, stream:true, ...(shape ? { format:shape } : {}),
      ...(thinks ? { think } : isLocalUnfiltered(engine.model) ? { think:false } : {}),
      options:{ temperature:0.2, repeat_penalty:1.15, num_ctx:16384,
        num_predict:think ? 6000 : 3000 } }),
  });
  if (!response.ok) throw Error('応答なし');
  let text = '', rest = '', done = null;
  const decoder = new TextDecoder();
  function take(line) {
    if (!line.trim()) return;
    const row = JSON.parse(line);
    if (row.error || row.model !== model || row.message?.tool_calls?.length) throw Error('応答なし');
    text += row.message?.content ?? '';
    if (text.length > 64000) throw Error('長すぎます。');
    if (row.done) done = row.done_reason;
  }
  for await (const chunk of response.body) {
    const lines = (rest + decoder.decode(chunk, { stream:true })).split('\n');
    rest = lines.pop();
    lines.forEach(take);
  }
  take(rest + decoder.decode());
  if (done !== 'stop') throw Object.assign(Error('途中で終わりました。'), { cut:done === 'length' });
  if (await handle() !== model) throw Error('計画と違う版です。');
  if (quick) {
    const reply = parseEveJson(text)?.回答;
    if (typeof reply !== 'string') throw Error('応答なし');
    return reply;
  }
  return schema ? parseEveJson(text) : text;
  }
}

export function crewChat(engine, { signal: parent, invoke = commandWithin(LIMIT), timeouts = CREW_HANDOFF_TIMEOUTS, onSwitch,
  onHeld, preflight, continueOn, ...options } = {}) {
  let active = engine;
  return async (messages, schema) => {
    const signal = AbortSignal.any([AbortSignal.timeout(LIMIT), ...(parent ? [parent] : [])]);
    let reply;
    // Verify the seat too, including a plan restored after the owner revoked a grant.
    const expected = crewEngine(active.seat)?.model;
    if (expected === 'unfiltered' || isLocalUnfiltered(expected) || isNoahUnfilteredModelName(active.model)) {
      if (active.provider !== 'local' || (expected !== 'unfiltered' && expected !== active.model) ||
          !permitted(active.model, active.digest)) throw Error('この無検閲モデルの利用許可がありません。');
    }
    if (active.provider === 'codex') {
      const shape = schema ?? { type:'object', properties:{ 回答:{ type:'string' } }, required:['回答'], additionalProperties:false };
      const { fallback } = engine;
      const local = fallback && { ...engine, provider:'local', ...fallback };
      const result = await handoffStep({
        stepId:engine.work, signal, timeoutMs:handoffTimeoutMs(WORK_OPERATION[engine.work], timeouts), continueOn,
        preflight:preflight && (each => preflight(each, { chars:handoffChars(messages, shape) })),
        first:{ engine:'codex', run:each => cliDraft('codex', messages, shape, each, invoke) },
        next:() => local && { engine:local.model, run:each => localReply(local, messages, schema, each, options) },
        // The rest of this step stays on the model that answered.
        onSwitch:row => { active = local; onSwitch?.(row); },
      }).catch(error => {
        const cause = error?.held ?? error?.stalled;
        if (cause) onHeld?.(cause);
        throw error;
      });
      reply = result.switched ? result.reply : parseEveJson(result.reply);
      if (!result.switched && !schema) reply = reply?.回答;
    } else reply = await localReply(active, messages, schema, signal, options);
    if (typeof reply === 'string' && reply.length < 400 && REFUSAL.test(reply)) throw refused();
    return reply;
  };
}

// After a silent answer the next steps do not wait for the same model again. In memory only: a restarted Eve checks once more.
export const OUTSIDE_REST_MS = 600000;
/** 返事が無かった外のモデルへ、しばらく送らないための覚え。プロセスの中だけ。 */
export function outsideRest(now = Date.now) {
  const until = new Map();
  return {
    note(provider) { until.set(provider, now() + OUTSIDE_REST_MS); },
    resting:provider => now() < (until.get(provider) ?? -Infinity),
  };
}
const liveRest = outsideRest();

// The real run: check before sending, and follow the owner's rules when Codex cannot be used.
export const warned = new Set();
export function liveCrewChat(engine, { load = loadEveRules, warn = console.error, ledger = sendLedger, rest = liveRest,
  ready = outsideReady, ...options } = {}) {
  if (engine.provider !== 'codex') return crewChat(engine, options);
  const { rules, error } = load();
  if (error && !warned.has(error)) {
    warned.add(error);
    warn(rulesWarning(error));
  }
  const book = ledger();
  const budget = rules.outside.codexCharsPerDay;
  const noteSilence = cause => { if (SILENT_CAUSES.includes(cause)) rest.note('codex'); };
  return crewChat(engine, {
    async preflight(signal, info) {
      if (rest.resting('codex')) return 'resting';
      // A check that fails says nothing about Codex, but the characters are still counted.
      const cause = await Promise.resolve().then(() => ready('codex', signal)).catch(() => null);
      signal.throwIfAborted();
      if (cause) return cause;
      return budget !== null && !book.spend('codex', info?.chars ?? 0, budget) ? 'over-budget' : null;
    },
    continueOn:cause => rules.stops[cause] !== 'stop',
    ...options,
    onSwitch:row => { noteSilence(row.cause); options.onSwitch?.(row); },
    onHeld:cause => { noteSilence(cause); options.onHeld?.(cause); },
  });
}

// The model only proposes words. The program reads fixed, public sites from one table and keeps the page URLs.
export const SEARCH_HOST = 'ja.wikipedia.org';
const same = text => text.normalize('NFKC').toLowerCase();
const terms = (list, max) => Array.isArray(list) ? list.filter(q => typeof q === 'string' && q.trim() && q.length <= max)
  .map(q => q.trim()).slice(0, 3) : [];
const wordList = maxLength => ({ type:'array', minItems:1, maxItems:3, items:{ type:'string', minLength:1, maxLength } });

export async function lookUp(ask, child, inputs, signal, transport = fetch, hosts = DEFAULT_SEARCH_HOSTS,
  pause = ms => new Promise(done => setTimeout(done, ms))) {
  if (!validSearchHosts(hosts)) throw Error('計画の工程とモデルの版が一致しません。');
  const places = SEARCH_PLACES.filter(place => hosts.includes(place.host));
  const usual = usualSearchHosts(hosts), abroad = places.some(place => place.lang === 'en');
  const words = await ask([
    { role:'system', content:'目的に答えるために百科事典で引く見出し語を、大事な順に1〜3個、queriesに返す。各語は、百科事典の見出しになる短い名詞1つ。文や「仕組み」「方法」を入れない。作る物の名前より、調べる題材を選ぶ。個人の名前、連絡先、番号は入れない。' +
      (abroad ? 'englishには、同じ題材を英語の百科事典で引く見出し語を、大事な順に1〜3個入れる。各語は英語の短い名詞句1つ。' : '') },
    { role:'user', content:'{"目的":"QRコードの仕組みと、扱える文字の種類を調べる"}' },
    { role:'assistant', content:'{"queries":["QRコード","文字コード"]' + (abroad ? ',"english":["QR code","Character encoding"]' : '') + '}' },
    { role:'user', content:JSON.stringify({ 目的:child.goal, 依頼:inputs.依頼 ?? '' }) },
  ], { type:'object', required:['queries', ...(abroad ? ['english'] : [])], additionalProperties:false,
    properties:{ queries:wordList(40), ...(abroad ? { english:wordList(60) } : {}) } });
  const queries = { ja:terms(words?.queries, 40), en:terms(words?.english, 60) };
  let started = false;
  async function read(host, params) {
    // One request at a time, with a short gap, as the operator asks.
    if (started) await pause(100);
    signal.throwIfAborted();
    started = true;
    const url = new URL('https://' + host + '/w/api.php');
    url.search = new URLSearchParams({ action:'query', format:'json', formatversion:'2', prop:'extracts|info', inprop:'url',
      explaintext:'1', ...params }).toString();
    const response = await transport(url, { signal:AbortSignal.any([signal, AbortSignal.timeout(20000)]), redirect:'error',
      headers:{ 'user-agent':'NoahBot/1 (eve-crew; +https://avoado.si/noah/help#bot)' } });
    if (!response.ok) throw Error('検索先の応答なし');
    // Very short entries are lists of other pages, not material.
    return ((await response.json()).query?.pages ?? []).filter(page => typeof page.extract === 'string' &&
      page.extract.trim().length >= 40 && page.fullurl?.startsWith('https://' + host + '/'));
  }
  async function collect({ host, lang }, pages) {
    for (const query of queries[lang]) {
      // The article of that name first. "抹茶の産地" then falls back to "抹茶".
      let found = [];
      for (const title of new Set([query, ...(lang === 'ja' ? [query.split('の')[0]] : [])])) {
        if (title.length > 1) found = await read(host, { titles:title, redirects:'1', exlimit:'1' });
        if (found.length) break;
      }
      // Full-text search also returns loose matches. Keep a page only when its title carries the word.
      if (!found.length) found = (await read(host, { generator:'search', gsrsearch:query, gsrlimit:'3', exintro:'1', exlimit:'3' }))
        .filter(page => same(page.title).includes(same(query)));
      for (const page of found) pages.set(page.fullurl, { title:page.title, url:page.fullurl, text:page.extract.trim().slice(0, 3000) });
    }
  }
  const shelves = [];
  let answered = false, failed = false;
  for (const place of places) {
    const pages = new Map();
    try {
      await collect(place, pages);
      if (queries[place.lang].length) answered = true;
    } catch (error) {
      if (usual) throw error;
      signal.throwIfAborted();
      // Skip only this place. What it gave before it stopped answering is still material.
      failed = true;
    }
    shelves.push([...pages.values()]);
  }
  // One from each place in turn, so that the first place does not fill the list.
  const picked = [0, 1, 2].flatMap(i => shelves.flatMap(pages => pages.slice(i, i + 1))).slice(0, 3);
  if (picked.length) return picked;
  if (failed && !answered) throw Error('検索先の応答なし');
  throw Object.assign(Error('資料なし'), { nothingFound:true });
}

// ---- Pictures. The writing seat proposes the words; the program sends them to one fixed address on this device.
const PICTURE_WAIT_MS = 280000; // fetch gives up on the response headers at 300 seconds.
const PICTURE_REPLY_CHARS = 40000000;
export const PICTURE_MAX_BYTES = 20000000;
const PICTURE_SILENT = '絵のモデルの口が応えません。モデルを先に起動してください。';
const PICTURE_ODD = '絵のモデルの返事を確かめられません。';
const pictureError = text => Object.assign(Error(text), { picture:true });

/** PNG の幅と高さ（例: 1024x1024）。PNG でなければ null。 */
export function pngSize(bytes) {
  return bytes.length >= 24 && bytes.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n' && bytes.toString('latin1', 12, 16) === 'IHDR'
    ? bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20) : null;
}

// Only the number comes from the owner's file. Checked here too, so that no value can turn it into another host.
function pictureUrl(draw, path) {
  if (!isDraw(draw)) throw pictureError('計画の工程とモデルの版が一致しません。');
  return 'http://127.0.0.1:' + draw.port + path;
}

/** 絵の口が応えるか。計画を作る前に確かめる。 */
export async function pictureReady(draw, signal, transport = fetch) {
  const url = pictureUrl(draw, '/v1/models');
  let ok = false;
  try {
    const response = await transport(url, { redirect:'error',
      signal:AbortSignal.any([AbortSignal.timeout(5000), ...(signal ? [signal] : [])]) });
    ok = response.ok;
    await response.body?.cancel();
  } catch { /* The same as no answer. */ }
  signal?.throwIfAborted();
  if (!ok) throw pictureError(PICTURE_SILENT);
}

async function pictureText(response) {
  const decoder = new TextDecoder(), parts = [];
  let length = 0;
  for await (const chunk of response.body) {
    const part = decoder.decode(chunk, { stream:true });
    length += part.length;
    if (length > PICTURE_REPLY_CHARS) throw Error('長すぎます。');
    parts.push(part);
  }
  return parts.join('') + decoder.decode();
}
// Two short checks instead of one pattern: a greedy match over millions of characters runs out of stack.
const isBase64 = text => typeof text === 'string' && text.length > 2 && !/[^A-Za-z0-9+/]/u.test(text.slice(0, -2)) &&
  /^(?:[A-Za-z0-9+/]{2}|[A-Za-z0-9+/]=|==)$/u.test(text.slice(-2));

/** 指示文を絵の口へ送り、PNG のバイト列を返す。別の口や別のモデルへは回さない。 */
export async function paintPicture(draw, prompt, signal, transport = fetch, waitMs = PICTURE_WAIT_MS) {
  const url = pictureUrl(draw, '/v1/images/generations');
  const late = AbortSignal.timeout(waitMs);
  const step = async (work, message) => {
    try { return await work(); }
    catch {
      signal?.throwIfAborted();
      throw pictureError(late.aborted ? '絵のモデルが、280 秒の内に答えませんでした。' : message);
    }
  };
  const response = await step(() => transport(url, {
    method:'POST', redirect:'error', signal:AbortSignal.any([late, ...(signal ? [signal] : [])]),
    headers:{ 'content-type':'application/json' },
    body:JSON.stringify({ model:draw.model, prompt, n:1, size:draw.size, output_format:'png' }),
  }), PICTURE_SILENT);
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    signal?.throwIfAborted();
    throw pictureError(PICTURE_SILENT);
  }
  const bytes = await step(async () => {
    const { data } = JSON.parse(await pictureText(response));
    const image = Array.isArray(data) && data.length === 1 ? data[0]?.b64_json : null;
    return isBase64(image) ? Buffer.from(image, 'base64') : null;
  }, PICTURE_ODD);
  signal?.throwIfAborted();
  if (!bytes || bytes.length > PICTURE_MAX_BYTES || pngSize(bytes) !== draw.size) throw pictureError(PICTURE_ODD);
  return bytes;
}
