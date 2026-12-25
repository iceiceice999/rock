/**
 * 使い方のカードと、そろえた呼び名（docs/noah/spec-250-first-look.md の 4 章）の文。en / zh-CN / ko / es / ar の順。
 * 鍵は、画面に出す日本語の文そのもの。
 */
export const NOAH_HOWTO_MESSAGES: Record<string, readonly [string, string, string, string, string]> = {
  'はじめての方へ': ['New to Noah?', '初次使用', '처음 오셨나요?', '¿Es tu primera vez?', 'هل أنت جديد هنا؟'],
  '使い方を閉じる': ['Close the guide', '关闭使用说明', '사용 방법 닫기', 'Cerrar la guía', 'إغلاق الدليل'],
  // ホームの 1 文・成果の 1 行・並び・「場所を見る」案内（docs/precedents/rulings/noah-home.md）。
  // 1 文と 1 行は、390px の幅でも 1 行に収まる長さにする。
  '頼むと、Agent が仕事をして、成果がここに届く。': ['Ask, and an agent delivers the results here.', '交代一声，Agent 完成工作，成果送到这里。', '맡기면 Agent가 일하고, 결과가 여기로 옵니다.', 'Pide, y un agente te trae aquí el resultado.', 'اطلب، فينجز الوكيل العمل وتصلك النتيجة هنا.'],
  'Agent に頼んだ仕事の成果が、ここに届きます': ['Results from your agents arrive here', '交给 Agent 的工作成果会送到这里', 'Agent에게 맡긴 일의 결과가 여기에 옵니다', 'Aquí llegan los resultados de tus agentes', 'تصل هنا نتائج ما طلبته من الوكلاء'],
  'この 1 か月': ['Past month', '最近一个月', '최근 한 달', 'Último mes', 'الشهر الأخير'],
  'ランキング': ['Ranking', '排行榜', '랭킹', 'Ranking', 'الترتيب'],
  'まだ順位がありません。サインインしてつないだ人の数で、順位が決まります。': ['No ranking yet. It follows how many signed-in people have connected.', '还没有排名。排名按登录后连接的人数决定。', '아직 순위가 없습니다. 로그인하고 연결한 사람 수로 순위가 정해집니다.', 'Aún no hay clasificación. Depende de cuántas personas se han conectado tras iniciar sesión.', 'لا يوجد ترتيب بعد. يُحدَّد الترتيب بعدد الأشخاص الذين سجّلوا الدخول واتصلوا.'],
  '詳細の「つないだ人」とは、数え方が違います。': ['The “connected” count on the detail page is counted differently.', '详情页的“已连接”人数，计算方式不同。', '상세 화면의 「연결한 사람」과는 세는 방법이 다릅니다.', 'El número de «conectados» de la página de detalle se cuenta de otra forma.', 'عدد «المتصلين» في صفحة التفاصيل يُحسب بطريقة مختلفة.'],
  'シルバ: 銘柄情報': ['Silva: timeline listings', 'Silva：时间线项目', '실바: 타임라인 종목', 'Silva: fichas de la cronología', 'سيلفا: قوائم الخط الزمني'],
  '場所を見る': ['Show me where', '查看位置', '위치 보기', 'Ver dónde está', 'أرني المكان'],
  'ここを押すと、この Agent の画面へ行きます。': ['Press here to go to this agent’s page.', '点这里，进入这个 Agent 的页面。', '여기를 누르면 이 Agent의 화면으로 갑니다.', 'Pulsa aquí para ir a la página de este agente.', 'اضغط هنا للانتقال إلى صفحة هذا الوكيل.'],
  'ここを押すと、その目的の Agent の一覧へ行きます。': ['Press here to go to the agents for that goal.', '点这里，进入对应目标的 Agent 列表。', '여기를 누르면 그 목적에 맞는 Agent 목록으로 갑니다.', 'Pulsa aquí para ir a los agentes de ese objetivo.', 'اضغط هنا للانتقال إلى وكلاء ذلك الهدف.'],
  'ここを押すと、一覧の並びを選べます。': ['Press here to choose how the list is sorted.', '点这里，选择列表的排序。', '여기를 누르면 목록 정렬을 고를 수 있습니다.', 'Pulsa aquí para elegir el orden de la lista.', 'اضغط هنا لاختيار ترتيب القائمة.'],
  'ここを押すと、受け取った仕事へ行きます。': ['Press here to go to the work you received.', '点这里，进入收到的工作。', '여기를 누르면 받은 작업으로 갑니다.', 'Pulsa aquí para ir a los trabajos recibidos.', 'اضغط هنا للانتقال إلى الأعمال التي استلمتها.'],
  'ここを押すと、Eve の画面へ行きます。': ['Press here to go to Eve’s page.', '点这里，进入 Eve 的页面。', '여기를 누르면 Eve 화면으로 갑니다.', 'Pulsa aquí para ir a la página de Eve.', 'اضغط هنا للانتقال إلى صفحة Eve.'],
  '今の画面には、指せる場所がありません。': ['There is nothing to point to on this screen right now.', '当前画面上没有可以指出的位置。', '지금 화면에는 가리킬 곳이 없습니다.', 'Ahora mismo no hay nada que señalar en esta pantalla.', 'لا يوجد ما يمكن الإشارة إليه في هذه الشاشة الآن.'],
  '前の場所へ': ['Previous place', '上一个位置', '이전 위치', 'Lugar anterior', 'المكان السابق'],
  '次の場所へ': ['Next place', '下一个位置', '다음 위치', 'Lugar siguiente', 'المكان التالي'],
  '案内を閉じる': ['Close the tour', '关闭引导', '안내 닫기', 'Cerrar el recorrido', 'إغلاق الجولة'],
  'ホームで、押す所を 1 つずつ見られます。': ['See where to press on the home page, one place at a time.', '可以在首页逐个查看要点的位置。', '홈에서 누를 곳을 하나씩 볼 수 있습니다.', 'Mira en la página de inicio dónde pulsar, un lugar cada vez.', 'شاهد في الصفحة الرئيسية أين تضغط، مكانًا بعد آخر.'],
  'ホームで場所を見る': ['Show me on the home page', '在首页查看位置', '홈에서 위치 보기', 'Ver en la página de inicio', 'أرني في الصفحة الرئيسية'],
};
