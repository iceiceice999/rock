// 仮の OK の、取り消しの競り合い（審議 noah-proxy の W-noah-proxy-6。作業票 332 への足し）。
// 外から見える返事・知らせの数・DB の行で確かめる。基本の動きは noah-bunshin-provisional.test.mjs にある。
import assert from 'node:assert/strict';
import test from 'node:test';
import { NOAH_BUNSHIN_MESSAGES } from '../lib/noah-i18n-bunshin.ts';
import { bunshinWorld, DAY, OTHER, OWNER } from './fixtures/noah/bunshin.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const statement = '一覧の見出しは短い方が読みやすいと思う';
const question = '一覧の見出しを短い方に直していい？';
const undo = '見出しを元に戻す';
const match = (options = {}) => ({ topic: 'work', reversible: 'yes', covers: 'part', supports: [{ n: 1, quote: statement }], against: [], ...options });
const check = { checks: [{ n: 1, says: 'allow' }] };

async function post(w, actor, payload, status = 200) {
  const reply = await w.postAs(actor, payload);
  assert.equal(reply.status, status, JSON.stringify(reply.body));
  return reply.body;
}

/** 仮の OK を 1 件出した所まで進める。row は、その時に本人の画面が持っている行。 */
async function provisional(t) {
  const w = bunshinWorld(t, { answerOpen: true, provisionalOpen: true });
  const { me } = await post(w, OWNER, { action: 'create', consent: true });
  await post(w, OWNER, { action: 'settings', revision: me.revision, answerDecided: true, answerProvisional: true });
  const { inviteCode } = await post(w, OWNER, { action: 'invite', label: '聞く人' });
  const { pairs: [{ id: pair }] } = await post(w, OTHER, { action: 'accept', code: inviteCode, label: '本人' });
  await post(w, OWNER, { action: 'ingest', kind: 'typed', body: statement, givenKind: 'preference', audience: [pair], consent: true });
  w.sql.prepare("INSERT INTO noah_bunshin_gates (owner_id,topic,decided_open,provisional_open,updated_at) VALUES (?,'work',1,1,?)").run(OWNER, w.now());
  w.replies.push(match(), check);
  await ask(w, pair);
  const [row] = (await w.getAs(OWNER)).body.me.provisionals;
  assert.equal(row.state, 'provisional');
  return { w, pair, row };
}

async function ask(w, pairId) {
  const { asked: { id } } = await post(w, OTHER, { action: 'ask', pairId, topic: 'work', question, undo, reversible: true });
  return (await w.getAs(OTHER)).body.asked.find((row) => row.id === id);
}
const seen = (w, row) => post(w, OWNER, { action: 'seen', questionIds: [row.id] });
const verdict = (w, row, value = 'no') =>
  w.postAs(OWNER, { action: 'verdict', questionId: row.id, revision: row.revision, verdict: value, note: '戻してください' });
const stored = (w, row) => w.rows('questions').find(({ id }) => id === row.id);
const noticed = (w, kind, row) => w.notices.filter(({ source }) => source === `bunshin-${kind}:${row.id}`);

async function assertRevokedOnce(w, row, message) {
  const { state, undo_state, owner_verdict, outcome } = stored(w, row);
  assert.deepEqual({ state, undo_state, owner_verdict, outcome },
    { state: 'revoked', undo_state: 'needed', owner_verdict: 'no', outcome: 'miss' }, message);
  assert.deepEqual(noticed(w, 'revoked', row), [{ who: OTHER, source: 'bunshin-revoked:' + row.id }], message);
  assert.equal(w.rows('sources').filter(({ kind }) => kind === 'answer').length, 1, message);
  const view = (await w.getAs(OTHER)).body.asked.find(({ id }) => id === row.id);
  assert.deepEqual([view.state, view.undoState, view.undo, view.ownerNote, view.answer.reasonText],
    ['revoked', 'needed', undo, '戻してください', '仮の OK が取り消されました。'], message);
}

