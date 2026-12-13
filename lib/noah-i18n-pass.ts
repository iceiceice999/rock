// Pass（つなげると付く番号つきの券。task 279）の 1 行の文言。日本語の元の文の後に、英語・中国語・韓国語・スペイン語・アラビア語。
// 数は、画面の側が、その言葉の区切り方（Intl.NumberFormat）で整えて渡す。
export const NOAH_PASS_MESSAGES = {
  'Pass No.{number} ・ この Agent の Pass は {count} 枚': ['Pass No.{number} · Passes for this Agent: {count}', 'Pass 编号 {number} · 此 Agent 的 Pass 共 {count} 张', 'Pass No.{number} · 이 Agent의 Pass는 {count}장', 'Pass n.º {number} · Pases de este Agent: {count}', 'Pass رقم {number} · عدد Pass لهذا الوكيل: {count}'],
  'この Agent の Pass は {count} 枚。つなげると、あなたの番号が付きます': ['Passes for this Agent: {count}. Connect and you get your own number.', '此 Agent 的 Pass 共 {count} 张。连接后会为你编上号码。', '이 Agent의 Pass는 {count}장입니다. 연결하면 내 번호가 붙습니다.', 'Pases de este Agent: {count}. Al conectarte, recibes tu número.', 'عدد Pass لهذا الوكيل: {count}. عند الاتصال تحصل على رقمك.'],
  'つなげると、Pass No.1 です': ['Connect and you will be Pass No.1.', '连接后，你就是 Pass 1 号。', '연결하면 Pass No.1이 됩니다.', 'Al conectarte, serás el Pass n.º 1.', 'عند الاتصال ستكون صاحب Pass رقم 1.'],
} satisfies Record<string, readonly [string, string, string, string, string]>;
