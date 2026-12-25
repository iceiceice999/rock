// 昭和と 2027 で、押せる物が同じ（docs/precedents/rulings/noah-free-paid.md の W-noah-free-paid-3、R-noah-free-paid-02）。
// Noah の主な画面（殻とメニュー・ホーム・Agent の詳細・Eve の相談・設定）を両方の時代で描き、ボタンとリンクの名前の集まりを比べる。
// 2027 にあって昭和に無い物が 1 つでもあれば落ちる（昭和で、できる事を減らさない）。昭和だけの物は、下の SHOWA_ONLY に書いた物だけを許す。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createEveChatRequest } from './fixtures/noah/era.mjs';
import { MARKET_MODULES, marketDetail } from './fixtures/noah/market-detail.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import * as surface from '../lib/noah-surface.ts';

const root = new URL('..', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const NOW = Date.UTC(2026, 11, 25, 3);
const wide = { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), IntersectionObserver: class { observe() {} disconnect() {} } };

// 見比べのために住所に付けた ?era= は、行き先の違いに数えない。
const plainHref = (href) => String(href ?? '').replace(/([?&])era=[^&#]*&?/u, '$1');
/** 押せる物（ボタン・リンク・開閉・入力）の、種類・名前・行き先。並びと数も比べる。 */
function pressable(page) {
  const names = (node) => (node.props['aria-label'] ?? (page.text(node) || node.props.title || '')).trim();
  const links = page.nodes().filter((node) => ['button', 'a', 'summary'].includes(node.type) || ['button', 'link', 'tab'].includes(node.props.role))
    .map((node) => `${node.type}|${names(node)}|${plainHref(node.props.href)}|${node.props.disabled ? 'disabled' : ''}`);
  const fields = page.nodes().filter((node) => ['input', 'select', 'textarea'].includes(node.type)).map((node) => `${node.type}|${node.props.type ?? ''}|${node.props.name ?? node.props.id ?? ''}`);
  return [...links, ...fields].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
}

const agent = (n) => ({ id: `agent-${n}`, name: `Agent ${n}`, topic: 'work', shape: 0, summary: 'Agent purpose', host: null, external: true, provider: 'Example', savedIn: [] });
const home = async ({ url }) => url === '/api/noah/combinations' ? { body: [] }
  : url === '/api/noah/profile/companion' ? { body: { ownerScope: null, available: false, companion: null } }
    : { body: { items: [agent(1), agent(2), agent(3)], total: 3, nextCursor: null, ownerScope: null } };
const listed = marketDetail(true);
const SCREENS = {
  '殻とメニュー': { file: 'components/noah-shell.tsx', props: { mode: 'public', children: null }, options: { modules: { 'next/navigation': { usePathname: () => '/noah' }, '@/lib/noah-surface': surface } }, least: 8 },
  'ホーム': { file: 'components/noah-home.tsx', props: { mode: 'public', mascots: true }, options: { ...wide, fetch: home }, least: 6 },
  'ホームのキャラクター': { file: 'components/noah-home-mascots.tsx', props: (era) => ({ eraParam: era, cards: [], loading: false, loadingMore: false }), options: wide, least: 3 },
  'Agent の詳細': { file: 'components/noah-ready-detail.tsx', props: { id: listed.id, initialDetail: listed }, options: { modules: MARKET_MODULES, fetch: async ({ url }) => url.startsWith('/api/noah/intake?') ? { body: listed } : { status: 404, body: { error: '見つかりません。' } } }, least: 3 },
  'Eve の相談': { file: 'components/noah-engineering-eve.tsx', props: { emptyDraft: true, buildHome: true }, options: createEveChatRequest(), least: 3 },
  '設定（見た目）': { file: 'components/noah-appearance.tsx', props: {}, options: wide, least: 1 },
  '設定（散歩）': { file: 'components/noah-home-mascots.tsx#NoahMascotMotionSetting', props: {}, options: wide, least: 1 },
  '設定（触った感じ）': { file: 'components/noah-interaction.tsx#NoahHapticsSetting', props: {}, options: wide, least: 1 },
  '設定（任せ方）': { file: 'components/noah-trust-settings.tsx', props: {}, options: { ...wide, fetch: async () => ({ status: 401, body: { error: 'サインインしてください。' } }) }, least: 0 },
};

/** 昭和だけにある物（作業票 280 の 2.3 の、一番上の 1 行のリンク）。 */
const SHOWA_ONLY = { '殻とメニュー': ['a|［くわしく］|/noah/esim|'] };

async function draw({ file, props, options }, era) {
  const ui = screen({ now: NOW, ...options, search: `?era=${era}` });
  const page = ui.mount(file, typeof props === 'function' ? props(era) : props);
  await page.flush();
  // 手が止まってから出る物（キャラクターなど）まで待つ。
  await page.tick(3000);
  return { page, names: pressable(page) };
}

for (const [name, target] of Object.entries(SCREENS)) {
  void test(`${name}: the showa screen offers every button, link and field of the 2027 screen`, async () => {
    const [showa, modern] = [await draw(target, 'showa'), await draw(target, '2027')];
    assert.ok(modern.names.length >= target.least, `${name}: 描けていない（${modern.names.length}）`);
    const rest = [...showa.names];
    const missing = modern.names.filter((item) => { const at = rest.indexOf(item); if (at >= 0) rest.splice(at, 1); return at < 0; });
    assert.deepEqual(missing, [], `${name}: 昭和で減っている`);
    assert.deepEqual(rest, SHOWA_ONLY[name] ?? [], `${name}: 昭和だけにある物`);
  });
}

void test('the comparison really sees the era: the shell is marked showa, shows the one-line banner with its eSIM link', async () => {
  const showa = (await draw(SCREENS['殻とメニュー'], 'showa')).page, modern = (await draw(SCREENS['殻とメニュー'], '2027')).page;
  assert.ok(showa.nodes().some((node) => node.props['data-era'] === 'showa'));
  assert.ok(modern.nodes().some((node) => node.props['data-era'] === '2027'));
  const [banner] = showa.nodes().filter((node) => node.props['data-noah-era-banner'] !== undefined);
  assert.match(showa.text(banner), /eSIM を入れると 2027 年の画面になります/u);
  assert.deepEqual(showa.nodes(banner).filter((node) => node.type === 'a').map((node) => [showa.text(node), node.props.href]), [['［くわしく］', '/noah/esim']]);
  // eSIM のページへの入口は、どちらの時代にもある。
  for (const page of [showa, modern]) assert.ok(page.find('a').some((node) => node.props.href === '/noah/esim'));
});

void test('the showa CSS hides nothing and never blocks a press', () => {
  const css = read('components/noah-service-shell.module.css');
  const section = css.slice(css.lastIndexOf('/*', css.indexOf('昭和のパソコン（作業票 280'))).replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/@keyframes [^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gu, ''); // 点滅するカーソル（飾り）の動きは除く。
  assert.doesNotMatch(section, /display:\s*none|visibility:\s*(?:hidden|collapse)|pointer-events:\s*none|opacity:\s*0(?![.\d])|content-visibility:\s*hidden|clip-path/u);
});

void test('only the known components read the era; a new one has to be added to the screens above', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', 'app/**/*.tsx', 'components/*.tsx', 'components/*.ts'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const readers = files.filter((file) => file !== 'components/noah-era.tsx' && /useNoahEra\(/u.test(read(file)));
  assert.deepEqual(readers, ['components/noah-home-mascots.tsx', 'components/noah-shell.tsx']);
});
