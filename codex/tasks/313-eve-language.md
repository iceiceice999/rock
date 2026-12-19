# 313　AgentエンジニアリングのためのEve言語

2026-12-19。目的に必要な情報と担当の条件を作者が宣言し、Eve が手順を組み立てる。[初版の仕様と再現手順](../../docs/services/eve-language.md)。

- [宿題係](../../examples/eve-agent-engineering/meeting.eve)は、作業と人の対応が入れ替わった例を拒否する。失敗した一括係を再試行せず、試行枠4のうち残り3で担当係と日程係を選ぶ。
- 必須の矛盾は試行前に停止。任意の矛盾は資料の行番号と null を返す。登録・公開・外部送信・課金・Jevの合格は行わない。
- 試験は `node --experimental-strip-types --test tests/eve-language.test.mjs`。関連する設計と年表は `npm run design:check`、`npm run map:check`、`npm run timeline:check`。
