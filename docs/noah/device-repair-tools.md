# 機器を直す Agent のための、公開の道具の台帳（2026-12-04）

この台帳は、Noah の「機器を直す Agent」（task 141、指示書 160 の 4.9）を種類ごとに作る時に使える、実際に動く公開の診断・修理の道具を集めた物です。12 の種類に 66 件を載せました。動かして確かめたのは、プリンターの行の「印刷キューの復旧」（本物の CUPS）だけです。ほかの行は、公開の情報を読んだだけです。設計と受入は [noah-device-repair.md](../services/noah-device-repair.md)。

## 読み方

- **ライセンス・最後の更新:** GitHub の行は、GitHub の検索 API（`gh api search/repositories`、2026-12-04 05:58 JST＝2026-12-03 20:58 UTC に取得）が返した値です。ライセンスは GitHub の自動の判定で、「NOASSERTION」は GitHub が判定できなかった物です。最後の更新は、最後に push された日（UTC）です。
- **動く OS と条件:** GitHub の行は、README（raw.githubusercontent.com から読んだ）に Windows・macOS・Linux・Android・iOS・ブラウザの語が出てくるかを、機械で拾っただけです。その OS で動く事を確かめた、という意味ではありません。公式のページの行は、そのページに書かれた条件です。読んでいない所は「未確認」です。
- **公式か:** 機器の作り手の物か、道具の作り手の物か、非公式か。非公式でファームウェアを書き換える物は、Noah の Agent では使いません。
- **人に危険がある操作:** 体に危険がある操作（プロペラ・ヒーター・大きな音など）を含むか。機器が起動しなくなる・データが消えるなど、物の損は「（物）」と書きました。人に危険がある操作は、Agent が自動では行わず、本人の確認を挟みます。

## 読めなかった所

- **Reddit:** 読めませんでした。Reddit に絞った Web 検索は、検索の中継が HTTP 400 で受け付けませんでした。reddit.com の検索の JSON は HTTP 403、old.reddit.com は HTTP 302（転送）でした（2026-12-04）。
- **GitHub の各リポジトリの API:** この作業の場所では、`gh api repos/…` が「GitHub access to this repository is not enabled for this session」で読めませんでした。代わりに検索 API で同じ値（ライセンス・最後の push）を読みました。最新のリリースの版は読めていません。
- **見つからなかった物:** `lvauvillier/dji-log-parser` は、GitHub の検索で見つからなかったので載せていません。
- **OpenPrinting の公式の man ページ:** 読む許可の返事が無く、読めませんでした。CUPS の命令の説明は、man7.org の写し（https://man7.org/linux/man-pages/man8/cupsenable.8.html）を出典にしています。

## 1. ドローン（`drone`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DJI Assistant 2（Consumer Drones Series） | https://www.dji.com/mini-4-pro/downloads | 独自（ライセンスの文は未確認） | V2.1.42（2026-09-22） | Mac・Windows（DJI の download ページ）。機体を USB-C で PC につなぐ | DJI の公式 | 無し。更新中に USB-C を抜くと機体が起動しない恐れ（物） | DJI Mini 4 Pro の download ページ・取扱説明書 |
| DJI Fly | https://www.dji.com/mini-4-pro/downloads | 独自（未確認） | V1.21.18（日付の記載なし） | iOS 13 以上・Android 9 以上（DJI の download ページ） | DJI の公式 | 有り（飛行・モーター）。IMU・コンパスの較正もこの app | DJI Mini 4 Pro の download ページ・取扱説明書 |
| betaflight/betaflight-configurator | https://github.com/betaflight/betaflight-configurator | GPL-3.0 | 2026-12-03 | README に Windows・macOS・Linux・Android・ブラウザ の語 | Betaflight（自作の飛行制御）の公式。DJI の機体には使わない | 有り（モーターの試験でプロペラが回る） | GitHub 検索 API（2026-12-04） |
| iNavFlight/inav-configurator | https://github.com/iNavFlight/inav-configurator | GPL-3.0 | 2026-11-22 | README に Windows・macOS・Linux・ブラウザ の語 | INAV の公式 | 有り（モーターの試験） | GitHub 検索 API（2026-12-04） |
| mavlink/qgroundcontrol | https://github.com/mavlink/qgroundcontrol | Apache-2.0 | 2026-12-03 | README に Windows・macOS・Linux・Android・iOS の語 | MAVLink（PX4・ArduPilot）の公式の地上局 | 有り（較正・モーターの試験・飛行） | GitHub 検索 API（2026-12-04） |
| ArduPilot/MissionPlanner | https://github.com/ArduPilot/MissionPlanner | GPL-3.0 | 2026-12-03 | README に Windows・macOS・Linux・Android・iOS の語 | ArduPilot の公式の地上局 | 有り（較正・モーターの試験・飛行） | GitHub 検索 API（2026-12-04） |
| ArduPilot/MAVProxy | https://github.com/ArduPilot/MAVProxy | GPL-3.0 | 2026-12-02 | README に Windows・macOS の語 | ArduPilot の公式 | 有り（飛行の命令を送れる） | GitHub 検索 API（2026-12-04） |
| PX4/pyulog | https://github.com/PX4/pyulog | BSD-3-Clause | 2026-11-26 | README に OS の語なし | PX4 の公式（飛行の記録を読む） | 無し（読むだけ） | GitHub 検索 API（2026-12-04） |
| o-gs/dji-firmware-tools | https://github.com/o-gs/dji-firmware-tools | GPL-3.0 | 2026-11-29 | README に Windows・Linux の語 | 非公式（DJI のファームウェアを読む・書き換える道具を含む） | 有り（書き換えた機体の飛行は危険）。Noah では使わない | GitHub 検索 API（2026-12-04） |

