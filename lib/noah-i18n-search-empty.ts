/**
 * 0 件の画面と、困りごとから選ぶ（docs/noah/spec-250-first-look.md の 3 章）の文。en / zh-CN / ko / es / ar の順。
 * 鍵は、画面に出す日本語の文そのもの。
 */
export const NOAH_SEARCH_EMPTY_MESSAGES: Record<string, readonly [string, string, string, string, string]> = {
  '「{query}」に合う Agent は、まだありません。': [
    'No agent matches “{query}” yet.',
    '还没有符合“{query}”的 Agent。',
    '“{query}”에 맞는 Agent가 아직 없습니다.',
    'Todavía no hay ningún agente para «{query}».',
    'لا يوجد بعد Agent يناسب «{query}».',
  ],
  'すぐ答えられる小さな Agent': [
    'Small agents that answer right away',
    '可以马上回答的小 Agent',
    '바로 답하는 작은 Agent',
    'Agentes pequeños que responden al momento',
    'Agents صغيرة تجيب فورًا',
  ],
  'この困りごとを Eve に伝えて、Agent を作る': [
    'Tell Eve about this problem and build an agent',
    '把这个困扰告诉 Eve，做一个 Agent',
    '이 고민을 Eve에게 알려 Agent 만들기',
    'Cuéntale este problema a Eve y crea un agente',
    'أخبر Eve بهذه المشكلة وأنشئ Agent',
  ],
  '「{query}」に合う Agent を作りたいです。': [
    'I want to build an agent for “{query}”.',
    '我想做一个符合“{query}”的 Agent。',
    '“{query}”에 맞는 Agent를 만들고 싶어요.',
    'Quiero crear un agente para «{query}».',
    'أريد إنشاء Agent يناسب «{query}».',
  ],
};
