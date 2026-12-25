// 設定（NOAH_AKIRA・NOAH_TEIKIBIN）が閉じていて、寄港日の種も控えの表も無い本番と同じ形の台（W-noah-port-day-1）。
// 記録は SQL で直接書く（どの版のコードでも同じ記録になる）。port-day-closed.json は、この台を main（def72f5b7）のコードで動かした返事。
import { akiraFixture, REVIEWER } from './akira.mjs';
import { teikibinFixture } from './teikibin.mjs';

const AT = Date.UTC(2026, 11, 5, 3);
const DAY = 86_400_000;

export async function closedReplies(t, { akira, teikibin }) {
  const a = akiraFixture(t, { portDaySeed: null, portDayTable: false });
  const statement = a.sql.prepare(`INSERT INTO noah_akira_statements (id, realm, owner_id, cause, month, line_count, total_minor, offset_minor, collect_minor, state, due_at, attempts, digest, created_at)
    VALUES (?, 'test', ?, ?, ?, 1, 1200, 0, 1200, 'open', ?, 0, ?, ?)`);
  // 期限は、main が書いた形（12 月 24 日から 14 日）と、この枝の仮の期限と同じ数（12 月 25 日・1 月 25 日から 14 日）。
  statement.run('00000000-0000-4000-8000-0000000000a1', REVIEWER, 'month', '2026-11', Date.UTC(2026, 11, 24) + 14 * DAY, 'a'.repeat(64), AT);
  statement.run('00000000-0000-4000-8000-0000000000a2', 'user-2', 'month', '2026-11', Date.UTC(2026, 11, 25) + 14 * DAY, 'b'.repeat(64), AT);
  statement.run('00000000-0000-4000-8000-0000000000a3', 'user-3', 'threshold', null, Date.UTC(2027, 0, 25) + 14 * DAY, 'c'.repeat(64), AT);
  a.sql.prepare(`INSERT INTO noah_akira_payouts (id, realm, owner_id, month, amount_minor, cost_share_minor, net_minor, rail, destination_ref, state, attempt, consent_terms, created_at)
    VALUES ('00000000-0000-4000-8000-0000000000b1', 'test', 'maker-1', '2026-11', 5000, 0, 5000, 'bank_manual', NULL, 'pending', 1, NULL, ?)`).run(AT);
  const k = teikibinFixture(t, { open: true, portDaySeed: null, portDayTable: false });
  await k.member('alice');
  await k.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 4000, source: 'noah', reference: 'n-11' });
  await k.close('2026-11', { dividend: 10_000 });
  const who = (request) => { const user = request.headers.get('x-test-user'); if (!user) throw Error('UNAUTHORIZED'); return user; };
  const shared = { authenticate: async (request) => who(request), reviewers: [REVIEWER] };
  const apis = {
    akira: akira({ ...a.deps, ...shared, flags: { open: false, realm: 'test', merchant: null }, stripe: null }),
    teikibin: teikibin({ ...k.deps, ...shared, flags: { ...k.flags, open: false } }),
  };
  const replies = [];
  for (const [name, query, users] of [
    ['akira', '', [REVIEWER, 'user-2', null]], ['akira', '?export=2026-11', [REVIEWER, 'user-2']], ['akira', '?payouts=2026-11', [REVIEWER]],
    ['akira', '?statements=2026-11', [REVIEWER]], ['akira', '?statement=00000000-0000-4000-8000-0000000000a1', [REVIEWER]],
    ['teikibin', '', [REVIEWER, 'alice', null]], ['teikibin', '?export=2026-11', [REVIEWER, 'alice']], ['teikibin', '?payouts=2026-11', [REVIEWER]],
  ]) for (const user of users) {
    const response = await apis[name](new Request(`https://noah.test/api/noah/${String(name)}${String(query)}`, { headers: user ? { 'x-test-user': user } : {} }));
    replies.push({ name, query, user, status: response.status, type: response.headers.get('content-type'), body: Buffer.from(await response.arrayBuffer()).toString('utf8') });
  }
  return replies;
}
