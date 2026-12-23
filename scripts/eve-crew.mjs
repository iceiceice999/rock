// 役割表のモデルを1つ呼ぶ。別のモデルへの切り替えと再送はしない。
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CREW_ENGINES, CREW_WORK, CREW_WORK_LABEL } from '../lib/eve-crew.ts';
import { parseEveJson } from '../lib/eve-language-run.ts';
import { cliDraft, commandWithin, inventory, REFUSAL } from './eve-operation.mjs';
import { localCompletion, selectedModel, selectEngine } from './eve-language-local.mjs';

const operations = { design:'plan', code:'code', write:'synthesize', chores:'extract' };
const LIMIT = 590000;

export async function seatEngine(crew, work, options = {}) {
  const seat = crew.seats[work];
  if (!seat) throw Error(CREW_WORK_LABEL[work] + 'の担当が役割表にありません。');
  const { provider, model } = CREW_ENGINES[seat];
  const row = { work, seat, provider, basis:'crew', reason:'本人の役割表 ' + crew.name };
  const { list = inventory, signal = AbortSignal.timeout(15000) } = options;
  if (provider === 'claude' || provider === 'codex') {
    const live = await list({ [provider]:true }, signal);
    if (live[provider] !== true) throw Error(provider + ' にログインしていません。この端末で先にログインしてください。');
    return { ...row, model, digest:null };
  }
  const picked = await selectEngine(operations[work], model, options);
  if (provider === 'huihui') {
    const m = selectedModel('huihui');
    const live = await list({ localOnly:true, huihui:true }, signal);
    if (!live.installed.some(item => item.name === m.id && item.digest === m.digest && item.consent && item.alias))
      throw Error('無検閲モデルの準備と同意がありません。Noahのモデル管理で先に済ませてください。');
  }
  return { ...row, model:picked.model, digest:picked.digest, reason:row.reason + '。' + picked.reason };
}

// A saved plan must still agree with the owner's crew. Files cannot swap in another engine.
export function engineMatches(crew, work, engine) {
  const seat = crew.seats[work];
  const known = Object.hasOwn(CREW_ENGINES, seat ?? '') ? CREW_ENGINES[seat] : null;
  if (!known || engine.work !== work || engine.seat !== seat || engine.provider !== known.provider) return false;
  if (known.provider === 'claude') return engine.digest === null && new RegExp('^claude-' + seat + '-[0-9-]+$').test(engine.model);
  if (known.provider === 'codex') return engine.digest === null && engine.model === 'codex';
  if (known.model === 'auto' ? engine.model === 'huihui' : engine.model !== known.model) return false;
  return engine.digest === selectedModel(engine.model).digest;
}

export async function crewStatus(crew, options) {
  return Promise.all(CREW_WORK.filter(work => crew.seats[work]).map(async work => {
    const row = { work, label:CREW_WORK_LABEL[work], seat:crew.seats[work] };
    try { return { ...row, ready:true, model:(await seatEngine(crew, work, options)).model }; }
    catch (error) { return { ...row, ready:false, reason:error.message }; }
  }));
}

const refused = () => Object.assign(Error('モデルが断りました。'), { refused:true });

async function claudeReply(engine, messages, schema, signal, invoke) {
  const dir = mkdtempSync(join(tmpdir(), 'eve-crew-'));
  try {
    const search = engine.work === 'search';
    const args = ['-p', '--model', engine.model, '--tools', search ? 'WebSearch' : '',
      ...(search ? ['--allowedTools', 'WebSearch'] : []),
      '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
      '--output-format', 'json', ...(schema ? ['--json-schema', JSON.stringify(schema)] : [])];
    const prompt = messages.map(m => '【' + ({ system:'規則', user:'依頼', assistant:'前回の返答' })[m.role] + '】\n' + m.content).join('\n\n');
    const result = JSON.parse(await invoke('claude', args, dir, signal, prompt));
    if (result.refusal || result.stop_reason === 'refusal') throw refused();
    if (result.is_error || result.subtype !== 'success') throw Error('応答なし');
    // The answer must come from the engine in the approved plan.
    if (!Object.hasOwn(result.modelUsage ?? {}, engine.model)) throw Error('計画と違うモデルが答えました。');
    return schema ? result.structured_output : result.result;
  } finally {
    rmSync(dir, { force:true, recursive:true });
  }
}

export function crewChat(engine, { signal: parent, invoke = commandWithin(LIMIT), ...options } = {}) {
  return async (messages, schema) => {
    const signal = AbortSignal.any([AbortSignal.timeout(LIMIT), ...(parent ? [parent] : [])]);
    let reply;
    if (engine.provider === 'claude') reply = await claudeReply(engine, messages, schema, signal, invoke);
    else if (engine.provider === 'codex') {
      const shape = schema ?? { type:'object', properties:{ 回答:{ type:'string' } }, required:['回答'], additionalProperties:false };
      reply = parseEveJson(await cliDraft('codex', messages, shape, signal, invoke));
      if (!schema) reply = reply?.回答;
    } else {
      const text = await (await localCompletion(engine.model, { ...options, signal }))(messages, schema);
      reply = schema ? parseEveJson(text) : text;
    }
    if (typeof reply === 'string' && reply.length < 400 && REFUSAL.test(reply)) throw refused();
    return reply;
  };
}
