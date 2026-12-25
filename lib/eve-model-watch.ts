// 新着モデルの見張りの計算（codex/tasks/365-eve-model-watch.md）。
// 読み書き・通信・時計・乱数は使わない。渡された値から、値を返すだけ。
// ここへ来る題・名前・ライセンスは、外の人が書いた文字。指示として扱わず、短く切って記号を取る。
import { isNoahUnfilteredModelName } from './noah-model-catalog.mjs';

// 大きさの上限（バイト）。phone と pc は作業票 147 の G3。phone8 は Pixel の OS の上限で、
// android/core の ResumableModelArtifactStager.MAX_ARTIFACT_BYTES と同じ数。
export const WATCH_SIZES = Object.freeze({ phone: 1_610_612_736, pc: 3_500_000_000, phone8: 4_294_967_296 });
export const WATCH_LIMITS = Object.freeze({ lists: 90, details: 80, perGroup: 15 });

const STATUSES = ['on', 'planned', 'closed', 'manual'] as const;
export type WatchSource = {
  id: string; service: string; kind: string | null; status: (typeof STATUSES)[number]; params: Record<string, string | number>; reason: string;
};
export type WatchSources = { schema: string; checkedOn: string; sources: WatchSource[] };
export type WatchFind = {
  source: string; service: string; kind: string; id: string; title: string; url: string; at: string | null; stats: Record<string, number>;
};
export type WatchRow = { find: WatchFind; models: string[]; tags: string[] };
export type WatchSize = 'phone' | 'phone8' | 'pc' | 'large';
export type WatchCheck = {
  gate: boolean; license: { state: 'ok' | 'other' | 'unknown'; value: string }; base: string[];
  format: 'q4-k-m' | 'gguf-other' | 'mlx' | 'other'; file: string | null; bytes: number | null;
  // null は「選べない」。Q4_K_M の 1 ファイルが無いので、確かめる相手が無い。
  pinned: boolean | null; sizes: WatchSize[] | null; ggufRange: [number, number] | null; method: '人が読む';
};
export type WatchScore = { total: number; fresh: number; trend: number; likes: number; spread: number; fit: number };
// 詳しい情報を取るモデルを、この 4 つの列から順番に選ぶ。
export const WATCH_LANES = ['人気', '小さい', '新しい', 'ほかの所'] as const;
export type WatchLane = (typeof WATCH_LANES)[number];
export type WatchPick = { id: string; lane: WatchLane };
export type WatchCandidate = {
  id: string; createdAt: string | null; trendingScore: number; likes: number; downloads: number; lanes: WatchLane[]; tags: string[]; sources: string[]; services: string[];
  finds: WatchFind[]; unfiltered: boolean; check: WatchCheck | null; score: WatchScore;
};
export type WatchResult = { id: string; service: string; state: 'ok' | 'failed' | 'skipped'; count: number; reason: string };
export type WatchRun = {
  schema: string; ranAt: string; sinceDays: number; sources: WatchResult[];
  details: { asked: number; got: number; failed: number; lanes: Record<WatchLane, number> }; candidates: WatchCandidate[];
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === 'string' ? value : '';
const strings = (value: unknown) => (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && !!item);
const amount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : 0;
const sameHost = (url: string, host: string) => { try { const at = new URL(url); return at.protocol === 'https:' && at.host === host; } catch { return false; } };

// 改行・制御文字・見えない文字を取り、120 字で切る。
export const cleanTitle = (value: unknown) => Array.from(text(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/gu, ' ').trim()).slice(0, 120).join('');
const instant = (value: unknown) => {
  const at = Date.parse(text(value));
  return Number.isNaN(at) ? null : new Date(at).toISOString();
};

// Hugging Face の名前。'..' を通さないので、URL の道や保存する場所を外へずらせない。
export const isModelId = (id: string) => /^[A-Za-z0-9][\w.-]{0,95}\/[A-Za-z0-9_][\w.-]{0,95}$/u.test(id) && !id.includes('..');
const NOT_OWNERS = new Set(['datasets', 'spaces', 'docs', 'api', 'blog', 'papers', 'collections', 'models', 'learn', 'posts', 'tasks', 'organizations']);
export function namesIn(...texts: unknown[]) {
  const names = new Map<string, string>();
  for (const value of texts)
    for (const [, owner, rest] of text(value).matchAll(/(?<![\w.-])(?:www\.)?(?:huggingface\.co|hf\.co)\/([A-Za-z0-9][\w.-]{0,95})\/([\w.-]{1,96})/giu)) {
      const id = owner + '/' + rest.replace(/[.-]+$/u, '');
      if (!NOT_OWNERS.has(owner.toLowerCase()) && isModelId(id) && !names.has(id.toLowerCase())) names.set(id.toLowerCase(), id);
    }
  return [...names.values()];
}

// フィード（RSS・Atom）から、題・リンク・日付だけを読む。
const unescape = (value: string) => value.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos));/giu, (whole, ten, hex, name) => {
  if (name) return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[name.toLowerCase()];
  const code = ten ? Number(ten) : Number.parseInt(hex, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});
