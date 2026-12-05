/**
 * 会社のサイトに並べる「小さな道具」のページ（/tools）。設計は docs/services/eve-small-tools.md の 9 章。
 *
 * - 売り場を通さない入口。客は検索で来て、その場で道具を使う。払う時は、会社の決済へ進む。
 * - 中身は、作る役（eveBuildSmallTool）が拡張機能と同じ部品から組む。ここは、並べる・一覧を出す・ページを返すだけ。
 * - 値段・買う行き先・販売者は、ページに焼き込まない。開いた時に /api/tools/config から読む（設定がそろうまでは無料のまま）。
 */
import { EVE_TOOL_SITE_CSS, eveBuildSmallTool } from './eve-part-extension.ts';
import { NOAH_TOOL_ENGINES, NOAH_TOOL_SHELL, NOAH_TOOL_SITE_ASSETS } from './noah-small-tools-sources.generated.ts';
import { NOAH_TOOL_COPY, eveThinkTools, type NoahToolPlan } from './noah-small-tools.ts';

export const NOAH_TOOL_SITE_BASE = '/tools';
export const NOAH_TOOL_SITE_CONFIG_URL = '/api/tools/config';
export const NOAH_TOOL_SITE_CLAIM_URL = '/api/tools/license/claim';
/** 並べる版の番号。拡張機能の版とは別に数える。 */
export const NOAH_TOOL_SITE_VERSION = '1.0.0';

type Lang = 'ja' | 'en';
const esc = (s: string) => s.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;').replace(/'/gu, '&#39;');

const EXTRA_CSS = `.page ul.tools{list-style:none;padding:0;display:grid;gap:12px}.tools li{border:1px solid var(--line);border-radius:12px;padding:12px 14px}.tools a{font-weight:700;font-size:18px;text-decoration:none}
.tools p{margin:4px 0 0}.notice{white-space:pre-wrap;overflow-wrap:anywhere}dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px}dt{color:var(--muted)}dd{margin:0;overflow-wrap:anywhere}
.keyrow{display:flex;flex-wrap:wrap;gap:8px}.keyrow input{flex:1;min-width:0;min-height:44px;padding:8px;font:inherit;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--fg)}
.keyrow button{min-height:44px;padding:8px 14px;font:inherit;font-weight:700;border:0;border-radius:8px;background:var(--accent);color:var(--accent-fg);cursor:pointer}`;

/** 今、中身があって並べられる道具（点の高い順）。 */
export function noahToolSiteTools(): NoahToolPlan[] {
  return eveThinkTools({ engines: Object.keys(NOAH_TOOL_ENGINES) }).filter((plan) => plan.buildableNow && plan.engine && NOAH_TOOL_ENGINES[plan.engine] && NOAH_TOOL_COPY[plan.id]);
}

