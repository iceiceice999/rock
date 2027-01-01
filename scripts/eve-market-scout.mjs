/**
 * node --experimental-strip-types scripts/eve-market-scout.mjs "商品説明の翻訳"
 * 入力から拾った先頭 2 用途の定型語だけで GitHub の公開索引を読む。
 * 説明文・ファイルは結果に入れない。取得したコードの実行・承認・保存はしない。
 */
import { pathToFileURL } from 'node:url';
import { eveMarketTerms } from '../lib/eve-market-terms.ts';

const endpoint = 'https://api.github.com/search/repositories';
const pageSize = 8;
const reportNote = '公開メタデータの比較。SPDX 表示があっても利用許諾の範囲、動作、費用、収益は未確認。';
const rank = ['spdx', 'unidentified', 'missing', 'conflict'];

function candidate(item) {
  const name = item?.full_name;
  if (typeof name !== 'string' || !/^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/iu.test(name)
    || ['.', '..'].includes(name.split('/')[1]) || item.html_url !== 'https://github.com/' + name
    || item.private !== false || item.archived !== false || item.fork !== false || item.disabled === true) return null;
  const code = item.license?.spdx_id;
  const spdx = typeof code === 'string' && /^[A-Za-z\d][A-Za-z\d.+-]{0,63}$/u.test(code)
    && !/^(?:NOASSERTION|NONE)$/iu.test(code) ? code : null;
  const license = spdx ? 'spdx' : item.license === null ? 'missing' : 'unidentified';
  return { repository: name, source: item.html_url, license, spdx, matches: [] };
}

async function readPage(response) {
  if (!response.body || response.redirected) throw Error('invalid_response');
  let size = 0, json = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for await (const bytes of response.body) {
    size += bytes.byteLength;
    if (size > 512 * 1024) throw Error('invalid_response');
    json += decoder.decode(bytes, { stream: true });
  }
  const page = JSON.parse(json + decoder.decode());
  if (!Array.isArray(page?.items) || page.items.length > pageSize || typeof page.incomplete_results !== 'boolean'
    || !Number.isSafeInteger(page.total_count) || page.total_count < page.items.length
    || (!page.items.length && page.total_count > 0 && !page.incomplete_results)) throw Error('invalid_response');
  return page;
}

function addCandidate(byName, item, query) {
  const key = item.repository.toLowerCase();
  const current = byName.get(key) ?? item;
  if (current.license !== item.license || current.spdx !== item.spdx) {
    current.license = 'conflict';
    current.spdx = null;
  }
  if (!current.matches.includes(query)) current.matches.push(query);
  byName.set(key, current);
}

/** テスト用の読み手を渡した実行は必ず fixture と記録する。 */
export async function eveMarketScout(text, fixtureFetch) {
  const terms = eveMarketTerms(text).slice(0, 2);
  const byName = new Map(), searches = [];
  const fetcher = fixtureFetch ?? fetch;
  let stopped = false;
  for (const term of terms) for (const language of ['ja', 'en', 'zh']) {
    const key = term.id + '/' + language;
    const query = term[language];
    const url = new URL(endpoint);
    url.search = new URLSearchParams({
      q: query + ' in:name,description,topics fork:false archived:false is:public',
      per_page: String(pageSize),
    }).toString();
    const search = { key, query, status: 'skipped', total: null, kept: 0 };
    searches.push(search);
    if (stopped) continue;
    let response;
    try {
      response = await fetcher(url, {
        method: 'GET', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(8_000),
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'EveMarketScout/1 (+https://avoado.si)' },
      });
    } catch {
      search.status = 'unreachable';
      continue;
    }
    if (response.headers.get('x-ratelimit-remaining') === '0') stopped = true;
    if (!response.ok) {
      search.status = 'http_' + response.status;
      if (response.status === 403 || response.status === 429) stopped = true;
      await response.body?.cancel().catch(() => {});
      continue;
    }
    try {
      const page = await readPage(response);
      const items = page.items.map(candidate).filter(Boolean);
      search.total = page.total_count;
      search.kept = new Set(items.map(item => item.repository.toLowerCase())).size;
      search.status = page.incomplete_results ? 'incomplete' : items.length ? 'found' : page.items.length ? 'filtered' : 'empty';
      for (const item of items) addCandidate(byName, item, key);
    } catch {
      search.status = 'invalid_response';
    }
  }
  const candidates = [...byName.values()].sort((a, b) =>
    rank.indexOf(a.license) - rank.indexOf(b.license) || b.matches.length - a.matches.length || a.repository.localeCompare(b.repository, 'en'));
  const complete = searches.filter(s => ['found', 'empty', 'filtered'].includes(s.status)).length;
  const status = !terms.length ? 'no_terms'
    : complete < searches.length ? complete || searches.some(s => s.status === 'incomplete') ? 'partial' : 'error'
    : candidates.length ? 'found' : searches.some(s => s.status === 'filtered') ? 'filtered' : 'empty';
  return {
    mode: fixtureFetch != null ? 'fixture' : 'github', status, endpoint,
    checkedAt: searches.length ? new Date().toISOString() : null, searches, candidates, note: reportNote,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await eveMarketScout(process.argv.slice(2).join(' '));
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  if (result.status === 'error' || result.status === 'partial') process.exitCode = 1;
}
