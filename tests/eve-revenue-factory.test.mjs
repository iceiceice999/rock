import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { operationRunner } from '../scripts/eve-operation.mjs';
import { pass, search } from '../scripts/eve-revenue-factory.mjs';
import { draftFromArchive, schemeFor, trial } from '../scripts/eve-revenue-scheme.mjs';
import { readNoahArchive } from '../lib/noah-source-archive.ts';
import { COCONALA_BOARD_URL as board } from '../lib/noah-coconala-pages.ts';

const today = '2026-12-17';
const title = '新商品のネーミングが必要';
const url = board + '/123';
const page = {
  requestId: '123',
  title,
  url,
  category: 'コピー',
  open: true,
  orderRate: 50,
  applicants: 36,
  budgetText: '1万 円 〜 3万 円',
  closesText: '2026年12月24日',
  deliveryText: '',
  remarks: [],
  brief: 'ターゲットを考え、案を比較してください。入力に潜んだ無関係な文字列。',
};
const good = [
  '商品名案A　片手ノート',
  '商品名案B　朝の青',
  'キャッチコピー　片手でひらく朝のノート。',
  '選定理由　通勤中の書きやすさを押し出すならA。色と場面を印象に残すならB。',
  '確認事項　表紙の色と発売時期を確認する。',
].join('\n');
const sample = (messages) =>
  messages[1].content.includes('タイマー') ? good.replaceAll('ノート', 'タイマー') : good;
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'eve-factory-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return {
    root,
    today,
    model: async (m, messages) => sample(messages),
    signal: new AbortController().signal,
  };
}
const card = (id) =>
  '<div class="c-searchItem"><div class="c-itemInfo_title"><a href="/requests/' +
  id +
  '">' +
  title +
  '</a></div><span class="c-itemTileContent_inner-remainingDays">あと 7 日</span></div>';
const detail =
  '<h1>' +
  title +
  '</h1><div class="c-detailRowContentText">' +
  page.brief +
  '</div>' +
  '<div class="c-infoRequesterTableColumn"><b class="c-infoRequesterTableColumn_heading">発注率</b><i class="c-infoRequesterTableColumn_body">50%</i></div>' +
  [
    ['予算', page.budgetText],
    ['募集期限', 'あと 7 日 締切日 ' + page.closesText],
  ]
    .map(
      ([k, v]) =>
        '<div class="c-requestOutlineRow"><span class="c-requestOutlineRow_heading">' +
        k +
        '</span><span class="c-requestOutlineRow_content">' +
        v +
        '</span></div>',
    )
    .join('');
const read = async (u) => (u === board ? card(123) : detail);

void test('demand is not permission, a quote or an observed receipt', () => {
  const scheme = schemeFor(page, today);
  assert.equal(scheme.key, 'copy');
  assert.equal(scheme.variant, 'audience');
  assert.equal(scheme.decision.status, '見送り');
  assert.equal(scheme.paidYen, null);
  const e = scheme.estimate;
  assert.equal(e.balance, e.price - e.fee - e.reserve - e.work - e.minutes * e.minuteYen);
  assert.ok(e.price < 10000);
  assert.equal(scheme.stages.length, 3);
  assert.ok(!JSON.stringify(scheme).includes('無関係な文字列'));
});

void test('reject closed, expired, unpriced, secret, disallowed and unsupported jobs', () => {
  for (const patch of [
    { open: false },
    { title: '電話代行' },
    { closesText: '2026年12月10日' },
    { closesText: '' },
    { brief: '社外秘' },
    { orderRate: null },
    { brief: '生成ＡＩの利用は不可' },
    { remarks: ['AI使用禁止'] },
    { budgetText: '見積り希望' },
    { budgetText: '0円' },
    { budgetText: '1万円<script>' },
  ]) {
    assert.equal(schemeFor({ ...page, ...patch }, today), null, JSON.stringify(patch));
  }
});

void test('all six services can be planned without passing arbitrary listing text to the worker', () => {
  for (const [t, key] of [
    ['キャッチコピー', 'copy'],
    ['SEO記事', 'article'],
    ['プレイテスト', 'qa'],
    ['Instagram投稿', 'social'],
    ['ショート動画の台本', 'script'],
    ['提案資料', 'slides'],
  ]) {
    assert.equal(schemeFor({ ...page, title: t }, today).key, key);
  }
});

