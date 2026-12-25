// 奥の入口の「たずね役」（task 260。lib/noah-deep-run.ts、spec-260 の 5 章）。
// 偽の fetch・偽の時計・偽の待ちで確かめる。本物の通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NOAH_DEEP_BODY_MAX, NOAH_DEEP_CACHE_MAX, NOAH_DEEP_CACHE_MS, NOAH_DEEP_TIMEOUT_MS, noahDeepResultProblems, noahDeepRunner, noahDeepSleep,
} from '../lib/noah-deep-run.ts';
import { NOAH_DEEP_CONNECTORS } from '../lib/noah-deep-connectors.ts';
import { noahDeepOwnPlace, noahDeepPlan } from '../lib/noah-deep-places.ts';

const fixture = (name) => readFileSync(new URL(`./fixtures/noah-deep/${name}`, import.meta.url), 'utf8');
const JA = (...ja) => ({ ja, latin: [] });
const EN = (...latin) => ({ ja: [], latin });

/**
 * 偽の作業場。fetch は answer(url, init) が返す物を返し、1 回に duration ミリ秒かかった事にする。
 * 8 秒の打ち切りの待ちは、timeouts が true の時だけすぐ終わる（それ以外は、止められるまで終わらない）。
 * ほかの待ち（間隔）は、時計を進めてすぐ終わる。
 */
function fakeEnv({ answer, duration = 200, timeouts = false } = {}) {
  const state = { t: 0, calls: [], waits: [], timeoutSignals: [] };
  const env = {
    now: () => state.t,
    sleep: (ms, signal) => {
      if (ms === NOAH_DEEP_TIMEOUT_MS) {
        state.timeoutSignals.push(signal);
        if (timeouts) return Promise.resolve();
        return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('止めた')), { once: true }));
      }
      state.waits.push(ms);
      state.t += ms;
      return Promise.resolve();
    },
    fetch: async (url, init) => {
      const call = { url, init, start: state.t, end: null };
      state.calls.push(call);
      const response = await answer(url, init, state);
      state.t += duration;
      call.end = state.t;
      return response;
    },
  };
  return { env, state };
}
const json = (text, status = 200) => new Response(text, { status, headers: { 'content-type': 'application/json' } });
const never = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('止めた', 'AbortError')), { once: true }));

void test('決まった相手でない URL は、fetch を呼ばずに blocked（たずね役が止める）', async () => {
  const { env, state } = fakeEnv({ answer: () => json('{}') });
  for (const url of ['https://evil.example/api', 'http://kokkai.ndl.go.jp/api/speech', 'https://u:p@kokkai.ndl.go.jp/api', 'https://kokkai.ndl.go.jp:444/api', 'javascript:alert(1)', null]) {
    const fake = { kokkai: { ...NOAH_DEEP_CONNECTORS.kokkai, run: (words, get) => get(url, 'application/json') } };
    assert.deepEqual(await noahDeepRunner(env, fake).ask('kokkai', JA('少子化')), { place: 'kokkai', state: 'failed', reason: 'blocked' }, String(url));
  }
  assert.equal(state.calls.length, 0);
});

void test('知らない場所の id・接続口の無い場所・言葉が空の時は、たずねずに blocked。例外を投げない', async () => {
  const { env, state } = fakeEnv({ answer: () => json('{}') });
  const runner = noahDeepRunner(env);
  assert.deepEqual(await runner.ask('nope', JA('少子化')), { place: 'nope', state: 'failed', reason: 'blocked' });
  assert.deepEqual(await runner.ask('cinii', JA('少子化')), { place: 'cinii', state: 'failed', reason: 'blocked' });
  assert.deepEqual(await runner.ask('__proto__', JA('少子化')), { place: '__proto__', state: 'failed', reason: 'blocked' });
  assert.deepEqual(await runner.ask(null, JA('少子化')), { place: '', state: 'failed', reason: 'blocked' });
  assert.deepEqual(await runner.ask('pubmed', JA('少子化')), { place: 'pubmed', state: 'failed', reason: 'blocked' }, '英語の場所に日本語だけ');
  assert.deepEqual(await runner.ask('kokkai', null), { place: 'kokkai', state: 'failed', reason: 'blocked' });
  assert.deepEqual(await runner.ask('kokkai', { ja: 'x', latin: 3 }), { place: 'kokkai', state: 'failed', reason: 'blocked' });
  assert.equal(state.calls.length, 0);
});

