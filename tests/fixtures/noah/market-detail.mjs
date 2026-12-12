// task 276（docs/noah/spec-276-detail-as-prediction-market.md の 7.1）の画面の試験の台の中身。
// 詳細の返事（掲載中と、掲載していない物）と、画面の木を文字の HTML に直す式。
import * as ownerIntent from '../../../lib/owner-intent.ts';
import * as readyView from '../../../lib/noah-ready-view.ts';
import * as botNotice from '../../../lib/noah-bot-notice.ts';
import * as askView from '../../../lib/noah-ask-view.ts';
import * as formLib from '../../../lib/noah-form.ts';
import * as surface from '../../../lib/noah-surface.ts';

export const MARKET_MODULES = { '@/lib/owner-intent': ownerIntent, '@/lib/noah-ready-view': readyView, '@/lib/noah-bot-notice': botNotice, '@/lib/noah-ask-view': askView, '@/lib/noah-form': formLib, '@/lib/noah-surface': surface, 'next/image': { default: 'img' }, 'next/navigation': { usePathname: () => '/noah/ready/agent' } };

/** 詳細の返事（/api/noah/intake?id=…）。listed だけを変えて使う。 */
export function marketDetail(listed, extra = {}) {
  return {
    id: 'io.example/market-agent', name: 'Market Agent', provider: 'io.example', summary: 'Looks up train timetables and returns the next departures.',
    host: 'agent.example.com', section: 'ran', tools: 2, oneTap: true, checkedAt: Date.UTC(2026, 10, 20), users: 3,
    connect: { badge: 'one_click', taps: 1, typed: 0, place: 'remote', placeLabel: '相手のサーバー（agent.example.com）', need: null, level: 2, price: { model: 'free' }, note: null },
    listed, website: null, connection: null, ownerScope: null, ...extra,
  };
}

/** 画面の木を、決まった形の HTML の文字にする（関数・ref は書かない）。作業の前と後で、同じ木かを比べるため。 */
export function serializeTree(value) {
  if (Array.isArray(value)) return value.map(serializeTree).join('');
  if (value === null || value === undefined || typeof value === 'boolean') return '';
  if (typeof value !== 'object') return String(value).replace(/[<&]/gu, (ch) => (ch === '<' ? '&lt;' : '&amp;'));
  const type = typeof value.type === 'symbol' ? '' : String(value.type);
  const attrs = Object.entries(value.props ?? {}).filter(([key, prop]) => key !== 'children' && ['string', 'number', 'boolean'].includes(typeof prop))
    .sort(([a], [b]) => a.localeCompare(b)).map(([key, prop]) => ` ${key}="${String(prop)}"`).join('');
  const inner = serializeTree(value.props?.children);
  return type ? `<${type}${attrs}>${inner}</${type}>` : inner;
}
