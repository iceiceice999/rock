# mii の1台試作 — ESP32-S3 の温度センサーを Eve と Noah で扱う

USB Serial/JTAG に接続した ESP32-S3 内蔵の温度 ADC を8回読み、Mac に JSON で保存する。値は未校正の生コードで、チップ外部の気温や摂氏には変換しない。USB には要求と1応答を交互に流し、応答の種別、固定長、補数を確認する。

ESP32-S3 用の Espressif Xtensa GCC と、Python 3.9 以上の一時環境に `esptool==4.9.0` を用意する。

```sh
sh build.sh
python3 capture.py /dev/cu.usbmodemXXXX ./mii-sample.json
```

ポート名は実機に合わせる。試験コードは RAM で動き、終了時には通常起動に戻す。出力先には未使用のファイル名を指定する。ファイルの日時は Mac が最後の取得後につける。

1. 開発プレビューで Eve の mii 測定入力（`/noah/engineering?mii=1`）を開き、保存した JSON を選ぶ。
2. 時刻と8件の値を確認して依頼を保存する。Job IDを指定した読戻しで保存を確認する。
3. **Noah で同じ仕事を再開**を開く。同じ Job ID、依頼と測定値を確認する。
4. **この仕事の計画を停止**を押す。Job ID・revision・取消イベントを照合し、停止済みを表示する。

Web の試験は開発用のローカル D1 と試験用アカウントで実施する。この手順の停止対象は保存した仕事の計画。センサー測定はファイル生成時点で終了する。

- [ESP32-S3 内蔵温度センサー](https://docs.espressif.com/projects/esp-idf/en/v5.4.2/esp32s3/api-reference/peripherals/temp_sensor.html)
- [ESP32-S3 レジスタ定義](https://github.com/espressif/esp-idf/blob/v5.4.2/components/soc/esp32s3/register/soc/sens_reg.h)
