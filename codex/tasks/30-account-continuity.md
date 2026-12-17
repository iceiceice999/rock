# 30 account の続き — 別端末で同じ Job を続ける

正本: docs/structure/02-rockstaros.md §3。

2026-12-18 追補　[設計02 §8](../../docs/structure/02-rockstaros.md#os-recovery)を適用する。下記の当初案から、Eve の相談履歴・Memory と端末鍵は同期対象から外す。既存 API の変更は別作業。端末交代は[試験票306](306-rockstaros-android-acceptance.md#cases)の OS-06 で確かめる。

## やること
1. `docs/rockstaros/continuity-contract.md`: account に紐づくもの（identity・entitlement・Work/Job/Receipt・Wallet・権限）と、端末に紐づくもの（mii のキャリブレーション、local cache）を表で固定。「cloud が正本、端末は cache」。
2. API: `GET /api/account/continuity` — 進行中 Job、受領待ちの成果、保留中の承認を 1 回で返す（既存 lib/eve-pending-recovery.ts, lib/work-store.ts を束ねる）。
3. 端末登録: `POST /api/devices/attach` に `profile: phone|mii|pro|pixel-native` と束縛キー（EID/ICCID, attestation, TPM）を受ける形に揃える（既存 lib/rockstar-device-link.ts を拡張）。
4. tests/account-continuity.test.mjs: 端末 A で Job を開始 → 端末 B で continuity を取得 → 同じ Job を再開 → Receipt が 1 つだけ出る。
5. オフライン: mii Hub がオフライン中に完了した Job の Receipt を復帰時に同期する規約（重複防止キー）を contract に書く。

## 合格条件
- テスト通過。contract に未決があれば末尾に列挙。
