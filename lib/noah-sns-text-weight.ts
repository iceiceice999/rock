/** Official twitter-text v3 weighting, including t.co and emoji sequences. */
export function xPostLength(value: string): number {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  function weight(text: string): number {
    let count = 0;
    for (const { segment } of segmenter.segment(text)) {
      if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(segment)) {
        count += 2;
        continue;
      }
      for (const char of segment) {
        const point = char.codePointAt(0) ?? 0;
        count += point <= 0x10ff || (point >= 0x2000 && point <= 0x200d) ||
          (point >= 0x2010 && point <= 0x201f) || (point >= 0x2032 && point <= 0x2037) ? 1 : 2;
      }
    }
    return count;
  }
  const text = value.normalize('NFC');
  let count = 0, offset = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/giu)) {
    const url = match[0].replace(/[!,.?;:、。]+$/u, '');
    if (!URL.canParse(url)) continue;
    const at = match.index;
    count += weight(text.slice(offset, at)) + 23;
    offset = at + url.length;
  }
  return count + weight(text.slice(offset));
}

export function threadsTextLength(value: string): number {
  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value);
  const encoder = new TextEncoder();
  let length = 0;
  for (const { segment } of segments) {
    length += /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(segment)
      ? encoder.encode(segment).length : Array.from(segment).length;
  }
  return length;
}

