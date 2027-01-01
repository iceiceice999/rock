import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import { EVE_PUBLIC_TRY_KEYS, evePublicTryDraft, evePublicTryFromSearch, evePublicTryHref } from '../lib/eve-public-try.ts';

void test('public try accepts only one fixed key and keeps chat or private text out of the URL parser', () => {
  assert.deepEqual(EVE_PUBLIC_TRY_KEYS, ['work-note', 'game-idea']);
  assert.equal(evePublicTryHref('work-note'), '/eve/try?try=work-note');
  assert.equal(evePublicTryFromSearch('?try=work-note'), 'work-note');
  assert.equal(evePublicTryFromSearch('?try=game-idea&lang=ja'), 'game-idea');
  assert.equal(evePublicTryFromSearch('?try=work-note&try=game-idea'), null);
  assert.equal(evePublicTryFromSearch('?try=work-note&eveChat=private-chat'), null);
  assert.equal(evePublicTryFromSearch('?try=work-note&text=private-note'), null);
  assert.equal(evePublicTryFromSearch('?text=private-note'), null);
});

void test('public try choices change the request and an empty edit stays empty', () => {
  const review = evePublicTryDraft('work-note', '朝のメモ', '担当は確認', 'review-5');
  const start = evePublicTryDraft('work-note', '朝のメモ', '担当は確認', 'start-15');
  const draft = evePublicTryDraft('work-note', '朝のメモ', '担当は確認', 'draft-30');
  assert.notEqual(review, start);
  assert.notEqual(start, draft);
  assert.match(review, /更新された見積書を開き/u);
  assert.doesNotMatch(review, /30分で人に見せられる/u);
  assert.match(start, /田中さんの資料を開き/u);
  assert.match(draft, /見積もりの差分を3行/u);
  assert.equal(evePublicTryDraft('work-note', '', '担当は確認', 'review-5'), null);
  assert.equal(evePublicTryDraft('work-note', '朝のメモ', '', 'review-5'), null);
});

void test('public try keeps the fixed sample and blocks stateful controls before hydration', () => {
  const ui = screen({ serverSnapshot: true });
  const page = ui.mount('components/eve-public-try.tsx', {
    tryKey: 'work-note', currentDraft: '', draftWasEdited: false,
    entryHref: '/noah/engineering?try=work-note',
  });

  assert.equal(page.find('section')[0].props['aria-busy'], true);
  assert.match(page.text(), /準備中…/u);
  assert.match(page.text(), /元のメモ/u);
  assert.match(page.text(), /仕上がりの例/u);
  assert.equal(page.find('fieldset')[0].props.disabled, true);
  assert.equal(page.find('textarea').every(node => node.props.readOnly === true), true);
  assert.equal(page.find('button', '依頼文をコピー')[0].props.disabled, true);
  assert.equal(page.find('button', '見本リンクをコピー')[0].props.disabled, true);
  assert.equal(page.find('a', 'Eveの入力欄で見本を確認').length, 1);
});

void test('public try hands off a choice without sending and protects an existing draft', async () => {
  let handed = '';
  const ui = screen();
  const page = ui.mount('components/eve-public-try.tsx', {
    tryKey: 'game-idea', currentDraft: '', draftWasEdited: false,
    onHandoff: value => { handed = value; return true; },
  });
  await page.tick(0);
  assert.match(page.text(), /元のメモ/u);
  assert.match(page.text(), /仕上がりの例/u);
  assert.match(page.text(), /見本です。まだ送信していません/u);
  assert.match(page.text(), /片手タップ/u);
  await page.click('左右キー');
  assert.match(page.text(), /左右キーだけで遊べる操作仕様/u);
  await page.click('Eveの入力欄へ引き継ぐ');
  assert.match(handed, /左右キーだけで遊べる操作仕様/u);
  assert.match(page.text(), /依頼文をEveの入力欄へ入れました/u);
  assert.doesNotMatch(page.text(), /既存の文を守って引き継ぎを止めています/u);
  assert.deepEqual(ui.calls, []);

  const editable = page.find('textarea').filter(node => node.props.readOnly !== true);
  await page.change(editable[0], '落ちる月を避ける');
  assert.doesNotMatch(page.text(), /画面をタップ → 星を1つ集める/u);
  assert.equal(page.find('textarea').filter(node => node.props.readOnly === true)[0].props.value.includes('アイデア：落ちる月を避ける'), true);
  assert.equal(page.find('details', '自分のメモや希望を変える')[0].props.open, true);
  assert.doesNotMatch(page.text(), /このページの見本から作った依頼文/u);

  const publicPage = ui.mount('components/eve-public-try.tsx', {
    tryKey: 'work-note', currentDraft: '', draftWasEdited: false,
    entryHref: '/noah/engineering?try=work-note',
  });
  await publicPage.tick(0);
  assert.equal(publicPage.find('a', 'Eveの入力欄で見本を確認').length, 1);
  assert.equal(publicPage.find('button', 'Eveの入力欄へ引き継ぐ').length, 0);
  await publicPage.click('依頼文をコピー');
  assert.equal(publicPage.find('details', 'Eveへ渡す依頼文を確認する')[0].props.open, true);
  assert.equal(ui.calls.length, 0);

  let overwritten = false;
  const protectedPage = ui.mount('components/eve-public-try.tsx', {
    tryKey: 'work-note', currentDraft: '本人が入力中の文', draftWasEdited: false,
    onHandoff: () => { overwritten = true; return true; },
  });
  assert.equal(protectedPage.find('button', 'Eveの入力欄へ引き継ぐ')[0].props.disabled, true);
  assert.equal(overwritten, false);
  assert.match(protectedPage.text(), /既存の文を守って/u);
  assert.equal(protectedPage.find('textarea').filter(node => node.props['data-eve-copy-fallback'] !== undefined).length, 1);
});
