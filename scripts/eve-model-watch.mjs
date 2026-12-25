#!/usr/bin/env node
// 新着モデルの候補の表を作るコマンド。決まったホストへ GET だけを送り、--out で渡されたフォルダだけに書く。
// モデルの重みは取らない。読む道は、一覧とフィードと、モデルの詳しい情報の JSON だけ。
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  WATCH_LANES, WATCH_LIMITS, applyDetail, isXmlSource, mergeCandidates, pickDetails, readSource, readWatchSources, sortCandidates, sourceUrl, watchMarkdown,
} from '../lib/eve-model-watch.ts';

const ROOT = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const SOURCES = path.join(ROOT, 'data/eve-model-watch-sources.json');
const USER_AGENT = 'NoahBot/1 (eve-model-watch; +https://avoado.si/noah/help#bot)';
const HUB = 'huggingface.co', GITHUB = 'api.github.com';
const GAP_MS = { 'export.arxiv.org':3000 };
const USAGE = '使い方: node --experimental-strip-types scripts/eve-model-watch.mjs run --out <フォルダ> [--since-days 7] [--detail-limit 60] [--only hf,github,hn] [--offline]、または sources。';

// A folder that does not exist yet still resolves through links in its nearest real parent.
function realTarget(file) {
  const target = path.resolve(file);
  if (existsSync(target)) return realpathSync(target);
  const parent = path.dirname(target);
  return parent === target ? target : path.join(realTarget(parent), path.basename(target));
}
function outside(folder) {
  const target = realTarget(folder);
  const relative = path.relative(ROOT, target);
  if (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
    throw Error('リポジトリの外のフォルダを指定してください。');
  return target;
}
function save(file, value) {
  const temporary = file + '.' + process.pid + '.tmp';
  try {
    writeFileSync(temporary, value, { flag:'wx', mode:0o600 });
    renameSync(temporary, file);
  } catch {
    rmSync(temporary, { force:true });
    throw Error(file + ' に書けません。');
  }
}
function whole(value, fallback, max, name) {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d{0,2}$/u.test(value) || Number(value) > max) throw Error(name + ' は1〜' + max + 'の整数にしてください。');
  return Number(value);
}
const readSources = given => {
  if (given) return readWatchSources(given).sources;
  let value;
  try { value = JSON.parse(readFileSync(SOURCES, 'utf8')); } catch { throw Error('出どころの表を読めません。'); }
  return readWatchSources(value).sources;
};
// 記録には、ここで決めた短い言葉だけを残す。相手の文や鍵は残さない。
const failure = word => Object.assign(Error(word), { word });
const wordOf = error => error?.word ?? (['TimeoutError','AbortError'].includes(error?.name) ? '時間切れ' : 'つながらない');

function reader({ transport = fetch, sleep = ms => new Promise(done => setTimeout(done, ms)), clock = () => performance.now(), env = process.env }) {
  const last = new Map();
  let key = env.GITHUB_TOKEN;
  // 呼ぶ側が 1 つずつ待つので、同じホストへ同時には呼ばない。
  return async function get(url) {
    const { host } = new URL(url);
    const wait = last.has(host) ? last.get(host) + (GAP_MS[host] ?? 350) - clock() : 0;
    if (wait > 0) await sleep(wait);
    const headers = { 'user-agent':USER_AGENT };
    const keyed = host === GITHUB && !!key;
    if (keyed) headers.authorization = 'Bearer ' + key;
    let response;
    try {
      response = await transport(url, { method:'GET', redirect:'error', signal:AbortSignal.timeout(20000), headers });
      if (response.ok) return await response.text();
    } finally { last.set(host, clock()); }
    if (!keyed || response.status !== 401) throw failure('応答が ' + response.status);
    // 使えない鍵は、この後の呼び出しにも付けない。鍵なしで 1 回だけ呼び直す。
    key = undefined;
    return get(url);
  };
}