void test('日本語の場所に英語の言葉だけでも、英語の言葉でたずねる（「AI」「WHO」のような略語のため）', async () => {
  const { env, state } = fakeEnv({ answer: () => json(fixture('kokkai-empty.json')) });
  assert.deepEqual(await noahDeepRunner(env).ask('kokkai', EN('AI')), { place: 'kokkai', state: 'empty', used: ['AI'], narrowed: false });
  assert.equal(state.calls.length, 1);
  assert.equal(new URL(state.calls[0].url).searchParams.get('any'), 'AI');
});

void test('fetch に渡す設定: GET・redirect error・credentials omit・referrerPolicy no-referrer・mode cors。ヘッダーは Accept だけ', async () => {
  const { env, state } = fakeEnv({ answer: () => json(fixture('kokkai-speech.json')) });
  const result = await noahDeepRunner(env).ask('kokkai', JA('少子化'));
  assert.equal(result.state, 'found');
  const { init, url } = state.calls[0];
  assert.match(url, /^https:\/\/kokkai\.ndl\.go\.jp\/api\/speech\?any=/u);
  assert.equal(init.method, 'GET');
  assert.equal(init.redirect, 'error');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.referrerPolicy, 'no-referrer');
  assert.equal(init.mode, 'cors');
  assert.deepEqual(init.headers, { Accept: 'application/json' });
  assert.ok(init.signal instanceof AbortSignal);
  assert.equal(state.timeoutSignals[0].aborted, true, '終わったら、打ち切りの待ちも止める');
});

void test('同じ場所へ 2 回たずねると、前の通信が終わった時刻から spacingMs を空ける。同時に 2 つ頼んでも 1 本ずつ', async () => {
  const { env, state } = fakeEnv({ answer: () => json(fixture('kokkai-empty.json')) });
  const runner = noahDeepRunner(env);
  await Promise.all([runner.ask('kokkai', JA('少子化')), runner.ask('kokkai', JA('財源'))]);
  assert.equal(state.calls.length, 2);
  assert.equal(state.calls[1].start, state.calls[0].end + 3000);
  await runner.ask('kokkai', JA('消費税'));
  assert.equal(state.calls[2].start, state.calls[1].end + 3000);
});

void test('PubMed の 2 回の通信も、前の通信が終わってから 1 秒空ける', async () => {
  const { env, state } = fakeEnv({ answer: (url) => json(fixture(url.includes('esearch') ? 'pubmed-esearch.json' : 'pubmed-esummary.json')) });
  const result = await noahDeepRunner(env).ask('pubmed', EN('birth rate'));
  assert.equal(result.state, 'found');
  assert.equal(result.records.length, 2);
  assert.equal(state.calls.length, 2);
  assert.equal(state.calls[1].start, state.calls[0].end + 1000);
});

void test('違う場所は、待たずに進む', async () => {
  const { env, state } = fakeEnv({ answer: (url) => (url.includes('kokkai') ? json(fixture('kokkai-empty.json')) : json(fixture('egov-empty.json'), 404)) });
  const runner = noahDeepRunner(env);
  await runner.ask('kokkai', JA('少子化'));
  await Promise.all([runner.ask('egov-law', JA('少子化')), runner.ask('crossref', EN('birth'))]);
  assert.deepEqual(state.waits, [], '間隔の待ちが 1 回も無い');
});

void test('8 秒で打ち切って timeout', async () => {
  const { env, state } = fakeEnv({ answer: never, timeouts: true });
  assert.deepEqual(await noahDeepRunner(env).ask('kokkai', JA('少子化')), { place: 'kokkai', state: 'failed', reason: 'timeout' });
  assert.equal(state.calls[0].init.signal.aborted, true, '通信を止める');
});

