# 421 — avoado.si の4ページを廃止し、Eveの相談見出しを戻す

作成: 2026-12-29。本人が対象4ページの削除と本番反映を指示し、Eve の相談画面の見出しを「What do you want?」へ戻すよう指示。

## 対象

- `/princeton`
- `/noah/terms/compute-sharing`
- `/account/import/pro`
- `/settings`
- Eve の通常相談の先頭見出し

## 反映内容

- 4つの旧URLを公開ページ・発見一覧から外し、410を返す。
- 計算共有の規約本文は `/noah/terms#compute-sharing` に残す。
- 設定の内部導線は `/noah/preferences` にそろえる。
- Pro の端末内プレビュー・書き出しは残す。アカウント取り込み画面への導線を外し、利用できないことを表示する。
- Eve の通常相談見出しは言語設定にかかわらず `What do you want?` にする。Agent 作成モードの見出しは維持する。

## 受け入れ条件

- 公開ソースのルート一覧に4つの旧URLがない。
- 旧URLは公開終了を返し、計算共有規約本文は `/noah/terms` に表示される。
- 既存の設定リンクは `/noah/preferences` へ進む。
- Eve の通常相談見出しが `What do you want?` と表示される。
- PR の CI が通った後、Sites の公開版を更新し、本番の4つのURLと見出しを確認する。
