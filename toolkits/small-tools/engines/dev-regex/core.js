/** 正規表現を、端末の中だけで試す（決まった式）。 */
export const REGEX_FLAGS = 'imsu';
export const REGEX_MAX_TEXT = 200_000;
export const REGEX_MAX_SHOWN = 500;

/**
 * 正規表現が当たった所を、前から順に並べる。全部を探すので、g は必ず付く。
 * flags は i・m・s・u だけを受け取る。返すのは、当たった所（位置・文字・かっこの中身）と、上限で切ったかどうか。
 */
export function runRegex(pattern, flags, text, limit = REGEX_MAX_SHOWN) {
  if (typeof pattern !== 'string' || !pattern) throw new Error('empty');
  const letters = [...new Set(String(flags ?? '').replace(/[\s,g]/gu, ''))];
  if (letters.some((letter) => !REGEX_FLAGS.includes(letter))) throw new Error('flags');
  if (typeof text !== 'string' || text.length > REGEX_MAX_TEXT) throw new Error('long');
  let regex;
  try {
    regex = new RegExp(pattern, `g${letters.join('')}`);
  } catch (error) {
    throw new Error(`pattern:${error instanceof Error ? error.message : ''}`);
  }
  const matches = [];
  let truncated = false;
  for (const match of text.matchAll(regex)) {
    if (matches.length >= limit) {
      truncated = true;
      break;
    }
    matches.push({
      index: match.index, end: match.index + match[0].length, text: match[0],
      groups: match.slice(1).map((group) => group ?? null),
      named: match.groups ? Object.fromEntries(Object.entries(match.groups).map(([name, value]) => [name, value ?? null])) : {},
    });
  }
  return { flags: `g${letters.join('')}`, matches, truncated };
}
