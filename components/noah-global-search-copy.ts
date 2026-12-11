import type { NoahLocale } from '@/lib/noah-i18n';

export type NoahGlobalSearchCopy = {
  search: string;
  searchAria: string;
  placeholder: string;
  close: string;
  recent: string;
  clearRecent: string;
  noRecent: string;
  ideas: string;
  popular: string;
  loading: string;
  loadFailed: string;
  retry: string;
  noIdeas: string;
  noPopular: string;
  chips: string;
  helpers: string;
  near: string;
  noMatches: string;
  instant: string;
  results: string;
};

const COPY: Record<NoahLocale, NoahGlobalSearchCopy> = {
  ja: {
    search: '検索',
    searchAria: 'NoahのAgentを検索',
    placeholder: 'Agentや、できることを検索',
    close: '検索を閉じる',
    recent: '最近の検索',
    clearRecent: '履歴を消す',
    noRecent: '最近の検索はまだありません。',
    ideas: 'あなたへのアイデア',
    popular: 'Noahで人気',
    loading: '候補を読み込んでいます…',
    loadFailed: '候補を読み込めませんでした。検索はそのまま使えます。',
    retry: 'もう一度読む',
    noIdeas: 'おすすめできるAgentをまだ確認できません。',
    noPopular: '人気のAgentをまだ確認できません。',
    chips: 'こんな事を頼めます',
    helpers: 'すぐ答えられる小さな Agent',
    near: '近い Agent',
    noMatches: '合う Agent は、まだありません。Enter で、ほかの探し方を出します。',
    instant: 'その場で答える',
    results: '検索結果',
  },
  en: {
    search: 'Search',
    searchAria: 'Search Noah agents',
    placeholder: 'Search agents and what they can do',
    close: 'Close search',
    recent: 'Recent searches',
    clearRecent: 'Clear history',
    noRecent: 'No recent searches yet.',
    ideas: 'Ideas for you',
    popular: 'Popular on Noah',
    loading: 'Loading suggestions…',
    loadFailed: 'Suggestions could not be loaded. Search is still available.',
    retry: 'Try again',
    noIdeas: 'No agent ideas are available yet.',
    noPopular: 'Popular agents are not available yet.',
    chips: 'Things you can ask for',
    helpers: 'Small agents that answer now',
    near: 'Nearby agents',
    noMatches: 'No matching agents yet. Press Enter for more ways to look.',
    instant: 'Answers now',
    results: 'Search results',
  },
  'zh-CN': {
    search: '搜索',
    searchAria: '搜索 Noah Agent',
    placeholder: '搜索 Agent 或它能完成的事',
    close: '关闭搜索',
    recent: '最近搜索',
    clearRecent: '清除记录',
    noRecent: '还没有最近搜索。',
    ideas: '为你推荐的灵感',
    popular: 'Noah 热门',
    loading: '正在加载推荐…',
    loadFailed: '无法加载推荐，但仍可继续搜索。',
    retry: '重试',
    noIdeas: '暂时没有可推荐的 Agent。',
    noPopular: '暂时无法确认热门 Agent。',
    chips: '你可以这样请求',
    helpers: '可以立即回答的小 Agent',
    near: '相近的 Agent',
    noMatches: '暂时没有匹配的 Agent。按 Enter 查看其他方式。',
    instant: '立即回答',
    results: '搜索结果',
  },
  ko: {
    search: '검색',
    searchAria: 'Noah Agent 검색',
    placeholder: 'Agent와 할 수 있는 일을 검색',
    close: '검색 닫기',
    recent: '최근 검색',
    clearRecent: '기록 지우기',
    noRecent: '최근 검색이 아직 없습니다.',
    ideas: '나를 위한 아이디어',
    popular: 'Noah 인기 Agent',
    loading: '추천을 불러오는 중…',
    loadFailed: '추천을 불러오지 못했습니다. 검색은 계속 사용할 수 있습니다.',
    retry: '다시 시도',
    noIdeas: '아직 추천할 수 있는 Agent가 없습니다.',
    noPopular: '아직 인기 Agent를 확인할 수 없습니다.',
    chips: '이런 일을 부탁할 수 있어요',
    helpers: '바로 답하는 작은 Agent',
    near: '비슷한 Agent',
    noMatches: '맞는 Agent가 아직 없습니다. Enter로 다른 방법을 볼 수 있습니다.',
    instant: '바로 답변',
    results: '검색 결과',
  },
  es: {
    search: 'Buscar',
    searchAria: 'Buscar agentes en Noah',
    placeholder: 'Busca agentes y lo que pueden hacer',
    close: 'Cerrar búsqueda',
    recent: 'Búsquedas recientes',
    clearRecent: 'Borrar historial',
    noRecent: 'Aún no hay búsquedas recientes.',
    ideas: 'Ideas para ti',
    popular: 'Popular en Noah',
    loading: 'Cargando sugerencias…',
    loadFailed:
      'No se pudieron cargar las sugerencias. La búsqueda sigue disponible.',
    retry: 'Reintentar',
    noIdeas: 'Todavía no hay agentes para recomendar.',
    noPopular: 'Todavía no se pueden confirmar agentes populares.',
    chips: 'Puedes pedir cosas como estas',
    helpers: 'Agentes pequeños que responden ahora',
    near: 'Agentes parecidos',
    noMatches: 'Aún no hay agentes coincidentes. Pulsa Enter para ver otras formas.',
    instant: 'Responde ahora',
    results: 'Resultados de búsqueda',
  },
  ar: {
    search: 'بحث',
    searchAria: 'البحث عن وكلاء Noah',
    placeholder: 'ابحث عن الوكلاء وما يمكنهم فعله',
    close: 'إغلاق البحث',
    recent: 'عمليات البحث الأخيرة',
    clearRecent: 'مسح السجل',
    noRecent: 'لا توجد عمليات بحث حديثة بعد.',
    ideas: 'أفكار لك',
    popular: 'الرائج على Noah',
    loading: 'جارٍ تحميل الاقتراحات…',
    loadFailed: 'تعذر تحميل الاقتراحات. لا يزال البحث متاحًا.',
    retry: 'إعادة المحاولة',
    noIdeas: 'لا توجد اقتراحات لوكلاء حتى الآن.',
    noPopular: 'لا يمكن تأكيد الوكلاء الرائجين حتى الآن.',
    chips: 'يمكنك طلب أشياء مثل هذه',
    helpers: 'وكلاء صغار يجيبون الآن',
    near: 'وكلاء قريبون',
    noMatches: 'لا توجد وكلاء مطابقة بعد. اضغط Enter لطرق أخرى.',
    instant: 'يجيب الآن',
    results: 'نتائج البحث',
  },
};

export function noahGlobalSearchCopy(locale: NoahLocale): NoahGlobalSearchCopy {
  return COPY[locale];
}