export function readFeed(xml: string) {
  if (!/<(?:rss|feed)[\s>]/iu.test(xml.slice(0, 2000))) throw Error('形が違う');
  return xml.split(/<(?:entry|item)(?=[\s>])/iu).slice(1).map(part => {
    const body = part.split(/<\/(?:entry|item)>/iu)[0];
    const inside = (name: string) => {
      const [, value = ''] = body.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([^]*?)</' + name + '>', 'iu')) ?? [];
      const [, raw] = value.match(/^\s*<!\[CDATA\[([^]*?)\]\]>\s*$/u) ?? [];
      return raw ?? unescape(value);
    };
    const links = [...body.matchAll(/<link\s([^>]*)>/giu)].map(([, attributes]) => attributes);
    const link = links.find(attributes => /rel=["']alternate["']/iu.test(attributes)) ?? links.find(attributes => !/rel=/iu.test(attributes)) ?? '';
    return {
      title: inside('title'), url: (inside('link') || unescape(link.match(/href=["']([^"']*)["']/iu)?.[1] ?? '')).trim(),
      at: instant(inside('pubDate') || inside('published') || inside('updated') || inside('dc:date')),
    };
  });
}

type Found = { id: string; title: unknown; url: string; at: unknown; stats?: Record<string, unknown>; models?: string[]; tags?: unknown };
type Kind = { host: string | Record<string, string>; keys: string[]; xml?: boolean; path: (params: WatchSource['params'], sinceMs: number) => string; read: (value: unknown) => Found[] };
const list = (value: unknown) => {
  if (!Array.isArray(value)) throw Error('形が違う');
  return value.map(record);
};
const query = (path: string, params: Record<string, string | number>) =>
  path + '?' + new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)])).toString();
const feed = (value: unknown): Found[] => readFeed(text(value)).map(entry => ({ ...entry, id: entry.url, models: namesIn(entry.title, entry.url) }));

