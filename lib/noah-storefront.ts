import type { NoahPinTopic } from './noah-pins.ts';

export const NOAH_CLAUDE_MCP_URL = 'https://sky-marketplace.noellesugar1.chatgpt.site/mcp';
export const NOAH_STORE_GUIDE_ROOT = '/noah/store-guides';

export type NoahStoreGuideId = 'eve-workshop' | 'claude-mcp' | 'agent-gif' | 'how-to-use-noah';

export const NOAH_STORE_GUIDES = [
  {
    id: 'eve-workshop', title: 'Eve Workshop',
    summary: '作りたい仕事を伝えて、Agentの設計を始める。',
    href: '/noah/guides/eve-workshop', video: `${NOAH_STORE_GUIDE_ROOT}/eve-workshop.mp4`,
    captions: `${NOAH_STORE_GUIDE_ROOT}/eve-workshop.vtt`,
  },
  {
    id: 'claude-mcp', title: 'Noah MCP for Claude',
    summary: 'ClaudeからNoahを使うための接続手順。',
    href: '/noah/guides/claude-mcp', video: null, captions: null,
  },
  {
    id: 'agent-gif', title: '自分のエージェントのGIF動画を作る',
    summary: '自分のAgentの動く表紙を作って確認する。',
    href: '/noah/guides/agent-gif', video: `${NOAH_STORE_GUIDE_ROOT}/agent-gif.mp4`,
    captions: `${NOAH_STORE_GUIDE_ROOT}/agent-gif.vtt`,
  },
  {
    id: 'how-to-use-noah', title: 'How to use Noah',
    summary: 'Agentを探すところから、最初の結果を見るまで。',
    href: '/noah/guides/how-to-use-noah', video: `${NOAH_STORE_GUIDE_ROOT}/how-to-use-noah.mp4`,
    captions: `${NOAH_STORE_GUIDE_ROOT}/how-to-use-noah.vtt`,
  },
] as const satisfies readonly { id: NoahStoreGuideId; title: string; summary: string; href: string; video: string | null; captions: string | null }[];

export type NoahProblemFilter = { id: string; title: string; summary: string; source?: 'noah' | 'discovered'; topic?: NoahPinTopic };
export const NOAH_PROBLEM_FILTERS = [
  { id: 'all', title: 'All', summary: '公開されているAgentをすべて見る。' },
  { id: 'ready', title: 'Ready to connect', summary: 'Noahから接続を確認できるAgent。', source: 'noah' },
  { id: 'new', title: 'Newly found', summary: '新しく見つかった公開Agent。', source: 'discovered' },
  { id: 'money', title: 'Money and taxes', summary: 'お金、会計、税の仕事。', topic: 'money' },
  { id: 'dev', title: 'Development', summary: 'コード、テスト、運用の仕事。', topic: 'dev' },
  { id: 'research', title: 'Research', summary: '資料を集め、根拠を確かめる。', topic: 'research' },
  { id: 'work', title: 'Tasks', summary: '日々の仕事と次の行動を整える。', topic: 'work' },
  { id: 'learn', title: 'Learning', summary: '学ぶ、教える、練習する。', topic: 'learn' },
  { id: 'life', title: 'Everyday life', summary: '暮らしの計画と手続きを助ける。', topic: 'life' },
  { id: 'data', title: 'Data', summary: '表や記録を整理して読み取る。', topic: 'data' },
  { id: 'media', title: 'Images, video and audio', summary: '画像、動画、音声を扱う。', topic: 'media' },
  { id: 'words', title: 'Language and writing', summary: '文章、翻訳、言葉を整える。', topic: 'words' },
  { id: 'assist', title: 'Assistants and automation', summary: '繰り返す操作や連携を任せる。', topic: 'assist' },
  { id: 'other', title: 'Other', summary: 'ほかの分野から探す。', topic: 'other' },
] as const satisfies readonly NoahProblemFilter[];

export function noahStoreFilterHref(filter: NoahProblemFilter, search: string | URLSearchParams = '') {
  const params = new URLSearchParams(typeof search === 'string' ? search : search.toString());
  params.delete('collectionSource');
  params.delete('collectionTopic');
  if (filter.source) params.set('collectionSource', filter.source);
  if (filter.topic) params.set('collectionTopic', filter.topic);
  return `/noah${params.size ? `?${params}` : ''}#noah-collection`;
}

export function noahGuide(id: NoahStoreGuideId) {
  return NOAH_STORE_GUIDES.find(guide => guide.id === id)!;
}
