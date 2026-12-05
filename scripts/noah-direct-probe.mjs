#!/usr/bin/env node
// 直接の検査（task 146 の手順 3）。Noah を通さず、相手の公開の入口を読む。読むだけで、道具は 1 つも呼ばない。
//
//   node scripts/noah-direct-probe.mjs mcp [origin] --out=<Git の外の dir> [--limit=N] [--ids=<id>,<id>]
//     つなげる道具（/api/noah/intake の全件）を、公式の MCP レジストリで入口の URL を引き、
//     initialize → notifications/initialized → tools/list まで行う。道具の一覧と入力の形を記録する。
//     --schemas を付けると、読み取りだけと宣言された道具の入力の形（inputSchema）も記録する（入力の例を決める材料。task 146 の 8 章の 2）。
//     --badge=unverified を付けると、一覧の接続の札がその物だけを読む。
//   node scripts/noah-direct-probe.mjs hf [origin] --out=<dir> [--limit=N]
//     確認済みの棚（/api/noah/agent-registry）のうち Hugging Face の Space を、公開 API で読む。
//     今の状態（RUNNING・SLEEPING など）と、動いている Gradio の入口の名前と入力欄を記録する。
//
// 出力: <dir>/direct-<mode>.jsonl（1 件 1 行）と、標準出力に件数の JSON。結果は Git に入れない。
// 決まり:
// - 読むだけ。道具・入口を呼ばない。本人の情報・鍵・Cookie を送らない。
// - 同じ相手のサーバーへは同時に 1 つだけ。全体でも同時に 4 つまで。待つのは 1 回 20 秒まで。
// - 相手が休んでいる Space を、起こさない（起こすのは、Noah 経由で実際に頼む時だけ）。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REGISTRY = 'https://registry.modelcontextprotocol.io';
const AGENT = 'Mozilla/5.0 Noah-direct-probe';

/** MCP の道具 1 つを、部品のカードの材料にする（何を入れると動くか・読むだけか・説明）。 */
export function noahMcpToolCard(tool) {
  const schema = tool?.inputSchema && typeof tool.inputSchema === 'object' ? tool.inputSchema : {};
  const properties = schema.properties && typeof schema.properties === 'object' ? Object.keys(schema.properties) : [];
  const required = Array.isArray(schema.required) ? schema.required.filter((name) => typeof name === 'string') : [];
  const hints = tool?.annotations && typeof tool.annotations === 'object' ? tool.annotations : {};
  return {
    tool: String(tool?.name ?? '').slice(0, 120),
    description: String(tool?.description ?? '').replace(/\s+/gu, ' ').trim().slice(0, 240),
    consumes: required.slice(0, 12),
    optional: properties.filter((name) => !required.includes(name)).slice(0, 24),
    readOnly: hints.readOnlyHint === true,
    destructive: hints.destructiveHint === true,
  };
}

/** JSON か、SSE（data: の行）で返った JSON-RPC の答えを読む。 */
export function noahRpcAnswer(text) {
  const body = String(text ?? '').trim();
  if (!body) return null;
  try { return JSON.parse(body); } catch { /* SSE かもしれない */ }
  const lines = body.split(/\r?\n/u).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim());
  for (const line of lines.reverse()) { try { return JSON.parse(line); } catch { /* 次の行 */ } }
  return null;
}

/** 1 件の記録を、表の分け方にする。 */
export function noahDirectKind(row) {
  if (row.error === 'no-remote') return 'no-remote';
  if (row.status === 401 || row.status === 403) return 'needs-sign-in';
  if (row.error === 'timeout') return 'timeout';
  if (typeof row.tools === 'number') return row.tools > 0 ? 'tools-listed' : 'no-tools';
  if (row.status && row.status >= 400) return 'http-error';
  return row.error ? 'unreachable' : 'bad-answer';
}

/** 同じ相手のサーバーへは同時に 1 つだけ。全体でも limit 個まで。 */
async function pool(items, limit, hostOf, work) {
  const busy = new Map();
  let next = 0;
  const run = async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      const host = hostOf(items[index]);
      const before = busy.get(host) ?? Promise.resolve();
      const mine = before.then(() => work(items[index], index)).catch(() => undefined);
      busy.set(host, mine);
      await mine;
    }
  };
  await Promise.all(Array.from({ length: limit }, run));
}

