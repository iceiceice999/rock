/** 入力を外へ出さない。結果に含めるのは固定の種別だけ。 */
export const scamSigns = {
  credentials: '認証コードやパスワードの要求',
  control: '遠隔操作や画面共有の誘導',
  impersonation: '警察・公的機関を名乗る要求',
  collection: 'カードや通帳を回収するという連絡',
  family: '家族や上司を装った急な依頼',
  invoice: '振込先の変更や口座の貸し借り',
  refund: '還付・返金を口実にした操作',
  prepaid: 'ギフトカードや電子マネーの要求',
  romance: '親密な関係を使ったお金の相談',
  investment: '利益の保証や出金前の追加費用',
  advance: '副業・当選・融資などの先払い',
  threat: '脅しや架空請求を使った支払い要求',
  phishing: '偽のログインや不審なリンクへの誘導',
  pressure: '急がせたり、相談を止めたりする要求',
  sent: 'すでに送金・情報提供をした可能性',
} as const;

export type Danger = keyof typeof scamSigns;
export const guardNotices = { ...scamSigns, help: '本人からの相談', test: '連絡テスト' } as const;
export type GuardNotice = keyof typeof guardNotices;
export const situations = {
  money: 'お金やカードを求められた',
  secret: '暗証番号や認証コードを聞かれた',
  remote: '画面を見せるように言われた',
  rush: '急がされた・口止めされた',
  paid: 'もう払った・情報を渡した',
} as const;
export type Situation = keyof typeof situations;
export const inputLimit = 16000;
export type ScamReport = {
  level: 'stop' | 'check' | 'uncertain' | 'tooLong';
  signs: Danger[];
  cautions: string[];
};

