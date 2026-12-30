import type { NoahPinTopic } from './noah-pins.ts';

export const NOAH_CLAUDE_MCP_URL = 'https://sky-marketplace.noellesugar1.chatgpt.site/mcp';
/** 会社の説明の文（2026-12-11 本人決定。R-company-role-01）。画面と辞書はここから読む。文を変える時は README.md と docs/structure/05-business.md も同じ文にする。 */
export const NOAH_COMPANY_ROLE = 'Eve は Agent をビルドする道具。Noah は Agent の名義と取引を記録する場';
export const NOAH_STORE_GUIDE_ROOT = '/noah/store-guides';

export type NoahStoreGuideId = 'eve-workshop' | 'claude-mcp' | 'agent-gif' | 'how-to-use-noah';

export const NOAH_STORE_GUIDES = [
  {
    id: 'eve-workshop', title: 'EveでAgentを作る',
    summary: '作りたい仕事を伝えて、Agentの設計を始める。',
    href: '/noah/learn#eve-workshop', video: `${NOAH_STORE_GUIDE_ROOT}/eve-workshop.mp4`,
    captions: `${NOAH_STORE_GUIDE_ROOT}/eve-workshop.vtt`,
  },
  {
    id: 'claude-mcp', title: 'ClaudeからNoah MCPを使う',
    summary: 'ClaudeからNoahを使うための接続手順。',
    href: '/noah/learn?guide=claude-mcp', video: null, captions: null,
  },
  {
    id: 'agent-gif', title: '自分のエージェントのGIF動画を作る',
    summary: '自分のAgentの動く表紙を作って確認する。',
    href: '/noah/learn?guide=agent-gif', video: `${NOAH_STORE_GUIDE_ROOT}/agent-gif.mp4`,
    captions: `${NOAH_STORE_GUIDE_ROOT}/agent-gif.vtt`,
  },
  {
    id: 'how-to-use-noah', title: 'Noahの使い方',
    summary: 'Agentを探すところから、最初の結果を見るまで。',
    href: '/noah/guides/how-to-use-noah', video: `${NOAH_STORE_GUIDE_ROOT}/how-to-use-noah.mp4`,
    captions: `${NOAH_STORE_GUIDE_ROOT}/how-to-use-noah.vtt`,
  },
] as const satisfies readonly { id: NoahStoreGuideId; title: string; summary: string; href: string; video: string | null; captions: string | null }[];

export type NoahProblemFilter = { id: string; title: string; summary: string; source?: 'noah' | 'discovered'; topic?: NoahPinTopic };
export const NOAH_PROBLEM_FILTERS = [
  { id: 'all', title: 'すべて', summary: '公開されているAgentをすべて見る。' },
  { id: 'ready', title: '接続できる', summary: 'Noahから接続を確認できるAgent。', source: 'noah' },
  { id: 'new', title: '新着', summary: '新しく見つかった公開Agent。', source: 'discovered' },
  { id: 'money', title: 'お金・税', summary: 'お金、会計、税の仕事。', topic: 'money' },
  { id: 'dev', title: '開発', summary: 'コード、テスト、運用の仕事。', topic: 'dev' },
  { id: 'research', title: '調べもの', summary: '資料を集め、根拠を確かめる。', topic: 'research' },
  { id: 'work', title: '仕事', summary: '日々の仕事と次の行動を整える。', topic: 'work' },
  { id: 'learn', title: '学び', summary: '学ぶ、教える、練習する。', topic: 'learn' },
  { id: 'life', title: '暮らし', summary: '暮らしの計画と手続きを助ける。', topic: 'life' },
  { id: 'data', title: 'データ', summary: '表や記録を整理して読み取る。', topic: 'data' },
  { id: 'media', title: '画像・動画・音', summary: '画像、動画、音声を扱う。', topic: 'media' },
  { id: 'words', title: '言葉・文章', summary: '文章、翻訳、言葉を整える。', topic: 'words' },
  { id: 'assist', title: 'アシスタント・操作', summary: '繰り返す操作や連携を任せる。', topic: 'assist' },
  { id: 'other', title: 'いろいろ', summary: 'ほかの分野から探す。', topic: 'other' },
] as const satisfies readonly NoahProblemFilter[];

export function noahStoreFilterHref(filter: NoahProblemFilter, search: string | URLSearchParams = '') {
  const params = new URLSearchParams(typeof search === 'string' ? search : search.toString());
  params.delete('collectionSource');
  params.delete('collectionTopic');
  params.delete('guide');
  if (filter.source) params.set('collectionSource', filter.source);
  if (filter.topic) params.set('collectionTopic', filter.topic);
  return `/noah${params.size ? `?${params}` : ''}#noah-collection`;
}

export function noahGuide(id: NoahStoreGuideId) {
  return NOAH_STORE_GUIDES.find(guide => guide.id === id)!;
}
