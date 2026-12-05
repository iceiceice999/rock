import { h } from './dom.js';
import { decodeJwt } from './core.js';

export const TEXT = {
  ja: {
    input: 'JWT を貼る', decode: '中身を読む', header: 'ヘッダー', payload: '中身（ペイロード）', copy: '中身を写す',
    empty: '文字がありません。', shape: 'JWT の形ではありません（「ヘッダー.中身.署名」の 3 つを . でつないだ形）。',
    iat: '発行（iat）', nbf: '使える時刻（nbf）', exp: '期限（exp）', auth_time: 'ログインの時刻（auth_time）',
    expired: '期限', expiredYes: '切れています', expiredNo: '切れていません', expiredNone: '期限の項目（exp）がありません',
    note: '署名は確かめません。この道具は、中身を読むだけです。',
  },
  en: {
    input: 'Paste a JWT', decode: 'Decode', header: 'Header', payload: 'Payload', copy: 'Copy the payload',
    empty: 'There is no text.', shape: 'This is not a JWT (three parts joined by dots: header.payload.signature).',
    iat: 'Issued at (iat)', nbf: 'Not before (nbf)', exp: 'Expires (exp)', auth_time: 'Authenticated at (auth_time)',
    expired: 'Expiry', expiredYes: 'Expired', expiredNo: 'Not expired', expiredNone: 'There is no exp claim',
    note: 'The signature is not verified. This tool only reads the contents.',
  },
};

export function mount(root, ctx) {
  const input = h('textarea', { rows: 4, id: 'in', spellcheck: 'false', 'aria-label': ctx.t('input'), placeholder: ctx.t('input') });
  const header = h('textarea', { rows: 4, id: 'header', readonly: true, 'aria-label': ctx.t('header'), placeholder: ctx.t('header') });
  const payload = h('textarea', { rows: 8, id: 'payload', readonly: true, 'aria-label': ctx.t('payload'), placeholder: ctx.t('payload') });
  const times = h('dl', { class: 'stats', id: 'times' });
  const decode = h('button', {
    type: 'button', class: 'primary', 'data-action': 'decode',
    onclick: () => ctx.run(async () => {
      if (!input.value.trim()) throw new Error(ctx.t('empty'));
      let result;
      try {
        result = decodeJwt(input.value);
      } catch {
        throw new Error(ctx.t('shape'));
      }
      header.value = JSON.stringify(result.header, null, 2);
      payload.value = JSON.stringify(result.payload, null, 2);
      const state = result.expired === null ? 'none' : result.expired ? 'yes' : 'no';
      times.replaceChildren(
        ...result.times.flatMap((item) => [h('dt', {}, ctx.t(item.claim)), h('dd', { 'data-claim': item.claim }, item.iso)]),
        h('dt', {}, ctx.t('expired')),
        h('dd', { 'data-stat': 'expired', 'data-value': state }, ctx.t(state === 'none' ? 'expiredNone' : state === 'yes' ? 'expiredYes' : 'expiredNo')),
      );
    }),
  }, ctx.t('decode'));
  const copy = h('button', { type: 'button', 'data-action': 'copy', onclick: () => ctx.act(async () => { if (payload.value) await ctx.copy(payload.value); }) }, ctx.t('copy'));
  root.append(input, h('div', { class: 'row' }, decode, copy), header, payload, times, h('p', { class: 'muted' }, ctx.t('note')));
}
