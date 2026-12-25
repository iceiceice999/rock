// 応援（作業票 284）の 1 行と小さい板の文言。日本語の元の文の後に、英語・中国語・韓国語・スペイン語・アラビア語。
// 「投資」「配当」「もうかる」に当たる言葉は使わない（作業票 284 の 5 章）。額と日付は、画面の側が、その言葉の書き方で整えて渡す。
export const NOAH_SUPPORT_MESSAGES = {
  '応援する': ['Support', '支持', '응원하기', 'Apoyar', 'ادعم'],
  '閉じる': ['Close', '关闭', '닫기', 'Cerrar', 'إغلاق'],
  '応援 {total}・{people} 人': ['Support {total} · {people} people', '支持 {total} · {people} 人', '응원 {total} · {people}명', 'Apoyo {total} · {people} personas', 'الدعم {total} · {people} أشخاص'],
  'あなたの応援 {amount}': ['Your support {amount}', '你的支持 {amount}', '내 응원 {amount}', 'Tu apoyo {amount}', 'دعمك {amount}'],
  '自由': ['Other', '自定', '직접 입력', 'Otro', 'مبلغ آخر'],
  '金額（円）': ['Amount (yen)', '金额（日元）', '금액(엔)', 'Importe (yenes)', 'المبلغ (ين)'],
  '{amount} を応援する': ['Support with {amount}', '支持 {amount}', '{amount} 응원하기', 'Apoyar con {amount}', 'ادعم بمبلغ {amount}'],
  '次の月の寄港日に、まとめて請求します。日は、近づいたら知らせます': ['Billed together on next month’s Port Day. We will tell you the date when it is near.', '将在下个月的靠港日合并收费。日期临近时会通知你。', '다음 달 기항일에 모아서 청구합니다. 날짜는 가까워지면 알려 드립니다.', 'Se cobra todo junto el Día de puerto del próximo mes. Te avisaremos de la fecha cuando se acerque.', 'يُحصَّل المبلغ مجمّعًا في يوم الميناء من الشهر القادم. سنخبرك بالتاريخ عند اقترابه.'],
  '会社の取り分 0 円。決済の会社の実費は、作った人の受け取りから引きます': ['Company share: ¥0. The payment processor fee comes out of what the maker receives.', '公司抽成 0 日元。支付公司的实际费用从作者的收入中扣除。', '회사 몫 0엔. 결제 회사의 실비는 만든 사람의 수령액에서 뺍니다.', 'Parte de la empresa: 0 ¥. La comisión del procesador se descuenta de lo que recibe quien lo creó.', 'حصة الشركة 0 ين. تُخصم رسوم شركة الدفع مما يستلمه الصانع.'],
  'お礼に、ニューロン {neurons} が届きます。お金は戻りません': ['As thanks, you get {neurons} neurons. Money is not returned.', '作为谢礼，你会收到 {neurons} 神经元。款项不退还。', '감사의 뜻으로 뉴런 {neurons}이 도착합니다. 돈은 돌려받지 않습니다.', 'Como agradecimiento recibes {neurons} neuronas. El dinero no se devuelve.', 'شكرًا لك، ستصلك {neurons} نيورون. لا تُرد الأموال.'],
  '請求の前なら、取り消せます': ['You can cancel before it is billed.', '收费前可以取消。', '청구 전이면 취소할 수 있습니다.', 'Puedes cancelarlo antes del cobro.', 'يمكنك الإلغاء قبل التحصيل.'],
  '応援を取り消す': ['Cancel support', '取消支持', '응원 취소하기', 'Cancelar el apoyo', 'إلغاء الدعم'],
  '応援しました': ['Thank you for your support', '已支持', '응원했습니다', 'Apoyo enviado', 'تم الدعم'],
  '取り消しました': ['Cancelled', '已取消', '취소했습니다', 'Cancelado', 'تم الإلغاء'],
  '請求待ち': ['Waiting for billing', '等待收费', '청구 대기', 'Pendiente de cobro', 'بانتظار التحصيل'],
  '請求済み': ['Billed', '已收费', '청구 완료', 'Cobrado', 'تم التحصيل'],
  'サインインすると、応援できます': ['Sign in to support.', '登录后即可支持。', '로그인하면 응원할 수 있습니다.', 'Inicia sesión para apoyar.', 'سجّل الدخول لتتمكن من الدعم.'],
  '自分の Agent は、応援できません': ['You cannot support your own Agent.', '不能支持自己的 Agent。', '자신의 Agent는 응원할 수 없습니다.', 'No puedes apoyar tu propio Agent.', 'لا يمكنك دعم الوكيل الخاص بك.'],
  'この Agent は、作った人がいないため、応援できません': ['This Agent has no maker to receive support.', '此 Agent 没有作者，无法支持。', '이 Agent는 만든 사람이 없어 응원할 수 없습니다.', 'Este Agent no tiene a quien lo creó para recibir apoyo.', 'لا يوجد صانع لهذا الوكيل لاستلام الدعم.'],
  '応援できませんでした。少し待ってから、もう一度お試しください': ['Support did not go through. Please try again shortly.', '支持未成功。请稍后再试。', '응원하지 못했습니다. 잠시 후 다시 시도해 주세요.', 'No se pudo apoyar. Inténtalo de nuevo en un momento.', 'تعذّر الدعم. حاول مرة أخرى بعد قليل.'],
} satisfies Record<string, readonly [string, string, string, string, string]>;
