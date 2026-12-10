/**
 * ホームの数（docs/noah/spec-250-first-look.md の 5 章）の文。en / zh-CN / ko / es / ar の順。
 * 鍵は、画面に出す日本語の文そのもの。
 * 「件数」「検索」は、もう別の辞書（noah-i18n-results.ts・noah-i18n-entrance.ts）にあるので、ここには書かない。
 */
export const NOAH_HOME_SIGNALS_MESSAGES: Record<string, readonly [string, string, string, string, string]> = {
  'ホームの数（直近 14 日）': ['Home numbers (last 14 days)', '首页数据（最近 14 天）', '홈 지표 (최근 14일)', 'Cifras de inicio (últimos 14 días)', 'أرقام الصفحة الرئيسية (آخر 14 يومًا)'],
  'ホームを開いた数と、カードを 1 枚でも押した数は、タブごとに 1 回だけ数えます。検索は、同じタブの同じ言葉を 1 回だけ数えます。入れた言葉は残さず、0 件だった検索の分野だけを残します。': [
    'Home opens and card taps are counted once per tab. A search is counted once per tab for the same words. The words themselves are never kept; only the category of searches with no results is kept.',
    '打开首页的次数和至少点开一张卡片的次数，每个标签页只计一次。搜索在同一标签页中相同的词只计一次。不保存输入的词，只保存无结果搜索的分类。',
    '홈을 연 수와 카드를 한 장이라도 누른 수는 탭마다 한 번만 셉니다. 검색은 같은 탭에서 같은 말을 한 번만 셉니다. 입력한 말은 남기지 않고, 결과가 0건인 검색의 분야만 남깁니다.',
    'Las aperturas del inicio y los toques en tarjetas se cuentan una vez por pestaña. Una búsqueda se cuenta una vez por pestaña para las mismas palabras. Las palabras nunca se guardan; solo se guarda la categoría de las búsquedas sin resultados.',
    'يُحسب فتح الصفحة الرئيسية والنقر على بطاقة مرة واحدة لكل علامة تبويب. ويُحسب البحث مرة واحدة لكل علامة تبويب للكلمات نفسها. لا تُحفظ الكلمات المدخلة؛ يُحفظ فقط مجال عمليات البحث التي لم تُرجع نتائج.',
  ],
  '14 日の合計: ホームを開いた {open} · カードを押した {card}（{cardRate}） · 検索 {search} · 0 件 {zero}（{zeroRate}）': [
    '14-day total: home opens {open} · card taps {card} ({cardRate}) · searches {search} · no results {zero} ({zeroRate})',
    '14 天合计：打开首页 {open} · 点开卡片 {card}（{cardRate}） · 搜索 {search} · 无结果 {zero}（{zeroRate}）',
    '14일 합계: 홈 열기 {open} · 카드 누름 {card} ({cardRate}) · 검색 {search} · 0건 {zero} ({zeroRate})',
    'Total de 14 días: aperturas del inicio {open} · toques en tarjetas {card} ({cardRate}) · búsquedas {search} · sin resultados {zero} ({zeroRate})',
    'إجمالي 14 يومًا: فتح الصفحة الرئيسية {open} · النقر على بطاقة {card} ({cardRate}) · عمليات البحث {search} · بلا نتائج {zero} ({zeroRate})',
  ],
  '日ごとの、ホームを開いた数・カードを押した数・検索の数・0 件の数': ['Per day: home opens, card taps, searches and searches with no results', '每日的打开首页次数、点开卡片次数、搜索次数和无结果次数', '날짜별 홈 열기 수·카드 누름 수·검색 수·0건 수', 'Por día: aperturas del inicio, toques en tarjetas, búsquedas y búsquedas sin resultados', 'لكل يوم: فتح الصفحة الرئيسية والنقر على البطاقات وعمليات البحث وعمليات البحث بلا نتائج'],
  '日付': ['Date', '日期', '날짜', 'Fecha', 'التاريخ'],
  'ホームを開いた': ['Home opens', '打开首页', '홈 열기', 'Aperturas del inicio', 'فتح الصفحة الرئيسية'],
  'カードを押した': ['Card taps', '点开卡片', '카드 누름', 'Toques en tarjetas', 'النقر على بطاقة'],
  '割合': ['Rate', '比例', '비율', 'Proporción', 'النسبة'],
  '0 件': ['No results', '无结果', '0건', 'Sin resultados', 'بلا نتائج'],
  '0 件だった検索の分野（14 日の合計）': ['Categories of searches with no results (14-day total)', '无结果搜索的分类（14 天合计）', '결과가 0건인 검색의 분야 (14일 합계)', 'Categorías de búsquedas sin resultados (total de 14 días)', 'مجالات عمليات البحث بلا نتائج (إجمالي 14 يومًا)'],
  '0 件だった検索の、分野ごとの件数': ['Searches with no results, by category', '无结果搜索按分类的数量', '결과가 0건인 검색의 분야별 건수', 'Búsquedas sin resultados por categoría', 'عمليات البحث بلا نتائج حسب المجال'],
  '分野': ['Category', '分类', '분야', 'Categoría', 'المجال'],
  '直近 14 日に、0 件だった検索はありません。': ['No searches ended with no results in the last 14 days.', '最近 14 天没有无结果的搜索。', '최근 14일 동안 결과가 0건인 검색은 없습니다.', 'Ninguna búsqueda terminó sin resultados en los últimos 14 días.', 'لم تنتهِ أي عملية بحث بلا نتائج في آخر 14 يومًا.'],
};
