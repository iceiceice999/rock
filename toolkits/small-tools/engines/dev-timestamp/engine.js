import { h } from './dom.js';
import { describeTime, readTime } from './core.js';

export const TEXT = {
  ja: {
    input: 'Unix 時刻か日時（例: 1700000000 / 2026-12-04T03:29:00+09:00）', convert: '変える', now: '今の時刻',
    seconds: '秒', milliseconds: 'ミリ秒', iso: 'UTC', local: 'この端末', zone: '時間帯',
    readAs: '読み方', fromSeconds: '秒の数字', fromMilliseconds: 'ミリ秒の数字', fromDate: '日時の文字',
    empty: '文字がありません。', unreadable: '時刻として読めません。数字か、2026-12-04T03:29:00+09:00 のような形で入れてください。', copy: '秒の数字を写す',
  },
  en: {
    input: 'Unix timestamp or date (e.g. 1700000000 / 2026-12-04T03:29:00+09:00)', convert: 'Convert', now: 'Now',
    seconds: 'Seconds', milliseconds: 'Milliseconds', iso: 'UTC', local: 'Local', zone: 'Time zone',
    readAs: 'Read as', fromSeconds: 'Seconds', fromMilliseconds: 'Milliseconds', fromDate: 'A date',
    empty: 'There is no text.', unreadable: 'This cannot be read as a time. Enter a number or a date such as 2026-12-04T03:29:00+09:00.', copy: 'Copy the seconds',
  },
};

const ORDER = ['seconds', 'milliseconds', 'iso', 'local', 'zone'];
const FROM = { seconds: 'fromSeconds', milliseconds: 'fromMilliseconds', date: 'fromDate' };

export function mount(root, ctx) {
  const input = h('input', { type: 'text', id: 'in', spellcheck: 'false', autocomplete: 'off', 'aria-label': ctx.t('input'), placeholder: ctx.t('input') });
  const out = h('dl', { class: 'stats', id: 'stats' });
  let seconds = '';
  const show = (ms, from) => {
    const result = describeTime(ms, ctx.lang);
    seconds = String(result.seconds);
    out.replaceChildren(
      ...ORDER.flatMap((key) => [h('dt', {}, ctx.t(key)), h('dd', { 'data-stat': key }, String(result[key]))]),
      h('dt', {}, ctx.t('readAs')), h('dd', { 'data-stat': 'from', 'data-value': from }, ctx.t(FROM[from])),
    );
  };
  const convert = h('button', {
    type: 'button', class: 'primary', 'data-action': 'convert',
    onclick: () => ctx.run(async () => {
      let read;
      try {
        read = readTime(input.value);
      } catch (error) {
        throw new Error(ctx.t(error instanceof Error && error.message === 'empty' ? 'empty' : 'unreadable'));
      }
      show(read.ms, read.from);
    }),
  }, ctx.t('convert'));
  const now = h('button', {
    type: 'button', 'data-action': 'now',
    onclick: () => ctx.run(async () => {
      const ms = Date.now();
      input.value = String(Math.floor(ms / 1000));
      show(ms, 'seconds');
    }),
  }, ctx.t('now'));
  const copy = h('button', { type: 'button', 'data-action': 'copy', onclick: () => ctx.act(async () => { if (seconds) await ctx.copy(seconds); }) }, ctx.t('copy'));
  root.append(h('div', { class: 'row' }, input), h('div', { class: 'row' }, convert, now, copy), out);
}
