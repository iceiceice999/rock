/**
 * 日本語を文節で分ける。BudouX 0.6.4（Google。Apache-2.0。vendor/budoux/）の式と日本語の辞書だけを写した物。
 * パッケージのまま入れると、使わない HTML の道具（jsdom など 34 個）が一緒に入るため。通信しない。
 */
import model from '../vendor/budoux/ja.json' with { type: 'json' };

const MODEL = model as Record<string, Record<string, number>>;
const BASE = -0.5 * Object.values(MODEL).flatMap((group) => Object.values(group)).reduce((sum, value) => sum + value, 0);
/** 見る字の範囲。[辞書の名前, 今の場所からの始まり, 終わり]。 */
const WINDOWS = [
  ['UW1', -3, -2], ['UW2', -2, -1], ['UW3', -1, 0], ['UW4', 0, 1], ['UW5', 1, 2], ['UW6', 2, 3],
  ['BW1', -2, 0], ['BW2', -1, 1], ['BW3', 0, 2], ['TW1', -3, 0], ['TW2', -2, 1], ['TW3', -1, 2], ['TW4', 0, 3],
] as const;

export function noahPhrases(text: string): string[] {
  const phrases: string[] = [];
  let start = 0;
  for (let i = 1; i < text.length; i++) {
    let score = BASE;
    for (const [name, from, to] of WINDOWS) {
      const group = MODEL[name], part = text.substring(i + from, i + to);
      if (group && Object.hasOwn(group, part)) score += group[part];
    }
    if (score > 0) { phrases.push(text.slice(start, i)); start = i; }
  }
  return text ? [...phrases, text.slice(start)] : [];
}
