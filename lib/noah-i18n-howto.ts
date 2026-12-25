/**
 * 使い方のカードと、そろえた呼び名（docs/noah/spec-250-first-look.md の 4 章）の文。en / zh-CN / ko / es / ar の順。
 * 鍵は、画面に出す日本語の文そのもの。
 */
export const NOAH_HOWTO_MESSAGES: Record<string, readonly [string, string, string, string, string]> = {
  'はじめての方へ': ['New to Noah?', '初次使用', '처음 오셨나요?', '¿Es tu primera vez?', 'هل أنت جديد هنا؟'],
  '使い方を閉じる': ['Close the guide', '关闭使用说明', '사용 방법 닫기', 'Cerrar la guía', 'إغلاق الدليل'],
  // ホームの 1 文・成果の 1 行・並び・「場所を見る」案内（docs/precedents/rulings/noah-home.md）。
  'やってほしい事を選ぶと、Agent が仕事をして、成果をここに届けます。': ['Choose what you want done. An agent does the work and delivers the results here.', '选择你想做的事，Agent 会完成工作，并把成果送到这里。', '원하는 일을 고르면 Agent가 일을 하고, 결과를 여기로 전달합니다.', 'Elige lo que quieres que se haga. Un agente hace el trabajo y te entrega aquí los resultados.', 'اختر ما تريد إنجازه، فينفّذ الوكيل العمل ويسلّمك النتائج هنا.'],
  'Agent に頼んだ仕事の成果が、ここに届きます。': ['Results from work you give to agents arrive here.', '你交给 Agent 的工作成果会送到这里。', 'Agent에게 맡긴 일의 결과가 여기에 도착합니다.', 'Aquí llegan los resultados del trabajo que encargas a los agentes.', 'تصل هنا نتائج الأعمال التي تطلبها من الوكلاء.'],
  'この 1 か月': ['Past month', '最近一个月', '최근 한 달', 'Último mes', 'الشهر الأخير'],
  '場所を見る': ['Show me where', '查看位置', '위치 보기', 'Ver dónde está', 'أرني المكان'],
  'ここを押すと、やりたい事で Agent を絞り込めます。': ['Press here to filter agents by what you want to do.', '点这里，可以按想做的事筛选 Agent。', '여기를 누르면 하고 싶은 일로 Agent를 추릴 수 있습니다.', 'Pulsa aquí para filtrar los agentes según lo que quieres hacer.', 'اضغط هنا لتصفية الوكلاء حسب ما تريد فعله.'],
  'このカードを押すと、Agent の画面へ行きます。そこで「接続」を押します。': ['Press this card to go to the agent’s page. Then press “Connect” there.', '点这张卡片会进入 Agent 的页面。在那里点“连接”。', '이 카드를 누르면 Agent 화면으로 갑니다. 거기에서 ‘연결’을 누릅니다.', 'Pulsa esta tarjeta para ir a la página del agente. Allí, pulsa «Conectar».', 'اضغط هذه البطاقة للانتقال إلى صفحة الوكيل، ثم اضغط «اتصال» هناك.'],
  'このカードを押した先の画面で、やってほしい事を言葉で書いて送ります。': ['Press this card. On the page that opens, write what you want done and send it.', '点这张卡片，在打开的页面里写下想做的事并发送。', '이 카드를 누르면 열리는 화면에서 원하는 일을 글로 써서 보냅니다.', 'Pulsa esta tarjeta. En la página que se abre, escribe lo que quieres y envíalo.', 'اضغط هذه البطاقة، ثم اكتب ما تريد إنجازه في الصفحة التي تفتح وأرسله.'],
  '成果は、ここに届きます。届いた成果を押すと、中身が開きます。': ['Results arrive here. Press a result to open it.', '成果会送到这里。点已送达的成果即可打开内容。', '결과는 여기에 도착합니다. 도착한 결과를 누르면 내용이 열립니다.', 'Los resultados llegan aquí. Pulsa uno para abrirlo.', 'تصل النتائج هنا. اضغط على أي نتيجة لفتح محتواها.'],
  '今の画面には、指せる場所がありません。': ['There is nothing to point to on this screen right now.', '当前画面上没有可以指出的位置。', '지금 화면에는 가리킬 곳이 없습니다.', 'Ahora mismo no hay nada que señalar en esta pantalla.', 'لا يوجد ما يمكن الإشارة إليه في هذه الشاشة الآن.'],
  '前の場所へ': ['Previous place', '上一个位置', '이전 위치', 'Lugar anterior', 'المكان السابق'],
  '次の場所へ': ['Next place', '下一个位置', '다음 위치', 'Lugar siguiente', 'المكان التالي'],
  '案内を閉じる': ['Close the tour', '关闭引导', '안내 닫기', 'Cerrar el recorrido', 'إغلاق الجولة'],
  'ホームで、押す所を 1 つずつ見られます。': ['See where to press on the home page, one place at a time.', '可以在首页逐个查看要点的位置。', '홈에서 누를 곳을 하나씩 볼 수 있습니다.', 'Mira en la página de inicio dónde pulsar, un lugar cada vez.', 'شاهد في الصفحة الرئيسية أين تضغط، مكانًا بعد آخر.'],
  'ホームで場所を見る': ['Show me on the home page', '在首页查看位置', '홈에서 위치 보기', 'Ver en la página de inicio', 'أرني في الصفحة الرئيسية'],
};