async function get(url, { timeout = 20_000, headers = {} } = {}) {
  const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': AGENT, ...headers }, signal: AbortSignal.timeout(timeout) });
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* not json */ }
  return { status: response.status, data, headers: response.headers };
}
const failure = (error) => (error?.name === 'TimeoutError' || /timed? ?out|aborted/iu.test(String(error?.message)) ? 'timeout' : String(error?.cause?.code ?? error?.message ?? error).slice(0, 120));

/** 読み取りだけと宣言された道具の、入力の形を記録する（呼ばない）。大きすぎる形は切る。 */
export function noahReadOnlySchemas(list, { maxTools = 30, maxSchemaChars = 6000 } = {}) {
  return (Array.isArray(list) ? list : [])
    .filter((tool) => tool?.annotations?.readOnlyHint === true && tool?.annotations?.destructiveHint !== true && typeof tool?.name === 'string')
    .slice(0, maxTools)
    .map((tool) => {
      const schema = JSON.stringify(tool.inputSchema ?? { type: 'object' });
      return {
        tool: tool.name.slice(0, 120),
        description: String(tool.description ?? '').replace(/\s+/gu, ' ').trim().slice(0, 600),
        inputSchema: schema.length <= maxSchemaChars ? JSON.parse(schema) : null,
        schemaTooLarge: schema.length > maxSchemaChars || undefined,
      };
    });
}

async function probeMcp(family, { schemas = false } = {}) {
  const row = { id: family.id, name: family.name ?? null, section: family.section ?? null, at: new Date().toISOString() };
  const name = family.id.replace(/^mcp-registry:/u, '');
  try {
    const listed = await get(`${REGISTRY}/v0.1/servers/${encodeURIComponent(name)}/versions/latest`);
    const remote = (listed.data?.server?.remotes ?? []).find((one) => typeof one?.url === 'string' && one.url.startsWith('https://'));
    if (!remote) return { ...row, error: 'no-remote' };
    row.url = remote.url;
    const post = async (body, session) => {
      const response = await fetch(remote.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'User-Agent': AGENT, ...(session ? { 'Mcp-Session-Id': session } : {}) },
        body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
      });
      return { status: response.status, session: response.headers.get('mcp-session-id'), answer: noahRpcAnswer(await response.text()) };
    };
    const hello = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'noah-direct-probe', version: '1' } } });
    row.status = hello.status;
    if (hello.status !== 200 || !hello.answer?.result) return row;
    row.server = String(hello.answer.result.serverInfo?.name ?? '').slice(0, 120) || null;
    await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, hello.session).catch(() => undefined);
    const tools = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, hello.session);
    row.status = tools.status;
    const list = tools.answer?.result?.tools;
    if (!Array.isArray(list)) return row;
    row.tools = list.length;
    row.cards = list.slice(0, 60).map(noahMcpToolCard);
    if (schemas) row.readOnlyTools = noahReadOnlySchemas(list);
    return row;
  } catch (error) {
    return { ...row, error: failure(error) };
  }
}

