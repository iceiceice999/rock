import test from 'node:test';
import assert from 'node:assert/strict';
import { revenueTick } from '../lib/eve-revenue-cloud.ts';
import { NOAH_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';
import { inspectDraft } from '../lib/eve-revenue-rules.ts';
import { PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';

const listing = {
  id: '42',
  title: 'Python',
  budget: '1万円',
  brief: '毎朝の集計が必要です',
  role: 'code',
};
const good =
  '課題 毎朝の集計が必要です。試作 ファイルを日付順に並べて読み込み、日付別の合計値を計算して前日の合計との比較表を書き出します。検収 合計を手計算と照合。提案 集計表を作ります。確認事項 列名は？';
function fixture(start = Date.now()) {
  let time = start,
    rev = 0;
  let value = {
    owner: 'a',
    running: true,
    agentId: 'p',
    connectionId: 'c',
    digest: 'd',
    due: 0,
    turns: 0,
    seen: [],
    versions: {},
    results: [],
  };
  const profile = {
    revision: 1,
    reuseEnabled: true,
    paused: false,
    fields: { skills: 'Python', phone: 'secret' },
    consents: [{ version: PROFILE_CONSENT_VERSION, action: 'save' }],
  };
  const calls = [];
  const deps = {
    read: async () => ({ value: structuredClone(value), etag: String(rev) }),
    save: async (s, etag) => {
      if (String(rev) !== etag) return null;
      value = structuredClone(s);
      return String(++rev);
    },
    now: () => time,
    profile: async () => profile,
    discover: async (skills, seen) => (seen.length ? undefined : listing),
    runtime: {
      inspect: async () => ({
        connectionId: 'c',
        connected: true,
        digest: 'd',
      }),
      start: async (_, input) => {
        calls.push(input.prompt({}));
        return { kind: 'admitted', state: 'queued' };
      },
      poll: async () => ({
        state: 'returned',
        text: calls.length === 1 ? '不十分' : good,
      }),
    },
  };
  return {
    deps,
    calls,
    profile,
    state: () => value,
    tick: async (ms = 60001) => {
      time += ms;
      await revenueTick(deps);
    },
  };
}
void test('independent ticks overlap, resume a pending run, refine once and skip the completed listing', async () => {
  const f = fixture();
  await Promise.all([revenueTick(f.deps), revenueTick(f.deps)]);
  assert.equal(f.calls.length, 1);
  assert(!f.calls[0].includes('secret'));
  await f.tick();
  assert.match(f.calls[1], /試作は40字/);
  await f.tick();
  assert.equal(f.state().results[0].result, good);
  assert.equal(f.state().versions.code.version, 2);
  await f.tick(900001);
  assert.equal(f.calls.length, 2);
  assert.equal(f.state().turns, 2);
});
void test('a draft redone after midnight is the same individual: a new version with the same birth date', async () => {
  const f = fixture(Date.parse('2026-12-26T23:59:30Z'));
  await revenueTick(f.deps);
  await f.tick();
  assert.equal(f.calls.length, 2);
  await f.tick();
  assert.equal(f.state().versions.code.version, 2);
  assert.equal(f.state().versions.code.genome.born, '2026-12-26');
});
void test('stop during discovery fences dispatch and subsequent turns', async () => {
  const f = fixture();
  f.deps.discover = async () => {
    const row = await f.deps.read();
    await f.deps.save({ ...row.value, running: false }, row.etag);
    return listing;
  };
  await f.tick();
  await f.tick(900001);
  assert.equal(f.calls.length, 0);
});
void test('revocation and connection changes stop execution', async () => {
  for (const change of ['profile', 'connection']) {
    const f = fixture();
    await f.tick();
    if (change === 'profile') f.profile.paused = true;
    else f.deps.runtime.inspect = async () => ({ connected: false });
    await f.tick();
    assert.equal(f.state().running, false);
    assert.equal(f.calls.length, 1);
  }
});
void test('lost response never causes second dispatch', async () => {
  const f = fixture();
  const polled = [];
  f.deps.runtime.start = async () => {
    f.calls.push('sent');
    throw Error('lost');
  };
  f.deps.runtime.poll = async (_, { runId }) => { polled.push(runId); return null; };
  await assert.rejects(f.tick(), /lost/);
  await f.tick();
  await f.tick(1800001);
  assert.equal(f.state().state, '実行結果不明');
  assert.equal(f.calls.length, 1);
  assert.deepEqual(polled, [f.state().pending.runId, f.state().pending.runId]);
});

void test('a returned draft is repaired only for the unmet check, with the inspected prior draft as data', async () => {
  const f = fixture();
  const prior = good.replace('確認事項 列名は？', '');
  f.deps.runtime.poll = async () => ({ state: 'returned', text: f.calls.length === 1 ? prior : good });
  await f.tick();
  await f.tick();
  await f.tick();
  assert.equal(f.calls.length, 2);
  assert.match(f.calls[1], /修正する条件 \["確認事項の見出しを順番に入れる"\]/u);
  assert.ok(f.calls[1].includes('前回の試作（資料） ' + JSON.stringify(prior)));
  assert.equal(f.state().results[0].result, good);
});

void test('private contact-like content in a rejected draft is withheld from the repair prompt', async () => {
  const f = fixture();
  f.deps.runtime.poll = async () => ({ state: 'returned', text: good + ' author-contact@example.invalid' });
  await f.tick();
  await f.tick();
  assert.equal(f.calls.length, 2);
  assert.doesNotMatch(f.calls[1], /author-contact|前回の試作/u);
  assert.match(f.calls[1], /連絡先や確約、実績表現を消す/u);
});

void test('a Japanese repair excerpt fits the cloud byte cap after JSON escaping', async () => {
  const f = fixture();
  f.deps.discover = async () => ({ ...listing, brief: '日本語の集計資料'.repeat(200).slice(0, 1500) });
  const prior = good + ('前回の文章'.repeat(20) + '😀"\\').repeat(32);
  f.deps.runtime.poll = async () => ({ state: 'returned', text: prior });
  await f.tick();
  await f.tick();
  assert.equal(f.calls.length, 2);
  assert.match(f.calls[1], /前回の試作の抜粋/u);
  assert.match(f.calls[1], /修正する条件 \["課題に募集本文の一部を正確に引用"\]/u);
  assert.ok(new TextEncoder().encode(f.calls[1]).length <= NOAH_CLOUD_LIMITS.promptBytes);
  assert.ok(f.calls[1].isWellFormed());
});

void test('source wording in a different heading does not count as a quote in the problem statement', () => {
  const moved = good.replace('課題 毎朝の集計が必要です。', '課題 集計する。').replace('確認事項 列名は？', '確認事項 毎朝の集計が必要です。');
  assert.deepEqual(inspectDraft(moved, listing.brief), ['課題に募集本文の一部を正確に引用']);
});

void test('proposal-only mode keeps checking, even if a source replays the same id', async () => {
  const f=fixture();
  f.state().planOnly=true;
  f.deps.discover=async()=>listing;
  await Promise.all([f.tick(),f.tick()]);
  await f.tick(900001);
  const current=f.state();
  assert.equal(current.turns,2);
  assert.equal(current.proposed,1);
  assert.equal(current.running,true);
  assert.ok(current.due>current.lastChecked);
  assert.match(current.results[0].result,/担当　開発の提案担当/);
  assert.match(current.results[0].result,/合格条件/);
  assert.equal(f.calls.length,0);
});
void test('empty cycles and completed IDs do not start the model, even in draft mode', async () => {
  const f=fixture();
  f.deps.discover=async()=>undefined;
  await f.tick();
  f.state().seen.push(listing.id);
  f.deps.discover=async()=>listing;
  await f.tick(900001);
  assert.equal(f.state().turns,2);
  assert.equal(f.calls.length,0);
  assert.equal(f.state().running,true);
});
void test('waiting for neurons starts nothing, shows the reason, and looks again only after the usual interval', async () => {
  const f=fixture();
  const reason='計算の枠が戻るまで待っています';
  f.deps.rank=async()=>({cards:[],report:{via:'waiting',reason}});
  f.deps.discover=async(_skills,_seen,_turn,rank)=>{await rank([]);};
  await f.tick();
  assert.equal(f.state().state,reason);
  assert.equal(f.state().running,true);
  assert.equal(f.state().turns,0);
  assert.equal(f.state().due,f.deps.now()+900000);
  assert.equal(f.calls.length,0);
});
