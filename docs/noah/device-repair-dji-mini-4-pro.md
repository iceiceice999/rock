# DJI Mini 4 Pro を直す Agent の下調べ（2026-12-04、調べただけ）

機器を直す Agent の 2 つ目の候補、DJI Mini 4 Pro について、Mac で使える公式の道具で何ができるかを、DJI の公式の資料だけで調べました。実機の操作と、非公式の道具での書き換えはしていません。設計の全体は [noah-device-repair.md](../services/noah-device-repair.md)、ほかの機器の道具は [台帳](device-repair-tools.md)。

## 公式の道具と版

| 道具 | 版と日付 | 動く所 | 出典 |
| --- | --- | --- | --- |
| DJI Assistant 2（Consumer Drones Series） | Mac 版・Windows 版とも V2.1.42（2026-09-22）。説明は「Support the consumer drones series products, including Mavic series.」 | Mac・Windows。機体の電源を入れ、USB-C で PC につなぐ | [DJI Mini 4 Pro の download ページ](https://www.dji.com/mini-4-pro/downloads) |
| DJI Fly | iOS 版・Android 版とも V 1.21.18（日付の記載なし） | iOS 13 以上・Android 9 以上 | 同上 |
| 機体のファームウェア | download ページにファームウェアのファイルは無い。リリースノートは 2026-11-13 | DJI Fly か DJI Assistant 2 で入れる | 同上 |
| 取扱説明書 | download ページの最新は v1.4（2024-06-27）。この下調べで読んだのは英語の v1.2（2023.12） | — | [User Manual EN v1.2](https://dl.djicdn.com/downloads/DJI_Mini_4_Pro/20231221/DJI_Mini_4_Pro_User_Manual-EN.pdf) |

## 公式の道具でできる事（取扱説明書 v1.2 と FAQ の記載）

| やりたい事 | 公式の道具 | 公式の資料に書かれている事 |
| --- | --- | --- |
| 診断（状態を見る） | DJI Fly | 「Settings > Safety > Sensors: tap to view the IMU and compass statuses and start calibration if necessary.」。機体の状態の灯の表に「Compass calibration required」がある |
| 較正（IMU・コンパス） | DJI Fly | 「Calibrate IMU and compass in DJI Fly. If the problem persists, contact DJI Support.」。送信機のコンパスは送信機の設定（Quick Settings > System Settings > Compass）。DJI Assistant 2 での較正は、読んだ範囲には書かれていない |
| ファームウェアの更新 | DJI Fly、または DJI Assistant 2 | DJI Assistant 2: 「Select the device and click Firmware Update on the left side of the screen.」「Make sure the computer is connected to the internet during the update.」「the Intelligent Flight Battery is at least 40% charged」「the remote controller is at least 20% charged」「DO NOT unplug the USB-C cable during an update.」「approximately 10 minutes」。更新中にジンバルが垂れ、灯が点滅し、機体が再起動するのは普通。FAQ: 機体か送信機の電池が 20% 未満、またはダウンロード中の通信切れで失敗する |
| ログの取り出し | DJI Assistant 2 | 「Flight data including flight telemetry, aircraft status information, and other parameters are」機体の中の記録器に自動で残り、「The data can be accessed using DJI Assistant 2 (Consumer Drones Series).」。取り出しの手順は、読んだ範囲には書かれていない |

## 確かめていない事

- DJI Assistant 2 V2.1.42 を Mac で動かした事は無い（画面・ログの取り出しの手順・Mini 4 Pro で使える機能の一覧）。
- 取扱説明書の最新の v1.4 は読んでいない。上の記載は v1.2 から。
- DJI Assistant 2 のライセンスの文（無償配布だが、自動で操作してよいか）。

## この Agent の作り方の案（実機と本人の答えの後）

1. 診断は、本人が DJI Fly の「Safety > Sensors」と、DJI Assistant 2 の記録を見る手順を、Noah の詳細で 1 つずつ案内する。Agent は画面を操作しない（本人の画面を乗っ取らない決まり、2026-11-20）。
2. 較正は DJI Fly で本人が行う。ファームウェアの更新は DJI Fly か DJI Assistant 2 だけで、電池（機体 40% 以上・送信機 20% 以上）と通信を先に確かめる。
3. 確かめる所は、DJI Fly の状態の表示と、短い地上での確認を本人が行う。モーターの始動・飛行は Agent が自動で行わない。
4. 非公式の道具（`o-gs/dji-firmware-tools` など）での書き換えはしない。
5. 完成品の定義（本物の機器で診断 → 直す → 確かめる）を満たすには、実機（誰が用意するか）と、DJI Assistant 2 を動かす Mac が要る。指示書 160 の 7 章の問い 6。
