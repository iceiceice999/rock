/**
 * 負の周期表（task 177。設計は docs/noah/spec-177-pain-table-and-replay.md の 2 章）。
 *
 * エージェントを 1 つずつ丸ごと作ると、作る数は負の数だけ増える。Noah の道（lib/noah-need-route.ts）は、
 * 6 つの役割（集める・比べる・説明する・作る・見張って知らせる・申し込む）を分野ごとの部品でつないだ物なので、
 * 部品の置き場は「役割 × 分野」の表になる（申し込むは本人が押すので、作る役割は 5 × 分野 18 と「分野なし」＝ 95 マス）。
 *
 *  - 表の埋まり具合（eveCellTable）: 今ある部品のカードが、どのマスに何枚あるか。空のマスは、まだ消せない負の場所を表す。
 *  - 作る順（eveCellPlan）: Eve は、空のマスだけを作る。順番は「そのマスが埋まると道が完成する人の多さ」で決める。
 *    道に足りないマスが 2 つある人は、それぞれのマスに半分ずつ数える（1 つ埋めても、まだ完成しないため）。
 *  - 1 つのマスの部品は、その分野の全部の負の形（種類 × 段階 × 繰り返し）と全部の人の道で使い回される。
 *    作る手間は負の数ではなく、マスの数で頭打ちになる。
 *
 * 人ごとの合わせ（いつ動くか）は、部品を作り直さず、端末の中で過去に当てて決める（lib/eve-need-replay.ts）。
 * ここは通信も保存も時計もしない。結果に人の印は出さない（人数だけ）。同じ入力なら同じ結果。
 */

import { NOAH_CARD_ROLES, NOAH_CARD_ROLE_LABEL, NOAH_NEED_DOMAINS, NOAH_NEED_DOMAIN_LABEL, type NoahCardRole, type NoahNeedDomain } from './noah-need-concepts.ts';
import type { EveNeedRequest } from './eve-need-birth.ts';
import { eveNeedPartBrief } from './eve-need-spec.ts';
import type { NoahCardProfile } from './noah-need-route.ts';

/** Eve が作る役割（申し込む・送るは本人が押すので、作らない）。 */
export const EVE_CELL_ROLES = NOAH_CARD_ROLES.filter((role) => role !== 'act');
export type EveCellDomain = NoahNeedDomain | 'any';
export type EveCellKey = `${NoahCardRole}:${EveCellDomain}`;
export const eveCellKey = (role: NoahCardRole, domain: NoahNeedDomain | null): EveCellKey => `${role}:${domain ?? 'any'}`;

const DAY = 86_400_000;
/** 頼みを数える日数（lib/eve-need-birth.ts と同じ）。 */
const REQUEST_DAYS = 30;

export type EveCellCount = { key: EveCellKey; role: NoahCardRole; domain: EveCellDomain; cards: number };

/** 表の埋まり具合。カードは、持っている役割 × 分野の全部のマスに 1 枚ずつ数える（分野が読めないカードは「分野なし」）。 */
export function eveCellTable(profiles: readonly Pick<NoahCardProfile, 'roles' | 'domains'>[]): EveCellCount[] {
  const counts = new Map<EveCellKey, number>();
  for (const profile of profiles) {
    const domains: EveCellDomain[] = profile.domains.length ? profile.domains : ['any'];
    for (const role of profile.roles) {
      if (role === 'act') continue;
      for (const domain of domains) counts.set(`${role}:${domain}`, (counts.get(`${role}:${domain}`) ?? 0) + 1);
    }
  }
  const out: EveCellCount[] = [];
  for (const role of EVE_CELL_ROLES) for (const domain of [...NOAH_NEED_DOMAINS, 'any'] as EveCellDomain[])
    out.push({ key: `${role}:${domain}`, role, domain, cards: counts.get(`${role}:${domain}`) ?? 0 });
  return out;
}

export type EveCellPlanItem = {
  key: EveCellKey;
  role: NoahCardRole;
  domain: EveCellDomain;
  /** このマスを待っている、別々の人の数。 */
  people: number;
  /** 作る順の点。足りないマスが n 個の道は、それぞれのマスに 1/n ずつ入る。 */
  share: number;
  /** このマス 1 つが埋まるだけで、道が完成する人の数。 */
  unlocks: number;
  /** Eve に渡す、部品の説明（何をするか）と、Jev が見る条件。 */
  brief: { title: string; does: string; accept: string };
};

/** 役割ごとの、部品の合格条件（Jev が数か真偽で判定できる形）。 */
const ROLE_ACCEPT: Readonly<Record<NoahCardRole, string>> = Object.freeze({
  gather: '条件に合う項目が 3 つ以上、出典つきで返る',
  compare: '候補 3 つ × 軸 3 つ以上の表の欄が、全部埋まって返る',
  explain: '5 段以内の手順が返り、各段に出典が 1 つ以上ある',
  make: '同じ入力で 3 回動かして、3 回とも同じ形の成果物が返る',
  remind: '決めた時刻から 5 分以内に知らせる。外への送信は 0 回',
  act: '本人が押すまで、申し込み・送信・支払いをしない',
});

/** マス 1 つの、部品の説明（何をするか）と、Jev が見る条件。材料は役割と分野だけ。 */
export function eveCellBrief(key: EveCellKey): { title: string; does: string; accept: string } {
  const [role, domain] = key.split(':') as [NoahCardRole, EveCellDomain];
  const label = domain === 'any' ? '' : NOAH_NEED_DOMAIN_LABEL[domain];
  return { title: `${label || '分野なし'} × ${NOAH_CARD_ROLE_LABEL[role]}`, does: eveNeedPartBrief(role, label), accept: ROLE_ACCEPT[role] };
}

/**
 * 作る順を決める。頼み（本人が「Eve に作ってもらう」を押した物）のうち、足りない役割（missing）が付いた物を数える。
 * 同じ人が同じマスを何度頼んでも、一番大きい 1 回だけ数える。30 日より前の頼みは数えない。
 */
export function eveCellPlan(requests: readonly Pick<EveNeedRequest, 'person' | 'at' | 'frame' | 'missing'>[], now: number): EveCellPlanItem[] {
  const perPerson = new Map<EveCellKey, Map<string, { share: number; alone: boolean }>>();
  for (const request of requests) {
    if (request.at > now || now - request.at >= REQUEST_DAYS * DAY) continue;
    const roles = [...new Set(request.missing ?? [])].filter((role) => role !== 'act');
    if (!roles.length) continue;
    for (const role of roles) {
      const key = eveCellKey(role, request.frame?.domain ?? null);
      const people = perPerson.get(key) ?? new Map<string, { share: number; alone: boolean }>();
      const before = people.get(request.person);
      const share = 1 / roles.length;
      people.set(request.person, { share: Math.max(before?.share ?? 0, share), alone: (before?.alone ?? false) || roles.length === 1 });
      perPerson.set(key, people);
    }
  }
  const out: EveCellPlanItem[] = [];
  for (const [key, people] of perPerson) {
    const [role, domain] = key.split(':') as [NoahCardRole, EveCellDomain];
    out.push({
      key, role, domain,
      people: people.size,
      share: Math.round([...people.values()].reduce((sum, item) => sum + item.share, 0) * 1000) / 1000,
      unlocks: [...people.values()].filter((item) => item.alone).length,
      brief: eveCellBrief(key),
    });
  }
  return out.sort((a, b) => b.share - a.share || b.unlocks - a.unlocks || b.people - a.people || a.key.localeCompare(b.key));
}
