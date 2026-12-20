# RockstarOS — くわしい記録

[READMEへ戻る](../../README.md#architecture) · [製品ごとの詳細の一覧](README.md)

RockstarOS、対応端末、製品どうしのつながりの説明と、確認の記録を置く場所です。READMEには、入口の説明と画像だけを置きます。

## 新しい記録（上が新しい）

- 2026-12-21　[Zwordによる比較（作業票315）](../../codex/tasks/315-rockstaros-zword.md)。開発用Macで二つのOSイメージ内のrockdを比較し、Spiderが確認できた範囲を記録する。実機の検査は別に行う。

新しい記録は、この見出しのすぐ下に `- YYYY-MM-DD 内容（task 番号・PR）` の形で足します。

- 2026-12-18　[独自 OS の実行・復旧条件](../structure/02-rockstaros.md#native-contract)と[Noah に統合した機能](../structure/04-eve-noa-amc-sky.md#integrated-roles)を改訂。Eve の相談は [/noah/engineering](https://avoado.si/noah/engineering)。下記の過去の案内は当時の記録。[試験票306](../../codex/tasks/306-rockstaros-android-acceptance.md#cases)は実機未実施。

## 2026-12-08 にREADMEから移した記録

以下は、2026年12月8日までREADMEにあった文章です。文は変えずに、リンクの行き先だけをこのページの場所に合わせて直しています。

<!-- moved-from-readme:start -->

<a name="architecture"></a>

### 部屋、Mac、外部サービスのつながり

**Noah** でAgentを選び、**Eve** で依頼や成果を扱います。どちらも **RockstarOS** の本人確認・権限・予算・保存を使います。選んだAgentに応じて、本人のMacのRunnerまたは対応する提供元に依頼を送ります。[全体の設計と各層の役割](../structure/00-overview.md)

```mermaid
flowchart LR
  B[スマホ・PCのブラウザ] --> N[Noah：Agentを選ぶ・つなぐ]
  B --> E[Eve：依頼・仕事・成果]
  M[miiのマイク・空間表示] -. 開発中 .-> E
  N --> R
  E --> R[RockstarOS：本人・権限・予算・成果の保存]
  R <-->|接続・実行・停止| L[本人のMac：Noah Runner]
  R -->|対応するAgentで接続・依頼| A[外部サービス：提供者のAgent]
```

<details>
<summary>製品ごとの入口と開発状況</summary>

| 製品 | 役割 | 入口・現在の範囲 |
| --- | --- | --- |
| Noah | miiへ進む最小構成。Agentを集める・つなげる・載せる | [avoado.si/noah](https://avoado.si/noah)。検索・接続・依頼・成果の保存と再表示 |
| Eve | 依頼、担当設定、仕事、成果、停止、使用量の確認 | [avoado.si/os/eve](https://avoado.si/os/eve)。実行には本人確認と対象Toolの接続・権限が必要 |
| RockstarOS 1.0 | 本人性、権限、予算、仕事の状態、保存・復旧を共有するruntime | Developer Preview。Web、Linux/QEMU、Android/機種別OSを別々に受入 |
| mii | 声・手・表示・センサーを共通の仕事へつなぐ空間端末 | [avocadomini.si](https://avocadomini.si)。設計・ソフト試作段階 |

</details>

<a name="rockstaros"></a>

### RockstarOSが仕事と端末をつなぐ

スマホ向けの標準導入は、**手持ちのiPhone・Androidに専用eSIMを追加し、avokadoの管理クラウドで自分が選んだAgentに仕事を頼み、利用量と従量料金を仕事ごとに確かめる**設計です。掲載された外部Agentでは、送信データ・権限・料金条件を確認して提供元指定のクラウドを選べます。独立した[公開Noah](https://avoado.si/noah)はWi-Fiや主SIMでも試せます。配給では運営Dockが品物と受取人を指定し、本人のスマホに受取内容が届きます。

Eveに頼んだ仕事を別の画面で開くために、RockstarOSは本人のアカウントに権限・予算・仕事・成果を結び付けます。部屋のHub、Web、機種別OSで共有するのはこの仕組みです。端末ごとの入力・表示・更新・復旧は個別に検証します。

<details>
<summary>RockstarOS 1.0の対応端末と次の実機試験</summary>

**配布段階**　Developer Preview　·　**内部識別子**　`dev.rock`

| 対象 | 現在の範囲 | 次の受入 |
| --- | --- | --- |
| Web / 既存OS client | Eve・Noahと共通の仕事・保存・権限の実装 | 本人アカウント、外部Tool、別端末引継ぎの同条件確認 |
| Linux / QEMU | 独立したDeveloper Preview系列 | 配布する同一artifactの導入・保存・再起動・復旧 |
| Pixel 10 GL066 / frankel | Android clientと機種別OS準備 | 現候補での接続・復旧、正式署名、全OS build、flashと同一image受入 |
| mii | 共通runtimeへ接続するprofileと設計 | 実機の入出力・電源・停止・保存・復旧 |

端末内モデルの出力を外部操作に使う際も、実行先の権限と本人の承認を確認します。[native OS](../../systems/rock-star-os/README.md) · [Androidとnativeの区分](../native-os-integration.md) · [対応機種](../device-support-architecture.md) · [リリース条件](../release-minimum-gates.md) · [モデルの評価](../llm-evaluation-architecture.md)

</details>

<!-- moved-from-readme:end -->
