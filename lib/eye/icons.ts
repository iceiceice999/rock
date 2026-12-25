/**
 * Eye で選べるカードのアイコン（作業 W-noah-eye-5。docs/precedents/rulings/noah-eye.md の R-12）。
 * 値は、今ある絵の番号だけ: 表紙の場面（lib/noah-agent-art.ts）は `cover:<場面>`、小さな Agent の顔（lib/noah-wish-cast.ts）は `face:<番号>`。
 * 画像を送る事は作らない。ここに無い値は、どの口も受け取らない。絵を描くのは lib/eye/icon-image.ts。
 */
import type { NoahAgentArtScene } from '../noah-agent-art.ts';
import type { NoahInstantId } from '../noah-wish-instant.ts';

type Words = { en: string; ja: string };
const COVERS: Record<NoahAgentArtScene, Words> = {
  intake: { en: 'Preparation sheet', ja: '準備の票' }, manual: { en: 'Manual', ja: '説明書' }, memory: { en: 'Memory', ja: '記憶' },
  'car-search': { en: 'Car search', ja: '車さがし' }, photo: { en: 'Photo', ja: '写真' }, evidence: { en: 'Evidence', ja: '出典' },
  capital: { en: 'Capital', ja: '資本' }, ledger: { en: 'Ledger', ja: '帳簿' }, journey: { en: 'Journey', ja: '旅' }, files: { en: 'Files', ja: 'ファイル' },
  clock: { en: 'Clock', ja: '時計' }, reasoning: { en: 'Reasoning', ja: '考える順' }, campaign: { en: 'Campaign', ja: 'お知らせ' }, status: { en: 'Status', ja: '動いているか' },
  call: { en: 'Phone call', ja: '電話' }, site: { en: 'Website', ja: 'サイト' }, verify: { en: 'Check', ja: '確認' }, api: { en: 'API', ja: 'API' },
  film: { en: 'Film', ja: '動画' }, translate: { en: 'Translation', ja: '翻訳' }, signature: { en: 'Pattern', ja: '模様' },
};
const FACES: Record<NoahInstantId, Words> = {
  pick: { en: 'Pick', ja: 'きめる' }, list: { en: 'To-do', ja: 'やること' }, split: { en: 'Split the bill', ja: 'わりかん' }, days: { en: 'Days left', ja: 'あと何日' },
  menu: { en: 'Menu', ja: 'こんだて' }, snack: { en: 'Snack', ja: 'たべたい' }, letter: { en: 'Letter', ja: 'てがみ' }, breath: { en: 'Breath', ja: 'しんこきゅう' },
  pack: { en: 'Packing', ja: 'もちもの' }, cards: { en: 'Word cards', ja: 'たんごカード' }, clean: { en: 'Cleaning', ja: 'そうじ' }, timer: { en: 'Timer', ja: 'タイマー' },
};
const names = new Map<string, Words>([
  ...Object.entries(COVERS).map(([id, words]): [string, Words] => ['cover:' + id, words]),
  ...Object.entries(FACES).map(([id, words]): [string, Words] => ['face:' + id, words]),
]);

/** 選べるアイコンの番号（表紙 21・顔 12）。 */
export const EYE_ICONS: readonly string[] = [...names.keys()];
export const eyeIconValid = (value: unknown): value is string => typeof value === 'string' && names.has(value);
export const eyeIconName = (value: string, lang: 'en' | 'ja') => names.get(value)?.[lang] ?? value;