void test('a revocation wins over a simultaneous timeout in either order around the deadline', async (t) => {
  const timeouts = {
    tick: (w) => w.service.tick(),
    'owner GET': (w) => w.getAs(OWNER),
    'asker GET': (w) => w.getAs(OTHER),
  };
  for (const [name, timeout] of Object.entries(timeouts)) for (const offset of [-1, 0, 1]) {
    for (const viewed of [true, false]) for (const revokeFirst of [true, false]) {
      const message = JSON.stringify({ name, offset, viewed, revokeFirst });
      const { w, row } = await provisional(t);
      if (viewed) await seen(w, row);
      w.advance(row.revokeUntil + offset - w.now());
      const work = [() => verdict(w, row), () => timeout(w)];
      const results = await Promise.all((revokeFirst ? work : work.reverse()).map((run) => run()));
      const reply = results[revokeFirst ? 0 : 1];
      assert.equal(reply.status, 200, message + JSON.stringify(reply.body));
      await assertRevokedOnce(w, row, message);
      await w.service.tick();
      await assertRevokedOnce(w, row, message);
    }
  }
});

void test('a timeout that lands before or in the middle of the revocation cannot discard it', async (t) => {
  for (const middle of [false, true]) for (const viewed of [true, false]) {
    const message = JSON.stringify({ middle, viewed });
    const { w, row } = await provisional(t);
    if (viewed) await seen(w, row);
    w.advance(row.revokeUntil - w.now());
    let settled;
    const timeout = async () => { await w.service.tick(); settled = stored(w, row).state; };
    if (middle) {
      // 取り消しが行を読んだ後、書く前に、時間切れを確定させる。
      const seal = w.cipher.seal.bind(w.cipher);
      w.cipher.seal = async (owner, name, value) => {
        if (name === 'note:' + row.id && !settled) await timeout();
        return seal(owner, name, value);
      };
    } else await timeout();
    const reply = await verdict(w, row);
    assert.equal(settled, viewed ? 'settled' : 'unseen', message);
    assert.equal(reply.status, 200, message + JSON.stringify(reply.body));
    await assertRevokedOnce(w, row, message);
  }
});

void test('a screen from before the timeout can only revoke, never confirm or override a later answer', async (t) => {
  const late = await provisional(t);
  late.w.advance(DAY);
  await late.w.service.tick();
  assert.equal((await verdict(late.w, late.row, 'ok')).status, 409);
  assert.equal(stored(late.w, late.row).state, 'unseen');
  assert.equal((await verdict(late.w, { ...late.row, revision: late.row.revision - 1 })).status, 409);
  assert.equal((await verdict(late.w, { ...late.row, revision: late.row.revision + 2 })).status, 409);
  assert.equal(stored(late.w, late.row).state, 'unseen');

  const { w, row } = await provisional(t);
  assert.equal((await verdict(w, row, 'ok')).status, 200);
  assert.equal((await verdict(w, row)).status, 409);
  assert.equal(stored(w, row).state, 'confirmed');
  assert.equal(noticed(w, 'revoked', row).length, 0);
});

void test('pressing revoke twice changes the record and notifies the asker only once', async (t) => {
  for (const together of [false, true]) for (const expired of [false, true]) {
    const message = JSON.stringify({ together, expired });
    const { w, row } = await provisional(t);
    if (expired) w.advance(DAY);
    const before = w.rows('owners')[0].revision;
    const replies = together ? await Promise.all([verdict(w, row), verdict(w, row)]) : [await verdict(w, row), await verdict(w, row)];
    assert.deepEqual(replies.map(({ status }) => status).sort((a, b) => a - b), [200, 409], message);
    await assertRevokedOnce(w, row, message);
    assert.equal(w.rows('owners')[0].revision, before + 1, message);
    // 新しい画面からもう 1 回押しても、変わらない。
    const after = stored(w, row);
    assert.equal((await verdict(w, after)).status, 409, message);
    assert.deepEqual(stored(w, row), after, message);
    await assertRevokedOnce(w, row, message);
  }
});

