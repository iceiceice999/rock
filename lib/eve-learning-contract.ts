/**
 * 学習の入口の、同意の画面と API で使う決まり（task 248。設計: docs/noah/model-shelf-design-20261211.md の 3 章）。
 *
 * - 通信も保存もしない、決まった値だけを置く。画面は、この値を API の返事として受け取って見せる
 *   （画面の部品は lib を直接読まない。表示の文と、検査の文が 1 か所に揃う）。
 * - 同意は、成果データの提供（lib/noah-result-data-contract.ts の noah-quality-v1）とは別の同意。使い回さない。
 * - 学習を許可した人への返し（計算枠・お金・物）は無い。注意の文にも書かない（本人、2026-12-11「今はいらない」）。
 */
import { EVE_LEARNING_GATE_VERSION, EVE_LEARNING_PURPOSE, type LearningReason } from './eve-learning-gate.ts';

export { EVE_LEARNING_GATE_VERSION, EVE_LEARNING_PURPOSE };

/** 同意の前に見せる注意の文の版。文を変えたら版を上げる（同意の行に、同意した版が残る）。 */
export const EVE_LEARNING_NOTICE_VERSION = 'eve-learning-notice/1' as const;

/**
 * 注意の文（版 eve-learning-notice/1）。やさしい日本語で、1 文に 1 つの事。
 * 必ず入れる事: (a) 何に使うか (b) 学習に入る記録の条件 (c) 入らない記録 (d) 取り消しと、その限り (e) 期間と工程。
 */
export const EVE_LEARNING_NOTICE: readonly string[] = Object.freeze([
  'あなたの仕事の記録を、工程ごとの小さい LLM（専門家）の学習に使ってよいか、をたずねます。',
  'これは、成果データの提供（品質確認と不具合調査）とは別の同意です。',
  '学習に入るのは、検収に通り、手直しが 1 回以下で、氏名や連絡先などを消した後の記録だけです。',
  '健康の記録と、顧客対応の問い合わせの本文は、学習に入りません。',
  '対象は、下で選んだ工程の記録のうち、選んだ期間の間に終わった物だけです。',
  '同意は、いつでも取り消せます。',
  '取り消すと、そのあとに作る学習の束には、あなたの記録は入りません。',
  'すでに学習が終わった差分からは、あなたの記録だけを抜く事はできません。',
  '同意しなくても、Noah はこれまでどおり使えます。',
]);

/** 同意の時に、本人が必ず確かめる欄（C6）。 */
export const EVE_LEARNING_THIRD_PARTY_LABEL = '入力に、自分以外の人が権利を持つ文章が入っていない事を確かめました';
/** 注意の文に同意する欄。 */
export const EVE_LEARNING_AGREE_LABEL = '上の注意を読み、選んだ工程と期間で、専門家の学習に使う事に同意します';

/** 対象にできる工程（設計書 4.1 の 3 つ）。名前は lib/eve-learning-gate.ts の stepRef の形。 */
export const EVE_LEARNING_STEPS: readonly { ref: string; name: string; label: string }[] = Object.freeze([
  Object.freeze({ ref: 'extract', name: '抽出の工程', label: '抽出（文章から、決めた欄の値を取り出す）' }),
  Object.freeze({ ref: 'classify', name: '分類の工程', label: '分類（文章を、決めた札のどれかに分ける）' }),
  Object.freeze({ ref: 'reformat', name: '形を整える工程', label: '形を整える（中身を変えずに、決めた形に直す）' }),
]);

const DAY = 86_400_000;
/** 選べる期間。始まりは同意した時。 */
export const EVE_LEARNING_PERIODS: readonly { days: number; label: string }[] = Object.freeze([
  Object.freeze({ days: 90, label: '3 か月' }),
  Object.freeze({ days: 180, label: '6 か月' }),
  Object.freeze({ days: 365, label: '1 年' }),
]);
export const eveLearningPeriodMs = (days: number) => days * DAY;

/** 判定の理由を、本人に見せる文。順は lib/eve-learning-gate.ts の decideLearning の順。 */
export const EVE_LEARNING_REASON_LABELS: Readonly<Record<LearningReason, string>> = Object.freeze({
  'no-consent': '専門家の学習への同意がありません',
  'consent-revoked': '同意は取り消されています',
  'consent-expired': '同意の期間の外です',
  'step-not-covered': 'この工程は、同意の対象ではありません',
  'third-party-unconfirmed': '自分以外の人の文章が入っていない事を、確かめていません',
  'not-accepted': '検収に通っていません',
  'too-many-fixes': '手直しが 2 回以上あります',
  're-requested': '同じ依頼が、もう一度頼まれています',
  'excluded-kind': '健康の記録か、顧客対応の本文です',
  'spider-findings': '氏名や連絡先などが、まだ残っています',
  'spider-incomplete': '氏名や連絡先などを消す検査が、終わっていません',
  'unfiltered-model': '無検閲のモデルで作った成果です',
  'exam-overlap': '評価用の問いと同じ本文です',
  'owner-mismatch': '別の人の記録です',
  'no-institution-grant': '研究機関としての許可が、まだありません',
});

/** 1 人が持てる同意の数の上限（取り消した物も数える）。 */
export const EVE_LEARNING_CONSENT_LIMIT = 200;
/** 本人に見せる判定の数（新しい順）。 */
export const EVE_LEARNING_RECORD_PAGE = 50;

export type EveLearningConsentView = {
  id: string;
  stepRefs: string[];
  noticeVersion: string;
  thirdPartyFree: boolean;
  startsAt: number;
  endsAt: number;
  revokedAt: number | null;
  createdAt: number;
  /** 今の状態。active は、取り消しておらず、期間の中。 */
  state: 'active' | 'expired' | 'revoked';
};

export type EveLearningRecordView = {
  workId: string;
  stepRef: string;
  gateVersion: string;
  eligible: boolean;
  reasons: { code: LearningReason; label: string }[];
  decidedAt: number;
};

export type EveLearningResponse = {
  ownerScope: string;
  /** 表がある時だけ true。false の時は「準備中」（読まず・書かない）。 */
  ready: boolean;
  notice: { version: typeof EVE_LEARNING_NOTICE_VERSION; lines: readonly string[]; thirdPartyLabel: string; agreeLabel: string };
  steps: readonly { ref: string; name: string; label: string }[];
  periods: readonly { days: number; label: string }[];
  consents: EveLearningConsentView[];
  records: EveLearningRecordView[];
  consent?: EveLearningConsentView;
  error?: string;
};