void test('fetch が投げたら network。転送された物も network。500 は status。読めない物は shape', async () => {
  const cases = [
    [() => { throw new TypeError('Failed to fetch'); }, 'network'],
    [() => ({ status: 200, redirected: true, text: async () => '{}' }), 'network'],
    [() => ({ status: 0, type: 'opaqueredirect', text: async () => '' }), 'network'],
    [() => json('{}', 500), 'status'],
    [() => json('<html>'), 'shape'],
    [() => json('{"numberOfRecords":"x"}'), 'shape'],
    [() => ({ status: 200 }), 'shape'],
    [() => null, 'network'],
  ];
  for (const [answer, reason] of cases) {
    const { env } = fakeEnv({ answer });
    assert.deepEqual(await noahDeepRunner(env).ask('kokkai', JA('少子化')), { place: 'kokkai', state: 'failed', reason }, reason);
  }
});

void test('中身が 512 KiB を超えたら shape。ちょうど 512 KiB なら読む。text だけを持つ答えも同じ', async () => {
  const big = (n) => fixture('kokkai-empty.json').padEnd(n, ' ');
  assert.equal((await noahDeepRunner(fakeEnv({ answer: () => json(big(NOAH_DEEP_BODY_MAX + 1)) }).env).ask('kokkai', JA('a'))).reason, 'shape');
  assert.equal((await noahDeepRunner(fakeEnv({ answer: () => json(big(NOAH_DEEP_BODY_MAX)) }).env).ask('kokkai', JA('少子化'))).state, 'empty');
  assert.equal((await noahDeepRunner(fakeEnv({ answer: () => ({ status: 200, text: async () => big(NOAH_DEEP_BODY_MAX + 1) }) }).env).ask('kokkai', JA('a'))).reason, 'shape');
  assert.equal((await noahDeepRunner(fakeEnv({ answer: () => ({ status: 200, text: async () => fixture('kokkai-empty.json') }) }).env).ask('kokkai', JA('少子化'))).state, 'empty');
});

void test('1 つの場所の失敗が、ほかの場所の結果を変えない', async () => {
  const { env } = fakeEnv({ answer: (url) => (url.includes('kokkai') ? json('{}', 503) : json(fixture('egov-keyword.json'))) });
  const runner = noahDeepRunner(env);
  const [kokkai, law] = await Promise.all([runner.ask('kokkai', JA('少子化')), runner.ask('egov-law', JA('少子化'))]);
  assert.deepEqual(kokkai, { place: 'kokkai', state: 'failed', reason: 'status' });
  assert.equal(law.state, 'found');
  assert.equal(law.records[0].title, '健康保険法');
  assert.deepEqual(law.used, ['少子化']);
  assert.equal(law.narrowed, false);
});

void test('同じ場所・同じ言葉の 2 回目は、10 分の間は fetch を呼ばない。10 分を過ぎたら呼ぶ。失敗は覚えない', async () => {
  const { env, state } = fakeEnv({ answer: () => json(fixture('kokkai-speech.json')) });
  const runner = noahDeepRunner(env);
  const first = await runner.ask('kokkai', JA('少子化'));
  first.records[0].title = '書き換えた';
  const second = await runner.ask('kokkai', JA(' 少子化 '));
  assert.equal(state.calls.length, 1);
  assert.equal(second.records[0].title, '参議院 外交防衛委員会 第4号', '覚えた物は、呼ぶ側の書き換えで変わらない');
  state.t += NOAH_DEEP_CACHE_MS;
  await runner.ask('kokkai', JA('少子化'));
  assert.equal(state.calls.length, 2);
  const failing = fakeEnv({ answer: () => json('{}', 500) });
  const again = noahDeepRunner(failing.env);
  await again.ask('kokkai', JA('少子化'));
  await again.ask('kokkai', JA('少子化'));
  assert.equal(failing.state.calls.length, 2);
});

void test(`${NOAH_DEEP_CACHE_MAX + 1} 件目で、一番古い物が消える`, async () => {
  const { env, state } = fakeEnv({ answer: () => json(fixture('egov-empty.json'), 404), duration: 0 });
  const runner = noahDeepRunner(env);
  for (let i = 0; i <= NOAH_DEEP_CACHE_MAX; i += 1) assert.equal((await runner.ask('egov-law', JA(`言葉${i}`))).state, 'empty');
  const before = state.calls.length;
  await runner.ask('egov-law', JA('言葉1'));
  assert.equal(state.calls.length, before, '2 番目は残っている');
  await runner.ask('egov-law', JA('言葉0'));
  assert.equal(state.calls.length, before + 1, '一番古い物は消えた');
});