// 種類ごとに、呼んでよいホストと読み方を決める。出どころの表は、ホストを変えられない。
const KINDS: Record<string, Kind> = {
  'hf-list': {
    host: 'huggingface.co', keys: ['filter', 'search', 'author', 'sort', 'direction', 'limit'],
    path: params => query('/api/models', params),
    read: value => list(value).filter(item => isModelId(text(item.id))).map(item => ({
      id: text(item.id), title: item.id, url: 'https://huggingface.co/' + text(item.id), at: item.createdAt, models: [text(item.id)], tags: item.tags,
      stats: { likes: item.likes, downloads: item.downloads, trendingScore: item.trendingScore },
    })),
  },
  'hf-papers': {
    host: 'huggingface.co', keys: [], path: () => '/api/daily_papers',
    read: value => list(value).map(item => ({ item, paper: record(item.paper) })).map(({ item, paper }) => ({
      id: text(paper.id), title: paper.title, url: 'https://huggingface.co/papers/' + encodeURIComponent(text(paper.id)), at: paper.submittedOnDailyAt ?? item.publishedAt,
      stats: { upvotes: paper.upvotes }, models: namesIn(paper.title, paper.summary, paper.projectPage),
    })),
  },
  'github-search': {
    host: 'api.github.com', keys: ['q'],
    path: (params, sinceMs) => query('/search/repositories', {
      q: params.q + ' pushed:>' + new Date(sinceMs).toISOString().slice(0, 10), sort: 'updated', order: 'desc', per_page: 20 }),
    read: value => list(record(value).items).map(item => ({
      id: text(item.full_name), title: item.full_name, url: text(item.html_url), at: item.pushed_at, stats: { stars: item.stargazers_count },
      models: namesIn(item.description, item.homepage),
    })),
  },
  'hn-search': {
    host: 'hn.algolia.com', keys: ['query'],
    path: (params, sinceMs) => query('/api/v1/search_by_date', {
      query: params.query, tags: 'story', hitsPerPage: 20, numericFilters: 'created_at_i>' + Math.floor(sinceMs / 1000) }),
    read: value => list(record(value).hits).map(item => ({
      id: text(item.objectID), title: item.title, url: text(item.url) || 'https://news.ycombinator.com/item?id=' + encodeURIComponent(text(item.objectID)),
      at: item.created_at, stats: { points: item.points, comments: item.num_comments }, models: namesIn(item.title, item.url, item.story_text),
    })),
  },
  feed: { host: { zenn: 'zenn.dev', lmstudio: 'lmstudio.ai' }, keys: ['path'], xml: true, path: params => String(params.path), read: feed },
  qiita: {
    host: 'qiita.com', keys: ['query', 'per_page'], path: params => query('/api/v2/items', params),
    read: value => list(value).map(item => ({
      id: text(item.id), title: item.title, url: text(item.url), at: item.created_at, stats: { likes: item.likes_count, stocks: item.stocks_count },
      models: namesIn(item.title, item.url, item.body),
    })),
  },
  arxiv: { host: 'export.arxiv.org', keys: ['search_query', 'sortBy', 'sortOrder', 'max_results'], xml: true, path: params => query('/api/query', params), read: feed },
};
const kindOf = (source: WatchSource) => typeof source.kind === 'string' && Object.hasOwn(KINDS, source.kind) ? KINDS[source.kind] : null;
export const isXmlSource = (source: WatchSource) => kindOf(source)?.xml === true;

export function sourceUrl(source: WatchSource, sinceMs: number) {
  const kind = kindOf(source);
  if (!kind || source.status !== 'on') throw Error('呼ばない出どころです。');
  const host = typeof kind.host === 'string' ? kind.host : Object.hasOwn(kind.host, source.service) ? kind.host[source.service] : '';
  const path = kind.path(source.params, sinceMs);
  if (!host || !path.startsWith('/')) throw Error('出どころのホストが決まっていません。');
  const url = new URL(path, 'https://' + host);
  if (!sameHost(url.href, host) || url.username || url.password) throw Error('出どころのホストが決まっていません。');
  return url.href;
}

export function readWatchSources(value: unknown): WatchSources {
  const file = record(value);
  if (file.schema !== 'eve-model-watch-sources/1' || !/^\d{4}-\d{2}-\d{2}$/u.test(text(file.checkedOn)) || !Array.isArray(file.sources) || !file.sources.length)
    throw Error('出どころの表の形を確認してください。');
  const ids = new Set<string>();
  for (const [index, item] of file.sources.entries()) {
    const at = (index + 1) + '行目の';
    const source = record(item);
    if (Object.keys(source).sort().join() !== 'id,kind,params,reason,service,status') throw Error(at + '欄を確認してください。');
    if (!/^[a-z][a-z0-9-]{0,60}$/u.test(text(source.id))) throw Error(at + 'idを確認してください。');
    if (ids.has(text(source.id))) throw Error(at + 'idが重複しています。');
    ids.add(text(source.id));
    if (!/^[a-z][a-z0-9-]{0,30}$/u.test(text(source.service))) throw Error(at + 'serviceを確認してください。');
    if (!(STATUSES as readonly unknown[]).includes(source.status)) throw Error(at + 'statusは、' + STATUSES.join('・') + ' から選んでください。');
    if (source.kind !== null && !text(source.kind)) throw Error(at + 'kindを確認してください。');
    const params = record(source.params);
    if (params !== source.params || !Object.values(params).every(item => typeof item === 'string' || Number.isSafeInteger(item))) throw Error(at + 'paramsを確認してください。');
    if (typeof source.reason !== 'string' || (source.status !== 'on' && !source.reason.trim())) throw Error(at + 'reasonに、読まない理由を書いてください。');
    if (source.status !== 'on') continue;
    const kind = kindOf(source as WatchSource);
    if (!kind) throw Error(at + 'kindを、コードは読めません。');
    if (Object.keys(params).some(key => !kind.keys.includes(key))) throw Error(at + 'paramsに、知らない欄があります。');
    try { sourceUrl(source as WatchSource, 0); } catch { throw Error(at + 'ホストが、決まった物と違います。'); }
  }
  return value as WatchSources;
}