## 2. 3D プリンター（`3d-printer`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OctoPrint/OctoPrint | https://github.com/OctoPrint/OctoPrint | AGPL-3.0 | 2026-12-03 | README に ブラウザ の語 | OctoPrint の公式（印刷機の作り手の物ではない） | 有り（ヒーターの加熱・軸の移動） | GitHub 検索 API（2026-12-04） |
| Klipper3d/klipper | https://github.com/Klipper3d/klipper | GPL-3.0 | 2026-11-30 | README に OS の語なし | Klipper の公式（ファームウェア） | 有り（ヒーター・可動部。ファームウェアの書き込み） | GitHub 検索 API（2026-12-04） |
| Arksine/moonraker | https://github.com/Arksine/moonraker | GPL-3.0 | 2026-12-02 | README に OS の語なし | Moonraker の公式（Klipper の API） | 有り（加熱・移動の命令を送れる） | GitHub 検索 API（2026-12-04） |
| mainsail-crew/mainsail | https://github.com/mainsail-crew/mainsail | GPL-3.0 | 2026-12-02 | README に OS の語なし | Mainsail の公式（Klipper の画面） | 有り（加熱・移動の命令を送れる） | GitHub 検索 API（2026-12-04） |
| prusa3d/PrusaSlicer | https://github.com/prusa3d/PrusaSlicer | AGPL-3.0 | 2026-12-02 | README に Windows・macOS・Linux の語 | Prusa（印刷機の作り手）の公式のスライサー | 未確認（スライス以外の機能は確かめていない） | GitHub 検索 API（2026-12-04） |
| MarlinFirmware/Marlin | https://github.com/MarlinFirmware/Marlin | GPL-3.0 | 2026-12-03 | README に Windows・macOS・Linux の語 | Marlin の公式（多くの印刷機のファームウェア） | 有り（ヒーター。調整の命令は加熱する） | GitHub 検索 API（2026-12-04） |

## 3. 組み込みの基板（`embedded-board`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| espressif/esptool | https://github.com/espressif/esptool | GPL-2.0 | 2026-12-01 | README に OS の語なし | Espressif（チップの作り手）の公式 | 人には無し。消去・書き込みで基板が起動しない恐れ（物） | GitHub 検索 API（2026-12-04） |
| openocd-org/openocd | https://github.com/openocd-org/openocd | GitHub が判定できない（NOASSERTION） | 2026-12-03 | README に Windows・macOS・Linux の語 | OpenOCD の公式 | 人には無し。書き込み（物） | GitHub 検索 API（2026-12-04） |
| raspberrypi/picotool | https://github.com/raspberrypi/picotool | BSD-3-Clause | 2026-11-11 | README に Windows・macOS・Linux の語 | Raspberry Pi の公式 | 人には無し。書き込み（物） | GitHub 検索 API（2026-12-04） |
| avrdudes/avrdude | https://github.com/avrdudes/avrdude | GPL-2.0 | 2026-12-03 | README に Windows・macOS・Linux の語 | AVRDUDE の公式 | 人には無し。fuse の書き換えで戻せない恐れ（物） | GitHub 検索 API（2026-12-04） |
| probe-rs/probe-rs | https://github.com/probe-rs/probe-rs | Apache-2.0 | 2026-12-03 | README に Linux の語 | probe-rs の公式 | 人には無し。書き込み（物） | GitHub 検索 API（2026-12-04） |
| stlink-org/stlink | https://github.com/stlink-org/stlink | BSD-3-Clause | 2026-10-09 | README に Windows・macOS・Linux の語 | 有志の道具（ST の公式ではない） | 人には無し。書き込み（物） | GitHub 検索 API（2026-12-04） |
| arduino/arduino-cli | https://github.com/arduino/arduino-cli | GPL-3.0 | 2026-12-03 | README に OS の語なし | Arduino の公式 | 人には無し。書き込み（物） | GitHub 検索 API（2026-12-04） |