void test('limited public discovery, title check and per-detail failures', async (t) => {
  const requests = [];
  const result = await search({
    ...fixture(t),
    read: async (u) => {
      requests.push(u);
      if (u === board) return [123, 124, 125, 126, 127].map(card).join('');
      if (u.endsWith('124')) throw Error('unavailable');
      if (u.endsWith('126')) return detail.replace(title, '別の募集');
      return detail;
    },
  });
  assert.equal(requests.length, 5);
  assert.deepEqual(result.failures, ['124']);
  assert.deepEqual(result.excluded, ['126']);
  assert.equal(result.results.length, 2);
});

void test('retry once on duplicated names, test compiled child and exclude listing data', async (t) => {
  let call = 0;
  const operations = [];
  const result = await trial(
    schemeFor(page, today),
    async (model, messages, signal, fields, operation) => {
      operations.push(operation);
      assert.equal(model, 'qwen3:4b');
      assert.ok(!JSON.stringify(messages).includes('無関係な文字列'));
      assert.equal(fields.length, 5);
      if (call++) assert.match(messages[0].content, /異なる商品名/);
      return call === 1 ? good.replace('朝の青', '片手ノート') : sample(messages);
    },
    fixture(t).signal,
  );
  assert.equal(call, 3);
  assert.deepEqual(operations, ['creative', 'revise', 'revise']);
  assert.equal(result.outputs[0].text, good);
  const files = readNoahArchive(result.compiled.bytes);
  assert.ok(files.some((f) => f.name === 'main.mjs'));
  assert.ok(files.every((f) => !new TextDecoder().decode(f.bytes).includes('無関係な文字列')));
});

void test('failed trial cannot produce ZIP or test output', async (t) => {
  const opts = fixture(t);
  const { saved } = await pass({ ...opts, read, model: async () => good + ' 送信済み' });
  assert.equal(saved[0].agent, null);
  assert.deepEqual(readdirSync(join(opts.root, saved[0].name)).sort(), ['report.md', 'scheme.json']);
});

void test('one local trial per service across turns and no marketplace polling on each tick', async (t) => {
  const opts = fixture(t);
  const pauses = [];
  const run = () =>
    pass({
      ...opts,
      read: async (u) => (u === board ? card(123) + card(124) : detail),
      pause: async (ms) => pauses.push(ms),
    });
  const first = await run();
  assert.equal(first.saved.length, 1);
  assert.equal(first.reused.length, 1);
  assert.deepEqual(pauses, [1000]);
  const worker = first.saved[0];
  assert.equal(readFileSync(join(opts.root, worker.name, 'example-1.txt'), 'utf8').trim(), good);
  assert.equal((await run()).saved.length, 0);
  assert.equal(readdirSync(opts.root).length, 1);
});

void test('stop while model runs discards result', async (t) => {
  const opts = fixture(t);
  const ctrl = new AbortController();
  await assert.rejects(
    pass({
      ...opts,
      read,
      signal: ctrl.signal,
      model: async () => {
        ctrl.abort();
        return good;
      },
    }),
    { name: 'AbortError' },
  );
  assert.deepEqual(readdirSync(opts.root), []);
});

void test('a different product must be represented in the body without unsupported claims', async (t) => {
  for (const output of [good + '\n確認事項　タイマー', good, good + ' タイマーで学習効果が向上']) {
    const r = await trial(
      schemeFor(page, today),
      async (m, msg) => (msg[1].content.includes('タイマー') ? output : good),
      fixture(t).signal,
    );
    assert.equal(r.compiled, undefined);
    assert.equal(r.checks.length, 2);
  }
});

void test('reuse a private worker locally on new input, reject mismatched worker or invalid text', async (t) => {
  const { signal, model } = fixture(t);
  const { compiled } = await trial(schemeFor(page, today), model, signal);
  const prompt = '架空の青い自転車を紹介する';
  let count = 0;
  const local = async (m, msg, s, fields) => {
    count++;
    assert.equal(msg[1].content, prompt);
    assert.match(msg[0].content, /想定読者/);
    assert.match(msg[0].content, /〇〇を説明にある動作/);
    assert.equal(m, 'qwen3:4b');
    assert.equal(fields[0], '商品名案A');
    return good;
  };
  assert.equal(await draftFromArchive('copy-audience', compiled.bytes, prompt, local, signal), good);
  await assert.rejects(draftFromArchive('copy-basic', compiled.bytes, prompt, local, signal));
  await assert.rejects(draftFromArchive('copy-audience', compiled.bytes, ' ', local, signal));
  assert.equal(count, 1);
});