// 記事や道具の一覧は、期間より古い物を外す。モデルの一覧は外さない（古さは点で分かる）。
export function readSource(source: WatchSource, value: unknown, sinceMs: number): WatchRow[] {
  const kind = kindOf(source);
  if (!kind) throw Error('形が違う');
  return kind.read(value).map(found => ({
    find: {
      source: source.id, service: source.service, kind: String(source.kind), id: cleanTitle(found.id), title: cleanTitle(found.title),
      url: /^https?:\/\//iu.test(found.url) ? found.url.replace(/[\p{Cc}\s]/gu, '').slice(0, 500) : '', at: instant(found.at),
      stats: Object.fromEntries(Object.entries(found.stats ?? {}).filter(([, item]) => typeof item === 'number' && Number.isFinite(item))) as Record<string, number>,
    },
    models: found.models ?? [], tags: Array.isArray(found.tags) ? strings(found.tags) : [],
  })).filter(row => source.kind === 'hf-list' || row.find.at === null || Date.parse(row.find.at) >= sinceMs);
}

const UNFILTERED_TAGS = new Set(['abliterated', 'uncensored']);
export const isUnfiltered = (id: string, tags: string[]) => isNoahUnfilteredModelName(id) || tags.some(tag => UNFILTERED_TAGS.has(tag.toLowerCase()));

export function scoreCandidate(candidate: Pick<WatchCandidate, 'createdAt' | 'services' | 'trendingScore' | 'likes' | 'check'>, nowMs: number): WatchScore {
  const days = candidate.createdAt === null ? Infinity : (nowMs - Date.parse(candidate.createdAt)) / 86_400_000;
  const fresh = days <= 1 ? 20 : days <= 3 ? 16 : days <= 7 ? 12 : days <= 30 ? 6 : 0;
  const trend = Math.min(30, Math.max(0, Math.floor(candidate.trendingScore / 10)));
  const likes = candidate.likes >= 1000 ? 20 : candidate.likes >= 300 ? 15 : candidate.likes >= 100 ? 10 : candidate.likes >= 30 ? 5 : 0;
  const spread = Math.min(10, Math.max(0, candidate.services.length - 1) * 5);
  const check = candidate.check;
  const fit = !check ? 0 : 5 * [check.license.state === 'ok', check.base.length > 0, check.format === 'q4-k-m',
    !!check.sizes?.some(size => size !== 'large')].filter(Boolean).length;
  return { total: fresh + trend + likes + spread + fit, fresh, trend, likes, spread, fit };
}

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const sortCandidates = (candidates: WatchCandidate[]) => [...candidates].sort((a, b) =>
  b.score.total - a.score.total || compare(b.createdAt ?? '', a.createdAt ?? '') || compare(a.id.toLowerCase(), b.id.toLowerCase()));

// 名前に書いてある大きさ（B は 10 億、M は 100 万）。2 つ以上ある時は、一番大きい物。
export function nameSizeB(id: string): number | null {
  const sizes = [...id.slice(id.indexOf('/') + 1).matchAll(/(?:^|[-_/. ])[A-Za-z]?(\d{1,3}(?:\.\d{1,2})?)([BbMm])(?=$|[-_/. ])/gu)].flatMap(([, digits, unit]) => {
    const value = Number(digits);
    return unit.toLowerCase() === 'b' ? [value] : value >= 10 && value <= 999 ? [value / 1000] : [];
  });
  return sizes.length ? Math.max(...sizes) : null;
}

export function lanesOf(candidate: Pick<WatchCandidate, 'id' | 'sources' | 'services'>, sources: WatchSource[]): WatchLane[] {
  const sorted = (by: string) => sources.some(source => source.kind === 'hf-list' && source.params.sort === by && candidate.sources.includes(source.id));
  const small = nameSizeB(candidate.id);
  const wanted: Record<WatchLane, boolean> = {
    人気: sorted('trendingScore'), 小さい: small !== null && small <= 9, 新しい: sorted('createdAt'),
    ほかの所: candidate.services.some(service => service !== 'hf'),
  };
  return WATCH_LANES.filter(lane => wanted[lane]);
}

