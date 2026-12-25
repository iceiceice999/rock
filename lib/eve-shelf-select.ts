/**
 * Eve が、新しく作る自分用 Agent の「つなげる LLM」（実行モデル）を、モデルの棚から選ぶ所（task 249。
 * 設計: docs/noah/model-shelf-wiring-20261211.md の 4 章）。ビルド用の LLM は変えない。
 *
 * - ここは純関数だけ。環境変数そのものを読むのは lib/eve-shelf-server.ts だけ。
 * - 選ぶ順と柵は task 245 の chooseShelfModel のまま。ここで作り直さない。
 * - 棚を使わない時は null を返す。呼ぶ側は、今の動き（つなげる LLM は 20B）のまま進む。
 * - 選んだ理由の記録（eve-shelf-choice/1）は Agent に残すが、依頼の時にモデルへ渡す文には入れない。
 * - sponsored が true の記録を見せる時は、必ず「掲載枠」の語を含む文と、モデルの名前のとなりの札（SHELF_PLACEMENT_BADGE）を出す（理由の文の元は、下の 3 つだけ）。
 */
import { chooseShelfModel } from './eve-model-shelf.ts';
import { eveChatWorkload } from './eve-chat.ts';
import { parseEveShelfFlags } from './eve-shelf-flags.ts';
import { isNoahPersonalModel, type NoahPersonalModel } from './noah-cloud-contract.ts';
import { SHELF_MONTH, SHELF_REF, SHELF_SHA256, shelfCandidates, type ShelfLedger } from './eve-shelf-ledger.ts';

export const EVE_SHELF_CHOICE_SCHEMA = 'eve-shelf-choice/1' as const;
export type EveShelfChoiceRecord = {
  schema: typeof EVE_SHELF_CHOICE_SCHEMA; month: string; ledgerSha256: string; stepRef: string; examSet: string;
  modelRef: NoahPersonalModel; sponsored: boolean; basis: 'cost' | 'speed'; band: number; considered: number;
};

/** EVE_SHELF_SELECT: 'true' の時だけ開く。true・false・空・無し以外の値は、閉じた物として扱い、警告を 1 行出す。 */
export function parseEveShelfSelect(env: Record<string, string | undefined>): { select: boolean; warnings: string[] } {
  const value = env.EVE_SHELF_SELECT;
  const warnings = value !== undefined && value !== '' && value !== 'true' && value !== 'false' ? ['EVE_SHELF_SELECT は true か false です。閉じた物として扱います。'] : [];
  return { select: value === 'true', warnings };
}
/** 設定が開いている事を、設計の画面へ知らせる形。sponsor は EVE_SHELF_SPONSOR の状態。使う側は lib/eve-shelf-notice.ts。 */
export type EveShelfNotice = { sponsor: boolean };
/** 棚から選ぶ設定（EVE_SHELF_SELECT）が開いている時だけ返す。閉じている時は null。 */
export function eveShelfNotice(env: Record<string, string | undefined>): EveShelfNotice | null {
  return parseEveShelfSelect(env).select ? { sponsor: parseEveShelfFlags(env).sponsor } : null;
}

/**
 * 設計書 4.2 の順で、つなげる LLM を選ぶ。棚を使わない時は null。
 * chooseShelfModel が投げた NoahAgentError は、ここでは捕まえない（呼ぶ側が捕まえて、今の動きに戻る）。
 */
