/**
 * ホームの先頭の列（docs/noah/spec-251-first-result.md の 1.3。B2）。通信も保存もしない。
 * 列は data/noah-home-front.json（Claude が下書きを書き、本人が見て直す）。日本語のホームの既定の一覧だけで使う（lib/noah-agent-directory-api.ts）。
 */
import front from '../data/noah-home-front.json' with { type: 'json' };

type FrontRow = { id: string };

/** 先頭に置く id の列（上から順）。同じ id が 2 回あれば、2 回目を捨てる。 */
export const NOAH_HOME_FRONT: readonly string[] = [...new Set((front as { front: FrontRow[] }).front.map((row) => row.id))];

/**
 * 並べ直す: (1) NOAH_HOME_FRONT にある物を、その順で。(2) 列に無い小さな Agent を、元の順で。(3) 残りを、元の順で。
 * 一覧に無い id（取り下げられた物、本人が非表示にした物）は、飛ばす。
 */
export function noahHomeFrontOrder<T>(entries: readonly T[], id: (entry: T) => string, instant: (entry: T) => boolean): T[] {
  const byId = new Map<string, T>();
  for (const entry of entries) if (!byId.has(id(entry))) byId.set(id(entry), entry);
  const placed = new Set<T>();
  const head: T[] = [];
  for (const key of NOAH_HOME_FRONT) {
    const entry = byId.get(key);
    if (entry !== undefined && !placed.has(entry)) { head.push(entry); placed.add(entry); }
  }
  const rest = entries.filter((entry) => !placed.has(entry));
  return [...head, ...rest.filter(instant), ...rest.filter((entry) => !instant(entry))];
}