void test('asking again after a late revocation never calls the model within seven days and then answers no', async (t) => {
  const { w, pair, row } = await provisional(t);
  w.advance(DAY);
  await w.service.tick();
  assert.equal((await verdict(w, row)).status, 200);
  const calls = w.prompts.length;
  const again = await ask(w, pair);
  assert.deepEqual([again.id, again.state, again.ownerVerdict], [row.id, 'revoked', 'no']);
  assert.equal(w.prompts.length, calls);
  assert.equal(w.rows('questions').length, 1);

  w.advance(8 * DAY);
  w.replies.push(({ user }) => {
    const line = user.split('\n').find((item) => item.includes('本人は『だめ』'));
    return match({ covers: 'all', supports: [], against: [{ n: Number(line?.split('（')[0]), quote: question }] });
  }, { checks: [{ n: 1, says: 'forbid' }] });
  const fresh = await ask(w, pair);
  assert.notEqual(fresh.id, row.id);
  assert.deepEqual([fresh.state, fresh.answer.value, fresh.answer.reasonText], ['given', 'no', '前に決めた事です: だめ。']);
});

void test('an unseen provisional OK never becomes an approval however long the owner stays silent', async (t) => {
  const { w, pair, row } = await provisional(t);
  const unseenText = '本人は、まだ見ていません。これ以上進めず、本人に直接聞いてください。';
  for (const wait of [DAY, 1, 5 * DAY]) {
    w.advance(wait);
    await w.service.tick();
    const { body } = await w.getAs(OTHER);
    const [view] = body.asked;
    assert.deepEqual([view.state, view.ownerVerdict, view.ownerNote, view.answer.kind, view.answer.value, view.answer.reasonText],
      ['unseen', null, null, 'provisional', null, unseenText]);
    const page = screen({ now: w.now(), fetch: () => ({ body }) }).mount('components/noah-bunshin-inbox.tsx');
    await page.tick(0);
    const card = page.find('li').find((node) => node.props['data-bunshin-asked'] === row.id);
    assert.ok(page.text(card).includes(unseenText));
    assert.equal(page.nodes(card).filter((node) => Object.hasOwn(node.props, 'data-bunshin-approved')).length, 0);
    assert.doesNotMatch(page.text(card), /承認|確定|本人が OK/);
  }
  const { owner_verdict, outcome, verdict_at } = stored(w, row);
  assert.deepEqual([owner_verdict, outcome, verdict_at], [null, null, null]);
  assert.equal(w.rows('sources').filter(({ kind }) => kind === 'answer').length, 0);
  assert.deepEqual(noticed(w, 'unseen', row), [{ who: OTHER, source: 'bunshin-unseen:' + row.id }]);
  assert.equal(noticed(w, 'answer', row).length, 0);
  // 後から見ても、同じ事を聞き直しても、承認には変わらない。
  await seen(w, row);
  await w.service.tick();
  assert.equal((await ask(w, pair)).state, 'unseen');
  assert.equal((await w.getAs(OWNER)).body.me.rates.find(({ topic }) => topic === 'work').provisional.samples, 0);
});

void test('every language says a silent timeout is not an approval', () => {
  const negated = [/not the owner’s approval/, /不是本人的批准/, /본인의 승인이 아닙니다/, /No es la aprobación/, /ليست موافقة المالك/];
  const approval = [/approv|\bOK\b|confirm/i, /批准|OK|确认|確定/, /승인|OK|확정/, /aprob|\bOK\b|confirm/i, /موافق/];
  const settled = NOAH_BUNSHIN_MESSAGES['取り消されませんでした。本人の承認ではありません。'];
  const unseen = NOAH_BUNSHIN_MESSAGES['本人は、まだ見ていません。これ以上進めず、本人に直接聞いてください。'];
  for (let i = 0; i < negated.length; i++) {
    assert.match(settled[i], negated[i]);
    assert.doesNotMatch(unseen[i], approval[i]);
  }
});
