/**
 * 項目を見つける Agent（運営者だけが使う。R-noah-eye-15・W-noah-eye-8）の、提案の形と確かめ方。docs/services/noah-eye-field-finder.md。
 * 純粋な関数だけ。モデルを呼ばない。通信・DOM・環境変数・保存を使わない。
 * 台帳（集めているデータの一覧）は引数で受ける。この file は台帳を import しない。
 * モデルの返事は信用しない: 形が違う物・根拠の無い物・同意の文の案が無い「人のデータ」・もう集めている項目は、理由を付けて落とす。
 */

/** 1 回に出す提案の数の上限（候補）。 */
export const EYE_FIELD_PROPOSAL_LIMIT = 5;
/** 文字の長さの上限（候補）。 */
export const EYE_FIELD_TEXT_LIMITS = Object.freeze({ agentId: 200, field: 60, reason: 300, where: 200, consentDraft: 400 });

/**
 * どこから取れるか。
 * declared: Agent の説明・公開の設定に書いてある。public: 公開の情報。record: Noah がもう持っている記録から数えられる。
 * usage: 人の使い方を新しく記録する。person: 人に聞く。usage と person は、いつも「人のデータを新しく集める」に当たる。
 */
export const EYE_FIELD_SOURCES = ['declared', 'public', 'record', 'usage', 'person'] as const;
export type EyeFieldSource = (typeof EYE_FIELD_SOURCES)[number];

type FieldBase = {
  agentId: string;
  /** 見るとよい項目の名前。 */
  field: string;
  reason: string;
  source: EyeFieldSource;
  /** 取れる場所の説明。 */
  where: string;
};
/** 同意が要る提案は、同意の文の案が無い形を作れない。 */
export type EyeFieldConsent = { needsConsent: false; consentDraft: null } | { needsConsent: true; consentDraft: string };
/** まだ運営者が選んでいない提案。collecting は、いつも 'off'。 */
export type EyeFieldProposal = FieldBase & EyeFieldConsent & { state: 'proposed'; collecting: 'off' };
/**
 * 運営者が「使う」を押した提案。
 * 人のデータでない物だけが 'may-start'。人のデータは 'waiting-permission'（本人の許可を待つ。まだ集めない）。
 */
export type EyeFieldChosen = FieldBase & { chosenAt: number; state: 'chosen' } & (
  | { needsConsent: false; consentDraft: null; collecting: 'may-start' }
  | { needsConsent: true; consentDraft: string; collecting: 'waiting-permission' }
);

/** 台帳の 1 行のうち、比べるのに使う所だけ。agentId が '*' の行は、どの Agent にも当てはまる。 */
export type EyeFieldLedgerRow = { agentId: string; field: string };
export type EyeFieldDropReason = 'shape' | 'agent' | 'consent-draft' | 'already-collected' | 'duplicate' | 'over-limit';
export type EyeFieldReview = {
  proposals: EyeFieldProposal[];
  /** 落とした物。index は、受け取った並びの中の番号。中身は返さない。 */
  dropped: Array<{ index: number; reason: EyeFieldDropReason }>;
};

const KEYS = ['agentId', 'field', 'reason', 'source', 'where', 'aboutPerson', 'needsConsent', 'consentDraft'];
const hasControl = (value: string) => Array.from(value).some(ch => { const code = ch.charCodeAt(0); return code < 32 || code === 127; });
function text(value: unknown, limit: number): string | null {
  if (typeof value !== 'string' || value.length > limit || hasControl(value)) return null;
  return value.trim() || null;
}
/** 同じ項目かを比べる形（全角と半角・大文字と小文字・空白と記号の違いを無くす）。 */
export function eyeFieldKey(field: string): string {
  const folded = field.normalize('NFKC').toLowerCase();
  return folded.replace(/[^\p{L}\p{N}]/gu, '') || folded.trim();
}

type Checked = { proposal: EyeFieldProposal } | { reason: EyeFieldDropReason };
function check(value: unknown, agentId: string): Checked {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { reason: 'shape' };
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(key => !KEYS.includes(key))) return { reason: 'shape' };
  if (v.agentId !== agentId) return { reason: 'agent' };
  const field = text(v.field, EYE_FIELD_TEXT_LIMITS.field), reason = text(v.reason, EYE_FIELD_TEXT_LIMITS.reason), where = text(v.where, EYE_FIELD_TEXT_LIMITS.where);
  const source = EYE_FIELD_SOURCES.find(item => item === v.source);
  if (!field || !reason || !where || !source || typeof v.aboutPerson !== 'boolean' || typeof v.needsConsent !== 'boolean') return { reason: 'shape' };
  const base = { agentId, field, reason, source, where, state: 'proposed', collecting: 'off' } as const;
  // モデルが「同意は要らない」と言っても、人のデータなら要る物として扱う。
  const needsConsent = v.needsConsent || v.aboutPerson || source === 'usage' || source === 'person';
  if (!needsConsent) return { proposal: { ...base, needsConsent: false, consentDraft: null } };
  const consentDraft = text(v.consentDraft, EYE_FIELD_TEXT_LIMITS.consentDraft);
  return consentDraft ? { proposal: { ...base, needsConsent: true, consentDraft } } : { reason: 'consent-draft' };
}

/** 提案の並びを確かめる。通った物を、来た順に上限まで返す。並びでない返事は、提案 0 件。 */
export function reviewEyeFieldProposals(value: unknown, agentId: string, ledger: readonly EyeFieldLedgerRow[]): EyeFieldReview {
  const proposals: EyeFieldProposal[] = [], dropped: EyeFieldReview['dropped'] = [];
  if (!Array.isArray(value) || !text(agentId, EYE_FIELD_TEXT_LIMITS.agentId)) return { proposals, dropped };
  const collected = new Set(ledger.filter(row => row.agentId === agentId || row.agentId === '*').map(row => eyeFieldKey(row.field)));
  const seen = new Set<string>();
  value.forEach((item: unknown, index) => {
    const checked = check(item, agentId);
    if ('reason' in checked) { dropped.push({ index, reason: checked.reason }); return; }
    const key = eyeFieldKey(checked.proposal.field);
    const reason: EyeFieldDropReason | null = collected.has(key) ? 'already-collected' : seen.has(key) ? 'duplicate'
      : proposals.length >= EYE_FIELD_PROPOSAL_LIMIT ? 'over-limit' : null;
    if (reason) { dropped.push({ index, reason }); return; }
    seen.add(key);
    proposals.push(checked.proposal);
  });
  return { proposals, dropped };
}

/**
 * 運営者が「使う」を押した時の、次の状態。運営者かどうかは、呼ぶ側がサーバーで確かめて渡す。運営者でなければ null。
 * 人のデータの提案は、押した後も集め始めない。この file に、許可を済みにする関数は置かない。
 */
export function chooseEyeFieldProposal(proposal: EyeFieldProposal, by: { operator: boolean; at: number }): EyeFieldChosen | null {
  if (by.operator !== true) return null;
  const { agentId, field, reason, source, where } = proposal;
  const base = { agentId, field, reason, source, where, state: 'chosen', chosenAt: by.at } as const;
  return proposal.needsConsent
    ? { ...base, needsConsent: true, consentDraft: proposal.consentDraft, collecting: 'waiting-permission' }
    : { ...base, needsConsent: false, consentDraft: null, collecting: 'may-start' };
}
/** 集め始めてよいか。運営者が選んだ、人のデータでない項目だけ真。 */
export const eyeFieldMayStart = (item: EyeFieldProposal | EyeFieldChosen): boolean => item.state === 'chosen' && item.collecting === 'may-start';