export function assessScam(input: string, context: Situation[] = []): ScamReport {
  // 長文の一部を切り捨てて「見つからなかった」とは表示しない。
  const tooLong = input.length > inputLimit;
  const text = (tooLong ? '' : input).normalize('NFKC').toLowerCase()
    .replace(/[\p{Cf}\p{Mn}\s]/gu, '').replace(/\[\.\]|。(?=[a-z])/g, '.');
  const compact = text.replace(/[・_※*‐—-]/g, '');
  const signs: Danger[] = [], cautions: string[] = [];
  if (tooLong) cautions.push('本文は未確認です。16,000文字以内に分けてください。選択した項目だけで判定しています。');
  function flag(condition: boolean, sign: Danger) { if (condition) signs.push(sign); }
  const link = /h(?:tt|xx)ps?:|www\.|[a-z0-9-]{2,80}\.(?:jp|net|com|org|xyz|top|cn|info|co|me|link|ly|io|ru|shop|click|work|vip|site)\b|(?:url|リンク|qrコード).{0,10}(?:開|読|タップ|クリック)/.test(text);
  const cash = context.includes('money') || /振り?込|振り?こ[みむん]|送金|支払|払って|入金|立て替|振替|現金|お金|貸して|決済|万円|[0-9]円|暗号資産|ビットコイン|仮想通貨|usdt|bitcoin|paypay|wiretransfer|sendmoney|transferfunds|paynow|payment|汇款|转账|송금/.test(compact);
  const rush = context.includes('rush') || /大至急|至急|緊急|今すぐ|急いで|すぐに|本日中|今日中|時間以内|分以内|間に合わ|urgently|immediately|urgent|rightnow|within24hours|立即/.test(compact);
  const isolate = /内緒|口外|極秘|秘密に|誰にも|だれにも|他言|話すな|相談しない|電話を切ら|通話したまま|don'ttell|donttell|keepthissecret|confidential|保密/.test(compact);
  const identity = /本人確認|再認証|登録情報|ログイン|パスワード|暗証番号|カード番号|セキュリティコード|クレジットカード|銀行口座|キャッシュカード|身分証|マイナンバー|免許証|password|verify|signin|login|creditcard|验证码/.test(compact);
  const secret = /暗証番号|認証(?:番号|コード)|確認コード|ワンタイム|パスワード|セキュリティコード|秘密鍵|シードフレーズ|復元フレーズ|リカバリーフレーズ|[4-8]桁の(?:番号|数字|コード)|sms.{0,6}コード|otp|passcode|password|verificationcode|seedphrase|验证码|인증번호/.test(compact);
  const ask = /教え|伝え|言って|言え|聞かれ|聞き出|見せ|送[るれっ信]|入力|提出|返信|回答|読み上げ|共有|撮っ|知らせ[てく]|連絡くだ|記入|アップロード|渡し|渡せ|send|tellme|share|enter|provide|reply|告诉|发送|알려/.test(compact);
  const warning = /教えない|教えません|共有しない|送らない|伝えない|入力しない|知らせない|聞くことはありません|donotshare|nevershare/.test(compact);
  // 注意書きがついていても、別の依頼やリンクを打ち消さない。
  const direct = /教えて|教えろ|伝えて|言って|見せて|送って|入力して|返信して|読み上げて|渡して|sendme|tellme|replywith/.test(compact);
  const asksForIdentity = identity && ask && (!warning || direct);
  const investing = /投資|利益|利回り|収益|銘柄|株式|fx|暗号資産|仮想通貨|investment|crypto|profit|稼げ/.test(compact);
  const agency = /警察|刑事|検察|逮捕状|捜査|金融庁|総務省|国税庁|税務署|市役所|入管局|警視庁|police|fbi|公安局/.test(compact);
  const threat = /逮捕|訴訟|差し押[さえ]|差押|裁判|法的[措手]|拡散|ばらま|晒す|未納|未払|最終通告|利用停止|凍結|強制解約|arrest|suspended|overdue|blackmail/.test(compact);

  flag(context.includes('paid') || /振り?込んでしま|送金してしま|(?:コード|暗証番号|パスワード|カード|通帳)を?(?:教え|渡し|入力し|送っ)てしま|すでに送金した/.test(compact), 'sent');
  flag(context.includes('secret') || (secret && (link || (ask && (!warning || direct)))) || (asksForIdentity && (rush || isolate)), 'credentials');
  flag(context.includes('remote') || /anydesk|teamviewer|クイックアシスト|遠隔操作(?:アプリ|ソフト)|リモート操作|remoteaccess|remotedesktop/.test(compact)
    || (/画面共有|画面を共有|画面を見せ|遠隔操作|shareyourscreen|screenshare/.test(compact) && (cash || agency || rush || identity || /サポート|ウイルス|詐欺|返金|指示|求められ/.test(compact)))
    || (/ウイルス|感染|トロイの木馬|virus/.test(compact) && /電話|サポート|連絡|ダイヤル|call|support/.test(compact)), 'control');
  flag(agency && (cash || threat || isolate || /line|ビデオ通話|口座|カード|資金調査|資金移動|資産保護|捜査協力|金塊/.test(compact) || asksForIdentity), 'impersonation');
  flag(/キャッシュカード|クレジットカード|銀行のカード|通帳/.test(compact)
    && /交換|預[かり]|回収|取りに|渡して|封筒|自宅.{0,6}伺/.test(compact), 'collection');
  flag(/息子|娘|孫|お母さん|お父さん|母さん|父さん|オレオレ|俺だよ|事故|示談|社長|上司|部長|ceo|boss|mum|mom|dad|newnumber|携帯.{0,6}(?:壊|落と|変わ)/.test(compact)
    && ((/lineグループ|グループline/.test(compact) && /qr|招待|作って|作成/.test(compact))
      || ((cash || /代理人|電子マネー/.test(compact)) && (rush || isolate || /事故|示談|代理人|壊|落と|番号が変|立て替|貸して|オレオレ|newnumber/.test(compact)))), 'family');
  flag(/(?:振り?込[み]?先|振込口座|送金先|請求書|支払先|口座番号|bankdetails|bankaccount).{0,18}(?:変更|変わ|切替|差し替|更新|changed|updated)|(?:変更後の|新しい|new|updated)(?:お?振り?込[み]?先|送金先|銀行口座|口座|bankaccount|bankdetails)|口座.{0,12}(?:貸して|売って|買い取|転送|別の口座)|安全な口座/.test(compact), 'invoice');
  flag(/還付|払い戻し|返金|refund/.test(compact) && /atm|振り?込|送金|銀行|paypay|コード決済|qr|操作|画面共有|手数料/.test(compact), 'refund');
  flag(/ギフト(?:カード|券|コード)|電子マネー|プリペイド|itunesカード|アップルカード|giftcard|googleplayカード/.test(compact)
    && (rush || /買って|購入して|用意|番号|写真|コード|支払|送って|buy|send|pay/.test(compact)), 'prepaid');
  flag(/結婚|将来のため|愛して|恋人|マッチング|会いに|交際|軍人|国際郵便|marry|loveyou|datingapp/.test(compact)
    && (cash || investing || /渡航費|関税|荷物の受け取|治療費/.test(compact)), 'romance');
  flag((investing && /元本保証|必ず|確実|絶対|倍になる|損しない|先生|非公開グループ|リスクなし|guaranteed|riskfree|稳赚/.test(compact))
    || (/出金|引き出|凍結解除|withdraw/.test(compact) && /手数料|税金|保証金|追加入金|送金|先払|fee|tax/.test(compact)), 'investment');
  flag(/副業|タスク|当選|懸賞|融資|報酬|求人|給付金|相続|寄付|プレゼント|チケット|lottery|winner|prize|joboffer/.test(compact)
    && /先払|前払|先に|登録料|保証金|初期費用|教材費|手数料|入金|振り?込|送金|立替|サポート費|送料|deposit|fee|upfront/.test(compact), 'advance');
  flag(threat && (cash || link || /電話|連絡|折り返|ダイヤル|call/.test(compact)), 'threat');
  flag((link && (identity || rush || /不在|再配達|お届け|宅配|未配達|アカウント|不正利用|解約|クレジット|確認.{0,4}くだ|ログオン|荷物|配送|受け取り|受取|有効期限|delivery|account|unusualactivity|parcel/.test(compact)))
    || /h(?:tt|xx)ps?:\/\/[^/?#]{1,160}@|h(?:tt|xx)ps?:\/\/(?:\d{1,3}\.){3}\d{1,3}(?:[:/?#]|$)/.test(text), 'phishing');
  flag((cash || asksForIdentity) && (rush || isolate), 'pressure');
  if (cash) cautions.push('お金のやり取りがあります。送り先と目的を別の方法で確かめてください。');
  if (link) cautions.push('記載のリンクを開かず、いつも使う公式アプリから確認してください。');
  if ((isolate && (!warning || direct)) || rush) cautions.push('急がされたり、相談を止められたりしても、いったんやり取りを止めてください。');
  if ((identity || secret) && (!warning || direct)) cautions.push('暗証番号や認証コードは人に渡さないでください。');
  return { level: signs.length ? 'stop' : tooLong ? 'tooLong' : cautions.length ? 'check' : 'uncertain', signs, cautions };
}