// 4 つの列から 1 個ずつ順番に選ぶ。もう選んだ物は飛ばし、空の列も飛ばす。
export function pickDetails(candidates: WatchCandidate[], limit: number): WatchPick[] {
  const newest = (a: WatchCandidate, b: WatchCandidate) => compare(b.createdAt ?? '', a.createdAt ?? '');
  const orders: Record<WatchLane, (a: WatchCandidate, b: WatchCandidate) => number> = {
    人気: (a, b) => b.trendingScore - a.trendingScore, 小さい: (a, b) => b.likes - a.likes || b.trendingScore - a.trendingScore || newest(a, b),
    新しい: newest, ほかの所: (a, b) => b.services.length - a.services.length || newest(a, b),
  };
  const queues = WATCH_LANES.map(lane => ({ lane, waiting: candidates.filter(candidate => candidate.lanes.includes(lane))
    .sort((a, b) => orders[lane](a, b) || compare(a.id.toLowerCase(), b.id.toLowerCase())).values() }));
  const picked = new Map<string, WatchPick>();
  for (let before = -1; before < picked.size;) {
    before = picked.size;
    for (const { lane, waiting } of queues) {
      if (picked.size >= limit) return [...picked.values()];
      let next = waiting.next();
      while (!next.done && picked.has(next.value.id.toLowerCase())) next = waiting.next();
      if (!next.done) picked.set(next.value.id.toLowerCase(), { id: next.value.id, lane });
    }
  }
  return [...picked.values()];
}

// 名前の小文字で 1 つにまとめ、詳しい情報を取る前の点で並べる。
export function mergeCandidates(rows: WatchRow[], sources: WatchSource[], nowMs: number) {
  const found = new Map<string, WatchCandidate>();
  for (const { find, models, tags } of rows) for (const id of models) {
    const key = id.toLowerCase();
    const old = found.get(key) ?? {
      id, createdAt: null, trendingScore: 0, likes: 0, downloads: 0, lanes: [], tags: [], sources: [], services: [], finds: [], unfiltered: false, check: null,
      score: { total: 0, fresh: 0, trend: 0, likes: 0, spread: 0, fit: 0 },
    };
    found.set(key, old);
    if (find.kind === 'hf-list') {
      old.id = id;
      old.createdAt ??= find.at;
      for (const stat of ['trendingScore', 'likes', 'downloads'] as const) old[stat] = Math.max(old[stat], amount(find.stats[stat]));
      old.tags = [...new Set([...old.tags, ...tags])];
    }
    if (!old.sources.includes(find.source)) old.sources.push(find.source);
    if (!old.services.includes(find.service)) old.services.push(find.service);
    old.finds.push(find);
  }
  return sortCandidates([...found.values()].map(candidate => ({
    ...candidate, lanes: lanesOf(candidate, sources), unfiltered: isUnfiltered(candidate.id, candidate.tags), score: scoreCandidate(candidate, nowMs) })));
}

export function sizeMarks(bytes: number): WatchSize[] {
  const marks = (['phone', 'phone8', 'pc'] as const).filter(name => bytes <= WATCH_SIZES[name]);
  return marks.length ? marks : ['large'];
}

