import { stripVTControlCharacters } from 'node:util';

// Preserve only SGR styling from the renderer. Never let terminal commands or
// embedded line breaks in a filename or sample move the cursor.
const style = new RegExp('(' + String.fromCharCode(27) + '\\[[0-9;]*m)', 'u');
const glyphs = new Intl.Segmenter('ja', {granularity:'grapheme'});
const wide = /[\u1100-\u115f\u2329\u232a\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}\p{Emoji_Presentation}\ufe0f]/u;
const controls = /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu;
export const clean = text => stripVTControlCharacters(String(text)).replace(controls, '');
export const sgr = (text, code, color) => color ? '\x1b[' + code + 'm' + text + '\x1b[0m' : text;
export function measure(text) {
  let width = 0;
  for (const {segment} of glyphs.segment(clean(text))) width += wide.test(segment) ? 2 : 1;
  return width;
}
export function clip(text, width, color) {
  let line = '', styled = false;
  const tokens = color ? String(text).split(style) : [clean(text)];
  outer: for (const [i, token] of tokens.entries()) {
    if (i % 2) {
      line += token;
      styled = true;
    } else {
      for (const {segment} of glyphs.segment(clean(token))) {
        width -= wide.test(segment) ? 2 : 1;
        if (width < 0) break outer;
        line += segment;
      }
    }
  }
  return line + (styled ? '\x1b[0m' : '');
}
