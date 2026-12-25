/**
 * 手順 1: 公開の利用規約を集める。1 頁に 1 回だけ読み、頁と頁の間を 2 秒あける。登録・申込・問い合わせ・ログインはしない。
 *   node --experimental-strip-types collect.mjs --work work/eve-cooling
 * 規約の文は <work>/docs/ に置く（Git に入れない）。Git に入れるのは、出どころの一覧 corpus.json だけ。
 */
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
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

async function main() {
  const { work } = args(process.argv.slice(2), { work: 'work/eve-cooling' });
  const candidates = JSON.parse(readFileSync(new URL('./candidates.json', import.meta.url), 'utf8'));
  const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const get = (url) => fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,text/plain' }, signal: AbortSignal.timeout(20_000), redirect: 'follow' });
  // もう一覧にある頁は読み直さない（1 頁に 1 回だけ）。足りない分だけを、候補の順に読む。
  const list = new URL('./corpus.json', import.meta.url);
  const corpus = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')).filter((c) => candidates[c.kind].includes(c.url) && existsSync(`${work}/docs/${c.sha256}.txt`)) : [];
  const seen = new Set(corpus.map((c) => c.sha256)), have = new Set(corpus.map((c) => c.url));
  // 種類は別々の会社の頁なので同時に回す。1 つの種類の中では、頁と頁の間を 2 秒あける。
  await Promise.all(KINDS.map(async (kind) => {
    let count = corpus.filter((c) => c.kind === kind).length;
    for (const address of candidates[kind]) {
      if (count >= PER_KIND) break;
      const url = new URL(address);
      if (have.has(url.href)) continue;
      let note;
      try {
        if (url.protocol !== 'https:') throw new Error('https ではない');
        const robots = await get(new URL('/robots.txt', url));
        if (robots.status >= 500) throw new Error(`robots.txt が ${robots.status}`);
        if (robots.ok && !robotsAllows(await robots.text(), url.pathname + url.search)) throw new Error('robots.txt が断っている');
        await sleep(2_000);
        const page = await get(url);
        if (!page.ok) throw new Error(`頁が ${page.status}`);
        const body = await decode(page);
        const text = /<[a-z][\s\S]*>/iu.test(body) ? eveHtmlText(body) : body;
        const problem = textProblem(text), hash = sha256(text);
        if (problem) throw new Error(problem);
        if (seen.has(hash)) throw new Error('同じ文がもうある');
        seen.add(hash);
        writeText(`${work}/docs/${hash}.txt`, text);
        corpus.push({ url: url.href, kind, fetchedAt: new Date().toISOString(), chars: text.length, sha256: hash });
        count++;
        note = `取れた（${text.length} 文字）`;
      } catch (e) {
        note = `飛ばす: ${e.message}${e.cause ? `（${e.cause.code ?? e.cause.message}）` : ''}`;
      }
      console.log(`${kind}\t${url.href}\t${note}`);
      await sleep(2_000);
    }
  }));
  corpus.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || (a.url < b.url ? -1 : 1));
  writeText(list.pathname, `${JSON.stringify(corpus, null, 2)}\n`);
  for (const kind of KINDS) console.log(`${kind}: ${corpus.filter((c) => c.kind === kind).length} 本`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