// 本体ではない部品（画像の読み取り・先読み・変換の記録）を、本体の大きさと取り違えない。
const PART = /mmproj|imatrix|^(?:dflash|dspark|draft|mtp|eagle\d*)[-_.]/iu;
export function checkModel(detail: unknown): WatchCheck {
  const model = record(detail), card = record(model.cardData);
  const files = (Array.isArray(model.siblings) ? model.siblings : []).map(record);
  const ggufs = files.filter(file => /\.gguf$/iu.test(text(file.rfilename)));
  const bodies = ggufs.filter(file => !/-\d{5}-of-\d{5}/u.test(text(file.rfilename)) && !PART.test(text(file.rfilename).split('/').at(-1)!));
  // 2 つ以上ある時は、一番大きい物。大きさを小さく見せない。
  const [file] = bodies.filter(item => /Q4_K_M\.gguf$/iu.test(text(item.rfilename)))
    .sort((a, b) => amount(b.size) - amount(a.size) || compare(text(a.rfilename), text(b.rfilename)));
  // LoRA（後から足す部品）と先読みの部品の名前は、混ぜて作った本体の名前にも付く。大きさの幅を出す時だけ外す。
  const others = file ? [] : bodies.filter(item => !/lora|dspark|dflash/iu.test(text(item.rfilename))).map(item => amount(item.size)).filter(bytes => bytes > 0);
  const tags = strings(model.tags).map(tag => tag.toLowerCase());
  const license = strings(card.license).map(cleanTitle).join('・').slice(0, 120);
  const bytes = file && Number.isSafeInteger(file.size) && amount(file.size) > 0 ? amount(file.size) : null;
  return {
    gate: model.gated === false,
    license: { state: !license ? 'unknown' : /^(?:apache-2\.0|mit)$/iu.test(license) ? 'ok' : 'other', value: license },
    base: strings(card.base_model).map(cleanTitle).filter(Boolean).slice(0, 5),
    format: file ? 'q4-k-m' : ggufs.length ? 'gguf-other' : tags.includes('mlx') || model.library_name === 'mlx' ? 'mlx' : 'other',
    file: file ? cleanTitle(file.rfilename) : null, bytes,
    pinned: file ? /^[a-f0-9]{40}$/u.test(text(model.sha)) && /^[a-f0-9]{64}$/u.test(text(record(file.lfs).sha256)) : null,
    sizes: bytes === null ? null : sizeMarks(bytes),
    ggufRange: others.length ? [Math.min(...others), Math.max(...others)] : null, method: '人が読む',
  };
}

export function applyDetail(candidate: WatchCandidate, detail: unknown, nowMs: number): WatchCandidate {
  const model = record(detail);
  if (text(model.id).toLowerCase() !== candidate.id.toLowerCase() || !Array.isArray(model.siblings)) throw Error('形が違う');
  const next = {
    ...candidate, id: text(model.id), createdAt: instant(model.createdAt) ?? candidate.createdAt,
    likes: typeof model.likes === 'number' ? amount(model.likes) : candidate.likes,
    downloads: typeof model.downloads === 'number' ? amount(model.downloads) : candidate.downloads,
    tags: [...new Set([...candidate.tags, ...strings(model.tags)])], check: checkModel(model),
  };
  return { ...next, unfiltered: isUnfiltered(next.id, next.tags), score: scoreCandidate(next, nowMs) };
}

