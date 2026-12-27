import { NOAH_HANDS_LIMITS, NOAH_MANDATE_TEXT, NOAH_MANDATE_TEXT_VERSION, NOAH_VENUES, readableVenue } from './noah-hands.ts';
import { NOAH_MANDATE_TERMS, mandateWorkKinds } from './noah-hand-terms.ts';
import { NOAH_EARN_CAPS } from './noah-hand-caps.ts';
import type { PersonalPlan } from './eve-personal-build.ts';

/**
 * The fixed design used by the earn button when the selected plan is a gig.
 * It is deliberately a design only: it contains no owner, account value,
 * credential, posting, price estimate, or external URL.
 */
export const EVE_GIG_DESIGN: PersonalPlan = {
  name: '稼ぐ Agent（仕事を受ける）',
  summary: '公開の募集を読み、条件に合う仕事を選び、応募文の案を作る。外へ出る操作は、本人が同意した委任状と手の門を通った物だけにする。',
  input: '公開の募集、稼ぎ方の工程、前の回の続き',
  outcome: '募集ごとの短いまとめ、選んだ理由、応募文の案、止まった工程と本人がする事',
  acceptance: '読める公開の募集だけを扱う。確かめていない事実・金額の見込み・送信済みの主張を書かない。応募文にはAIを使う事と納品前に人が確認する事を含める。外部操作は手の門を通った時だけ行う。',
  workload: 'plan',
  steps: [
    { role: '公開の募集を読む', output: '募集ID・条件・期限・提案できるか・理由を含む短いまとめ' },
    { role: '条件に合う募集を選ぶ', output: '選んだ募集と、条件に合うと判断した理由' },
    { role: '応募文を作る', output: '募集ごとの応募文の案。AIの利用と人の確認を明記する' },
    { role: '止まった工程を書く', output: '止まった工程、理由、本人がする事' },
  ],
  hands: ['earn.sources.read', 'earn.proposal.send'],
};

/** 紙と委任状に同じ範囲を渡す。決まりが未確認の売り場や読む部品のない売り場を含めない。 */
const venues = Object.values(NOAH_VENUES);
export const EVE_GIG_DESTINATIONS = venues
  .filter((v) => readableVenue(v.id) && (v.terms.state === 'allowed' || v.terms.state === 'silent'))
  .map((v) => v.id).sort();

const { rampDays, rampPerWindow } = NOAH_EARN_CAPS.applications;
export const EVE_GIG_PROMISE = [
  '版: eve-gig-mandate-v1',
  NOAH_MANDATE_TEXT_VERSION, NOAH_MANDATE_TEXT,
  '条件:',
  '公開の募集を読み、条件に合う仕事を選び、応募の文を作ります。応募にはAIを使うことと、納品前に人が確かめることを明記します。',
  'この紙では売り場の注意に同意しません。作った応募はすべて「あなたが送る応募」に置き、送信はあなたが行います。',
  ...venues.map((v) => {
    const delegated = EVE_GIG_DESTINATIONS.includes(v.id);
    const read = !readableVenue(v.id) ? 'まだ読めません' : delegated ? '読めます' :
      v.terms.state === 'unknown' ? '読む部品はありますが、利用規約が未確認です' : '手動での操作が必要です';
    const send = v.send === 'api-confirm' ? '公式の接続口であなたが1件ずつ確認' : 'あなたが送信';
    return `${v.label}（${v.id}）　${read}。${send}。この紙で${delegated ? '準備を任せます' : '任せません'}。`;
  }),
  `24時間の応募上限${NOAH_HANDS_LIMITS.sendsPerDayDefault}件。始めの${rampDays}日は、1つの売り場で24時間に${rampPerWindow}件まで。30日間の登録上限0件。期限1か月。`,
  `仕事の種類は一覧の全種類（${mandateWorkKinds().map((kind) => kind.label).join('、')}）。1件の金額の上限は${NOAH_MANDATE_TERMS.priceCapYenDefault}円です。`,
  '本人情報は使いません（段 none）。新しい相手はその都度確認します（ask）。決めた範囲だけ自動で進めます。',
  '使う手は募集を読む手（earn.sources.read）と応募の手（earn.proposal.send）です。',
  '止めた時、登録が足りない時、許可を確かめられない時は進みません。',
].join('\n');

export type EveButtonMandate = {
  open(owner: string): Promise<boolean>;
  missing(owner: string): Promise<string[]>;
  permitted(owner: string): Promise<boolean>;
  status(owner: string, agentId: string): Promise<{ active: boolean; until: number | null; sent: number; waiting: number }>;
  agree(owner: string, agentId: string): Promise<boolean>;
  revoke(owner: string, agentId: string, ensureStopped?: boolean): Promise<boolean>;
};