## 4. カメラ（`camera`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gphoto/gphoto2 | https://github.com/gphoto/gphoto2 | GPL-2.0 | 2026-06-22 | README に OS の語なし | gPhoto の公式（カメラの作り手の物ではない） | 無し | GitHub 検索 API（2026-12-04） |
| gphoto/libgphoto2 | https://github.com/gphoto/libgphoto2 | LGPL-2.1 | 2026-12-02 | README に Linux の語 | gPhoto の公式 | 無し | GitHub 検索 API（2026-12-04） |
| exiftool/exiftool | https://github.com/exiftool/exiftool | GPL-3.0 | 2026-12-03 | README に Windows・macOS・Linux の語 | ExifTool の公式（写真の付帯情報を読む） | 無し（読むだけ） | GitHub 検索 API（2026-12-04） |
| gjasny/v4l-utils | https://github.com/gjasny/v4l-utils | GPL-2.0 | 2026-03-18 | README に Linux の語 | 保守者の GitHub（正本の置き場所は未確認） | 無し | GitHub 検索 API（2026-12-04） |
| reticulatedpines/magiclantern_simplified | https://github.com/reticulatedpines/magiclantern_simplified | GPL-2.0 | 2026-11-22 | README に OS の語なし | 非公式（Canon のカメラで動く追加のソフト） | 人には無し。カメラが起動しない恐れ（物）。Noah では使わない | GitHub 検索 API（2026-12-04） |

## 5. 外付けのストレージ（`external-storage`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| smartmontools/smartmontools | https://github.com/smartmontools/smartmontools | GPL-2.0 | 2026-12-03 | README に Windows・macOS・Linux の語 | smartmontools の公式 | 無し（読む・自己診断） | GitHub 検索 API（2026-12-04） |
| ashaduri/gsmartcontrol | https://github.com/ashaduri/gsmartcontrol | GPL-3.0 | 2026-10-25 | README に Windows・macOS・Linux の語 | GSmartControl の公式 | 無し | GitHub 検索 API（2026-12-04） |
| cgsecurity/testdisk | https://github.com/cgsecurity/testdisk | GPL-2.0 | 2026-11-15 | README に Windows・Linux の語 | CGSecurity（作者）の公式 | 人には無し。区画の書き換えでデータを失う恐れ（物） | GitHub 検索 API（2026-12-04） |
| AltraMayor/f3 | https://github.com/AltraMayor/f3 | GPL-3.0 | 2026-10-26 | README に Windows・macOS・Linux・ブラウザ の語 | f3 の公式（容量の偽りを調べる） | 人には無し。書き込みの試験で中身が消える（物） | GitHub 検索 API（2026-12-04） |
| GNU ddrescue | https://www.gnu.org/software/ddrescue/ddrescue.html | 未確認 | 未確認 | 未確認 | GNU の公式 | 人には無し。書き込み先を間違えるとデータを失う（物） | GNU の公式ページ（Web 検索） |

