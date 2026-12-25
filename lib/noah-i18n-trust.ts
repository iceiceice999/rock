// 任せ方の画面の文（作業票 298・docs/services/noah-trust.md の「画面」）。日本語が元。英語・中国語・韓国語・スペイン語・アラビア語の順。
import { NOAH_LOCALES } from './noah-i18n-core.ts';
export const NOAH_TRUST_MESSAGES = {
  '任せ方': ['How much to leave to agents', '委托方式', '맡기는 방식', 'Cuánto delegar', 'مقدار التفويض'],
  'Agent があなたの代わりに何かをする時、種類ごとに、たずねるか・知らせるか・任せるかを決めます。': ['When an agent does something for you, choose for each kind whether it asks first, tells you, or just does it.', '当 Agent 代你做事时，按种类决定是先询问、事后告知，还是直接交给它。', 'Agent가 대신 무언가를 할 때, 종류마다 먼저 묻기·알리기·맡기기를 정합니다.', 'Cuando un agente hace algo por ti, elige para cada tipo si pregunta antes, te avisa o simplemente lo hace.', 'عندما يقوم وكيل بشيء نيابةً عنك، اختر لكل نوع: أن يسأل أولًا، أو يخبرك، أو ينفذه مباشرة.'],
  '許可を待っている事 {n} 件': ['{n} waiting for your OK', '等待你许可的事项 {n} 件', '허락을 기다리는 일 {n}건', '{n} esperando tu permiso', '{n} بانتظار إذنك'],
  '許可する': ['Allow', '许可', '허락하기', 'Permitir', 'السماح'],
  'やめる': ['Cancel', '取消', '그만두기', 'Cancelar', 'إلغاء'],
  '項目: {items}': ['Items: {items}', '项目：{items}', '항목: {items}', 'Datos: {items}', 'العناصر: {items}'],
  '額: {amount}': ['Amount: {amount}', '金额：{amount}', '금액: {amount}', 'Importe: {amount}', 'المبلغ: {amount}'],
  '期限: {time}': ['Until: {time}', '期限：{time}', '기한: {time}', 'Hasta: {time}', 'حتى: {time}'],
  'たずねる': ['Ask first', '先询问', '먼저 묻기', 'Preguntar antes', 'اسأل أولًا'],
  '知らせる': ['Tell me', '告知我', '알리기', 'Avisarme', 'أخبرني'],
  '任せる': ['Just do it', '交给它', '맡기기', 'Hacerlo sin más', 'نفّذ مباشرة'],
  '任せる時は、1 回の上限額を決めてください。': ['To let it just do it, set a limit per payment.', '交给它时，请设置单次上限金额。', '맡길 때는 1회 상한 금액을 정해 주세요.', 'Para dejar que lo haga sin más, fija un límite por pago.', 'لتنفيذه مباشرة، حدّد حدًا لكل دفعة.'],
  '任せると、鳴らさずに記録だけを残します。上限額を超える時は、たずねます。': ['When it just does it, it keeps a record without notifying you. Above the limit, it asks first.', '交给它时，只留下记录而不提醒。超过上限时会先询问。', '맡기면 알림 없이 기록만 남깁니다. 상한을 넘으면 먼저 묻습니다.', 'Si lo hace sin más, deja un registro sin avisarte. Por encima del límite, pregunta antes.', 'عند التنفيذ مباشرة، يُحفظ سجل دون إشعارك. وعند تجاوز الحد، يسألك أولًا.'],
  '最近の記録': ['Recent records', '最近的记录', '최근 기록', 'Registros recientes', 'السجلات الأخيرة'],
  'たずねた': ['Asked you', '已询问', '물어봄', 'Te preguntó', 'سألك'],
  '鳴らさず記録した': ['Recorded silently', '静默记录', '알리지 않고 기록함', 'Registrado sin avisar', 'سُجّل دون إشعار'],
  'まとめで知らせる': ['In the daily summary', '在每日汇总中通知', '하루 요약으로 알림', 'En el resumen diario', 'ضمن الملخص اليومي'],
  '1 日のまとめ（{day}）': ['Daily summary ({day})', '每日汇总（{day}）', '하루 요약({day})', 'Resumen del día ({day})', 'الملخص اليومي ({day})'],
  '{n} 件': ['{n}', '{n} 件', '{n}건', '{n}', '{n}'],
  'まだ選んでいない種類の「知らせる」は、1 件ごとに鳴らさず、1 日 1 回のまとめで知らせます。1 件ごとに知りたい時は、その種類の「知らせる」を押してください。': [
    'For kinds you have not chosen yet, “Tell me” means one summary a day instead of a notification each time. To be told each time, press “Tell me” for that kind.',
    '对于你尚未选择的种类，“告知我”不会逐件提醒，而是每天汇总通知一次。如需逐件通知，请按该种类的“告知我”。',
    '아직 고르지 않은 종류의 ‘알리기’는 건마다 울리지 않고 하루 한 번 요약으로 알립니다. 건마다 알고 싶으면 그 종류의 ‘알리기’를 눌러 주세요.',
    'En los tipos que aún no has elegido, «Avisarme» significa un resumen al día, no un aviso cada vez. Para recibir un aviso cada vez, pulsa «Avisarme» en ese tipo.',
    'في الأنواع التي لم تخترها بعد، يعني «أخبرني» ملخصًا واحدًا كل يوم لا إشعارًا في كل مرة. لتصلك الإشعارات في كل مرة، اضغط «أخبرني» لذلك النوع.',
  ],
  '任せ方の変更': ['Change to these settings', '委托方式的更改', '맡기는 방식 변경', 'Cambio de estos ajustes', 'تغيير مقدار التفويض'],
  '1 回の上限額（円）': ['Limit per payment (JPY)', '单次上限金额（日元）', '1회 상한 금액(엔)', 'Límite por pago (JPY)', 'الحد لكل دفعة (ين)'],
  '上限額を保存': ['Save limit', '保存上限', '상한 저장', 'Guardar límite', 'حفظ الحد'],
  '上限額を確認してください。': ['Check the limit.', '请确认上限金额。', '상한 금액을 확인해 주세요.', 'Revisa el límite.', 'تحقق من الحد.'],
  '任せ方を保存できません。': ['Could not save these settings.', '无法保存委托方式。', '맡기는 방식을 저장할 수 없습니다.', 'No se pudo guardar.', 'تعذر الحفظ.'],
  '他の所で変わりました。読み直してください。': ['This changed somewhere else. Reload and try again.', '已在其他地方更改。请重新读取。', '다른 곳에서 바뀌었습니다. 다시 읽어 주세요.', 'Cambió en otro lugar. Vuelve a cargar.', 'تغيّر في مكان آخر. أعد التحميل.'],
  'この事には、もう答えられません。': ['You can no longer answer this.', '已无法回答此事项。', '이 일에는 더 이상 답할 수 없습니다.', 'Ya no puedes responder a esto.', 'لم يعد بإمكانك الرد على هذا.'],
  'お金を払う・送る': ['Pay or send money', '付款・转账', '돈을 내기·보내기', 'Pagar o enviar dinero', 'الدفع أو إرسال المال'],
  '購入・広告費・送金': ['Purchases, ad spend, transfers', '购买・广告费・汇款', '구매·광고비·송금', 'Compras, publicidad, transferencias', 'المشتريات، الإعلانات، التحويلات'],
  '受け取り口座を出す・変える': ['Share or change payout account', '提供・更改收款账户', '받는 계좌 제출·변경', 'Dar o cambiar la cuenta de cobro', 'تقديم حساب الاستلام أو تغييره'],
  '報酬の受け取り口座の登録': ['Registering the account for earnings', '登记报酬收款账户', '보수 받는 계좌 등록', 'Registrar la cuenta para cobrar', 'تسجيل حساب استلام الأرباح'],
  '身分証・本人確認の書類を出す': ['Submit ID documents', '提交身份证件・身份验证文件', '신분증·본인 확인 서류 제출', 'Enviar documentos de identidad', 'تقديم وثائق الهوية'],
  '身分証の画像の提出': ['Uploading a photo of your ID', '提交身份证件图片', '신분증 이미지 제출', 'Subir una foto de tu documento', 'رفع صورة الهوية'],
  '名前・住所・電話・メールを出す': ['Share name, address, phone, email', '提供姓名・地址・电话・邮箱', '이름·주소·전화·메일 제출', 'Dar nombre, dirección, teléfono, correo', 'تقديم الاسم والعنوان والهاتف والبريد'],
  '会員登録の欄': ['Sign-up form fields', '会员注册栏', '회원 가입 항목', 'Campos de registro', 'حقول التسجيل'],
  '新しいサービスに登録する・規約に同意する': ['Sign up for new services, accept terms', '注册新服务・同意条款', '새 서비스 가입·약관 동의', 'Registrarse en servicios, aceptar términos', 'التسجيل في خدمات جديدة وقبول الشروط'],
  '仕事のサイトへの登録': ['Signing up to a job site', '注册工作网站', '일자리 사이트 가입', 'Registrarse en un sitio de trabajo', 'التسجيل في موقع عمل'],
  '応募・返信・納品を送る': ['Send applications, replies, deliveries', '发送申请・回复・交付', '지원·답장·납품 보내기', 'Enviar solicitudes, respuestas, entregas', 'إرسال الطلبات والردود والتسليمات'],
  '案件への応募': ['Applying to a job', '申请项目', '안건 지원', 'Postularse a un trabajo', 'التقدم لعمل'],
  '人に見える所へ出す': ['Publish where others can see', '发布到他人可见处', '남이 볼 수 있는 곳에 내기', 'Publicar donde otros lo vean', 'النشر حيث يراه الآخرون'],
  '記事・投稿・出品': ['Articles, posts, listings', '文章・帖子・上架', '글·게시물·출품', 'Artículos, publicaciones, anuncios', 'مقالات ومنشورات وعروض'],
  '下ごしらえ': ['Prep work', '准备工作', '밑준비', 'Preparación', 'أعمال التحضير'],
  '調べる・下書き・加工': ['Research, drafts, editing', '调查・草稿・加工', '조사·초안·가공', 'Investigar, borradores, edición', 'البحث والمسودات والتحرير'],
  '氏名': ['Full name', '姓名', '성명', 'Nombre completo', 'الاسم الكامل'],
  '電話番号': ['Phone number', '电话号码', '전화번호', 'Teléfono', 'رقم الهاتف'],
  '住所': ['Address', '地址', '주소', 'Dirección', 'العنوان'],
  '本人確認の書類': ['ID document', '身份验证文件', '본인 확인 서류', 'Documento de identidad', 'وثيقة الهوية'],
  'カード': ['Card', '银行卡', '카드', 'Tarjeta', 'البطاقة'],
  '支払う額': ['Amount to pay', '支付金额', '지불 금액', 'Importe a pagar', 'المبلغ المدفوع'],
  '文': ['Text', '文字', '글', 'Texto', 'النص'],
  'ファイル': ['File', '文件', '파일', 'Archivo', 'الملف'],
} as const;

/**
 * 段の名前（たずねる・知らせる・任せる）。「任せる」は、ほかの辞書（接続ごとの任せる範囲）で「Allow」と訳されていて、
 * 「許可する」と並ぶと紛れるので、段の名前だけは、この辞書の訳を直接使う。
 */
export function noahTrustLevelText(source: 'たずねる' | '知らせる' | '任せる', locale: string): string {
  const index = (NOAH_LOCALES as readonly string[]).indexOf(locale) - 1;
  return index >= 0 ? NOAH_TRUST_MESSAGES[source][index] ?? source : source;
}
