/**
 * node --experimental-strip-types scripts/eve-check-tools.mjs [--chrome=/path/to/chrome]
 * 実物のブラウザで Web 版の仕事を試し、全て通れば標準出力に照合用の記録を出す。
 * 一時コンテキストのリクエストには作りたてのファイルか販売停止の見本だけを返す。
 */
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { eveBuildSmallTool } from '../lib/eve-part-extension.ts';
import { NOAH_TOOL_SHELL, NOAH_TOOL_ENGINES } from '../lib/noah-small-tools-sources.generated.ts';
import { eveThinkTools, NOAH_TOOL_COPY } from '../lib/noah-small-tools.ts';
import { eveStableJson } from '../lib/eve-glue.ts';
import { checkSite } from './noah-small-tools.mjs';

const { values } = parseArgs({ options: { chrome: { type: 'string' } } });
const { chromium } = values.chrome
  ? createRequire(new URL('../toolkits/noah-coconala/package.json', import.meta.url))('playwright-core')
  : createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: values.chrome, headless: true,
  args: ['--disable-background-networking', '--disable-component-update', '--no-first-run', '--no-default-browser-check'] });
const checks = [];
const base = 'http://127.0.0.1:18991';
try {
  for (const tool of eveThinkTools({ engines: Object.keys(NOAH_TOOL_ENGINES) })) {
    if (!tool.engine || !tool.buildableNow || tool.runs !== 'device' || !tool.readyStores.includes('own-site') || !Object.hasOwn(NOAH_TOOL_COPY, tool.id)) continue;
    const sources = { ...NOAH_TOOL_ENGINES[tool.engine], shell: NOAH_TOOL_SHELL };
    if (!sources.meta.web) continue;
    const { site, problems } = eveBuildSmallTool({ tool, sources, mode: 'release', version: '0.1.0',
      hosted: { base: '/tools', configUrl: '/api/tools/config' }, license: null, priceLabel: null, storeUrl: null, seller: null });
    if (problems.length) throw Error('組立の失敗 ' + tool.id);
    const context = await browser.newContext({ locale: 'ja-JP', serviceWorkers: 'block' });
    context.setDefaultTimeout(10000);
    const results = [];
    let blocked = 0;
    let configured = false;
    try {
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== base || route.request().method() !== 'GET') {
          blocked++;
          return route.abort();
        }
        if (url.pathname === '/api/tools/config') {
          configured = true;
          return route.fulfill({ json: { selling: false } });
        }
        const prefix = ['/tools/', '/site/'].map((dir) => dir + tool.id + '/').find((p) => url.pathname.startsWith(p));
        const path = prefix ? url.pathname.slice(prefix.length) + (url.pathname.endsWith('/') ? 'index.html' : '') : '';
        if (!path || !Object.hasOwn(site, path)) return route.fulfill({ status: 404, body: '' });
        const contentType = path.endsWith('.css') ? 'text/css' : path.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8';
        return route.fulfill({ contentType, body: Buffer.from(site[path]) });
      });
      await checkSite({ context, results, base, id: tool.id, sources });
      if (blocked || !configured || results.length < 3 || results.some((r) => !r.pass)) {
        throw Error('ブラウザ検査未達 ' + tool.id + ' ' + results.filter((r) => !r.pass).map((r) => r.name).join(' / '));
      }
      const files = Object.fromEntries(Object.entries(site).map(([name, v]) => [name,
        typeof v === 'string' ? v : { base64: Buffer.from(v).toString('base64') }]));
      const digest = createHash('sha256').update(eveStableJson(files)).digest('hex');
      checks.push({ id: tool.id, target: 'web', digest, checkedAt: new Date().toISOString(), browser: 'Chromium ' + browser.version(),
        passed: results.length, failed: 0 });
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
if (!checks.length) throw Error('検査した道具がありません。');
console.log(JSON.stringify({ checks }, null, 2));
