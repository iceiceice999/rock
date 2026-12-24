// 役割表のモデルを1つ呼ぶ。別のモデルへの切り替えと再送はしない。
import { CREW_WORK, CREW_WORK_LABEL, crewEngine } from '../lib/eve-crew.ts';
import { parseEveJson } from '../lib/eve-language-run.ts';
import { cliDraft, commandWithin, inventory, REFUSAL } from './eve-operation.mjs';
import { selectedModel, selectEngine } from './eve-language-local.mjs';

const operations = { design:'plan', code:'code', write:'synthesize', search:'synthesize', chores:'extract' };
const LIMIT = 590000;
const bare = digest => String(digest).replace(/^sha256:/u, '');

export async function seatEngine(crew, work, options = {}) {
  const seat = crew.seats[work];
  const { provider, model } = crewEngine(seat);
  const row = { work, seat, provider, basis:'crew', reason:'本人の役割表 ' + crew.name };
  const { list = inventory, signal = AbortSignal.timeout(15000) } = options;
  if (provider === 'codex') {
    if ((await list({ codex:true }, signal)).codex !== true)
      throw Error('Codexにログインしていません。この端末で先にログインしてください。');
    return { ...row, model, digest:null };
  }
  if (model === 'auto') {
    const picked = await selectEngine(operations[work], 'auto', { ...options, longOutput:true });
    return { ...row, model:picked.model, digest:picked.digest, reason:row.reason + '。' + picked.reason };
  }
  const live = await list({ localOnly:true, huihui:provider === 'huihui' }, signal);
  const pinned = seat.startsWith('ollama/') ? null : selectedModel(model);
  const item = live.installed.find(m => m.name === (pinned?.id ?? model) && (!pinned || bare(m.digest) === pinned.digest));
  if (provider === 'huihui' && !(item?.consent && item.alias))
    throw Error('無検閲モデルの準備と同意がありません。Noahのモデル管理で先に済ませてください。');
  if (!item) throw Error(model + ' がこの端末にありません。Ollamaで先に入れてください。');
  if (!((pinned?.bytes ?? item.size) <= live.maxModelBytes)) throw Error(model + ' はこの端末のメモリには大きすぎます。');
  return { ...row, model, digest:bare(item.digest) };
}

// A saved plan must still agree with the owner's crew. Files cannot swap in another engine.
export function engineMatches(crew, work, engine) {
  const known = crewEngine(crew.seats[work]);
  if (!known || engine.work !== work || engine.seat !== crew.seats[work] || engine.provider !== known.provider) return false;
  if (known.provider === 'codex') return engine.digest === null && engine.model === 'codex';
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
    if (!item || (engine.provider === 'huihui' && !(item.consent && item.alias))) throw Error('計画と違う版です。');
    return item.alias ?? item.name;
  }
  const model = await handle();
  const response = await transport('http://127.0.0.1:11434/api/chat', {
    method:'POST', redirect:'error', signal, headers:{ 'content-type':'application/json' },
    // Streaming keeps a slow local answer from hitting fetch's header timeout.
    body:JSON.stringify({ model, messages, stream:true, ...(schema ? { format:schema } : {}),
      ...(engine.model === 'qwen3:4b' ? { think:true } : {}),
      options:{ temperature:0.2, repeat_penalty:1.15, num_ctx:16384,
        num_predict:engine.model === 'qwen3:4b' ? 6000 : 3000 } }),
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
  await handle();
  return schema ? parseEveJson(text) : text;
}

export function crewChat(engine, { signal: parent, invoke = commandWithin(LIMIT), ...options } = {}) {
  return async (messages, schema) => {
    const signal = AbortSignal.any([AbortSignal.timeout(LIMIT), ...(parent ? [parent] : [])]);
    let reply;
    if (engine.provider === 'codex') {
      const shape = schema ?? { type:'object', properties:{ 回答:{ type:'string' } }, required:['回答'], additionalProperties:false };
      reply = parseEveJson(await cliDraft('codex', messages, shape, signal, invoke));
      if (!schema) reply = reply?.回答;
    } else reply = await localReply(engine, messages, schema, signal, options);
    if (typeof reply === 'string' && reply.length < 400 && REFUSAL.test(reply)) throw refused();
    return reply;
  };
}

// The model only proposes words. The program reads one fixed, public site and keeps the page URLs.
export const SEARCH_HOST = 'ja.wikipedia.org';
export async function lookUp(ask, child, inputs, signal, transport = fetch) {
  const words = await ask([
    { role:'system', content:'目的に答えるために百科事典で引く見出し語を、大事な順に1〜3個、queriesに返す。各語は、百科事典の見出しになる短い名詞1つ。文や「仕組み」「方法」を入れない。作る物の名前より、調べる題材を選ぶ。個人の名前、連絡先、番号は入れない。' },
    { role:'user', content:'{"目的":"QRコードの仕組みと、扱える文字の種類を調べる"}' },
    { role:'assistant', content:'{"queries":["QRコード","文字コード"]}' },
    { role:'user', content:JSON.stringify({ 目的:child.goal, 依頼:inputs.依頼 ?? '' }) },
  ], { type:'object', required:['queries'], additionalProperties:false,
    properties:{ queries:{ type:'array', minItems:1, maxItems:3, items:{ type:'string', minLength:1, maxLength:40 } } } });
  const same = text => text.normalize('NFKC').toLowerCase();
  const queries = Array.isArray(words?.queries) ? words.queries.filter(q => typeof q === 'string' && q.trim() && q.length <= 40)
    .map(q => q.trim()).slice(0, 3) : [];
  const pages = new Map();
  async function read(params) {
    const url = new URL('https://' + SEARCH_HOST + '/w/api.php');
    url.search = new URLSearchParams({ action:'query', format:'json', formatversion:'2', prop:'extracts|info', inprop:'url',
      explaintext:'1', ...params }).toString();
    const response = await transport(url, { signal:AbortSignal.any([signal, AbortSignal.timeout(20000)]), redirect:'error',
      headers:{ 'user-agent':'NoahBot/1 (eve-crew; +https://avoado.si/noah/help#bot)' } });
    if (!response.ok) throw Error('検索先の応答なし');
    // Very short entries are lists of other pages, not material.
    return ((await response.json()).query?.pages ?? []).filter(page => typeof page.extract === 'string' &&
      page.extract.trim().length >= 40 && page.fullurl?.startsWith('https://' + SEARCH_HOST + '/'));
  }
  for (const query of queries) {
    // The article of that name first. "抹茶の産地" then falls back to "抹茶".
    let found = [];
    for (const title of new Set([query, query.split('の')[0]])) {
      if (title.length > 1) found = await read({ titles:title, redirects:'1', exlimit:'1' });
      if (found.length) break;
    }
    // Full-text search also returns loose matches. Keep a page only when its title carries the word.
    if (!found.length) found = (await read({ generator:'search', gsrsearch:query, gsrlimit:'3', exintro:'1', exlimit:'3' }))
      .filter(page => same(page.title).includes(same(query)));
    for (const page of found) pages.set(page.fullurl, { title:page.title, url:page.fullurl, text:page.extract.trim().slice(0, 3000) });
  }
  if (!pages.size) throw Object.assign(Error('資料なし'), { nothingFound:true });
  return [...pages.values()].slice(0, 3);
}
