import test from 'node:test';
import assert from 'node:assert/strict';
import { activitySignals } from '../lib/eve-support-activity.ts';
import { supportIdeas } from '../lib/eve-support.ts';

const january = '2027-01-01T11:00:00+09:00';
function match(texts, when = january, locale = 'ja') {
  const inputs = texts.map((text, i) => ({
    id: String(i),
    source: 'eve',
    title: 'Work ' + i,
    text,
  }));
  return supportIdeas(activitySignals(inputs), locale, Date.parse(when));
}

void test('ordinary activity, empty history and a finished screening make no new alert', () => {
  for (const text of [
    '',
    '短編小説を完成した',
    'カメラを買いたい',
    '東京で短編映画を上映済み',
    'Keep us posted on the release.',
  ]) {
    assert.equal(
      match([text]).some((v) => v.notify),
      false,
    );
  }
});

void test('a Tokyo screening expires at the Tokyo deadline and portal maintenance is temporary', () => {
  const history = ['東京で映画を作って上映予定'];
  const [idea] = match(history);
  assert.equal(idea.id, 'arts-tokyo-2026-3');
  assert.equal(idea.notify, true);
  assert.match(idea.items.at(-1), /保守/);
  assert.equal(
    match(history, '2027-01-04T10:00:00+09:00')[0].items.length,
    idea.items.length - 1,
  );
  assert.equal(match(history, '2027-01-21T08:59:59Z').length, 1);
  assert.equal(match(history, '2027-01-21T09:00:00Z').length, 0);
});

void test('completed sample and next film link across different conversations, without a questionnaire', () => {
  const history = ['I finished my short film', 'Planning my next film.'];
  const [sample] = match(history.slice(0, 1));
  assert.equal(sample.notify, false);
  const [both] = match(history, january, 'en');
  assert.equal(both.notify, true);
  assert.deepEqual(
    both.sources.map((s) => s.id),
    ['0', '1'],
  );
  assert.match(both.official, /Ignite/);
  assert.ok(both.items.some((i) => i.includes('18–25')));
  assert.equal(match(history, '2027-02-11T19:00:00Z').length, 0);
});

void test('invoices surface pre-incorporation guidance without startup intent or guessed country', () => {
  const [tokyo] = match(['東京で店舗の動画制作の依頼を受けた。']);
  assert.equal(tokyo.id, 'tokyo-founder-preparation');
  assert.equal(tokyo.notify, false);
  assert.match(tokyo.timing, /終了/);
  assert.equal(
    match(['Invoice for client work in the USA.'])[0].id,
    'amber-grant',
  );
  const unlocated = match(['デザインの請求書を作って']);
  assert.equal(unlocated.length, 2);
  assert.ok(unlocated.every((i) => !i.notify && i.category === 'business'));
});

void test('documentary support is conditional, does not infer identity and does not apply to a short', () => {
  const [idea] = match(['新作は長編ドキュメンタリーを企画中です。']);
  assert.equal(idea.id, 'chicken-egg-2027');
  assert.equal(idea.notify, false);
  assert.match(idea.cost, /35/);
  assert.equal(match(['ドキュメンタリーの短編映画を企画中です。']).length, 0);
  assert.equal(
    match(['Planning my next documentary'], '2027-02-10T05:00:00Z').length,
    0,
  );
});

void test('personal support only follows specific cost concerns, never looks like an award', () => {
  assert.deepEqual(
    match(['東京の家賃の平均はいくら？', 'A grocery list for the US']),
    [],
  );
  assert.equal(match(['東京で家賃を払えず困っています'])[0].id, 'jp-housing');
  assert.equal(match(['Need food assistance in the US'])[0].id, 'us-snap');
  const [mit] = match(['MITに出願したい']);
  assert.equal(mit.id, 'mit-first-year-fee');
  assert.equal(mit.notify, false);
  assert.equal(new URL(mit.url).host, 'mitadmissions.org');
  assert.deepEqual(match(['MITの研究の紹介']), []);
});

void test('a completed film needs no search or claim about the format, and a known long film stays out', () => {
  const [possible] = match(['映画を作った。']);
  assert.equal(possible.id, 'ignite-2027');
  assert.equal(possible.notify, false);
  assert.match(possible.summary, /長さはまだ分かりません/);
  assert.deepEqual(match(['完成した長編映画']), []);
  assert.deepEqual(match(['I finished a 23 minute short film.']), []);
  const [short] = match(['12分の映画を作った。', '新作の脚本を準備中。']);
  assert.equal(short.notify, true);
  const fromFile = activitySignals([
    {
      id: 'clip',
      source: 'device',
      title: 'Short_film-final_cut.mov',
      text: '',
    },
  ]);
  assert.ok(
    fromFile[0].cues.includes('finished') && fromFile[0].cues.includes('short'),
  );
});
