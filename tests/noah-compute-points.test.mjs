import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPointsLedger,
  newGiftCode,
  readGiftCode,
} from '../lib/noah-compute-points.ts';
import {
  jstMonthEnd,
  jstMonthStart,
  readPoolConfig,
  POOL_SYSTEM,
} from '../lib/noah-compute-pool-config.ts';
import { owners, poolConfig, poolFixture } from './fixtures/noah/compute-pool.mjs';

const DAY = 86_400_000;
const id = () => crypto.randomUUID();
async function setup(t, overrides) {
  const f = poolFixture(t);
  const ledger = createPointsLedger(f.db, poolConfig(overrides));
  const [alice, bob, carol] = await owners(['alice', 'bob', 'carol']);
  const base = (owner, amount, days = 40, ref = id()) =>
    ledger.grant({
      owner,
      amount,
      source: 'base',
      ref,
      giftable: true,
      expiresAt: f.time() + days * DAY,
      now: f.time(),
    });
  const total = async (owner) => (await ledger.balance(owner, f.time())).total;
  const fails = (promise, status) =>
    assert.rejects(promise, (error) => {
      assert.equal(error.status, status, error.message);
      return true;
    });
  return { f, ledger, alice, bob, carol, base, total, fails };
}

void test('the pool stays closed unless it is switched on with valid settings', async () => {
  const [alice] = await owners(['alice']);
  assert.equal(readPoolConfig({}), null);
  assert.equal(readPoolConfig({ NOAH_COMPUTE_POOL: 'true' }), null);
  assert.equal(
    readPoolConfig({ NOAH_COMPUTE_POOL: 'on', NOAH_COMPUTE_POOL_COHORT: 'A b' }),
    null,
  );
  assert.equal(
    readPoolConfig({
      NOAH_COMPUTE_POOL: 'on',
      NOAH_COMPUTE_POOL_STARTER_POINTS: '-1',
    }),
    null,
  );
  assert.equal(
    readPoolConfig({
      NOAH_COMPUTE_POOL: 'on',
      NOAH_COMPUTE_POOL_OWNER_SCOPES: 'not-a-scope',
    }),
    null,
  );
  const open = readPoolConfig({
    NOAH_COMPUTE_POOL: 'on',
    NOAH_COMPUTE_POOL_OWNER_SCOPES: alice,
    NOAH_COMPUTE_POOL_STARTER_POINTS: '100',
    NOAH_COMPUTE_POOL_MONTHLY_POINTS: '3000',
  });
  assert.equal(open.cohort, 'main');
  assert.deepEqual(open.owners, [alice]);
  assert.equal(open.starterPoints, 100);
  assert.equal(open.monthlyPoints, 3000);
  // No money or launch number is decided by default.
  const bare = readPoolConfig({ NOAH_COMPUTE_POOL: 'on' });
  assert.equal(bare.starterPoints, 0);
  assert.equal(bare.monthlyPoints, 0);
});

void test('the business month follows the Japan calendar', () => {
  const lateUtc = Date.UTC(2026, 10, 30, 16); // 1 Dec 01:00 in Japan
  assert.equal(jstMonthStart(lateUtc), Date.UTC(2026, 10, 30, 15));
  assert.equal(jstMonthEnd(lateUtc), Date.UTC(2026, 11, 31, 15));
  assert.equal(jstMonthEnd(lateUtc, 1), Date.UTC(2027, 0, 31, 15));
});

void test('a grant with the same number is recorded once', async (t) => {
  const { f, ledger, alice, base, total } = await setup(t);
  assert.equal(await base(alice, 300, 40, 'base:2026-11'), true);
  assert.equal(await base(alice, 300, 40, 'base:2026-11'), false);
  assert.equal(await total(alice), 300);
  assert.equal(await base(alice, 0), false);
  const audit = await ledger.audit();
  assert.deepEqual(
    [audit.balanced, audit.issued, audit.remaining],
    [true, 300, 300],
  );
  assert.equal((await ledger.history(alice))[0].kind, 'grant');
  assert.equal(f.sql.prepare('SELECT count(*) n FROM noah_compute_point_lots').get().n, 1);
});

