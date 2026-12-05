/**
 * Agent をながめる並び（components/noah-deck.tsx）と、係の顔に添える性格（lib/noah-character.ts）の文。en / zh-CN / ko / es / ar の順。
 * 願いの入口（なにがほしい？）と、その場で答える小さな Agent は、最初は日本語だけで出す（最初の相手は日本・日本語。2026-11-21）。
 */
export const NOAH_WISH_MESSAGES: Record<string, readonly [string, string, string, string, string]> = {
  'Agent をながめる': ['Browse Agents', '浏览 Agent', 'Agent 둘러보기', 'Ver Agentes', 'تصفّح الوكلاء'],
  'ここまで見ました。続きを読み込んでいます…': ['You have seen these. Loading more…', '已经看到这里，正在加载更多…', '여기까지 봤습니다. 더 불러오는 중…', 'Ya viste estos. Cargando más…', 'شاهدت هذه. جارٍ تحميل المزيد…'],
  せっかち: ['Quick', '急性子', '성급이', 'Veloz', 'سريع'],
  きっちり: ['Careful worker', '认真派', '꼼꼼이', 'Metódico', 'دقيق'],
  きよう: ['Handy', '多面手', '재주꾼', 'Mañoso', 'متعدد المهارات'],
  にんきもの: ['Popular', '人气王', '인기쟁이', 'Popular', 'محبوب'],
  しんじん: ['Newcomer', '新人', '새내기', 'Novato', 'وافد جديد'],
  おおらか: ['Easygoing', '大方', '너그러움', 'Abierto', 'منفتح'],
  しんちょう: ['Cautious', '谨慎', '신중이', 'Prudente', 'حذر'],
  おうち好き: ['Homebody', '宅家派', '집순이', 'Casero', 'محب للبيت'],
  のんびり: ['Laid-back', '悠闲', '느긋이', 'Tranquilo', 'هادئ'],
  おしゃべり: ['Talkative', '话痨', '수다쟁이', 'Hablador', 'ثرثار'],
  '{count} 人が接続しています': ['{count} people are connected', '{count} 人已连接', '{count}명이 연결 중', '{count} personas conectadas', '{count} أشخاص متصلون'],
  '道具が {count} 個あります': ['Has {count} tools', '有 {count} 个工具', '도구 {count}개', 'Tiene {count} herramientas', 'لديه {count} أدوات'],
  '1 回押すだけで接続できます': ['Connects with one tap', '点一下即可连接', '한 번 누르면 연결됩니다', 'Se conecta con un toque', 'يتصل بنقرة واحدة'],
  'Noah で、動く事を確かめました': ['Noah has checked that it runs', 'Noah 已确认可以运行', 'Noah가 작동을 확인했습니다', 'Noah comprobó que funciona', 'تحقق Noah من أنه يعمل'],
  'スマホで、今すぐ動きます': ['Runs on your phone right now', '手机上立即可用', '휴대폰에서 바로 작동합니다', 'Funciona ya en tu teléfono', 'يعمل على هاتفك الآن'],
  'ブラウザで試せます': ['You can try it in the browser', '可在浏览器中试用', '브라우저에서 써 볼 수 있습니다', 'Puedes probarlo en el navegador', 'يمكنك تجربته في المتصفح'],
  '鍵が要ります': ['Needs a key', '需要密钥', '키가 필요합니다', 'Necesita una clave', 'يحتاج إلى مفتاح'],
  'Mac の中で動きます': ['Runs inside your Mac', '在你的 Mac 里运行', 'Mac 안에서 작동합니다', 'Funciona dentro de tu Mac', 'يعمل داخل جهاز Mac'],
  'Noah では、まだ動かしていません': ['Noah has not run it yet', 'Noah 还没有运行过', 'Noah에서 아직 실행하지 않았습니다', 'Noah aún no lo ha ejecutado', 'لم يشغّله Noah بعد'],
};