void test('資料は 5 件まで。noahDeepRecordProblems に当たる資料は出ない', async () => {
  const body = JSON.parse(fixture('kokkai-speech.json'));
  const base = body.speechRecord[0];
  body.speechRecord = Array.from({ length: 8 }, (_, i) => ({ ...base, speechID: `id_${i}`, speechURL: i === 0 ? 'https://evil.example/x' : base.speechURL }));
  const { env } = fakeEnv({ answer: () => json(JSON.stringify(body)) });
  const result = await noahDeepRunner(env).ask('kokkai', JA('少子化'));
  assert.deepEqual(result.records.map((r) => r.ref), ['id_1', 'id_2', 'id_3', 'id_4', 'id_5']);
  const fake = { kokkai: { ...NOAH_DEEP_CONNECTORS.kokkai, run: async () => [{ ...result.records[0], url: 'http://kokkai.ndl.go.jp/x' }] } };
  assert.equal((await noahDeepRunner(fakeEnv({ answer: () => json('{}') }).env, fake).ask('kokkai', JA('少子化'))).state, 'empty', '接続口が返しても、確かめ直す');
});

void test('0 件なら最後の言葉を一つずつ外す。前の通信が終わってから間隔を空ける', async () => {
  const { env, state } = fakeEnv({
    answer: (url) => (new URL(url).searchParams.get('keyword').includes(' ') ? json(fixture('egov-empty.json'), 404) : json(fixture('egov-keyword.json'))),
  });
  const runner = noahDeepRunner(env);
  const result = await runner.ask('egov-law', JA('少子化対策', '財源', '消費税'));
  assert.equal(result.state, 'found');
  assert.deepEqual(result.used, ['少子化対策']);
  assert.equal(result.narrowed, true);
  assert.equal(state.calls.length, 3);
  assert.equal(new URL(state.calls[1].url).searchParams.get('keyword'), '少子化対策 財源');
  assert.equal(new URL(state.calls[2].url).searchParams.get('keyword'), '少子化対策');
  assert.equal(state.calls[1].start, state.calls[0].end + 1000);
  assert.equal(state.calls[2].start, state.calls[1].end + 1000);
  const cached = await runner.ask('egov-law', JA('少子化対策', '財源', '消費税'));
  assert.equal(state.calls.length, 3, '覚えておく物の見出しは、元の言葉');
  assert.deepEqual(cached, result);
});

void test('2 語で見つかった時は、1 語まで減らさず、端末の結果として受け取れる', async () => {
  const { env, state } = fakeEnv({
    answer: (url) => new URL(url).searchParams.get('keyword').endsWith('消費税')
      ? json(fixture('egov-empty.json'), 404) : json(fixture('egov-keyword.json')),
  });
  const result = await noahDeepRunner(env).ask('egov-law', JA('少子化対策', '財源', '消費税'));
  assert.equal(result.state, 'found');
  assert.deepEqual(result.used, ['少子化対策', '財源']);
  assert.equal(result.narrowed, true);
  assert.equal(state.calls.length, 2);
  assert.deepEqual(noahDeepResultProblems(result, 'egov-law'), []);
});

void test('言葉が 1 つの時は、たずね直さない。たずね直しも 0 件なら empty。失敗の時は、たずね直さない', async () => {
  const empty = fakeEnv({ answer: () => json(fixture('kokkai-empty.json')) });
  const runner = noahDeepRunner(empty.env);
  assert.deepEqual(await runner.ask('kokkai', JA('少子化')), { place: 'kokkai', state: 'empty', used: ['少子化'], narrowed: false });
  assert.equal(empty.state.calls.length, 1);
  assert.deepEqual(await runner.ask('kokkai', JA('少子化', '財源')), { place: 'kokkai', state: 'empty', used: ['少子化'], narrowed: true });
  assert.equal(empty.state.calls.length, 3, 'たずね直しは 1 回だけ');
  const failing = fakeEnv({ answer: () => json('{}', 500) });
  assert.deepEqual(await noahDeepRunner(failing.env).ask('kokkai', JA('少子化', '財源')), { place: 'kokkai', state: 'failed', reason: 'status' });
  assert.equal(failing.state.calls.length, 1);
  const found = fakeEnv({ answer: () => json(fixture('kokkai-speech.json')) });
  const hit = await noahDeepRunner(found.env).ask('kokkai', JA('少子化', '財源'));
  assert.deepEqual([hit.state, hit.used, hit.narrowed, found.state.calls.length], ['found', ['少子化', '財源'], false, 1]);
});

