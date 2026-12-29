import * as hf from '@huggingface/transformers';

type Decoder = Pick<hf.PreTrainedTokenizer, 'all_special_ids' | 'eos_token_id' | 'decode'>;
type Choice = { index: number; first: number; second: number; gap: number };

function replacement(original: string, candidate: string) {
  if (!candidate || candidate === original || /[\uFFFD\p{Cs}\p{Cc}\p{Cf}]/u.test(candidate)) return false;
  const from = Array.from(original), to = Array.from(candidate);
  return from.length === to.length && from.every((c, i) =>
    c === to[i] || (/^\p{L}$/u.test(c) && /^\p{L}$/u.test(to[i])));
}

/** Observe a single greedy pass. Never modify logits or keep a tensor/audio reference. */
export function whisperAlternatives(tokenizer: Decoder) {
  const list = new hf.LogitsProcessorList();
  const choices: Choice[] = [];
  const tokens: number[] = [];
  const special = new Set(tokenizer.all_special_ids);
  // Language/task controls and timestamps follow EOS even when not marked as special.
  const word = (id: number) => Number.isInteger(id) && id >= 0 && id < tokenizer.eos_token_id && !special.has(id);
  let initial: number | undefined;
  let step = 0;
  let invalid = false;

  list.push(new class extends hf.LogitsProcessor {
    _call(input: bigint[][], logits: hf.Tensor) {
      try {
        if (invalid) return logits;
        const ids = input[0];
        initial ??= ids.length;
        const index = ids.length - initial;
        const scores = logits.data;
        // A reset indicates another audio chunk. Overlap merging would change positions.
        if (input.length !== 1 || index !== step++
          || !(scores instanceof Float32Array) || scores.length !== logits.dims.at(-1)) {
          invalid = true;
          return logits;
        }
        // Use the actually emitted ID from the next call. A later processor may suppress our top choice.
        if (index) tokens.push(Number(ids[ids.length - 1]));
        let first = -1, second = -1;
        for (let i = 0; i < scores.length; i++) {
          if (!Number.isFinite(scores[i])) continue;
          if (first < 0 || scores[i] > scores[first]) { second = first; first = i; }
          else if (second < 0 || scores[i] > scores[second]) second = i;
        }
        const gap = scores[first] - scores[second];
        if (word(first) && word(second) && gap <= 1) choices.push({ index, first, second, gap });
      } catch { invalid = true; }
      return logits;
    }
  }());

  function texts(original: string) {
    const results = new Set<string>();
    if (invalid || !tokens.length || !tokens.every(word) || !choices.length) return [];
    try {
      const raw = tokenizer.decode(tokens);
      if (raw.trim() !== original) return [];
      for (const { index, first, second } of choices.sort((a, b) => a.gap - b.gap)) {
        if (tokens[index] !== first) continue;
        const ids = tokens.slice();
        ids[index] = second;
        const candidate = tokenizer.decode(ids);
        if (replacement(raw, candidate)) results.add(candidate.trim());
        if (results.size === 3) break;
      }
    } catch { return []; }
    return [...results];
  }
  return { list, texts };
}
