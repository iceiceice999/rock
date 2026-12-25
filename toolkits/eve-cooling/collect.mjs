/**
 * 手順 1: 公開の利用規約を集める。1 頁に 1 回だけ読み、頁と頁の間を 2 秒あける。登録・申込・問い合わせ・ログインはしない。
 *   node --experimental-strip-types collect.mjs --work work/eve-cooling
 * 規約の文は <work>/docs/ に置く（Git に入れない）。Git に入れるのは、出どころの一覧 corpus.json だけ。
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { eveHtmlText } from '../../lib/eve-part-adcheck.ts';
import { KINDS, MAX_CHARS, MIN_CHARS, PER_KIND, USER_AGENT, args, sha256, writeText } from './common.mjs';

/** robots.txt が `User-agent: *` に対して、その道を許しているか（一番長く合う行が勝つ。同じ長さなら Allow）。 */
export function robotsAllows(robots, path) {
  const rules = [];
  let agents = [], inRules = false;
  for (const raw of robots.split(/\r?\n/u)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*)$/iu.exec(raw.replace(/#.*$/u, ''));
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === 'user-agent') {
      if (inRules) { agents = []; inRules = false; }
      agents.push(value);
    } else if (key === 'allow' || key === 'disallow') {
      inRules = true;
      if (agents.includes('*') && value) rules.push({ allow: key === 'allow', value });
    }
  }
  let best = { allow: true, length: -1 };
  for (const { allow, value } of rules) {
    const end = value.endsWith('$');
    const pattern = (end ? value.slice(0, -1) : value).split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('.*');
    if (new RegExp(`^${pattern}${end ? '$' : ''}`, 'u').test(path) && (value.length > best.length || (value.length === best.length && allow))) best = { allow, length: value.length };
  }
  return best.allow;
}

/** 文が、作業票の条件に合うか。合わない時は理由を返す。 */
export function textProblem(text) {
  if (text.length < MIN_CHARS) return `${text.length} 文字で短い`;
  if (text.length > MAX_CHARS) return `${text.length} 文字で長い`;
  return text.includes('規約') ? null : '「規約」の字が無い';
}

async function decode(response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 4_096));
  const charset = /charset=["']?([\w-]+)/iu.exec(response.headers.get('content-type') ?? '')?.[1] ?? /charset=["']?([\w-]+)/iu.exec(head)?.[1] ?? 'utf-8';
  return new TextDecoder(charset).decode(bytes);
}

/** 1 頁を読んで文を返す。使えない時は理由を投げる。転送された時は、転送先も https で、その robots.txt が許す時だけ使う。 */
export async function readPage(url, get, sleep) {
  const robotsOf = async (at) => {
    if (at.protocol !== 'https:') throw new Error('https ではない');
    const robots = await get(new URL('/robots.txt', at));
    if (robots.status >= 500) throw new Error(`robots.txt が ${robots.status}`);
    return robots.ok ? robots.text() : '';
  };
  const robots = await robotsOf(url);
  if (!robotsAllows(robots, url.pathname + url.search)) throw new Error('robots.txt が断っている');
  await sleep(2_000);
  const page = await get(url);
  if (!page.ok) throw new Error(`頁が ${page.status}`);
  const to = new URL(page.url);
  if (to.protocol !== 'https:') throw new Error('転送先が https ではない');
  // 同じ場所の中の転送なら、もう読んだ robots.txt で確かめる。
  if (!robotsAllows(to.origin === url.origin ? robots : await robotsOf(to), to.pathname + to.search)) throw new Error('転送先の robots.txt が断っている');
  const body = await decode(page);
  const text = /<[a-z][\s\S]*>/iu.test(body) ? eveHtmlText(body) : body;
  const problem = textProblem(text);
  if (problem) throw new Error(problem);
  return text;
}

/**
 * 候補を順に読み、1 頁取れるごとに一覧（list）を書く。途中で落ちても、取れた頁は次の実行で読み直さない。
 * 今ある記録は消さず、書き換えない。記録はあるが文が手元に無い頁は、文だけを取り直す（中身が記録と違えば使わない）。
 */
export async function collect({ candidates, list, work, get, sleep, log = console.log }) {
  const corpus = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : [];
  const seen = new Set(corpus.map((c) => c.sha256)), recorded = new Map(corpus.map((c) => [c.url, c]));
  // 種類は別々の会社の頁なので同時に回す。1 つの種類の中では、頁と頁の間を 2 秒あける。
  await Promise.all(KINDS.map(async (kind) => {
    let count = corpus.filter((c) => c.kind === kind).length;
    for (const address of candidates[kind]) {
      const url = new URL(address), old = recorded.get(url.href);
      if (old ? existsSync(`${work}/docs/${old.sha256}.txt`) : count >= PER_KIND) continue;
      let note;
      try {
        const text = await readPage(url, get, sleep), hash = sha256(text);
        if (old && old.sha256 !== hash) throw new Error('一覧の記録と中身が違う');
        if (!old && seen.has(hash)) throw new Error('同じ文がもうある');
        writeText(`${work}/docs/${hash}.txt`, text);
        if (!old) {
          seen.add(hash);
          corpus.push({ url: url.href, kind, fetchedAt: new Date().toISOString(), chars: text.length, sha256: hash });
          corpus.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || (a.url < b.url ? -1 : 1));
          writeText(list, `${JSON.stringify(corpus, null, 2)}\n`);
          count++;
        }
        note = `取れた（${text.length} 文字）`;
      } catch (e) {
        note = `飛ばす: ${e.message}${e.cause ? `（${e.cause.code ?? e.cause.message}）` : ''}`;
      }
      log(`${kind}\t${url.href}\t${note}`);
      await sleep(2_000);
    }
  }));
  return corpus;
}

async function main() {
  const { work } = args(process.argv.slice(2), { work: 'work/eve-cooling' });
  const candidates = JSON.parse(readFileSync(new URL('./candidates.json', import.meta.url), 'utf8'));
  const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const get = (url) => fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,text/plain' }, signal: AbortSignal.timeout(20_000), redirect: 'follow' });
  const corpus = await collect({ candidates, list: fileURLToPath(new URL('./corpus.json', import.meta.url)), work, get, sleep });
  for (const kind of KINDS) console.log(`${kind}: ${corpus.filter((c) => c.kind === kind).length} 本`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
