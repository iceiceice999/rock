import test from 'node:test';
import assert from 'node:assert/strict';
import { noahNeedApplyEvents, noahNeedClear, noahNeedInitialStore, noahNeedSetConsent, noahNeedSetSensitiveRetention, noahNeedStoreParse } from '../lib/noah-need-store.ts';

const NOW = Date.parse('2026-12-12T12:00:00Z');

void test('負の入口は初めは全部オフで、オフのままでは出来事を保存しない', () => {
  const initial = noahNeedInitialStore();
  const result = noahNeedApplyEvents(initial, [{ source: 'pain-entrance', text: '献立が決まらない', at: NOW }], NOW);
  assert.deepEqual(result.stored, []);
  assert.deepEqual(result.state.events, []);
});
void test('本人がオンにした入口だけを保存し、オフに戻すとその入口を消す', () => {
  const enabled = noahNeedSetConsent(noahNeedInitialStore(), 'pain-entrance', true, NOW);
  const result = noahNeedApplyEvents(enabled, [{ source: 'pain-entrance', text: '献立が決まらない', at: NOW }], NOW);
  assert.equal(result.stored.length, 1);
  const disabled = noahNeedSetConsent(result.state, 'pain-entrance', false, NOW);
  assert.equal(disabled.events.length, 0);
});

void test('同意撤回と古い画面の追記が競合しても、現在値への操作はオフと0件を維持する', () => {
  const enabled = noahNeedSetConsent(noahNeedInitialStore(), 'pain-entrance', true, NOW);
  const first = noahNeedApplyEvents(enabled, [{ source: 'pain-entrance', text: '献立が決まらない', at: NOW }], NOW).state;
  const revoked = noahNeedSetConsent(first, 'pain-entrance', false, NOW + 1);
  // 別タブの古いスナップショットを丸ごと保存せず、transaction 内の現在値に追記する。
  const afterStaleAppend = noahNeedApplyEvents(revoked, [{ source: 'pain-entrance', text: '古い画面の追記', at: NOW + 2 }], NOW + 2).state;
  assert.equal(afterStaleAppend.consent['pain-entrance'], false);
  assert.equal(afterStaleAppend.events.length, 0);
});

void test('健康と危機の文は、慎重保持を選ばない限り端末の保存へ入らない', () => {
  const enabled = noahNeedSetConsent(noahNeedInitialStore(), 'health', true, NOW);
  const result = noahNeedApplyEvents(enabled, [{ source: 'health', text: '睡眠が短い週', at: NOW }], NOW);
  assert.equal(result.accepted.length, 1);
  assert.equal(result.stored.length, 0);
  const kept = noahNeedSetSensitiveRetention(enabled, true, NOW);
  const saved = noahNeedApplyEvents(kept, [{ source: 'health', text: '睡眠が短い週', at: NOW }], NOW);
  assert.equal(saved.stored.length, 1);
  const crisis = noahNeedApplyEvents(noahNeedSetConsent(noahNeedInitialStore(), 'pain-entrance', true, NOW), [{ source: 'pain-entrance', text: '死にたい', at: NOW }], NOW);
  assert.equal(crisis.stored.length, 0);
});

void test('壊れた保存値は空へ戻り、clear は hidden だけ残す', () => {
  const state = noahNeedStoreParse({ schema: 'wrong', events: ['raw'] }, NOW);
  assert.equal(state.events.length, 0);
  const initial = { ...noahNeedInitialStore(), hidden: ['card-key'], events: [{ source: 'pain-entrance', text: 'x', at: NOW }], declined: [{ key: 'x', at: NOW }], gapDeclined: [{ signature: ['x'], at: NOW }] };
  const cleared = noahNeedClear(initial);
  assert.deepEqual(cleared.hidden, ['card-key']);
  assert.equal(cleared.events.length, 0);
  assert.equal(cleared.declined.length, 0);
  assert.equal(cleared.gapDeclined.length, 0);
});
