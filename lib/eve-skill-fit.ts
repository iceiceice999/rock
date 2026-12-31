// Search hints only. A match never supplies a project id, capability grant or model.
import { skillFits } from './eve-skill-data.ts';

export { skillFits };
export type SkillFit = Readonly<{
  id: string;
  skillId: string;
  name: string;
  method: string;
  goal: string;
  input: string;
  check: string;
  owner: 'noah' | 'eve' | 'shared';
  part: string;
  aliases: readonly string[];
  handoff: string;
}>;

const fold = (s: string) => s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
const ambiguous = new Set(['make', 'linear', 'cursor', 'runway', 'stripe', 'replicate', '仕上げ', '契約', '事務', '教育', '素材', '配布', 'モバイル', '人事']);
const byKey = new Map(skillFits.map(f => [fold(f.id), f]));
// Collapse aliases and the parent of a selected tool, never two distinct tool jobs.
export function distinctSkillFits(fits: readonly SkillFit[]): SkillFit[] {
  const unique = new Map(fits.map(fit => [fit.id, fit]));
  for (const fit of fits) if (fit.id !== fit.skillId) unique.delete(fit.skillId);
  return [...unique.values()];
}
const index = skillFits.map(fit => ({
  fit,
  goal: fold(fit.goal),
  words: [...new Set([fit.name, fit.goal, ...fit.aliases].map(fold))].sort((a,b) => b.length - a.length),
}));
const latin = /[a-z0-9_]/;

// Match only affirmative mentions. Keep a denial attached to its object before
// deduplicating alternatives, including when the object has multiple aliases.
function excluded(before: string, after: string) {
  if (/(?:\b(?:do not|don't|never|cannot|can't|avoid|without|not|no|exclude)(?:\s+(?:use|using|via|with))?|(?:不要|禁止|不用|别)(?:使用|用)?)\s*$/u.test(before)) return true;
  // In 「AもBも使わない」 the negative predicate applies to both objects.
  const tail = after.replace(/^も[^、。!?,;]{1,24}も/u, '').replace(/^(?:と|は|を|で|の|も|が|に|だけ|絶対に|一切|今回| ){0,6}/u,'');
  if (/^(?:禁止|不要|しない|しなく|せず|なし|外す|除外|以外|抜き|いらない|やめ|なく|ないで|避け|じゃなく|不使用|不許可|禁用|不能用|不可用|除く|(?:is )?(?:excluded|forbidden|not allowed)\b)/u.test(tail)) return true;
  return /^(?:使|利用|使用|実行|接続|連携|採用|選択|依頼|追加|起動|導入|送信)(?:は|を|に|し|さ|わ|え|せ|する| ){0,4}(?:ない|ません|禁止|不可|ず|ぬ|不要|なく)/u.test(tail);
}

function candidatesOnly(raw: string) {
  return raw.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`|「[^」\n]*」|『[^』\n]*』|“[^”\n]*”|"[^"\n]*"/gu,' ')
    .replace(/^(?:>|引用[：:]|原文[：:]|資料[：:]).*$/gmu, ' ');
}

function position(text: string, word: string) {
  let i = text.indexOf(word);
  while (i >= 0) {
    const end = i + word.length;
    if (!(latin.test(word[0]) && i && latin.test(text[i - 1])) &&
        !(latin.test(word.at(-1)!) && end < text.length && latin.test(text[end])) &&
        !excluded(text.slice(Math.max(0, i - 32), i), text.slice(end, end + 32).trimStart())) return i;
    i = text.indexOf(word, i + 1);
  }
  return -1;
}

/** A named tool replaces its generic parent, leaving other requested tasks intact.
 * An explicit id or exact deliverable always selects the original reviewed row. */
export function matchSkillFits(value: string): SkillFit[] {
  const raw = candidatesOnly(value.slice(0, 4096).normalize('NFKC')).trim();
  const text = fold(raw);
  if (!text) return [];
  const exact = byKey.get(text);
  if (exact) return [exact];
  const hits: {fit: SkillFit; pos: number; word: string}[] = [];
  for (const {fit, words, goal} of index) {
    if (text === goal) return [fit];
    for (const word of words) {
      if (ambiguous.has(word) && text !== word &&
        !(fit.id.startsWith('T') && raw.includes(fit.name) && /[ぁ-んァ-ン一-龯]/u.test(raw))) continue;
      const pos = position(text, word);
      if (pos < 0) continue;
      hits.push({fit, pos, word});
      break;
    }
  }
  // e.g. "v0 by Vercel" must not also request a Vercel preview.
  const specific = hits.filter(h => !hits.some(o => o.word.length > h.word.length &&
    o.pos <= h.pos && o.pos + o.word.length >= h.pos + h.word.length));
  return distinctSkillFits(specific.sort((a,b) => a.pos - b.pos).map(h => h.fit));
}

// Resolve through the reviewed catalog rather than incorporating caller-supplied instructions.
export function skillMethod(fit: SkillFit): string {
  return byKey.get(fold(fit.id))?.method ?? '';
}