void test('a gift moves spare points to another person once, and cannot be passed on', async (t) => {
  const { f, ledger, alice, bob, carol, base, total, fails } = await setup(t);
  await base(alice, 500);
  const request = id();
  const gift = await ledger.giftCreate(alice, 200, request, f.time());
  assert.match(gift.code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
  assert.equal(await total(alice), 300);
  // The points wait in escrow: nobody can spend them until the code is used.
  assert.equal(await total(bob), 0);
  // The same request number repeats nothing, and cannot change the amount.
  const replay = await ledger.giftCreate(alice, 200, request, f.time());
  assert.deepEqual([replay.giftId, replay.code], [gift.giftId, null]);
  assert.equal(await total(alice), 300);
  await fails(ledger.giftCreate(alice, 100, request, f.time()), 409);

  await fails(ledger.giftRedeem(alice, gift.code, f.time()), 409);
  await fails(ledger.giftRedeem(bob, 'AAAA-AAAA-AAAA-AAAA', f.time()), 404);
  await fails(ledger.giftRedeem(bob, 'not a code', f.time()), 400);
  // Lower case, spaces and look-alike letters still read as the same code.
  const typed = gift.code.toLowerCase().replaceAll('-', ' ').replaceAll('1', 'l');
  const received = await ledger.giftRedeem(bob, typed, f.time());
  assert.deepEqual(
    [received.amount, received.already, received.expiresAt],
    [200, false, jstMonthEnd(f.time(), 1)],
  );
  assert.equal(await total(bob), 200);
  assert.equal((await ledger.giftRedeem(bob, gift.code, f.time())).already, true);
  assert.equal(await total(bob), 200);
  await fails(ledger.giftRedeem(carol, gift.code, f.time()), 410);
  await fails(ledger.giftReturn(alice, gift.giftId, f.time()), 409);

  // Received points are for use, not for passing on or for the tank.
  assert.equal((await ledger.balance(bob, f.time())).giftable, 0);
  await fails(ledger.giftCreate(bob, 50, id(), f.time()), 409);
  await fails(ledger.tankDeposit(bob, 50, id(), f.time()), 409);
  // They expire at the end of the next month.
  f.advance(jstMonthEnd(f.time(), 1) - f.time());
  assert.equal(await total(bob), 0);
  assert.equal(await ledger.expire(bob, f.time()), 200);
  assert.equal(await ledger.expire(bob, f.time()), 0);
  const audit = await ledger.audit();
  assert.deepEqual([audit.balanced, audit.issued, audit.destroyed], [true, 500, 200]);
});

void test('gift limits: size, monthly cap, and only giftable origins', async (t) => {
  const { f, ledger, alice, bob, base, total, fails } = await setup(t, {
    giftMonthlyCap: 250,
  });
  await base(alice, 1000);
  await ledger.grant({
    owner: bob,
    amount: 100,
    source: 'starter',
    ref: 'starter',
    giftable: false,
    expiresAt: f.time() + 60 * DAY,
    now: f.time(),
  });
  await fails(ledger.giftCreate(bob, 50, id(), f.time()), 409);
  for (const bad of [9, 1001, 10.5, -10, '100', NaN])
    await fails(ledger.giftCreate(alice, bad, id(), f.time()), 400);
  await ledger.giftCreate(alice, 200, id(), f.time());
  await fails(ledger.giftCreate(alice, 60, id(), f.time()), 429);
  const small = await ledger.giftCreate(alice, 50, id(), f.time());
  // A cancelled gift frees its share of the monthly cap.
  await ledger.giftReturn(alice, small.giftId, f.time());
  await ledger.giftCreate(alice, 50, id(), f.time());
  assert.equal(await total(alice), 750);
  // A new month has a new cap.
  f.advance(jstMonthEnd(f.time()) - f.time());
  await ledger.giftCreate(alice, 250, id(), f.time());
  assert.equal((await ledger.audit()).balanced, true);
});

void test('a cancelled or expired gift returns to the lots it came from', async (t) => {
  const { f, ledger, alice, bob, base, total, fails } = await setup(t);
  await base(alice, 100, 2); // expires in 2 days
  await base(alice, 100, 40);
  const gift = await ledger.giftCreate(alice, 150, id(), f.time());
  // The lot that expires first was used first.
  assert.deepEqual(
    f.sql
      .prepare(
        "SELECT remaining FROM noah_compute_point_lots WHERE source='base' ORDER BY expires_at",
      )
      .all()
      .map((row) => row.remaining),
    [0, 50],
  );
  assert.equal((await ledger.gifts(alice))[0].status, 'open');
  await fails(ledger.giftReturn(bob, gift.giftId, f.time()), 404);
  assert.deepEqual(await ledger.giftReturn(alice, gift.giftId, f.time()), {
    ok: true,
    amount: 150,
  });
  assert.deepEqual(await ledger.giftReturn(alice, gift.giftId, f.time()), {
    ok: true,
    amount: 150,
  });
  assert.equal(await total(alice), 200);
  await fails(ledger.giftRedeem(bob, gift.code, f.time()), 410);

  // An unused code expires after 3 days and the points go back on their own.
  const second = await ledger.giftCreate(alice, 150, id(), f.time());
  await fails(ledger.giftReturn(null, second.giftId, f.time()), 409);
  f.advance(3 * DAY);
  await fails(ledger.giftRedeem(bob, second.code, f.time()), 410);
  assert.equal(await ledger.returnExpiredGifts(f.time()), 1);
  assert.equal(await ledger.returnExpiredGifts(f.time()), 0);
  // The 2-day lot expired while the gift waited: holding a gift cannot extend an expiry.
  assert.equal(await total(alice), 100);
  assert.equal(await ledger.expire(alice, f.time()), 100);
  const audit = await ledger.audit();
  assert.deepEqual([audit.balanced, audit.remaining], [true, 100]);
});

void test('the shared tank: anyone adds spare points, people who run low take some out', async (t) => {
  const { f, ledger, alice, bob, carol, base, total, fails } = await setup(t, {
    tankMonthlyCap: 120,
    tankNeedBelow: 100,
  });
  await base(alice, 1000);
  await base(carol, 500);
  const request = id();
  await ledger.tankDeposit(alice, 300, request, f.time());
  await ledger.tankDeposit(alice, 300, request, f.time());
  assert.equal(await total(alice), 700);
  assert.equal((await ledger.tank(bob, f.time())).stock, 300);
  await fails(ledger.tankDeposit(alice, 5, id(), f.time()), 400);
  await fails(ledger.tankDeposit(alice, 800, id(), f.time()), 409);

  // Carol has plenty of her own: the tank is for people who run low.
  await fails(ledger.tankWithdraw(carol, 50, id(), f.time()), 409);
  const take = id();
  await ledger.tankWithdraw(bob, 80, take, f.time());
  await ledger.tankWithdraw(bob, 80, take, f.time());
  assert.equal(await total(bob), 80);
  assert.deepEqual(
    [(await ledger.tank(bob, f.time())).stock, (await ledger.tank(bob, f.time())).withdrawnThisMonth],
    [220, 80],
  );
  await fails(ledger.tankWithdraw(bob, 50, id(), f.time()), 429); // monthly cap 120
  await ledger.tankWithdraw(bob, 15, id(), f.time());
  assert.equal(await total(bob), 95);
  // Tank points cannot be sent on.
  await fails(ledger.giftCreate(bob, 50, id(), f.time()), 409);
  // An empty tank gives nothing.
  const dave = (await owners(['dave']))[0];
  f.sql
    .prepare('UPDATE noah_compute_point_lots SET expires_at=? WHERE owner_scope=?')
    .run(f.time() + 400 * DAY, POOL_SYSTEM.tank);
  await ledger.tankWithdraw(dave, 100, id(), f.time());
  await ledger.tankWithdraw((await owners(['erin']))[0], 105, id(), f.time());
  await fails(ledger.tankWithdraw((await owners(['frank']))[0], 10, id(), f.time()), 409);
  assert.equal((await ledger.audit()).balanced, true);
});

void test('parallel requests never spend the same points twice', async (t) => {
  const { f, ledger, alice, base, total } = await setup(t, {
    giftMonthlyCap: 100_000,
  });
  await base(alice, 500);
  const results = await Promise.allSettled(
    Array.from({ length: 12 }, () =>
      ledger.giftCreate(alice, 100, id(), f.time()),
    ),
  );
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 5);
  assert.equal(await total(alice), 0);
  const audit = await ledger.audit();
  assert.deepEqual([audit.balanced, audit.remaining], [true, 500]);
});