void test('保存された写し: http・https の URL だけを archive.org へたずねる。失敗は null', async () => {
  const ok = fakeEnv({ answer: () => json(fixture('wayback-available.json')) });
  const runner = noahDeepRunner(ok.env);
  assert.deepEqual(await runner.wayback('https://www.stat.go.jp/'), { url: 'https://web.archive.org/web/20261202215952/https://www.stat.go.jp/', date: '2026-12-02' });
  assert.match(ok.state.calls[0].url, /^https:\/\/archive\.org\/wayback\/available\?url=https%3A%2F%2Fwww\.stat\.go\.jp%2F$/u);
  for (const bad of ['javascript:alert(1)', 'ftp://x.jp/', 'not a url', 'https://u:p@x.jp/', null, 3]) assert.equal(await runner.wayback(bad), null, String(bad));
  assert.equal(ok.state.calls.length, 1);
  assert.equal(await noahDeepRunner(fakeEnv({ answer: () => json('{}', 503) }).env).wayback('https://x.jp/'), null);
  assert.equal(await noahDeepRunner(fakeEnv({ answer: () => { throw new TypeError('x'); } }).env).wayback('https://x.jp/'), null);
  assert.equal(await noahDeepRunner(fakeEnv({ answer: never, timeouts: true }).env).wayback('https://x.jp/'), null);
});

void test('noahDeepResultProblems: 正しい結果は 0 件。場所の id・url の host・形が違う結果を見つける', async () => {
  const { env } = fakeEnv({ answer: () => json(fixture('arxiv-query.xml')) });
  const good = await noahDeepRunner(env).ask('arxiv', EN('declining birth rate'));
  assert.equal(good.state, 'found');
  assert.deepEqual(noahDeepResultProblems(good, 'arxiv'), []);
  assert.deepEqual(noahDeepResultProblems({ place: 'arxiv', state: 'empty', used: ['x'], narrowed: false }), []);
  assert.deepEqual(noahDeepResultProblems({ place: 'arxiv', state: 'failed', reason: 'timeout' }), []);
  assert.ok(noahDeepResultProblems(good, 'kokkai').length, 'たずねた場所と違う');
  assert.ok(noahDeepResultProblems({ ...good, place: 'cinii' }).length);
  assert.ok(noahDeepResultProblems({ ...good, records: [{ ...good.records[0], url: 'https://evil.example/abs/1' }] }).length);
  assert.ok(noahDeepResultProblems({ ...good, records: [{ ...good.records[0], place: 'kokkai' }] }).length);
  assert.ok(noahDeepResultProblems({ ...good, records: [] }).length);
  assert.ok(noahDeepResultProblems({ ...good, records: Array(6).fill(good.records[0]) }).length);
  assert.ok(noahDeepResultProblems({ ...good, used: [] }).length);
  assert.ok(noahDeepResultProblems({ ...good, narrowed: 'no' }).length);
  assert.deepEqual(noahDeepResultProblems({ ...good, used: ['a', 'b'], narrowed: true }), []);
  assert.ok(noahDeepResultProblems({ ...good, used: ['a', 'b', 'c', 'd'], narrowed: true }).length);
  assert.ok(noahDeepResultProblems({ place: 'arxiv', state: 'failed', reason: 'boom' }).length);
  assert.ok(noahDeepResultProblems({ place: 'arxiv', state: 'done' }).length);
  for (const bad of [null, 'x', [], 1]) assert.deepEqual(noahDeepResultProblems(bad), ['結果の形が違います。']);
});

