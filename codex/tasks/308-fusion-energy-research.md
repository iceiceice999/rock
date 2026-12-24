# 308　核融合エネルギー研究部門の設置

2026年12月18日　[設置記録](../../docs/structure/07-decisions-from-minutes.md)　[研究部門の運営記録](../../docs/research/fusion-energy-material-review.md)

## 設置の確認

1. [全社役割台帳](../../data/company-role-map.json)に研究部門が1件あり、CEOが最終判断を持つ。材料研究と独立検証は別の担当に割り当てる。
2. AMCで部門の記録を指定すると、材料研究のDEV20と独立検証のDEV11が返る。開発統括と外部専門家窓口も既存の役割を使う。
3. [居住区の電源計画](../../docs/structure/10-colony-roadmap.md)から研究の問い、判定条件、次の作業を追える。電源方式は未決定。

## 検証と引き継ぎ

```sh
node scripts/amc-owners.mjs plan docs/research/fusion-energy-material-review.md
node --test tests/amc-owners.test.mjs tests/spec-timeline.test.mjs
npm run timeline:check
npm run map:check
npm run design:check
npm run verify
```

設置後の初回確認は、非公開の比較表から純タングステンと候補の試料条件を追い、同じ根拠から判定を再現できるか調べる。担当の自動照合だけでは、第三者による材料評価は完了しない。今回の変更では新たな常駐処理を起動せず、予算、契約、外部連絡、実験を実行しない。

## 2026年12月18日の設置確認

- 設置コミット `a6ec39b6a82`。独立検収で上の3条件と対象試験23件の合格を確認。年表、地図、担当、設計の検査も合格。設計検査はこの版の `npm run design:check` を使用。
- `npm run verify` は分割で確認。OpenSSL 3 を選択し、各ロックファイルと一致する依存関係を使用。主テスト8,085件は初回8,078件合格、6件スキップ、Mini用依存関係の不足で1件失敗。指定版を復元し、該当ファイルの4件がすべて合格。ココナラ用のローカル模擬試験も専用の依存関係を復元後に合格。
- ビルドと配信物の検査が合格。容量不足のため、API試験の一時コピーのみ macOS の `cp -cR` で複製し、全ファイルの一致を検査。仕事API 1,918項目、CSV 385項目と後続の検査が合格。テスト本体の変更や外部への送信は行っていない。
