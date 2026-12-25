/**
 * Eye で選べる表紙（アイコン）。サイトが今持っている絵（lib/noah-agent-art.ts の場面）の番号だけ（R-noah-eye-12）。
 * 画像を送る事はできない。DOM・通信を使わない（ブラウザとサーバーの両方が読む）。
 */
import type { NoahAgentArtScene } from '../noah-agent-art.ts';

/** 場面の全部。lib/noah-agent-art.ts に場面を足して、ここに足し忘れると、型の検査が落ちる。 */
export const EYE_ICONS: Readonly<Record<NoahAgentArtScene, { ja: string; en: string }>> = {
  signature: { ja: '模様', en: 'Pattern' }, intake: { ja: '受付', en: 'Intake' }, manual: { ja: '説明書', en: 'Manual' }, memory: { ja: '記憶', en: 'Memory' },
  'car-search': { ja: '車さがし', en: 'Car search' }, photo: { ja: '写真', en: 'Photo' }, evidence: { ja: '出典', en: 'Sources' }, capital: { ja: '資金', en: 'Capital' },
  ledger: { ja: '帳簿', en: 'Ledger' }, journey: { ja: '道すじ', en: 'Journey' }, files: { ja: 'ファイル', en: 'Files' }, clock: { ja: '時計', en: 'Clock' },
  reasoning: { ja: '考える', en: 'Reasoning' }, campaign: { ja: '広告', en: 'Campaign' }, status: { ja: '稼働状況', en: 'Status' }, call: { ja: '電話', en: 'Phone call' },
  site: { ja: 'サイト', en: 'Website' }, verify: { ja: '確認', en: 'Verify' }, api: { ja: '接続口', en: 'API' }, film: { ja: '動画', en: 'Film' }, translate: { ja: '翻訳', en: 'Translate' },
};
export const EYE_ICON_VALUES: readonly string[] = Object.keys(EYE_ICONS).map(scene => 'art:' + scene);
/** 番号（art:<場面>）から場面へ。知らない番号は null。 */
export function eyeIconScene(value: unknown): NoahAgentArtScene | null {
  return typeof value === 'string' && EYE_ICON_VALUES.includes(value) ? value.slice(4) as NoahAgentArtScene : null;
}
export const eyeIconName = (value: unknown, lang: 'ja' | 'en') => { const scene = eyeIconScene(value); return scene ? EYE_ICONS[scene][lang] : ''; };
