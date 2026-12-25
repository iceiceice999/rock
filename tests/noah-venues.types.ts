// 型の見張り: 送る道ごとに、書ける決まりの状態が決まっている（W-noah-job-fetch-1）。`npm run typecheck` が、この file を読む。動かすコードは無い。
import type { NoahVenue } from '../lib/noah-hands.ts';
const base = { id: 'x', label: 'x', account: 'x', read: 'api', readReady: false, personOnly: [] } as const;
export const ok: NoahVenue = { ...base, send: 'api', terms: { state: 'allowed', checkedOn: '2026-12-25', basis: 'x' } };
// @ts-expect-error api は allowed の時だけ
export const bad1: NoahVenue = { ...base, send: 'api', terms: { state: 'unknown', checkedOn: null, basis: 'x' } };
// @ts-expect-error api は allowed の時だけ
export const bad2: NoahVenue = { ...base, send: 'api', terms: { state: 'manual-only', checkedOn: '2026-12-25', basis: 'x' } };
export const ok2: NoahVenue = { ...base, send: 'api-confirm', terms: { state: 'allowed', checkedOn: '2026-12-25', basis: 'x' } };
export const ok3: NoahVenue = { ...base, send: 'owner-device', terms: { state: 'silent', checkedOn: '2026-12-25', basis: 'x' } };
// @ts-expect-error api は allowed の時だけ（silent では書けない）
export const bad4: NoahVenue = { ...base, send: 'api', terms: { state: 'silent', checkedOn: '2026-12-25', basis: 'x' } };
// @ts-expect-error api-confirm も allowed の時だけ
export const bad5: NoahVenue = { ...base, send: 'api-confirm', terms: { state: 'unknown', checkedOn: null, basis: 'x' } };
// @ts-expect-error 決まりを読めていない売り場に、端末から送る道は書けない
export const bad6: NoahVenue = { ...base, send: 'owner-device', terms: { state: 'unknown', checkedOn: null, basis: 'x' } };
// @ts-expect-error silent には、読んだ日が要る
export const bad7: NoahVenue = { ...base, send: 'owner-device', terms: { state: 'silent', checkedOn: null, basis: 'x' } };
// @ts-expect-error allowed には、確かめた日が要る
export const bad3: NoahVenue = { ...base, send: 'api', terms: { state: 'allowed', checkedOn: null, basis: 'x' } };
