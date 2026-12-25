// 「送った」の印の表（drizzle/0144_noah_teikibin_sent.sql）が無い時と、設定（NOAH_TEIKIBIN）が閉じている時に、
// 今ある口（運営の全体・人ごとの結果・振込の表・振込済み・保留）の返事を、文字のまま取る台（W-noah-distribution-5）。
// teikibin-sent-closed.json は、この台を、印の表を足す前の main（e11428114）のコードで動かした返事。
import { createNoahTeikibinApi } from '../../../lib/noah-teikibin-api.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../../../lib/owner-intent.ts';
import { REVIEWER, teikibinFixture } from './teikibin.mjs';

/** 印の表を足す前の migration（今の本番と同じ）。 */
export const TEIKIBIN_LEGACY_MIGRATIONS = ['0055_noah_teikibin.sql', '0071_noah_teikibin_consents.sql', '0102_noah_income_evidence.sql'];
/** 試験の種の、2026 年 12 月の寄港日が開く時刻（tests/fixtures/noah/port-day.mjs）。 */
export const SENT_PORT_DAY = Date.UTC(2026, 11, 24);

/**
 * 同じ記録・同じ操作の列を動かして、返事を順に返す。
 * - open: false は、今の本番（設定が閉じていて、寄港日の種も控えの表も無い）。true は、設定を開けて、寄港日の中。
 * - migrations: 流す migration（印の表が無い台を作る時は TEIKIBIN_LEGACY_MIGRATIONS）。
 * - odd: 前の決まり（3〜120 文字なら何でもよい）でだけ通る振込の番号の操作を入れるか。
 */
export async function sentClosedReplies(t, { open, migrations, odd = true }) {
  const f = teikibinFixture(t, open ? { migrations } : { migrations, portDaySeed: null, portDayTable: false });
  const codes = {};
  for (const name of ['alice', 'bob', 'carol']) codes[name] = await f.member(name);
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 6000, source: 'noah', reference: 'n-11' });
  await f.close('2026-11', { dividend: 10_000 });
  if (open) f.goto(SENT_PORT_DAY);
  const api = createNoahTeikibinApi({
    ...f.deps,
    authenticate: async (request) => {
      const user = request.headers.get('x-test-user');
      if (!user) throw Error('UNAUTHORIZED');
      return user;
    },
    reviewers: [REVIEWER],
    flags: { ...f.flags, open },
  });
  const replies = [];
  async function ask(step, user, query, body) {
    const headers = user ? { 'x-test-user': user } : {};
    const init = { headers };
    if (body) {
      Object.assign(headers, { origin: 'https://noah.test', 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(user) });
      Object.assign(init, { method: 'POST', body: JSON.stringify(body) });
    }
    const response = await api(new Request(`https://noah.test/api/noah/teikibin${String(query)}`, init));
    replies.push({ step, status: response.status, type: response.headers.get('content-type'), body: Buffer.from(await response.arrayBuffer()).toString('utf8') });
  }
  const line = (action, name, extra = {}) => ({ action, month: '2026-11', code: codes[name], ...extra });
  await ask('state', REVIEWER, '?state=1&target=150000');
  await ask('payouts', REVIEWER, '?payouts=2026-11');
  await ask('export', REVIEWER, '?export=2026-11');
  await ask('paid', REVIEWER, '', line('paid', 'alice', { payoutRef: 'gmo-0001' }));
  await ask('paid-again', REVIEWER, '', line('paid', 'alice', { payoutRef: 'gmo-0001' }));
  await ask('paid-other-number', REVIEWER, '', line('paid', 'alice', { payoutRef: 'gmo-0009' }));
  await ask('paid-used-number', REVIEWER, '', line('paid', 'bob', { payoutRef: 'gmo-0001' }));
  await ask('paid-akira-number', REVIEWER, '', line('paid', 'bob', { payoutRef: 'akira:2026-11:x' }));
  await ask('hold', REVIEWER, '', line('hold', 'carol'));
  await ask('paid-held', REVIEWER, '', line('paid', 'carol', { payoutRef: 'gmo-0003' }));
  await ask('release', REVIEWER, '', line('release', 'carol'));
  if (odd) await ask('paid-old-number-rule', REVIEWER, '', line('paid', 'bob', { payoutRef: '12 月の振込 その 2' }));
  await ask('payouts-after', REVIEWER, '?payouts=2026-11');
  await ask('export-after', REVIEWER, '?export=2026-11');
  await ask('state-after', REVIEWER, '?state=1&target=150000');
  await ask('month', REVIEWER, '?month=2026-11');
  await ask('mine-reviewer', REVIEWER, '');
  await ask('mine-alice', 'alice', '');
  await ask('mine-bob', 'bob', '');
  await ask('mine-nobody', null, '');
  await ask('paid-not-reviewer', 'alice', '', line('paid', 'carol', { payoutRef: 'gmo-0004' }));
  return replies;
}