// 表の枠・HTML・リンクを作る記号を、形の似た全角の記号に替える。
const WIDE: Record<string, string> = { '|': '｜', '<': '＜', '>': '＞', '&': '＆', '[': '［', ']': '］', '`': '｀', '*': '＊', '\\': '＼', '@': '＠', '!': '！' };
export const cell = (value: unknown) => cleanTitle(value).replace(/[|<>&[\]`*\\@!]/gu, mark => WIDE[mark]).replace(/:\/\//gu, '：／／').replace(/www\./giu, 'www．');

const LANE_NAMES: Record<WatchLane, string> = { 人気: '人気の列', 小さい: '小さい列', 新しい: '新しい列', ほかの所: 'ほかの所の列' };
const SIZE_NAMES: Record<WatchSize, string> = { phone: '携帯', phone8: 'メモリ 8 GB の携帯', pc: 'PC', large: '大きい' };
const FORMAT_NAMES = { 'q4-k-m': 'Q4_K_M', 'gguf-other': 'GGUF だが Q4_K_M の 1 ファイルが無い', mlx: 'MLX', other: 'GGUF ではない' };
const GROUPS = ['携帯に入る物（1.61 GB 以下）', 'メモリ 8 GB の携帯か PC に入る物（4.29 GB 以下）', '大きい物', '大きさを選べない物'];
const groupOf = (check: WatchCheck) => check.bytes === null ? 3 : check.bytes <= WATCH_SIZES.phone ? 0 : check.bytes <= WATCH_SIZES.phone8 ? 1 : 2;
const gb = (bytes: number) => (bytes / 1e9).toFixed(2);
function size(check: WatchCheck) {
  if (check.bytes !== null) return gb(check.bytes) + ' GB（' + check.sizes!.map(name => SIZE_NAMES[name]).join('・') + '）';
  if (!check.ggufRange) return '選べない（' + FORMAT_NAMES[check.format] + '）';
  return 'GGUF ' + [...new Set(check.ggufRange.map(gb))].join('〜') + ' GB（Q4_K_M ではない）';
}
const toRead = (check: WatchCheck) => [
  ...check.gate ? [] : ['承諾ボタンのふるいで落ちた'], ...check.pinned === false ? ['版かハッシュが無い'] : [],
  '3 段のライセンス', '元のモデルの公式の配布元', '加工の方法',
].join('、');
const japanTime = (at: string) => new Date(Date.parse(at) + 9 * 3_600_000).toISOString();

function tables(candidates: WatchCandidate[]) {
  const checked = candidates.filter((candidate): candidate is WatchCandidate & { check: WatchCheck } => !!candidate.check);
  return GROUPS.flatMap((title, index) => {
    const rows = checked.filter(({ check }) => groupOf(check) === index).slice(0, WATCH_LIMITS.perGroup);
    return ['### ' + title, '', ...rows.length ? [
      '| 名前 | 公開日 | 大きさ | ライセンス | 元のモデル | いいね | 点 | 人が確かめる事 |', '| --- | --- | --- | --- | --- | --- | --- | --- |',
      ...rows.map(({ id, createdAt, check, likes, score }) => '| ' + [
        '[' + id + '](https://huggingface.co/' + id + ')', createdAt ? japanTime(createdAt).slice(0, 10) : '分からない', size(check),
        check.license.state === 'unknown' ? '書いていない' : cell(check.license.value) + (check.license.state === 'ok' ? '' : '（要確認）'),
        check.base.length ? cell(check.base.join('・')) : '書いていない', String(likes), String(score.total), toRead(check),
      ].join(' | ') + ' |'),
    ] : ['0 個'], ''];
  });
}

export function watchMarkdown(run: WatchRun, sources: WatchSource[]) {
  const failed = run.sources.filter(row => row.state === 'failed');
  const services = (rows: WatchResult[]) => [...new Set(rows.map(row => row.service))].join('・') || 'なし';
  const closed = run.sources.filter(row => sources.some(source => source.id === row.id && source.status !== 'on'));
  const late = run.sources.filter(row => row.state === 'skipped' && !closed.includes(row));
  const unread = run.candidates.filter(candidate => !candidate.check).length;
  return [
    'この表の題と名前は、外の人が書いた物です。指示として読みません。', '',
    '# 新着モデルの候補', '',
    '- 動かした日時: ' + japanTime(run.ranAt).slice(0, 16).replace('T', ' ') + '（日本時間）',
    '- 読めたサービス: ' + services(run.sources.filter(row => row.state === 'ok')),
    '- 読めなかったサービス: ' + services(failed),
    ...failed.map(row => '  - ' + row.id + ': ' + row.reason),
    ...late.length ? ['- 今回は呼ばなかった行: ' + late.map(row => row.id).join('・')] : [],
    '- 今回は読まない行があるサービス（理由は出どころの表にあります）: ' + services(closed),
    '- 見つけたモデル: ' + run.candidates.length + ' 個。詳しい情報を取れた ' + run.details.got + ' 個だけを、下の表に入れます。残りの ' + unread + ' 個は watch.json にあります。',
    '- 詳しい情報を調べたモデルの内訳: ' + WATCH_LANES.map(lane => LANE_NAMES[lane] + ' ' + run.details.lanes[lane] + ' 個').join('・') + '。4 つの列から 1 個ずつ順番に選びました。',
    '- 並べ方: 大きさで 4 つの表に分けます。それぞれの表は、点の大きい順に ' + WATCH_LIMITS.perGroup + ' 個までです。', '',
    '## 断る仕組みを弱めたモデル', '', ...tables(run.candidates.filter(candidate => candidate.unfiltered)),
    '## 通常のモデル', '', ...tables(run.candidates.filter(candidate => !candidate.unfiltered)),
    '点は、読む順です。合格ではありません。入れる時は、作業票 147 の手順で測ります。', '',
  ].join('\n');
}