async function probeSpace(product) {
  const repository = /^https:\/\/huggingface\.co\/spaces\/([^/?#]+\/[^/?#]+)/iu.exec(product.url ?? '')?.[1];
  const row = { id: product.id, name: product.name ?? null, repository, at: new Date().toISOString() };
  try {
    let space = await get(`https://huggingface.co/api/spaces/${repository}`);
    if (space.status === 429) { await new Promise((done) => setTimeout(done, 15_000)); space = await get(`https://huggingface.co/api/spaces/${repository}`); }
    row.status = space.status;
    if (space.status !== 200) return row;
    row.stage = space.data?.runtime?.stage ?? null;
    row.sdk = space.data?.sdk ?? null;
    row.revision = space.data?.sha ?? null;
    row.hardware = space.data?.runtime?.hardware?.current ?? null;
    if (row.stage !== 'RUNNING' || row.sdk !== 'gradio' || !space.data?.host) return row;
    // 動いている Gradio だけ、入口の一覧を読む（呼ばない）。
    let info = await get(`${space.data.host}/gradio_api/info`).catch(() => null);
    if (!info || info.status !== 200) info = await get(`${space.data.host}/info`).catch(() => null);
    const named = info?.data?.named_endpoints;
    if (named && typeof named === 'object')
      row.endpoints = Object.entries(named).slice(0, 30).map(([name, value]) => ({
        name: name.replace(/^\//u, ''),
        inputs: (value?.parameters ?? []).slice(0, 12).map((parameter) => `${parameter.parameter_name ?? parameter.label ?? '?'}:${parameter.type?.type ?? '?'}${parameter.parameter_has_default ? '?' : ''}`),
      }));
    return row;
  } catch (error) {
    return { ...row, error: failure(error) };
  }
}

export async function noahDirectProbe({ mode, origin, limit = Infinity, ids = [], schemas = false, badge = null, log = () => undefined }) {
  const wanted = new Set(ids);
  const rows = [];
  if (mode === 'mcp') {
    const families = [];
    for (let cursor = '', page = 0; page < 80; page++) {
      const listed = await get(`${origin}/api/noah/intake${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { timeout: 30_000 });
      if (listed.status !== 200) break;
      families.push(...(listed.data?.items ?? []));
      cursor = listed.data?.nextCursor ?? '';
      if (!cursor) break;
      await new Promise((done) => setTimeout(done, 300));
    }
    const targets = families.filter((family) => family.id?.startsWith('mcp-registry:') && (!wanted.size || wanted.has(family.id)) && (!badge || family.connect?.badge === badge)).slice(0, limit);
    await pool(targets, 4, (family) => family.host ?? family.id, async (family) => {
      const row = await probeMcp(family, { schemas });
      row.kind = noahDirectKind(row);
      rows.push(row);
      log(`${rows.length}/${targets.length} ${row.kind} ${row.id}`);
    });
  } else if (mode === 'hf') {
    const registry = await get(`${origin}/api/noah/agent-registry`, { timeout: 60_000 });
    const targets = (registry.data?.products ?? []).filter((product) => /^https:\/\/huggingface\.co\/spaces\//iu.test(product.url ?? '') && (!wanted.size || wanted.has(product.id))).slice(0, limit);
    // Hugging Face の公開 API は回数の制限が厳しいので、同時に 2 つまで。
    await pool(targets, 2, () => 'huggingface.co', async (product) => {
      const row = await probeSpace(product);
      row.kind = row.status === 200 ? String(row.stage ?? 'unknown').toLowerCase() : row.error ? 'unreachable' : `http-${row.status}`;
      rows.push(row);
      log(`${rows.length}/${targets.length} ${row.kind} ${row.id}`);
    });
  } else throw new Error('mode は mcp か hf です。');
  rows.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const counts = {};
  for (const row of rows) counts[row.kind] = (counts[row.kind] ?? 0) + 1;
  return { mode, at: new Date().toISOString(), total: rows.length, counts, rows };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const flag = (name) => args.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
  const mode = args.find((value) => value === 'mcp' || value === 'hf');
  const origin = (args.find((value) => /^https?:\/\//u.test(value)) ?? 'https://avoado.si').replace(/\/$/u, '');
  const out = flag('out');
  if (!mode || !out) { console.error('使い方: node scripts/noah-direct-probe.mjs <mcp|hf> [origin] --out=<Git の外の dir> [--limit=N] [--ids=a,b] [--schemas] [--badge=unverified]'); process.exit(2); }
  const limit = Number(flag('limit'));
  const report = await noahDirectProbe({ mode, origin, limit: Number.isFinite(limit) && limit > 0 ? limit : Infinity, ids: (flag('ids') ?? '').split(',').filter(Boolean), schemas: args.includes('--schemas'), badge: flag('badge') ?? null, log: (line) => console.error(line) });
  const dir = resolve(out);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `direct-${mode}.jsonl`), report.rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
  console.log(JSON.stringify({ mode: report.mode, at: report.at, total: report.total, counts: report.counts }, null, 1));
}
