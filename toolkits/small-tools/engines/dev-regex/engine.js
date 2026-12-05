import { h } from './dom.js';
import { REGEX_MAX_SHOWN, runRegex } from './core.js';

export const TEXT = {
  ja: {
    pattern: '正規表現（前後の / は書かない）', flags: '旗（i・m・s・u。空でもよい）', flagsShort: '旗（i m s u）', input: '試す文字', test: '当たる所を探す',
    count: '当たった数', none: '当たる所はありません。', more: `多いので、前から ${REGEX_MAX_SHOWN} 個だけ出しています。`,
    at: (from, to) => `${from}〜${to} 文字目`, group: (n) => `かっこ ${n}`, unset: '（当たっていない）', emptyMatch: '（長さ 0）',
    empty: '正規表現がありません。', badFlags: '旗は i・m・s・u だけ使えます（g は、いつも付きます）。', long: '文字が長すぎます（20 万文字まで）。', bad: 'この正規表現は読めません: ',
  },
  en: {
    pattern: 'Regular expression (without the slashes)', flags: 'Flags (i, m, s, u; may be empty)', flagsShort: 'Flags (i m s u)', input: 'Text to test', test: 'Find matches',
    count: 'Matches', none: 'There are no matches.', more: `Showing only the first ${REGEX_MAX_SHOWN}.`,
    at: (from, to) => `chars ${from}–${to}`, group: (n) => `Group ${n}`, unset: '(not matched)', emptyMatch: '(empty)',
    empty: 'There is no regular expression.', badFlags: 'Only the flags i, m, s and u can be used (g is always on).', long: 'The text is too long (200,000 characters at most).', bad: 'This regular expression cannot be read: ',
  },
};

export function mount(root, ctx) {
  const pattern = h('input', { type: 'text', id: 'pattern', spellcheck: 'false', autocomplete: 'off', 'aria-label': ctx.t('pattern'), placeholder: ctx.t('pattern') });
  const flags = h('input', { type: 'text', id: 'flags', spellcheck: 'false', autocomplete: 'off', maxlength: '8', 'aria-label': ctx.t('flags'), placeholder: ctx.t('flagsShort') });
  const input = h('textarea', { rows: 5, id: 'in', spellcheck: 'false', 'aria-label': ctx.t('input'), placeholder: ctx.t('input') });
  const stats = h('dl', { class: 'stats', id: 'stats' });
  const list = h('ul', { class: 'list', id: 'matches' });
  const test = h('button', {
    type: 'button', class: 'primary', 'data-action': 'test',
    onclick: () => ctx.run(async () => {
      let result;
      try {
        result = runRegex(pattern.value, flags.value, input.value);
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (code === 'empty') throw new Error(ctx.t('empty'));
        if (code === 'flags') throw new Error(ctx.t('badFlags'));
        if (code === 'long') throw new Error(ctx.t('long'));
        throw new Error(ctx.t('bad') + code.replace(/^pattern:/u, ''));
      }
      const at = ctx.t('at');
      const group = ctx.t('group');
      stats.replaceChildren(h('dt', {}, ctx.t('count')), h('dd', { 'data-stat': 'count' }, `${result.matches.length}${result.truncated ? '+' : ''}`));
      list.replaceChildren(...result.matches.map((match, index) => h('li', { 'data-match': index },
        h('div', {}, h('span', { class: 'muted' }, `${at(match.index + 1, match.end)}: `), h('strong', { 'data-text': '' }, match.text || ctx.t('emptyMatch'))),
        match.groups.map((value, n) => h('div', { class: 'muted indent-2', 'data-group': n + 1 }, `${group(n + 1)}: ${value ?? ctx.t('unset')}`)),
        Object.entries(match.named).map(([name, value]) => h('div', { class: 'muted indent-2', 'data-named': name }, `${name}: ${value ?? ctx.t('unset')}`)),
      )));
      ctx.say(result.matches.length ? (result.truncated ? ctx.t('more') : '') : ctx.t('none'));
    }),
  }, ctx.t('test'));
  root.append(h('div', { class: 'row' }, pattern), h('div', { class: 'row' }, flags, test), input, stats, list);
}
