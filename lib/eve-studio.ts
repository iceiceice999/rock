import type { ArtDirection } from './eve-story-illustration.ts';
import { readDirection } from './eve-story-director.ts';
import type { Setting } from './eve-studio-art.ts';

export type Destination = 'local' | 'fanza' | 'fantia';
export type Origin = 'unknown' | 'human' | 'mixed' | 'ai';
export type Panel = {
  scene: Setting;
  shot: number;
  line: string;
  seconds: number;
  image?: string;
  art?: ArtDirection;
};
export type Story = {
  title: string;
  format: 'comic' | 'film';
  destination: Destination;
  origin: Origin;
  panels: Panel[];
  generated?: true;
};

export const platforms = { local: '未定', fanza: 'FANZA同人', fantia: 'Fantia' };
export const origins = { unknown: '未確認', human: 'AI利用なし', mixed: '一部AI', ai: 'AI生成' };
export const scenes = { city: '雨の街', room: '灯りの部屋', sea: '月夜の海' };
export const shots = ['遠景', 'ふたり', '手元', '横顔'];
export const rules = {
  fanza: 'https://support.fanza.jp/doujin/article/48426',
  fantia: 'https://spotlight.fantia.jp/news/ai-usage',
};
export const maxPanels = 8;

export function newStory(): Story {
  return {
    title: '午前零時の約束', format: 'comic', destination: 'local', origin: 'unknown',
    panels: ['終電、行っちゃったね。', '待ってたの？', '手、つないでもいい？', 'うん。もう少し、このまま。']
      .map((line, shot) => ({ scene: 'city', shot, seconds: 3, line })),
  };
}

export function cutScript(panels: Panel[], script: string): Panel[] {
  const lines = script.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!lines.length || lines.length > maxPanels || lines.some(line => line.length > 60))
    throw Error('1行60文字以内で、1〜8行のセリフを入力してください。');
  // Replacing the script must never discard an imported drawing.
  return Array.from({ length: Math.max(panels.length, lines.length) }, (_, i) => ({
    ...panels[i] ?? { scene: panels.at(-1)?.scene ?? 'city', seconds: 3, shot: i % 4 },
    line: lines[i] ?? '',
  }));
}

export function frameAt(panels: Panel[], elapsed: number) {
  let start = 0;
  for (const [index, panel] of panels.entries()) {
    if (elapsed < start + panel.seconds)
      return { index, progress: Math.max(0, (elapsed - start) / panel.seconds) };
    start += panel.seconds;
  }
  return { index: panels.length - 1, progress: 1 };
}

export function handoffBlock(story: Story, checked: boolean, ext: string) {
  if (story.destination === 'local') return '投稿先が決まったら、紹介文と確認事項を一緒に保存できます。';
  if (story.generated && story.origin !== 'ai' && story.origin !== 'mixed') return 'エヴァが生成した原稿にAI利用なしは選べません。';
  if (story.origin === 'unknown') return '作品本体へのAIの利用状況を選んでください。';
  if (story.destination === 'fantia') {
    if (story.origin !== 'human') return 'Fantiaの限定コンテンツ・販売商品本体にはAIを利用できません。端末への保存はできます。';
    if (story.format === 'film' && ext !== 'mp4') return 'このブラウザでは投稿準備用のMP4を書き出せません。端末用の形式をお使いください。';
  }
  if (!story.title.trim()) return '作品名を入力してください。';
  if (!checked) return '作品と投稿先の条件を確認してください。';
  return '';
}

export function postingText(story: Story, description: string, checked: boolean, ext: string) {
  const block = handoffBlock(story, checked, ext);
  if (block || story.destination === 'local') throw Error(block);
  return [
    platforms[story.destination] + ' 投稿用メモ（未送信）', story.title.trim(), description.trim(),
    '成人向け・創作イラスト / ' + (story.format === 'comic' ? '漫画' : '短編動画'),
    '作品本体へのAI利用（自己申告） ' + origins[story.origin],
    story.destination === 'fanza'
      ? 'サークル管理画面で最新の受付状況、AI区分、登録上限、修正基準、価格と審査条件を確認してください。'
      : 'ファンクラブ管理画面で対象プラン、公開範囲、ファイル上限、修正基準を確認してください。',
    rules[story.destination],
    '作品と説明を確認し、作品ファイルだけを公式画面で登録してください。このメモは公開用ではありません。',
  ].join('\n\n');
}

// A project is untrusted input. Rebuild only known data, never URLs, HTML or previous confirmations.
export function restoreStory(text: string): Story {
  const error = new Error('この制作データを読み込めません。Eveで保存した原稿を選んでください。');
  if (text.length > 32_000_000) throw error;
  const data = JSON.parse(text);
  if (!data || data.version !== 1 || typeof data.title !== 'string' || data.title.length > 50 ||
      !['comic','film'].includes(data.format) || !Object.hasOwn(platforms, data.destination) ||
      typeof data.destination !== 'string' || !Array.isArray(data.panels) ||
      !data.panels.length || data.panels.length > maxPanels) throw error;
  const panels = data.panels.map((p: Panel) => {
    if (!p || typeof p.scene !== 'string' || !Object.hasOwn(scenes, p.scene) ||
        !Number.isInteger(p.shot) || p.shot < 0 || p.shot >= shots.length ||
        typeof p.line !== 'string' || p.line.length > 60 || ![2,3,4,5].includes(p.seconds) ||
        (p.image !== undefined && (typeof p.image !== 'string' || p.image.length > 3_800_000 ||
          !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(p.image)))) throw error;
    return { scene: p.scene, shot: p.shot, line: p.line, seconds: p.seconds, image: p.image, ...(p.art === undefined ? {} : { art:readDirection(p.art) }) };
  });
  const generated = data.generated === true || panels.some((p:Panel) => p.art);
  return { title: data.title, format: data.format, destination: data.destination, origin: generated ? 'ai' : 'unknown', panels, ...(generated ? {generated:true} : {}) };
}
