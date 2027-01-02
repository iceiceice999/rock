// 困りごとから選ぶ: 道の中の技術の言葉を、人の言葉にする（docs/noah/spec-250-first-look.md の 3.4・3.6 の 4）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noahPlainInputLabel, noahPlainToolLabel } from '../lib/noah-pain-words.ts';
import { evePainCards } from '../lib/eve-pain-intake.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as painIntake from '../lib/eve-pain-intake.ts';
import * as engineeringEve from '../lib/noah-engineering-eve.ts';
import * as partCards from '../lib/noah-part-cards.ts';
import * as painWords from '../lib/noah-pain-words.ts';
import * as localSpeech from '../lib/mini-local-speech.ts';
import * as makeEntry from '../lib/noah-make-entry.ts';
import * as painEveHandoff from '../lib/noah-pain-eve-handoff.ts';

void test('input names become plain words; unknown names only lose their underscores and hyphens', () => {
  assert.equal(noahPlainInputLabel('texto', 'ja'), '文');
  assert.equal(noahPlainInputLabel('query', 'ja'), '探したい言葉');
  assert.equal(noahPlainInputLabel('foo_bar', 'ja'), 'foo bar');
  assert.equal(noahPlainInputLabel('foo-bar_baz', 'ja'), 'foo bar baz');
  for (const [name, ja] of [['TEXT', '文'], ['mensaje', '文'], ['q', '探したい言葉'], ['consulta', '探したい言葉'], ['website', '頁の URL'], ['nombre', '名前'],
    ['fecha', '日付'], ['monto', '金額'], ['email', 'メールアドレス'], ['tel', '電話番号'], ['address', '住所'], ['location', '場所'], ['locale', '言葉'],
    ['max_results', '件数'], ['max-results', '件数'], ['photo', 'ファイル'], ['id', '番号'], ['country', '国'], ['company_name', '会社の名前']]) {
    assert.equal(noahPlainInputLabel(name, 'ja'), ja, name);
  }
  assert.equal(noahPlainInputLabel('texto', 'en'), 'Text');
  assert.equal(noahPlainInputLabel('company_name', 'en'), 'Company name');
  assert.equal(noahPlainInputLabel('cvText', 'en'), 'cvText');
});

void test('tool names are split into words, never translated', () => {
  assert.equal(noahPlainToolLabel('comprobar_mensaje'), 'comprobar mensaje');
  assert.equal(noahPlainToolLabel('africa_contacts.find'), 'africa contacts find');
  assert.equal(noahPlainToolLabel('checkDomain'), 'check Domain');
  assert.equal(noahPlainToolLabel('mediora__list_markers'), 'mediora list markers');
  assert.equal(noahPlainToolLabel('search-events'), 'search events');
  assert.equal(noahPlainToolLabel('sky'), 'sky');
});

void test('the route shows the plain words and keeps the original names in title', async () => {
  const cards = evePainCards(JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards);
  // 英語の人（国と言葉で外さない時）には、スペイン語の道具も出る。その時も、定義の名前ではなく人の言葉で出す。
  const ui = screen({ locale: 'en', modules: {
    '@/lib/eve-pain-intake': painIntake, '@/lib/noah-engineering-eve': engineeringEve, '@/lib/noah-part-cards': partCards,
    '@/lib/noah-pain-words': painWords, '@/lib/mini-local-speech': localSpeech, '@/lib/noah-make-entry': makeEntry, '@/lib/noah-pain-eve-handoff': painEveHandoff,
  } });
  const page = ui.mount('components/noah-pain-entrance.tsx', { cards });
  const [field] = page.nodes().filter((node) => node.type === 'textarea');
  await page.change(field, '届いたSMSが詐欺かどうか分からない');
  await page.submit(page.find('form')[0]);
  assert.match(page.text(), /AIM SHIELD（comprobar mensaje）/);
  assert.doesNotMatch(page.text(), /comprobar_mensaje|入れる物texto/);
  const spans = page.find('span').filter((node) => node.props.title);
  assert.ok(spans.some((node) => node.props.title === 'comprobar_mensaje' && page.text(node) === 'comprobar mensaje'));
  assert.ok(spans.some((node) => node.props.title === 'texto' && page.text(node) === '文'));
});
