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
  },
};

export function noahGlobalSearchCopy(locale: NoahLocale): NoahGlobalSearchCopy {
  return COPY[locale];
}
