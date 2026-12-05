import { h } from './dom.js';
import { UUID_FORMATS, UUID_MAX, makeUuids } from './core.js';

export const TEXT = {
  ja: {
    count: `作る数（1〜${UUID_MAX}）`, format: '形', make: 'UUID を作る', output: '作った UUID', copy: '全部を写す',
    lower: '小文字・ハイフンあり', upper: '大文字・ハイフンあり', 'lower-plain': '小文字・ハイフンなし', 'upper-plain': '大文字・ハイフンなし',
    badCount: `作る数は、1 から ${UUID_MAX} までの整数で入れてください。`,
  },
  en: {
    count: `How many (1–${UUID_MAX})`, format: 'Format', make: 'Generate UUIDs', output: 'Generated UUIDs', copy: 'Copy all',
    lower: 'Lower case, with hyphens', upper: 'Upper case, with hyphens', 'lower-plain': 'Lower case, no hyphens', 'upper-plain': 'Upper case, no hyphens',
    badCount: `Enter a whole number from 1 to ${UUID_MAX}.`,
  },
};

export function mount(root, ctx) {
  const count = h('input', { type: 'number', id: 'count', min: '1', max: String(UUID_MAX), step: '1', value: '5', inputmode: 'numeric', 'aria-label': ctx.t('count'), placeholder: ctx.t('count') });
  const format = h('select', { id: 'format', 'aria-label': ctx.t('format') }, UUID_FORMATS.map((id) => h('option', { value: id }, ctx.t(id))));
  const output = h('textarea', { rows: 8, id: 'out', readonly: true, spellcheck: 'false', 'aria-label': ctx.t('output'), placeholder: ctx.t('output') });
  const make = h('button', {
    type: 'button', class: 'primary', 'data-action': 'make',
    onclick: () => ctx.run(async () => {
      let ids;
      try {
        ids = makeUuids(count.value, format.value);
      } catch {
        throw new Error(ctx.t('badCount'));
      }
      output.value = ids.join('\n');
    }),
  }, ctx.t('make'));
  const copy = h('button', { type: 'button', 'data-action': 'copy', onclick: () => ctx.act(async () => { if (output.value) await ctx.copy(output.value); }) }, ctx.t('copy'));
  root.append(h('div', { class: 'row' }, count), h('div', { class: 'row' }, format), h('div', { class: 'row' }, make, copy), output);
}
