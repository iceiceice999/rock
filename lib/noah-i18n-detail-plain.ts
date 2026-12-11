/**
 * 詳細を人の言葉に（docs/noah/spec-251-first-result.md の 3 章）の文。en / zh-CN / ko / es / ar の順。
 * 鍵は、画面に出す日本語の文そのもの。
 */
export const NOAH_DETAIL_PLAIN_MESSAGES: Record<string, readonly [string, string, string, string, string]> = {
  // 3.1 道具の、使う人に向けた言葉
  '説明は Noah が書き直しました。提供者が書いた元の文は、下の「操作の流れと道具」にあります。': [
    'Noah rewrote these descriptions. The provider’s original text is below, under “Steps and tools”.',
    '这些说明由 Noah 改写。提供者的原文在下方的“步骤与工具”中。',
    '이 설명은 Noah가 다시 썼습니다. 제공자가 쓴 원문은 아래 “단계와 도구”에 있습니다.',
    'Noah reescribió estas descripciones. El texto original del proveedor está abajo, en «Pasos y herramientas».',
    'أعاد Noah كتابة هذه الأوصاف. النص الأصلي الذي كتبه المزوّد موجود أدناه في «الخطوات والأدوات».',
  ],
  // 3.2 「頼むとこう返る」の見本
  '頼むとこう返る': ['What you get back', '请求后会返回什么', '요청하면 이렇게 돌아옵니다', 'Lo que recibes', 'ما الذي يعود إليك'],
  '入れた物: {input}': ['Input: {input}', '输入内容：{input}', '입력한 내용: {input}', 'Entrada: {input}', 'المدخل: {input}'],
  '返った物: 成果に「{expect}」がありました。': [
    'Result: the output contained “{expect}”.',
    '返回结果：成果中包含“{expect}”。',
    '돌아온 결과: 성과에 “{expect}”가 있었습니다.',
    'Resultado: la respuesta contenía «{expect}».',
    'النتيجة: احتوى الناتج على «{expect}».',
  ],
  '返った物: {evidence}': ['Result: {evidence}', '返回结果：{evidence}', '돌아온 결과: {evidence}', 'Resultado: {evidence}', 'النتيجة: {evidence}'],
  '運営が {date} に本番で 1 回動かして確かめた例です。': [
    'Noah’s team ran this once in production on {date} to check it.',
    '这是运营方于 {date} 在正式环境中运行一次确认过的示例。',
    '운영팀이 {date}에 실제 환경에서 한 번 실행해 확인한 예입니다.',
    'El equipo de Noah lo ejecutó una vez en producción el {date} para comprobarlo.',
    'شغّل فريق Noah هذا المثال مرة واحدة في بيئة التشغيل الفعلية بتاريخ {date} للتحقق منه.',
  ],
  '運営が本番で 1 回動かして確かめた例です。': [
    'Noah’s team ran this once in production to check it.',
    '这是运营方在正式环境中运行一次确认过的示例。',
    '운영팀이 실제 환경에서 한 번 실행해 확인한 예입니다.',
    'El equipo de Noah lo ejecutó una vez en producción para comprobarlo.',
    'شغّل فريق Noah هذا المثال مرة واحدة في بيئة التشغيل الفعلية للتحقق منه.',
  ],
  'この例で試す': ['Try this example', '用这个示例试试', '이 예로 해 보기', 'Probar este ejemplo', 'جرّب هذا المثال'],
  '接続すると、この例で試せます。': [
    'Connect to try this example.',
    '连接后即可用这个示例试试。',
    '연결하면 이 예로 해 볼 수 있습니다.',
    'Conéctate para probar este ejemplo.',
    'اتصل لتجرّب هذا المثال.',
  ],
  // 3.3 同じ一覧は 1 回だけ
  '開発者向けの定義': ['Definitions for developers', '面向开发者的定义', '개발자용 정의', 'Definiciones para desarrolladores', 'تعريفات للمطوّرين'],
  // 3.6 Noah の中で頼めない Agent
  // 同じ文は lib/noah-i18n-home-front.ts にもある。どちらが後に読まれても同じ訳になるよう、中身をそろえる。
  'Noah の中では、まだ頼めません。配布元で使えます。': [
    'You can’t use this inside Noah yet. You can use it where it is distributed.',
    '暂时还不能在 Noah 中使用。可以在发布方那里使用。',
    '아직 Noah 안에서는 쓸 수 없어요. 배포처에서 쓸 수 있어요.',
    'Todavía no se puede usar dentro de Noah. Puedes usarlo donde se distribuye.',
    'لا يمكن استخدامه داخل Noah بعد. يمكنك استخدامه من مصدر توزيعه.',
  ],
  '配布元を開く': ['Open the source', '打开发布方页面', '배포처 열기', 'Abrir el origen', 'افتح مصدر النشر'],
  'Eve で似た物を作る': ['Make something similar with Eve', '用 Eve 做一个类似的', 'Eve로 비슷한 것 만들기', 'Crear algo parecido con Eve', 'اصنع شيئًا مشابهًا مع Eve'],
};