function shellPage(lang: Lang, title: string, description: string, body: string, attrs = ''): string {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<style>${EVE_TOOL_SITE_CSS}
${EXTRA_CSS}</style>
</head>
<body${attrs}>
<div class="page">
${body}
</div>
${attrs ? `<script type="module" src="${NOAH_TOOL_SITE_BASE}/site.js"></script>\n` : ''}</body>
</html>
`;
}

function hubPage(lang: Lang, tools: readonly NoahToolPlan[]): string {
  const ja = lang === 'ja';
  const home = `${NOAH_TOOL_SITE_BASE}${ja ? '' : '/en'}`;
  const items = tools.map((tool) => {
    const copy = NOAH_TOOL_COPY[tool.id];
    const web = NOAH_TOOL_ENGINES[tool.engine as string].meta.web;
    const note = web ? (ja ? 'このページでそのまま使えます。' : 'Use it right on the page.') : (ja ? 'ブラウザの拡張機能として使います。' : 'Used as a browser extension.');
    return `<li><a href="${NOAH_TOOL_SITE_BASE}/${esc(tool.id)}${ja ? '' : '/en'}">${esc(copy.name[lang])}</a><p>${esc(copy.summary[lang])}</p><p class="note">${note}</p></li>`;
  }).join('\n');
  const title = ja ? 'Noah の小さな道具' : 'Noah small tools';
  const lead = ja
    ? '1 つの仕事だけをする、小さな道具です。打った文字や、開いているページの中身は、端末の外へ出ません。'
    : 'Small tools that each do one job. The text you type and the pages you open stay on your device.';
  const body = [
    `<h1>${title}</h1>`,
    `<p>${lead}</p>`,
    `<ul class="tools">\n${items}\n</ul>`,
    `<footer><p><a href="${home}/legal">${ja ? '販売者の表示' : 'Seller information'}</a> / <a href="${NOAH_TOOL_SITE_BASE}${ja ? '/en' : ''}">${ja ? 'English' : '日本語'}</a></p></footer>`,
  ].join('\n');
  return shellPage(lang, title, lead, body);
}

function legalPage(lang: Lang): string {
  const ja = lang === 'ja';
  const title = ja ? '販売者の表示' : 'Seller information';
  const body = [
    `<h1>${title}</h1>`,
    '<div id="out" aria-live="polite"></div>',
    `<footer><p><a href="${NOAH_TOOL_SITE_BASE}${ja ? '' : '/en'}">${ja ? '小さな道具の一覧' : 'All small tools'}</a> / <a href="${NOAH_TOOL_SITE_BASE}${ja ? '/en' : ''}/legal">${ja ? 'English' : '日本語'}</a></p></footer>`,
  ].join('\n');
  return shellPage(lang, `${title} | ${ja ? 'Noah の小さな道具' : 'Noah small tools'}`, title, body, ` data-page="legal" data-config="${NOAH_TOOL_SITE_CONFIG_URL}"`);
}

/** 買う・支払いの後のページ。言葉は、開いた人のブラウザの言葉で決める。検索には出さない。 */
function flowPage(kind: 'buy' | 'thanks'): string {
  const body = [
    `<h1>${kind === 'buy' ? 'Noah small tools' : 'Thank you'}</h1>`,
    '<div id="out" aria-live="polite"></div>',
    `<footer><p><a href="${NOAH_TOOL_SITE_BASE}">Noah の小さな道具 / Noah small tools</a></p></footer>`,
  ].join('\n');
  return shellPage('en', 'Noah small tools', 'Noah small tools', body, ` data-page="${kind}" data-config="${NOAH_TOOL_SITE_CONFIG_URL}" data-claim="${NOAH_TOOL_SITE_CLAIM_URL}"`).replace('<meta name="viewport"', '<meta name="robots" content="noindex">\n<meta name="viewport"');
}

let cache: ReadonlyMap<string, string> | null = null;

/** サイトの全部のファイル（名前 → 中身）。名前は base から見た場所。最初に呼ばれた時に 1 回だけ組む。 */
export function noahToolSiteFiles(): ReadonlyMap<string, string> {
  if (cache) return cache;
  const files = new Map<string, string>();
  const tools = noahToolSiteTools();
  for (const tool of tools) {
    const source = NOAH_TOOL_ENGINES[tool.engine as string];
    const build = eveBuildSmallTool({
      tool, mode: 'release', version: NOAH_TOOL_SITE_VERSION,
      sources: { shell: NOAH_TOOL_SHELL, engine: source.engine, meta: source.meta, variants: source.variants },
      hosted: { base: NOAH_TOOL_SITE_BASE, configUrl: NOAH_TOOL_SITE_CONFIG_URL },
    });
    if (build.problems.length) throw new Error(`${tool.id}: サイトに並べられません。\n- ${build.problems.join('\n- ')}`);
    for (const [name, value] of Object.entries(build.site)) if (typeof value === 'string') files.set(`${tool.id}/${name}`, value);
  }
  files.set('index.html', hubPage('ja', tools));
  files.set('en/index.html', hubPage('en', tools));
  files.set('legal/index.html', legalPage('ja'));
  files.set('en/legal/index.html', legalPage('en'));
  files.set('buy/index.html', flowPage('buy'));
  files.set('thanks/index.html', flowPage('thanks'));
  files.set('site.js', NOAH_TOOL_SITE_ASSETS['site.js']);
  cache = files;
  return files;
}

/** 検索に出すページの場所（base から見た形。末尾の / は付けない）。買う・支払いの後のページは入れない。 */
export function noahToolSitePages(): string[] {
  return [...noahToolSiteFiles().keys()]
    .filter((name) => name.endsWith('index.html') && !name.startsWith('buy/') && !name.startsWith('thanks/'))
    .map((name) => name.replace(/\/?index\.html$/u, ''))
    .sort();
}

const TYPES: Readonly<Record<string, string>> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', xml: 'application/xml; charset=utf-8' };

export type NoahToolSiteReply = { status: 200; body: string; contentType: string } | { status: 404 };

/** 場所からページを引く。「/tools/text-count」「/tools/text-count/」「/tools/text-count/index.html」は同じ物を返す。 */
export function noahToolSiteReply(pathname: string, origin: string): NoahToolSiteReply {
  let path: string;
  try { path = decodeURIComponent(pathname); } catch { return { status: 404 }; }
  if (path !== NOAH_TOOL_SITE_BASE && !path.startsWith(`${NOAH_TOOL_SITE_BASE}/`)) return { status: 404 };
  const rest = path.slice(NOAH_TOOL_SITE_BASE.length).replace(/^\/+|\/+$/gu, '');
  if (rest && !/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/u.test(rest)) return { status: 404 };
  if (rest.split('/').some((part) => part === '.' || part === '..')) return { status: 404 };
  if (rest === 'sitemap.xml') {
    const root = `${origin.replace(/\/+$/u, '')}${NOAH_TOOL_SITE_BASE}`;
    const urls = noahToolSitePages().map((page) => `  <url><loc>${esc(page ? `${root}/${page}` : root)}</loc></url>`).join('\n');
    return { status: 200, contentType: TYPES.xml, body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n` };
  }
  const files = noahToolSiteFiles();
  const name = !rest ? 'index.html' : files.has(rest) ? rest : `${rest}/index.html`;
  const body = files.get(name);
  if (body === undefined) return { status: 404 };
  return { status: 200, body, contentType: TYPES[name.slice(name.lastIndexOf('.') + 1)] ?? 'text/plain; charset=utf-8' };
}

/** ルートから呼ぶ形。本文は 5 分だけ置いておける（中身を直した時に、古い物が長く残らないように）。 */
export function noahToolSiteResponse(request: Request): Response {
  const url = new URL(request.url);
  const reply = noahToolSiteReply(url.pathname, url.origin);
  if (reply.status === 404) return new Response('ページが見つかりません。\nNot found.\n', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  return new Response(request.method === 'HEAD' ? null : reply.body, { status: 200, headers: { 'content-type': reply.contentType, 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' } });
}