## 6. USB のオーディオと MIDI（`usb-audio-midi`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| alsa-project/alsa-utils | https://github.com/alsa-project/alsa-utils | GPL-2.0 | 2026-09-16 | README に Linux の語 | ALSA の公式 | 有り（再生の試験で大きな音が出ると耳に危険） | GitHub 検索 API（2026-12-04） |
| rncbc/qjackctl | https://github.com/rncbc/qjackctl | GPL-2.0 | 2026-10-23 | README に Linux の語 | QjackCtl の公式 | 有り（音量） | GitHub 検索 API（2026-12-04） |
| krevis/MIDIApps | https://github.com/krevis/MIDIApps | BSD-3-Clause | 2026-05-13 | README に macOS の語 | MIDI Monitor の作者の公式 | 無し（読むだけ） | GitHub 検索 API（2026-12-04） |
| PipeWire/pipewire | https://github.com/PipeWire/pipewire | GitHub が判定できない（NOASSERTION） | 2026-12-03 | README に OS の語なし | PipeWire の GitHub（正本の置き場所は未確認） | 有り（音量） | GitHub 検索 API（2026-12-04） |

## 7. ドックと画面（`usb-dock-display`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| rockowitz/ddcutil | https://github.com/rockowitz/ddcutil | GPL-2.0 | 2026-12-01 | README に Linux の語 | ddcutil の公式 | 人には無し。画面の設定を書き換える（物・戻せる） | GitHub 検索 API（2026-12-04） |
| fwupd/fwupd | https://github.com/fwupd/fwupd | LGPL-2.1 | 2026-12-03 | README に Linux の語 | fwupd の公式。各メーカーが LVFS に出したファームウェアを入れる | 人には無し。書き込み中の電源断で機器が起動しない恐れ（物） | GitHub 検索 API（2026-12-04） |
| MonitorControl/MonitorControl | https://github.com/MonitorControl/MonitorControl | MIT | 2026-10-14 | README に macOS の語 | MonitorControl の公式 | 無し | GitHub 検索 API（2026-12-04） |
| waydabber/BetterDisplay | https://github.com/waydabber/BetterDisplay | GitHub の判定なし | 2026-12-02 | README に Windows・macOS・Android の語 | BetterDisplay の作者の公式 | 無し | GitHub 検索 API（2026-12-04） |

## 8. キーボードとコントローラー（`keyboard-controller`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| qmk/qmk_toolbox | https://github.com/qmk/qmk_toolbox | MIT | 2026-08-20 | README に Windows・macOS の語 | QMK の公式 | 人には無し。書き込み（物） | GitHub 検索 API（2026-12-04） |
| qmk/qmk_firmware | https://github.com/qmk/qmk_firmware | GPL-2.0 | 2026-11-27 | README に OS の語なし | QMK の公式 | 人には無し。書き込み（物） | GitHub 検索 API（2026-12-04） |
| the-via/app | https://github.com/the-via/app | GPL-3.0 | 2026-11-19 | README に Android・ブラウザ の語 | VIA の公式（Web の画面） | 無し | GitHub 検索 API（2026-12-04） |
| vial-kb/vial-gui | https://github.com/vial-kb/vial-gui | GPL-2.0 | 2026-05-25 | README に Windows・Linux の語 | Vial の公式 | 人には無し。書き込み（物） | GitHub 検索 API（2026-12-04） |
| mdqinc/SDL_GameControllerDB | https://github.com/mdqinc/SDL_GameControllerDB | Zlib | 2026-11-30 | README に Windows・macOS・Linux・Android・iOS の語 | 有志のコントローラーの対応表（SDL で使う） | 無し | GitHub 検索 API（2026-12-04） |

## 9. スマホとタブレット（`smartphone-tablet`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Android SDK Platform-Tools（adb・fastboot） | https://developer.android.com/tools/releases/platform-tools | 未確認 | 37.0.3（2026-11） | Windows・Mac・Linux（Google の download ページ） | Google の公式 | 人には無し。fastboot の書き込み・初期化でデータが消える（物）。AGENTS.md 6 章で本人の許可が要る | Google の公式ページ |
| Apple Configurator（復活・復元） | https://support.apple.com/guide/apple-configurator-mac/cad367dc4593/mac | 独自（未確認） | 未確認 | Mac（Apple の手引き） | Apple の公式 | 人には無し。復元でのデータの扱いは未確認 | Apple の公式の手引き |
| libimobiledevice/libimobiledevice | https://github.com/libimobiledevice/libimobiledevice | LGPL-2.1 | 2026-11-25 | README に Windows・macOS・Linux・Android・iOS の語 | 非公式（Apple の公式ではない） | 無し | GitHub 検索 API（2026-12-04） |
| libimobiledevice/idevicerestore | https://github.com/libimobiledevice/idevicerestore | LGPL-3.0 | 2026-12-03 | README に Windows・macOS・Linux・Android・iOS の語 | 非公式（Apple の公式ではない） | 人には無し。入れ直しでデータが消える（物） | GitHub 検索 API（2026-12-04） |
| Genymobile/scrcpy | https://github.com/Genymobile/scrcpy | Apache-2.0 | 2026-12-03 | README に Windows・macOS・Linux・Android の語 | Genymobile の公式（Google の公式ではない） | 無し | GitHub 検索 API（2026-12-04） |