async function run(values, options) {
  const out = outside(values.out);
  const sinceDays = whole(values['since-days'], 7, 90, '--since-days');
  const detailLimit = whole(values['detail-limit'], 60, WATCH_LIMITS.details, '--detail-limit');
  const all = readSources(options.sources);
  const only = values.only?.split(',');
  const unknown = only?.find(name => !all.some(source => source.service === name));
  if (unknown !== undefined) throw Error('--only の「' + unknown + '」は、出どころの表に無いサービスです。');
  const sources = all.filter(source => !only || only.includes(source.service));
  if (!sources.some(source => source.status === 'on')) throw Error('--only のサービスに、読む行がありません。');

  const raw = path.join(out, 'raw'), models = path.join(raw, 'models');
  try { mkdirSync(models, { recursive:true, mode:0o700 }); } catch { throw Error(out + ' を作れません。'); }
  const now = (options.now ?? Date.now)(), since = now - sinceDays * 86_400_000;
  const get = reader(options);
  // 通信しない時は、前に置いた応答を読む。通信する時は、古い応答を先に消し、新しい応答だけを残す。
  async function receive(file, url) {
    if (values.offline) {
      try { return readFileSync(file, 'utf8'); } catch { throw failure('置いた応答が無い'); }
    }
    rmSync(file, { force:true });
    const body = await get(url);
    save(file, body);
    return body;
  }
  const json = body => { try { return JSON.parse(body); } catch { throw failure('形が違う'); } };
  const shaped = work => { try { return work(); } catch { throw failure('形が違う'); } };

  const results = [], rows = [];
  let calls = 0;
  for (const source of sources) {
    const result = (state, count, reason) => results.push({ id:source.id, service:source.service, state, count, reason });
    if (source.status !== 'on') { result('skipped', 0, source.reason); continue; }
    if (calls >= WATCH_LIMITS.lists) { result('skipped', 0, '一覧の呼び出しの上限'); continue; }
    calls++;
    const xml = isXmlSource(source);
    try {
      const body = await receive(path.join(raw, source.id + (xml ? '.xml' : '.json')), sourceUrl(source, since));
      const found = shaped(() => readSource(source, xml ? body : json(body), since));
      rows.push(...found);
      result('ok', found.length, '');
    } catch (error) { result('failed', 0, wordOf(error)); }
  }

  const merged = mergeCandidates(rows, sources, now);
  const picks = pickDetails(merged, detailLimit);
  const details = { asked:picks.length, got:0, failed:0, lanes:Object.fromEntries(WATCH_LANES.map(lane => [lane, picks.filter(pick => pick.lane === lane).length])) };
  const candidates = new Map(merged.map(candidate => [candidate.id, candidate]));
  for (const { id } of picks) {
    try {
      const body = await receive(path.join(models, createHash('sha256').update(id.toLowerCase()).digest('hex').slice(0, 40) + '.json'), 'https://' + HUB + '/api/models/' + id + '?blobs=true');
      candidates.set(id, shaped(() => applyDetail(candidates.get(id), json(body), now)));
      details.got++;
    } catch { details.failed++; }
  }
  const state = { schema:'eve-model-watch-run/1', ranAt:new Date(now).toISOString(), sinceDays, sources:results, details, candidates:sortCandidates([...candidates.values()]) };
  save(path.join(out, 'watch.json'), JSON.stringify(state, null, 2) + '\n');
  save(path.join(out, 'watch.md'), watchMarkdown(state, sources));

  const count = wanted => results.filter(row => row.state === wanted).length;
  const lines = [
    '読めた行 ' + count('ok') + '・読めなかった行 ' + count('failed') + '・呼ばなかった行 ' + count('skipped') + '。',
    ...results.filter(row => row.state === 'failed').map(row => '  ' + row.id + ': ' + row.reason),
    '見つけたモデル ' + candidates.size + ' 個。詳しい情報を取れた ' + details.got + ' 個・取れなかった ' + details.failed + ' 個。',
    count('ok') ? path.join(out, 'watch.md') + ' を読んでください。' : '全部の出どころを読めませんでした。',
  ];
  return { text:lines.join('\n'), exitCode:count('ok') ? 0 : 1 };
}

const listSources = options => ({
  text:readSources(options.sources).map((source, index) => [index + 1, source.service, source.status, source.id, source.reason].join('\t').trimEnd()).join('\n'),
  exitCode:0,
});

export async function modelWatchCommand(args, options = {}) {
  const [name, ...rest] = args;
  if (name === 'sources' && !rest.length) return listSources(options);
  if (name !== 'run') throw Error(USAGE);
  let values;
  try {
    ({ values } = parseArgs({ args:rest, options:{
      ...Object.fromEntries(['out','since-days','detail-limit','only'].map(key => [key, { type:'string' }])), offline:{ type:'boolean' } } }));
  } catch { throw Error(USAGE); }
  if (!values.out) throw Error('--out のフォルダを指定してください。');
  return run(values, options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const { text, exitCode } = await modelWatchCommand(process.argv.slice(2));
    console.log(text);
    process.exitCode = exitCode;
  } catch (error) {
    console.error(String(error.message).replace(/\s+/gu, ' '));
    process.exitCode = 2;
  }
}