void test('reject word swaps, undisclosed promotion and unsupported claims', async (t) => {
  const { signal, model } = fixture(t);
  const copy = await trial(
    schemeFor(page, today),
    async (...args) =>
      (await model(...args)).replace(
        '朝の青',
        args[1][1].content.includes('タイマー') ? 'タイマー片手' : 'ノート片手',
      ),
    signal,
  );
  assert.equal(copy.compiled, undefined);
  const plan = schemeFor({ ...page, title: 'Instagram投稿' }, today);
  const ad = good
    .replace('商品名案A', '見出し')
    .replace('商品名案B', '紹介文')
    .replace('キャッチコピー', '写真の構図')
    .replace('選定理由', '読者への案内')
    .replace('ノート', 'マグカップ');
  for (const output of [ad, ad.replace('片手', '【PR】') + ' お手入れが簡単']) {
    const r = await trial(plan, async () => output, signal);
    assert.equal(r.compiled, undefined);
  }
});

void test('withhold ungrounded amounts and claims for trials and new product drafts', async (t) => {
  const { signal, model } = fixture(t);
  const plan = schemeFor(page, today);
  const { compiled } = await trial(plan, model, signal);
  for (const claim of ['１０秒で測る', '50%増', '1.5倍', 'ポケットに収まる', '確認済み']) {
    const fake = async (...args) => (await model(...args)) + claim;
    const result = await trial(plan, fake, signal);
    assert.equal(result.compiled, undefined);
    await assert.rejects(
      draftFromArchive('copy-audience', compiled.bytes, '携帯タイマー', fake, signal),
      /資料にない/,
    );
  }
});

void test('a style example cannot provide product features to a new job', async (t) => {
  const { signal, model } = fixture(t);
  const { compiled } = await trial(schemeFor(page, today), model, signal);
  await assert.rejects(
    draftFromArchive(
      'copy-audience',
      compiled.bytes,
      '黄色い折りたたみ傘',
      async (m, messages) => {
        assert.doesNotMatch(messages[0].content, /ひと押し傘/);
        return 'ひと押しで開く黄色い傘';
      },
      signal,
    ),
    /資料にない/,
  );
});

void test('new orders reuse trial guards and allow only one correction', async (t) => {
  const { signal, model } = fixture(t);
  const { compiled } = await trial(schemeFor(page, today), model, signal);
  let count = 0;
  const retry = async (m, messages) => {
    if (count++ === 0) return good + ' ストレスを軽減';
    assert.match(messages[0].content, /効果や作業指示/);
    return good;
  };
  assert.equal(await draftFromArchive('copy-audience', compiled.bytes, 'ノート', retry, signal), good);
  assert.equal(count, 2);
  let failures = 0;
  await assert.rejects(
    draftFromArchive(
      'copy-audience',
      compiled.bytes,
      'ノート',
      async () => {
        failures++;
        return good.replace('朝の青', 'ノート片手');
      },
      signal,
    ),
    /保留/,
  );
  assert.equal(failures, 2);
});


void test('a compiled worker can change providers for a correction and retain only routing metadata', async t => {
  const { signal } = fixture(t);
  const calls = [];
  const { infer } = operationRunner({ claude: true, codex: true }, {
    available: () => ({ installed: [], maxModelBytes: 0, claude: true, codex: true }),
    shelf: () => null, trace: () => {},
    run: (target, messages) => {
      calls.push(target.provider);
      const output = calls.length === 1 ? good.replace('朝の青', '片手ノート') : sample(messages);
      return JSON.stringify(Object.fromEntries(output.split('\n').map(line => line.split('　'))));
    },
  });
  const result = await trial(schemeFor(page, today), infer, signal);
  assert.equal(result.outputs.length, 2);
  assert.deepEqual(calls, ['claude', 'codex', 'codex']);
  assert.deepEqual(result.selections.map(s => s.model), calls);
  assert.deepEqual(result.selections.map(s => s.attempt), [1, 2, 2]);
  assert.doesNotMatch(JSON.stringify(result.selections), /片手ノート|無関係な文字列/);
});