## 10. プリンターとスキャナー（`printer-scanner`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 印刷キューの復旧（Noah。この台帳と同じ PR） | https://github.com/iceiceice999/rock/tree/main/toolkits/noah-print-queue | RockstarOS code | 2026-12-04 | Linux（本物の CUPS 2.4.7 で受入済み）・Mac（未確認） | Noah | 無し（試し印刷で紙 1 枚。仕事を消すのは確認の文の後だけ） | docs/noah/device-repair-records |
| OpenPrinting/cups | https://github.com/OpenPrinting/cups | Apache-2.0 | 2026-12-03 | README に macOS・Linux・iOS・ブラウザ の語 | CUPS の公式（OpenPrinting） | 無し | GitHub 検索 API（2026-12-04） |
| OpenPrinting/cups-filters | https://github.com/OpenPrinting/cups-filters | Apache-2.0 | 2026-12-02 | README に Windows・macOS・Linux・iOS の語 | OpenPrinting の公式 | 無し | GitHub 検索 API（2026-12-04） |
| michaelrsweet/pappl | https://github.com/michaelrsweet/pappl | Apache-2.0 | 2026-12-03 | README に Windows・macOS・Linux の語 | PAPPL の公式（CUPS の作者の、印刷アプリの枠） | 無し | GitHub 検索 API（2026-12-04） |
| alexpevzner/sane-airscan | https://github.com/alexpevzner/sane-airscan | GitHub が判定できない（NOASSERTION） | 2026-11-15 | README に Linux の語 | sane-airscan の作者の公式 | 無し | GitHub 検索 API（2026-12-04） |
| HPLIP（hp-doctor など） | https://developers.hp.com/node/4127 | 未確認 | 未確認 | Linux（HP の手引き。条件は未確認） | HP の公式 | 無し | HP の公式の手引き（Web 検索） |
| SANE（scanimage） | https://manpages.ubuntu.com/manpages/noble/man7/sane.7.html | 未確認 | 未確認 | 未確認 | SANE 計画（man ページの写し） | 無し | Ubuntu の man ページ（Web 検索） |

## 11. ルーターと NAS（`router-nas`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| openwrt/openwrt | https://github.com/openwrt/openwrt | GitHub が判定できない（NOASSERTION） | 2026-12-03 | README に macOS・Linux・ブラウザ の語 | OpenWrt の公式（ルーターの作り手の物ではない） | 人には無し。書き込みでルーターが起動しない・網が止まる恐れ（物） | GitHub 検索 API（2026-12-04） |
| nmap/nmap | https://github.com/nmap/nmap | GitHub が判定できない（NOASSERTION） | 2026-11-30 | README に Windows・macOS・Linux の語 | Nmap の公式 | 人には無し。自分の物ではない網を調べると規約や法に触れる恐れ | GitHub 検索 API（2026-12-04） |
| esnet/iperf | https://github.com/esnet/iperf | GitHub が判定できない（NOASSERTION） | 2026-12-02 | README に macOS・Linux・Android の語 | ESnet の公式 | 人には無し。回線を使い切る | GitHub 検索 API（2026-12-04） |
| traviscross/mtr | https://github.com/traviscross/mtr | GPL-2.0 | 2026-11-22 | README に Windows・macOS・Linux の語 | mtr の公式 | 無し | GitHub 検索 API（2026-12-04） |

## 12. 対応していない機器（`unclassified-device`）