void test('noahDeepSleep: 何もしなければ ms の後に終わる。途中で止めると、すぐ断る。初めから止まっている signal は、すぐ断る。たずね役に渡しても 8 秒の時計が残らない', async () => {
  const started = Date.now();
  await noahDeepSleep(5);
  assert.ok(Date.now() - started >= 4, '5 ミリ秒の後に終わる');
  const controller = new AbortController();
  const long = noahDeepSleep(60_000, controller.signal);
  controller.abort();
  await assert.rejects(long, Error);
  const stopped = new AbortController();
  stopped.abort();
  await assert.rejects(noahDeepSleep(60_000, stopped.signal), Error);
  // 本物の待ちで 1 回たずねて、すぐ終える。8 秒の時計が残っていれば、試験は 8 秒待ってから終わる。
  const runner = noahDeepRunner({ fetch: async () => json(fixture('kokkai-speech.json')), now: Date.now, sleep: noahDeepSleep });
  assert.equal((await runner.ask('kokkai', JA('少子化'))).state, 'found');
});

void test('本人が足した場所へ、Noah が通信した数は 0（たずね役は断り、届き方の表にも出ない）', async () => {
  const own = noahDeepOwnPlace({ name: '町の図書館', url: 'https://lib.example.jp/?q={q}' });
  assert.equal(own.ok, true);
  const { env, state } = fakeEnv({ answer: () => json('{}') });
  const runner = noahDeepRunner(env);
  for (const id of [own.place.name, own.place.host, own.place.door, own.place]) assert.equal((await runner.ask(id, JA('少子化'))).reason, 'blocked');
  // 足した場所の host へ送ろうとする接続口があっても、決まった相手でないので止まる。
  const rogue = { kokkai: { ...NOAH_DEEP_CONNECTORS.kokkai, run: (words, get) => get(own.place.door.replace('{q}', 'x'), 'application/json') } };
  assert.equal((await noahDeepRunner(env, rogue).ask('kokkai', JA('少子化'))).reason, 'blocked');
  assert.equal(state.calls.length, 0);
  assert.ok(noahDeepPlan(JA('少子化')).every((row) => row.place.name !== own.place.name));
  // 画面でも、足した場所はリンク（本人が押した時だけ開く）だけで、たずね役・fetch・自動で開く処理に渡さない。
  const screen = readFileSync(new URL('../components/noah-deep-bridge.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(screen, /window\.open|\.ask\([^)]*own/u);
  assert.equal(screen.match(/noahDeepOwnDoorUrl\(/gu).length, 1);
});

void test('検索の頁を開くボタンの近くに、相手の場所とブラウザの履歴に残る事を書く（一覧の場所・自分の場所・失敗の後のリンク）', () => {
  const screen = readFileSync(new URL('../components/noah-deep-bridge.tsx', import.meta.url), 'utf8');
  assert.ok(screen.includes('探した言葉は、相手の場所と、このブラウザの履歴には残ります。Noah には残りません'));
  for (const link of ['href={row.doorUrl}', 'href={noahDeepSearchHref(row.place, run.terms)}', 'href={href}']) {
    const at = screen.indexOf(link);
    assert.ok(at > 0, link);
    assert.ok(screen.slice(at, screen.indexOf('</li>', at)).includes('<OpenNote />'), link);
  }
});

void test('探した言葉を Noah の URL・置き場に残さず、サインインの有る無しで押せる物を変えない（R-noah-deep-03・04・07）', () => {
  const screen = readFileSync(new URL('../components/noah-deep-bridge.tsx', import.meta.url), 'utf8');
  // 置き場へ書くのは、本人が足した場所の名前と URL の形（noahDeepOwnSave）だけ。Noah の頁へ移る時に、言葉を載せない。
  assert.doesNotMatch(screen, /setItem\(|document\.cookie|history\.(?:push|replace)State|indexedDB/u);
  assert.deepEqual([...screen.matchAll(/router\.\w+\(([^)]*)\)/gu)].map((match) => match[1]), ['EVE_CREATE_HREF']);
  // 本人・会員・契約を見る分かれ道が無い。
  assert.doesNotMatch(screen, /owner-intent|ownerScope|signedIn|useSession|membership|subscription|\/api\//u);
});
