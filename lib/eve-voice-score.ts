import type { VoicePassage } from './eve-voice-context.ts';

// Log P(tokens[1..] | tokens[0]). Each row predicts the following token.
// Subtracting the row maximum keeps the softmax finite even for very large logits.
export function tokenLogLikelihood(ids: ArrayLike<bigint | number>, data: ArrayLike<number>, vocabulary: number) {
  if (ids.length < 2 || data.length !== ids.length * vocabulary || vocabulary < 2) throw Error('logits');
  let sum = 0;
  for (let i = 1; i < ids.length; ++i) {
    const offset = (i - 1) * vocabulary;
    let max = -Infinity;
    for (let j = offset; j < offset + vocabulary; ++j) max = Math.max(max, data[j]);
    let mass = 0;
    for (let j = offset; j < offset + vocabulary; ++j) mass += Math.exp(data[j] - max);
    sum += data[offset + Number(ids[i])] - max - Math.log(mass);
  }
  if (!Number.isFinite(sum)) throw Error('score');
  return sum;
}

// Compare each possible hearing with the original over exactly the same surroundings.
// Bound the working set even when a long draft is already open.
export async function selectVoiceCandidate(input: VoicePassage, score: (passage: string) => Promise<number>) {
  const { text, language, before, after, alternatives } = input;
  // A spoken-sentence lead-in is identical for all choices and never enters the draft.
  const lead = language === 'ja' ? '日本語の会話：' : language === 'en' ? 'They said, "' : '';
  const prefix = '<|endoftext|>' + lead;
  const cache = new Map<string, number>();
  async function value(span: string) {
    const prior = cache.get(span);
    if (prior !== undefined) return prior;
    const result = await score(prefix + span.replaceAll('<|', '＜|'));
    cache.set(span, result);
    return result;
  }
  let best = 0, next = 0, choice: string | undefined;
  const raw = Array.from(text);
  for (const candidate of alternatives) {
    const alt = Array.from(candidate);
    let index = 0, tail = 0;
    while (index < raw.length && raw[index] === alt[index]) index++;
    while (tail < Math.min(raw.length, alt.length) - index && raw.at(-1 - tail) === alt.at(-1 - tail)) tail++;
    if (Math.max(raw.length, alt.length) - index - tail > 32) continue;
    const left = Array.from(before + raw.slice(0, index).join('')).slice(-48).join('');
    const right = Array.from(raw.slice(raw.length - tail).join('') + after).slice(0, 28).join('');
    const original = left + raw.slice(index, raw.length - tail).join('') + right;
    const proposed = left + alt.slice(index, alt.length - tail).join('') + right;
    const delta = await value(proposed) - await value(original);
    if (delta > best) { next = best; best = delta; choice = candidate; }
    else if (delta > next) next = delta;
  }
  // Weak or ambiguous preferences don't warrant a suggestion.
  return best >= 2 && best - next >= 1 ? choice : undefined;
}
