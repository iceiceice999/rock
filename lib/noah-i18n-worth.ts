/** 試算の評価額（components/noah-public-worth.tsx。作業票 274 の 1.3）の言葉。英・中・韓・西・アラビア語の順。もうかる事や値段を約束する言葉は書かない。 */
export const NOAH_WORTH_MESSAGES: Record<string, readonly [string, string, string, string, string]> = {
  '試算の評価額': ['Estimated value', '估算价值', '추정 평가액', 'Valor estimado', 'القيمة التقديرية'],
  '低い時': ['Low', '较低', '낮을 때', 'Bajo', 'منخفض'],
  '中くらい': ['Middle', '中间', '중간', 'Medio', 'متوسط'],
  '高い時': ['High', '较高', '높을 때', 'Alto', 'مرتفع'],
  '記録が足りないので、まだ出せません。': ['There is not enough history to show an estimate yet.', '记录不足，暂时无法显示。', '기록이 부족해 아직 표시할 수 없습니다.', 'Aún no hay suficiente historial para mostrar una estimación.', 'لا توجد سجلات كافية لعرض تقدير بعد.'],
  '入金が費用を上回っていないので、評価額は出しません。': ['Income does not exceed costs, so no estimate is shown.', '收入未超过费用，因此不显示估算。', '입금이 비용을 넘지 않아 평가액을 표시하지 않습니다.', 'Los ingresos no superan los costes, así que no se muestra una estimación.', 'لا يتجاوز الدخل التكاليف، لذلك لا يُعرض تقدير.'],
  '{months} か月の記録から計算します（{need} か月から出します）。': ['Based on {months} months of records (shown from {need} months).', '根据 {months} 个月的记录计算（满 {need} 个月起显示）。', '{months}개월의 기록으로 계산합니다({need}개월부터 표시).', 'Basado en {months} meses de registros (se muestra desde {need} meses).', 'محسوب من سجلات {months} شهرًا (يُعرض ابتداءً من {need} أشهر).'],
  '買った人の偏りは、分かりません。': ['How concentrated the buyers are is unknown.', '购买者的集中程度未知。', '구매자 편중은 알 수 없습니다.', 'Se desconoce la concentración de compradores.', 'مدى تركّز المشترين غير معروف.'],
  '一番多く買った人の割合は {percent}% です。': ['The largest buyer accounts for {percent}%.', '购买最多的人占 {percent}%。', '가장 많이 산 사람의 비율은 {percent}%입니다.', 'El mayor comprador representa el {percent}%.', 'يمثل أكبر مشترٍ {percent}%.'],
  '今の月の半分以上の入金が、{months} か月続いています。': ['Income of at least half the current level has continued for {months} months.', '不低于目前一半的收入已持续 {months} 个月。', '현재의 절반 이상인 입금이 {months}개월 이어졌습니다.', 'Los ingresos de al menos la mitad del nivel actual llevan {months} meses.', 'استمر دخل لا يقل عن نصف المستوى الحالي مدة {months} شهرًا.'],
  '目安です。実際の値段は、売る人と買う人が決めます。': ['This is a guide. The actual price is decided by the seller and the buyer.', '仅供参考。实际价格由买卖双方决定。', '참고용입니다. 실제 가격은 파는 사람과 사는 사람이 정합니다.', 'Es una orientación. El precio real lo deciden quien vende y quien compra.', 'هذا تقدير إرشادي. يحدد البائع والمشتري السعر الفعلي.'],
  '試しの決済の数です。本物のお金の記録ではありません。': ['These figures come from test payments, not real money.', '这些是测试付款的数字，并非真实资金记录。', '시험 결제의 숫자이며 실제 돈의 기록이 아닙니다.', 'Son cifras de pagos de prueba, no de dinero real.', 'هذه أرقام مدفوعات تجريبية وليست سجلات أموال حقيقية.'],
  '月ごとの記録': ['Monthly records', '每月记录', '월별 기록', 'Registros mensuales', 'السجلات الشهرية'],
  'Noah の中の入金から、返金と手入れの費用を引いた額です。関係者の入金は数えていません。': ['Income within Noah, minus refunds and upkeep costs. Payments from related parties are not counted.', 'Noah 内的收入减去退款和维护费用。不计关联方付款。', 'Noah 안의 입금에서 환불과 관리 비용을 뺀 금액입니다. 관계자의 입금은 세지 않습니다.', 'Ingresos dentro de Noah menos reembolsos y costes de mantenimiento. No se cuentan pagos de partes relacionadas.', 'الدخل داخل Noah بعد خصم المبالغ المستردة وتكاليف الصيانة. لا تُحسب مدفوعات الأطراف ذات الصلة.'],
};
