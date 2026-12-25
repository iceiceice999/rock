// Eve や Agent が作った文の出どころ（R-noah-deep-08、W-noah-deep-9。lib/eve-sourced-draft.ts と、その画面）。通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import { eveHandedSources, eveSourcedDraft, eveSourcedText } from '../lib/eve-sourced-draft.ts';
import { noahDeepCitation, noahDeepDraft } from '../lib/noah-deep-cite.ts';
import { noahDeepPlace } from '../lib/noah-deep-places.ts';
import * as intent from '../lib/owner-intent.ts';

const speech = { place: 'kokkai', kind: 'minutes', title: '参議院 外交防衛委員会 第4号', by: '発言者', where: '第222回国会', date: '2026-11-12', excerpt: '抜粋', url: 'https://kokkai.ndl.go.jp/txt/122213950X00420261112/35', ref: 'x' };
const paper = { place: 'pubmed', kind: 'paper', title: 'Serial cloning (mammals).', by: null, where: null, date: null, excerpt: null, url: 'https://pubmed.ncbi.nlm.nih.gov/41876466/', ref: 'PMID:41876466' };
const urls = (text) => text.match(/(?:https?:\/\/|www\.)[^\s（）]+/gu) ?? [];

void test('資料 2 件を渡した文には、元の頁が 2 件入る（奥の入口の 2 つの形と、箇条書き）', () => {
  const pages = [speech.url, paper.url];
  const line = (record, place) => `出どころ: ${record.title}／${place} ${record.url}`;
  const wanted = ['まとめました。', '', line(speech, '国会会議録検索システム（国立国会図書館）'), line(paper, 'PubMed（米国国立医学図書館）')].join('\n');
  for (const handed of [
    noahDeepDraft('これをもとに書いて', [speech, paper], '2026-12-25'),
    [speech, paper].map((record) => noahDeepCitation(record, noahDeepPlace(record.place), '2026-12-25')).join('\n\n'),
  ]) {
    const text = eveSourcedText(eveSourcedDraft('まとめました。', handed));
    assert.equal(text, wanted);
    assert.deepEqual(urls(text), pages);
  }
  const list = eveSourcedDraft('要約。', '1. 青空社がチップを発表。https://example.org/a\n2. 南研究所がデータを公開。https://example.org/b。');
  assert.equal(eveSourcedText(list), '要約。\n\n出どころ: 青空社がチップを発表。／example.org https://example.org/a\n出どころ: 南研究所がデータを公開。／example.org https://example.org/b');
  assert.doesNotMatch(eveSourcedText(list), /取得/u, '開いていない頁に、取得日を書かない');
});

void test('資料 0 件でも文が出る。無い出どころを作らない', () => {
  const draft = eveSourcedDraft('  そのままの文\n', '会議メモです。');
  assert.deepEqual(draft, { text: '  そのままの文\n', sources: [], removed: 0 });
  assert.equal(eveSourcedText(draft), '  そのままの文\n');
});

void test('渡していない URL が、出す文に入った件数は 0。渡した URL は残る', () => {
  const handed = '資料 https://example.org/a と https://example.org/b_(x)';
  const answer = [
    '本文 https://example.org/a です。',
    '出典: [統計局](https://made-up.example/1) と <https://made-up.example/2>（https://made-up.example/3）',
    'www.made-up.example/4、HTTP://made-up.example/5. (https://example.org/b_(x))',
  ].join('\n');
  const draft = eveSourcedDraft(answer, handed);
  assert.equal(draft.removed, 5);
  assert.doesNotMatch(eveSourcedText(draft), /made-up/iu);
  assert.equal(draft.text, '本文 https://example.org/a です。\n出典: 統計局 と \n、. (https://example.org/b_(x))');
  assert.deepEqual(draft.sources.map((source) => source.url), ['https://example.org/a', 'https://example.org/b_(x)']);
});

void test('本人は、出どころを 1 件ずつ外してから出せる。同じ頁は 1 回。名前とパスワードの入った URL・途中で切れる URL は付けない', () => {
  const draft = eveSourcedDraft('文', '甲 https://a.example/1\n乙 https://a.example/2\n甲 https://a.example/1');
  assert.equal(draft.sources.length, 2);
  assert.equal(eveSourcedText(draft, ['https://a.example/1']), '文\n\n出どころ: 乙／a.example https://a.example/2');
  assert.equal(eveSourcedText(draft, draft.sources.map((source) => source.url)), '文');
  assert.deepEqual(eveHandedSources('https://me:secret@a.example/x https://a.example/資料'), []);
});

void test('試運転の画面: 付けた形を初めに見せ、外すと消え、写すのは見えている文。資料が無い時は「出どころ: 無し」を本人にだけ見せる', async () => {
  const scope = await intent.ownerScopeFor('eve-sourced');
  const plan = { name: '整理', summary: '整理', input: 'メモ', outcome: '文', acceptance: '読める', steps: [{ agentId: null, role: '整理', output: '文' }] };
  const written = [];
  const ui = screen({ modules: { '@/lib/owner-intent': intent }, navigator: { clipboard: { writeText: async (text) => { written.push(text); } } }, fetch({ body }) {
    if (body.action === 'connect') return { body: { ownerScope: scope, connection: { id: 'link', state: 'connected' } } };
    return { body: { ownerScope: scope, job: { id: body.jobId, state: 'returned', result: { text: 'できた文' } } } };
  } });
  const page = ui.mount('components/eve-studio.tsx#EveTrial', { owner: scope, plan, onSelect() {}, onReview() {} });
  await page.flush();
  await page.change(page.find('textarea')[0], '甲の話 https://example.org/a');
  await page.click('接続して試す');
  await page.flush();
  assert.match(page.text(), /できた文[\s\S]*出どころ: 甲の話／example\.org https:\/\/example\.org\/a/u);
  await page.click('写す');
  await page.click('出どころを外す: 甲の話');
  await page.click('写す');
  assert.deepEqual(written, ['できた文\n\n出どころ: 甲の話／example.org https://example.org/a', 'できた文']);
  await page.change(page.find('textarea')[0], '資料の無い入力');
  await page.click('接続して試す');
  await page.flush();
  assert.match(page.text(), /出どころ: 無し/u);
  await page.click('写す');
  assert.equal(written.at(-1), 'できた文', '「無し」の行は、写す文に入らない');
  assert.ok(ui.calls.every((call) => call.url.startsWith('/api/noah/cloud-agents')), '出どころのために、新しい通信をしない');
});