void test('random operations keep the ledger balanced', async (t) => {
  const { f, ledger, base, fails } = await setup(t, {
    giftMonthlyCap: 100_000,
    tankMonthlyCap: 500,
  });
  const people = await owners(['a', 'b', 'c', 'd', 'e', 'f']);
  // A small fixed generator makes a failure repeatable.
  let seed = 20261204;
  const random = (n) => {
    // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) % n;
  };
  const codes = [];
  let issued = 0;
  for (let step = 0; step < 400; step++) {
    const who = people[random(people.length)];
    const amount = 10 + random(190);
    const action = random(8);
    try {
      if (action === 0) {
        if (await base(who, amount, 1 + random(50))) issued += amount;
      } else if (action === 1) {
        const gift = await ledger.giftCreate(who, amount, id(), f.time());
        codes.push({ ...gift, sender: who });
      } else if (action === 2 && codes.length) {
        const gift = codes.splice(random(codes.length), 1)[0];
        await ledger.giftRedeem(people[random(people.length)], gift.code, f.time());
      } else if (action === 3 && codes.length) {
        const gift = codes.splice(random(codes.length), 1)[0];
        await ledger.giftReturn(gift.sender, gift.giftId, f.time());
      } else if (action === 4) {
        await ledger.tankDeposit(who, amount, id(), f.time());
      } else if (action === 5) {
        await ledger.tankWithdraw(who, 10 + random(90), id(), f.time());
      } else if (action === 6) {
        await ledger.expire(who, f.time());
        await ledger.returnExpiredGifts(f.time());
      } else {
        f.advance(random(3) * DAY);
      }
    } catch (error) {
      // Refused operations (not enough points, caps, own or used codes) must change nothing.
      assert.ok([400, 404, 409, 410, 429].includes(error.status), error.message);
    }
    if (step % 25 === 0) {
      const audit = await ledger.audit();
      assert.equal(audit.balanced, true, `step ${step}: ${JSON.stringify(audit)}`);
      assert.equal(audit.issued, issued);
    }
  }
  assert.equal(
    f.sql.prepare('SELECT count(*) n FROM noah_compute_point_lots WHERE remaining<0 OR remaining>amount').get().n,
    0,
  );
  const audit = await ledger.audit();
  assert.equal(audit.balanced, true, JSON.stringify(audit));
  assert.ok(audit.issued > 0 && audit.destroyed > 0);
  await fails(ledger.giftCreate(people[0], 10_000, id(), f.time()), 400);
});

void test('gift codes are unguessable and tolerant of typing', () => {
  const seen = new Set(Array.from({ length: 500 }, newGiftCode));
  assert.equal(seen.size, 500);
  const code = [...seen][0];
  assert.equal(readGiftCode(code).length, 16);
  assert.equal(readGiftCode(' ' + code.toLowerCase() + ' '), readGiftCode(code));
  assert.equal(readGiftCode('OIL0-0000-0000-0000'), '0110000000000000');
  for (const bad of ['', 'U'.repeat(16), '0'.repeat(15), 42, null, 'x'.repeat(100)])
    assert.equal(readGiftCode(bad), null);
});

void test('"drain" keeps the books running but takes no new work', () => {
  assert.equal(readPoolConfig({ NOAH_COMPUTE_POOL: 'on' }).accepting, true);
  const drain = readPoolConfig({ NOAH_COMPUTE_POOL: 'drain' });
  assert.equal(drain.accepting, false);
  assert.equal(drain.cohort, 'main');
  for (const mode of ['off', 'Drain', 'yes', '1', ''])
    assert.equal(readPoolConfig({ NOAH_COMPUTE_POOL: mode }), null, mode);
});