export function eveShelfRunChoice(input: {
  plan: Parameters<typeof eveChatWorkload>[0];
  namedByUser: boolean; select: boolean; sponsorOpen: boolean;
  ledger: ShelfLedger | null; ledgerSha256: string | null; onDate: string;
}): { model: NoahPersonalModel; record: EveShelfChoiceRecord } | null {
  // 1. 設定が閉。2. 本人がモデルを名前で指定した。3. 使える台帳が無い。
  if (!input.select || input.namedByUser || !input.ledger || !input.ledgerSha256) return null;
  // 4. 設計案の用途から工程の名前を出す。台帳に無ければ使わない。
  const stepRef = eveChatWorkload(input.plan);
  const step = input.ledger.steps.find((s) => s.stepRef === stepRef);
  if (!step) return null;
  // 5. クラウドの行のうち、今のクラウドの実行器が動かせるモデルだけ。
  const candidates = shelfCandidates(input.ledger, stepRef, 'cloud', input.onDate).filter((c) => isNoahPersonalModel(c.modelRef));
  if (candidates.length === 0) return null;
  // 6. 選ぶ順と柵は task 245 のまま。
  const choice = chooseShelfModel(candidates, { sponsorOpen: input.sponsorOpen });
  if (choice.chosen === null) return null;
  const model = choice.chosen.modelRef as NoahPersonalModel;
  // 7. 選んだモデルと、選んだ理由の記録。
  return {
    model,
    record: {
      schema: EVE_SHELF_CHOICE_SCHEMA, month: input.ledger.month, ledgerSha256: input.ledgerSha256, stepRef, examSet: step.examSet,
      modelRef: model, sponsored: choice.sponsored,
      // 検収の記録が無い間、候補は実費を比べられず、速さで決まる。その時に「費用が一番小さい」と書かない。
      basis: choice.chosen.accepted30d >= 1 ? 'cost' : 'speed',
      band: choice.band, considered: choice.considered,
    },
  };
}

const CHOICE_KEYS = ['schema', 'month', 'ledgerSha256', 'stepRef', 'examSet', 'modelRef', 'sponsored', 'basis', 'band', 'considered'];
const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 1 && n <= 2000;

/** 保存した記録を読む。鍵がちょうど合い、型と範囲が合う時だけ返す。合わなければ null（投げない）。 */
export function readEveShelfChoice(value: unknown): EveShelfChoiceRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const keys = Object.keys(v);
  if (keys.length !== CHOICE_KEYS.length || !CHOICE_KEYS.every((key) => keys.includes(key))) return null;
  if (v.schema !== EVE_SHELF_CHOICE_SCHEMA) return null;
  if (typeof v.month !== 'string' || !SHELF_MONTH.test(v.month)) return null;
  if (typeof v.ledgerSha256 !== 'string' || !SHELF_SHA256.test(v.ledgerSha256)) return null;
  if (typeof v.stepRef !== 'string' || !SHELF_REF.test(v.stepRef) || typeof v.examSet !== 'string' || !SHELF_REF.test(v.examSet)) return null;
  if (!isNoahPersonalModel(v.modelRef) || typeof v.sponsored !== 'boolean' || (v.basis !== 'cost' && v.basis !== 'speed')) return null;
  if (!count(v.band) || !count(v.considered) || v.band > v.considered) return null;
  return {
    schema: EVE_SHELF_CHOICE_SCHEMA, month: v.month, ledgerSha256: v.ledgerSha256, stepRef: v.stepRef, examSet: v.examSet,
    modelRef: v.modelRef, sponsored: v.sponsored, basis: v.basis, band: v.band, considered: v.considered,
  };
}

/** 利用者に見せる理由の文の元（日本語）。{n} は band。訳は lib/noah-i18n-engineering-eve.ts。 */
export const EVE_SHELF_REASON_TEXTS: { sponsored: string; cost: string; speed: string } = Object.freeze({
  sponsored: '例題に通り、品質と費用が同じ幅の候補 {n} 件のうち、掲載枠の提供元を優先しました。',
  cost: '例題に通り、品質と費用が同じ幅の候補 {n} 件のうち、費用が一番小さい物を選びました。',
  speed: '例題に通り、品質が同じ幅の候補 {n} 件のうち、一番速い物を選びました。',
});

/** 掲載枠の札。訳は lib/noah-i18n-engineering-eve.ts。画面は、この 1 つを読む。 */
export const SHELF_PLACEMENT_BADGE = '掲載枠';

/** 理由の文の元と、差し込む数。sponsored を先に見る（sponsored の記録に、ほかの 2 つの文を出す道を作らない）。 */
export function eveShelfReasonText(record: EveShelfChoiceRecord): { source: string; values: { n: number } } {
  const source = record.sponsored ? EVE_SHELF_REASON_TEXTS.sponsored : record.basis === 'cost' ? EVE_SHELF_REASON_TEXTS.cost : EVE_SHELF_REASON_TEXTS.speed;
  return { source, values: { n: record.band } };
}