| 名前 | URL | ライセンス | 最後の更新 | 動く OS と条件 | 公式か | 人に危険がある操作 | 出典 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gregkh/usbutils | https://github.com/gregkh/usbutils | GitHub の判定なし | 2026-12-01 | README に Linux の語 | usbutils の保守者の公式（lsusb） | 無し（読むだけ） | GitHub 検索 API（2026-12-04） |
| lyonel/lshw | https://github.com/lyonel/lshw | GPL-2.0 | 2026-10-28 | README に Linux の語 | lshw の公式 | 無し（読むだけ） | GitHub 検索 API（2026-12-04） |
| linuxhw/hw-probe | https://github.com/linuxhw/hw-probe | GitHub が判定できない（NOASSERTION） | 2026-08-14 | README に Linux の語 | hw-probe の公式 | 無し | GitHub 検索 API（2026-12-04） |
| wireshark/wireshark | https://github.com/wireshark/wireshark | GPL-2.0 | 2026-12-03 | README に Windows・macOS・Linux の語 | Wireshark の公式（USB の通信も記録できる） | 人には無し。記録に個人の情報が入る恐れ | GitHub 検索 API（2026-12-04） |
| sigrokproject/libsigrok | https://github.com/sigrokproject/libsigrok | GPL-3.0 | 2025-11-20 | README に OS の語なし | sigrok の公式（ロジックアナライザー） | 無し | GitHub 検索 API（2026-12-04） |

## 種類ごとに GitHub で探した記録（topic の検索、星の多い順の上位 5 件）

| 種類 | 検索 | 件数 | 上位 5 件 |
| --- | --- | --- | --- |
| ドローン | `topic:ground-control-station` | 143 | ArduPilot/apm_planner（552）・alireza787b/mavsdk_drone_show（343）・altnautica/ADOSMissionControlGCS（261）・asv-soft/asv-drones（228）・MishkaRogachev/JAGCS（208） |
| 3D プリンター | `topic:3d-printer topic:firmware` | 49 | luc-github/ESP3D（2015）・Frix-x/klippain（1211）・davidramiro/Marlin-Ai3M（527）・akaJes/marlin-config（393）・rinkhals-community/Rinkhals（381） |
| 組み込みの基板 | `topic:esp32 topic:flash` | 38 | thelastoutpostworkshop/ESPConnect（2213）・platformio/platform-espressif32（1219）・jczic/ESP32-MPY-Jama（502）・octolance/n2d（223）・tinygo-org/espflasher（113） |
| カメラ | `topic:gphoto2` | 99 | pibooth/pibooth（845）・jim-easterbrook/python-gphoto2（429）・philipptrenz/photo-booth（410）・reuterbal/photobooth（359）・photobooth-app/photobooth-app（343） |
| 外付けのストレージ | `topic:smart topic:disk` | 32 | thewhiteninja/ntfstool（635）・Napsty/check_smart（81）・liangyubin918/DiskProbe（19）・allenwind/disk-prediction-papers（18）・Lifailon/CrystalDisk-Cli（13） |
| USB のオーディオと MIDI | `topic:midi topic:usb` | 90 | hathach/tinyusb（7318）・kshoji/USB-MIDI-Driver（306）・dagargo/overwitch（246）・TheKikGen/USBMidiKliK4x4（164）・LouDnl/USBSID-Pico（127） |
| ドックと画面 | `topic:ddc` | 259 | MonitorControl/MonitorControl（34922）・waydabber/BetterDisplay（34825）・alin23/Lunar（5747）・haimgel/display-switch（3505）・didriksg/Crisp（2593） |
| キーボードとコントローラー | `topic:qmk` | 858 | qmk/qmk_firmware（20850）・Keychron/Keychron-Keyboards-Hardware-Design（3855）・Keycapsss/awesome-mechanical-keyboard（3342）・qmk/qmk_toolbox（3132）・joe-scotto/scottokeebs（1663） |
| スマホとタブレット | `topic:adb` | 4461 | Gathin23/cleanyourtv（62768）・0x192/universal-android-debloater（20521）・wangshub/wechat_jump_game（13851）・skywind3000/awesome-cheatsheets（12634）・timschneeb/awesome-shizuku（11118） |
| プリンターとスキャナー | `topic:cups` | 582 | hanxi/cups-web（1733）・pdewacht/brlaser（730）・sapireli/AirPrint_Bridge（656）・rawilk/laravel-printing（569）・michaelrsweet/pappl（350） |
| ルーターと NAS | `topic:openwrt` | 3417 | vernesong/OpenClash（28446）・bol-van/zapret（17739）・txthinking/brook（15204）・tsl0922/ttyd（12708）・pymumu/smartdns（11491） |
| 対応していない機器 | `topic:usb topic:hardware` | 155 | pyusb/pyusb（2319）・felHR85/UsbSerial（1954）・lsongdev/node-escpos（1582）・greatscottgadgets/luna（1149）・a1ive/nwinfo（729） |
