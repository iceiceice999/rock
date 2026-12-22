// Reference material, not account, enrolment, payment or filing actions.
export const guides = [
  {
    title:'機械学習を評価する', link:'https://ki-campus.org/en/microdegree/introduction-machine-learning',
    note:'AI Campus · 英語・無料・標準120時間', hours:120,
    checks:['基礎　手元の例で入力と正解を定義する','手法　同じデータで二つの方法を比べる','評価　未使用の例で誤りを数え、採用条件を決める'],
  },
  {
    title:'プログラミングを始める', link:'https://joy.oulu.fi/en/education-search/elementary-programming-open-uni-5',
    note:'オウル大学 · Python入門・5 ECTS。費用と試験の受け方は開講回ごとに確認。',
    checks:['受講条件と試験の日程を確かめる','架空の集計表を読み、値のない行を分ける','小さな例で期待値と出力を比較する'],
  },
  {
    title:'仕事に使える講座を選ぶ', link:'https://www.laurea.fi/en/education/open-university-of-applied-sciences/',
    note:'Laurea応用科学大学 · 公開講座に無料の選択肢あり。特典の対象資格は各提供者に確認。',
    checks:['改善したい作業を一つ選ぶ','講座ごとの料金、期限、履修条件を確認する','実際の仕事で使える作例を一つ作る'],
  },
  {
    title:'環境への影響を測る', link:'https://www.uef.fi/en/continuous-learning/nature-based-economy-academic-year-2026-2027',
    note:'東フィンランド大学 · Nature-Based Economy、2026–27年度、20ユーロ・1 ECTS', hours:27,
    checks:['循環利用できる部材を選ぶ','廃棄量と消費電力の測定条件をそろえる','公表する効果に根拠と対象期間を付ける'],
  },
  {
    title:'業務でのsi活用を試す', link:'https://learn.microsoft.com/ja-jp/credentials/certifications/ai-business-professional/',
    note:'Microsoft AI Business Professional · 依頼、出力、見直しの練習',
    checks:['共有可能な資料だけを選ぶ','作業の前後で所要時間と手戻りを記録する','出典と修正点を自分の言葉で説明する'],
  },
  {
    title:'情報を守る練習', link:'https://cs50.harvard.edu/cybersecurity/certificate/',
    note:'CS50 Cybersecurity · 無料修了証の要件は各課題と最終制作でそれぞれ70%以上。',
    checks:['手元の架空データで権限と保存先を図にする','電話番号の情報から現在地や本人を断定しない','匿名ブラウザーでもログインや入力で識別され得ることを説明する','自分のテスト環境で不要な権限を外し、再検査の記録を残す'],
  },
  {
    title:'米国の個人納税番号を確認する', link:'https://www.irs.gov/instructions/iw7',
    note:'IRS · Form W-7。番号、旅券、住所はここに入力しないでください。',
    checks:['連邦税務上の目的を専門家と確認する','SSNの取得資格と申請対象を確認する','申告書の添付要否と本人確認書類を公式手順で確認する'],
  },
  {
    title:'米国LLCの申告準備', link:'https://www.irs.gov/instructions/i5472',
    note:'IRS · Form 5472。税務の相談前に確認する項目です。該当性の判定や提出は行いません。',
    checks:['対象年度、所有関係と税務区分を確認する','出資や払戻しを含む関連当事者との取引を確認する','Form 5472と添付用Form 1120の要否、期限、提出先を専門家と確認する','作成と提出を分け、提出した場合は控えを残す'],
  },
  {
    title:'制作費と時間を比べる', link:'https://www.j-flec.go.jp/materials/timetravel/',
    note:'費用の試算と実績を区別します。売買や送金は行いません。',
    checks:['支出の上限と失ってもよい時間を先に決める','手数料と見直し時間も含める','予測時点の仮定を残し、別の期間で検証する','利益と生活への負担を別々に振り返る'],
  },
  {
    title:'居住区の電源候補を比較する', link:'https://github.com/iceiceice999/rock/blob/main/docs/structure/10-colony-roadmap.md',
    note:'avokado · 研究用の比較手順。電源と推進の検討を分けます。',
    checks:['一室で既存機器の使用時間と電力量を記録する','実測と将来の仮定を分ける','同じ条件で供給電力、排熱、質量、保守負担を比べる','拡大できない条件と、独立して確かめる人を記す'],
  },
  {
    title:'miiのセンサー候補を比べる', link:'https://www.optojapan.jp/mems/ja/outline.html',
    note:'MEMSセンシング＆ネットワークシステム展の公開資料から、距離計、慣性センサー、低消費電力の部品を調べます。',
    checks:['用途、型番、資料の版、測定条件を控える','距離範囲、視野角、更新頻度、消費電力を同じ単位で並べる','未掲載の値を未確認とし、実測値と仕様値を別の欄に置く','同じ場所・照明・対象で記録し、欠測と遅延、校正の再現性を比較する'],
  },
];
