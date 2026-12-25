# テスターが 2 週間でする 10 個の作業（英語・日本語）

**下書き。本人の許可の前は出さない。**

- 根拠: R-noah-launch-01（W-noah-launch-2）。10 個とも、お金を払わない。本人の口座・カード・身分証を使わない。
- 作業の数（10 個）・日数（2 週間）・時間（合わせて約 2 時間）は、Claude が置いた候補。変えるのは本人。
- **本番で最後まで通した記録は、まだ無い。**2026-12-25 に、main のコードに画面と動きがある事だけを確かめた。下の「出す前の確かめ」を全部うめるまで、テスターに渡さない。

## 10 tasks

| # | Task (what the tester reads) | 日本語 | Done when / 終わりの印 | 目安 |
| --- | --- | --- | --- | --- |
| 1 | Set the language to English in the settings menu. Look at the home page and tell us any words that are still not English or do not make sense. | 設定で言語を英語にし、ホームを見て、英語でない言葉と意味の分からない言葉を書く | The home page is in English / ホームが英語で出る | 10 分 |
| 2 | On the home page, search for an agent that could help with something you do every week. | ホームで、毎週している事を助けてくれそうな Agent を探す | One agent page is open / 詳細を 1 つ開いた | 15 分 |
| 3 | Before connecting, read the agent’s page. In one sentence, write what you think you will receive and where it will arrive. | つなぐ前に詳細を読み、何がどこに届くと思うかを 1 文で書く | You wrote one sentence / 1 文を書いた | 10 分 |
| 4 | Connect to the agent. Choose one that does not ask for payment, a card, or an account at another company. | その Agent をつなぐ。支払い・カード・ほかの会社の登録を求めない物を選ぶ | The page shows that you can make a request / 依頼の欄が出た | 10 分 |
| 5 | Ask the agent to do one thing. Do not include personal or confidential information. | 1 つ頼む。個人の情報や秘密は書かない | The request was sent once / 依頼を 1 回送った | 15 分 |
| 6 | Open the result. Was it what you expected in task 3? | 届いた成果を開く。作業 3 で思った物と同じだったかを書く | You opened the result, or saw a clear reason why there is none / 成果か、無い理由を見た | 10 分 |
| 7 | Close Noah. On another day, open it again and find the same result without searching. | Noah を閉じ、別の日にもう一度開き、同じ成果を見つける | You found the saved result / 前の成果をもう一度開いた | 10 分 |
| 8 | Open Eve and describe, in your own words, one small tool you wish existed. Stop before anything is published. | Eve を開き、あったらいいと思う小さな道具を自分の言葉で言う。公開はしない | Eve answered / Eve が返事をした | 20 分 |
| 9 | Disconnect the agent you connected in task 4. Check that your earlier result is still there. | 作業 4 でつないだ Agent を切る。前の成果が残っているかを見る | The agent shows as not connected / つながっていない表示になった | 10 分 |
| 10 | Pick the most confusing moment of the two weeks and send it from the agent’s comment box or the help page. Comments are public, so do not write your name, school, or contact details. | 一番困った所を 1 つ選び、詳細のコメントか「使い方」の連絡先から送る。コメントは公開なので、名前・学校・連絡先を書かない | You sent it once / 1 回送った | 10 分 |

## する時の決まり

- 同じ文を 2 回送っても、1 件と数える。返事が遅い時は、押し直さずに、止まった画面と時刻を紙に書く。
- 支払い・口座・カード・身分証を求める画面が出たら、そこで止めて、その作業を「できなかった」と書く。報酬は変わらない。
- 王冠・保存・予測のボタンは押さない。テスターの記録で、ランキングや成績を動かさないため。運営は、テスターの番号の人の分を、ふつうの人の数と分けて数える（作業票 302 の「測る数」）。

## 今のコードにある所（2026-12-25 に確かめた）

| 作業 | コードの場所 | 開いている条件 |
| --- | --- | --- |
| 1 | `components/noah-locale.tsx` の `NoahLanguageSetting` | なし |
| 2・3 | `/noah`、`components/noah-ready-detail.tsx` | `NOAH_INTAKE_PUBLIC` |
| 4・9 | `components/noah-connect-button.tsx`、`app/api/noah/connect`（切る操作は `disconnect`） | 新しくつなぐ時は `NOAH_ASK_FORM`。切る事は、閉じていてもできる |
| 5・6・7 | `components/noah-ask.tsx`、`components/noah-saved.tsx`、`app/noah/activity` | 頼む時は `NOAH_ASK_FORM` |
| 8 | `components/eve-studio.tsx` | Eve の設定と、その日の計算の残り |
| 10 | `components/noah-agent-feedback.tsx`（コメント）、`/noah/help`（連絡先） | サインイン。連絡先は、設定した時だけ出る |

つなぐ・頼む・コメントには、Noah へのサインインが要る。米国のテスターが、eSIM を買わずにサインインできるかは、まだ確かめていない。できない時は、募集の前に、入り方を本人が決める。テスターに買わせる形にはしない。

## 出す前の確かめ（本番で 1 回通す人が書く）

| 作業 | 確かめた日 | 米国のテスターと同じ入り方で最後までできたか | スマホ | 直す所 |
| --- | --- | --- | --- | --- |
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |
| 6 | | | | |
| 7 | | | | |
| 8 | | | | |
| 9 | | | | |
| 10 | | | | |
