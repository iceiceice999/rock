// 型の見張り: 自動で送る道（api）は、決まりが allowed の売り場にしか書けない（W-noah-job-fetch-1）。`npm run typecheck` が、この file を読む。動かすコードは無い。
import type { NoahVenue } from '../lib/noah-hands.ts';
const base = { id: 'x', label: 'x', account: 'x', read: 'api', readReady: false, personOnly: [] } as const;
export const ok: NoahVenue = { ...base, send: 'api', terms: { state: 'allowed', checkedOn: '2026-12-25', basis: 'x' } };
// @ts-expect-error api は allowed の時だけ
export const bad1: NoahVenue = { ...base, send: 'api', terms: { state: 'unknown', checkedOn: null, basis: 'x' } };
// @ts-expect-error api は allowed の時だけ
export const bad2: NoahVenue = { ...base, send: 'api', terms: { state: 'manual-only', checkedOn: '2026-12-25', basis: 'x' } };
// @ts-expect-error allowed には、確かめた日が要る
export const bad3: NoahVenue = { ...base, send: 'api', terms: { state: 'allowed', checkedOn: null, basis: 'x' } };
