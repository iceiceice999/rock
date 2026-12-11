import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_LOCALES } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { noahGlobalSearchCopy } from '../components/noah-global-search-copy.ts';
import {
  NOAH_SEARCH_HISTORY_KEY,
  NOAH_SEARCH_HISTORY_LIMIT,
  clearNoahSearchHistory,
  noahGlobalSearchHref,
  noahGlobalSearchLinkParams,
  readNoahSearchHistory,
  rememberNoahSearch,
} from '../components/noah-global-search-model.ts';

function storage(initial) {
  const values = new Map(initial ? [[NOAH_SEARCH_HISTORY_KEY, initial]] : []);
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    value: () => values.get(NOAH_SEARCH_HISTORY_KEY),
  };
}

void test('global search has explicit copy for every supported Noah language', () => {
  for (const locale of NOAH_LOCALES) {
    const copy = noahGlobalSearchCopy(locale);
    assert.deepEqual(
      Object.keys(copy),
      Object.keys(noahGlobalSearchCopy('ja')),
    );
    assert.ok(
      Object.values(copy).every((value) => value.trim().length > 0),
      locale,
    );
  }
  assert.equal(noahGlobalSearchCopy('ja').recent, '最近の検索');
  assert.equal(noahGlobalSearchCopy('en').popular, 'Popular on Noah');
  assert.equal(noahGlobalSearchCopy('es').search, 'Buscar');
});

void test('browser search history is bounded, deduplicated, and survives malformed stored data', () => {
  assert.deepEqual(readNoahSearchHistory(storage('{bad json')), []);
  const saved = storage(
    JSON.stringify(['  invoices  ', 'video', 'invoices', '', 42]),
  );
  assert.deepEqual(readNoahSearchHistory(saved), ['invoices', 'video']);
  for (let index = 0; index < 10; index++)
    rememberNoahSearch(saved, `query ${index}`);
  assert.deepEqual(
    readNoahSearchHistory(saved),
    Array.from(
      { length: NOAH_SEARCH_HISTORY_LIMIT },
      (_, index) => `query ${9 - index}`,
    ),
  );
  rememberNoahSearch(saved, 'query 7');
  assert.equal(readNoahSearchHistory(saved)[0], 'query 7');
  clearNoahSearchHistory(saved);
  assert.deepEqual(JSON.parse(saved.value()), []);
});

void test('an explicit search covers the full catalog without leaking route-specific state', () => {
  const href = noahGlobalSearchHref(
    'https://avoado.si/noah?q=old&collectionQuery=legacy&collectionSource=github&collectionTopic=work&tag=a&tag=b&via=campaign&wish=x&helper=y&id=z&preview=1&model=m&tool=t#old',
    '  請求書 Agent  ',
  );
  const target = new URL(href, 'https://avoado.si');
  assert.equal(target.pathname, '/noah');
  assert.equal(target.searchParams.get('view'), 'discover');
  assert.equal(target.searchParams.get('q'), '請求書 Agent');
  assert.equal(target.searchParams.has('collectionSource'), false);
  assert.equal(target.searchParams.has('collectionTopic'), false);
  assert.equal(target.searchParams.has('collectionQuery'), false);
  for (const key of ['tag', 'wish', 'helper', 'id', 'preview', 'model', 'tool'])
    assert.equal(target.searchParams.has(key), false, key);
  assert.equal(target.searchParams.get('via'), 'campaign');
  assert.equal(target.hash, '#noah-collection');
});

void test('agent suggestion links keep repeated and selected filters until a new search is submitted', () => {
  assert.deepEqual(
    noahGlobalSearchLinkParams(
      'https://avoado.si/noah?q=memo&collectionSource=noah&tag=a&tag=b',
    ),
    {
      q: 'memo',
      collectionSource: 'noah',
      tag: ['a', 'b'],
    },
  );
});

const card = (index, users = 0) => ({
  id: `agent-${index}`,
  name: `Catalog Agent ${index}`,
  summary: `Catalog capability ${index}`,
  provider: 'Noah catalog',
  host: null,
  users,
  oneTap: false,
  topic: 'other',
  shape: 0,
  savedIn: [],
});
const componentModules = {
  './noah-art-motion': { NoahPinMotion: () => null },
  '@/lib/noah-project-view': {
    noahCardHref: (item) => `/noah/discover/agent?id=${item.id}`,
  },
  '@/lib/noah-ready-view': {
    noahReadyDetailHref: (id) => `/noah/ready/agent?id=${id}`,
  },
};

void test('opening starts one hot-catalog request and shows wish chips without unproven popularity', async () => {
  const ui = screen({
    width: 1280,
    modules: componentModules,
    fetch: async () => ({
      body: { items: Array.from({ length: 7 }, (_, index) => card(index)) },
    }),
  });
  const overlay = ui.mount('components/noah-global-search.tsx');
  assert.equal(ui.calls.length, 0, 'closed search does not read the catalog');
  await overlay.press(
    overlay
      .find('button')
      .find((button) => button.props['aria-label'] === '検索'),
  );
  await overlay.flush();
  assert.equal(
    ui.calls.length,
    1,
    'loading state does not abort and restart the request',
  );
  const request = new URL(ui.calls[0].url, 'https://avoado.si');
  assert.equal(request.pathname, '/api/noah/discover');
  assert.equal(request.searchParams.get('order'), 'hot');
  assert.equal(request.searchParams.get('source'), '');
  assert.match(overlay.text(), /こんな事を頼めます/);
  assert.doesNotMatch(overlay.text(), /あなたへのアイデア/);
  assert.doesNotMatch(overlay.text(), /Noahで人気/);
  assert.doesNotMatch(overlay.text(), /Catalog Agent/);
});

void test('a failed catalog read keeps search usable and retries only when asked', async () => {
  let attempts = 0;
  const ui = screen({
    modules: componentModules,
    fetch: async () =>
      ++attempts === 1
        ? { status: 503, body: { error: 'fixture unavailable' } }
        : {
            body: {
              items: Array.from({ length: 4 }, (_, index) => card(index, 5)),
            },
          },
  });
  const overlay = ui.mount('components/noah-global-search.tsx');
  await overlay.press(
    overlay
      .find('button')
      .find((button) => button.props['aria-label'] === '検索'),
  );
  await overlay.flush();
  assert.equal(ui.calls.length, 1);
  assert.match(overlay.text(), /候補を読み込めませんでした/);
  assert.equal(
    overlay.find('input').filter((input) => input.props.type === 'search')
      .length,
    1,
  );
  await overlay.click('もう一度読む');
  await overlay.flush();
  assert.equal(ui.calls.length, 2);
  assert.match(overlay.text(), /Catalog Agent 0/);
});
