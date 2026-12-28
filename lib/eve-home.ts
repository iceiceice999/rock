/**
 * avoado.si を開いた時の最初の画面を、Eve のチャットにする設定（作業票 418。2026-12-29 本人の話「チャット画面をメインに、Agent のタイムラインをサブに」）。
 * 値の読み方は lib/noah-setting-scope.ts と同じ（空 = 閉じる、on = 全員、operator = 運営の人だけ、owner-v1:… = その印の本人だけ）。
 * ここは通信も環境変数も読まない。読むのは lib/eve-home-server.ts。
 */
import { noahAdultCard } from './noah-adult.ts';
import type { NoahAgentCard } from './noah-agent-cards.ts';
import type { NoahAskItem } from './noah-ask-view.ts';
import { noahOperationLabel } from './noah-operation-labels.ts';
import type { NoahPageParams } from './noah-page-routes.ts';
import type { NoahPinTopic } from './noah-pins.ts';
import { noahCardHref } from './noah-project-view.ts';
import { noahWorkHref } from './noah-work-view.ts';

/**
 * 作業の途中（登録・接続・掲載・端末で相談）や、書きかけの相談を開く時は、棚を出さない。
 * `?home=shelf` は、設定が閉じている間も、見た目を確かめるために棚を出す（公開の一覧と本人の成果を読むだけで、何も変えない）。
 */
export function eveHomeShelfWanted(params: NoahPageParams, open: boolean): boolean {
  if (params.step || params.agent || params.mode || params.manage || params.personal || params.starter || params.mii) return false;
  return open || params.home === 'shelf';
}

/** 棚の 2 段目に並べる Agent。一覧のカードから、棚に要る欄だけを写す。 */
export type EveShelfAgent = { id: string; name: string; summaryJa: string; topic: NoahPinTopic; href: string };
/** 棚に置くのは、1 回の操作でつながり、Noah の中で頼める物だけ。小さな Agent（1 段目）・紹介だけの物・広告・18 歳以上の物は置かない。 */
export function eveShelfAgents(cards: readonly NoahAgentCard[], limit = 6): EveShelfAgent[] {
  const agents: EveShelfAgent[] = [];
  for (const card of cards) {
    if (agents.length >= limit) break;
    if (!card.oneTap || card.instant || card.introduced || card.notice || noahAdultCard(card)) continue;
    const href = noahCardHref(card);
    if (!href) continue;
    agents.push({ id: card.id, name: card.pin?.title || card.name, summaryJa: card.summaryJa ?? '', topic: card.topic, href });
  }
  return agents;
}

/** 届いた成果。Noah が成果を受け取った依頼だけを、新しい順に出す（待っている物・失敗・画像が届いていない物は入れない）。 */
export type EveArrived = { id: string; name: string; text: string; href: string };
export function eveArrived(asks: readonly NoahAskItem[], limit = 3): EveArrived[] {
  return asks.filter(ask => ask.state === 'succeeded' && !ask.delivery && ask.mode !== 'revenue' && ask.result)
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit)
    .map(ask => ({ id: ask.id, name: ask.tool ? noahOperationLabel(ask.tool) : ask.host ?? '', text: arrivedText(ask.result), href: noahWorkHref(ask.id) }));
}
/** 成果の最初の 1 行。データの原文（JSON・HTML）は、棚では見せない（開いた先で、形を整えて見せる）。 */
function arrivedText(result: NoahAskItem['result']): string {
  const line = result?.text.split(/\r?\n/).map(part => part.replace(/^[#>*\-\s]+/u, '').trim()).find(Boolean) ?? '';
  if (/^[[{<]/u.test(line)) return '';
  const chars = Array.from(line);
  return chars.length > 60 ? `${chars.slice(0, 60).join('')}…` : line;
}
