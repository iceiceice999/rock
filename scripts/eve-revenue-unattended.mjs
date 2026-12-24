// An advertised task must fit the actual deliverable, even when its title
// matches a supported category. Never store the listing text in the journal.
import { screenPosting } from '../lib/sky-gig-desk.ts';

const deliverables = new Map([
  ['qa', /テスト(?:手順書|仕様書|項目|ケース)/u],
  ['social', /投稿(?:文|原稿)|SNS用原稿/iu],
  ['copy', /ネーミング|キャッチコピー|商品名の考案/u],
  ['article', /記事(?:の)?構成(?:案)?|見出し案/u],
  ['script', /30秒.{0,16}台本|台本.{0,16}30秒/u],
  ['slides', /(?:5枚|5ページ).{0,16}構成|構成.{0,16}(?:5枚|5ページ)/u],
]);

export function unattendedHold(page, key) {
  const body = [page.category, page.brief, ...page.remarks].join('\n');
  const text = (page.title + '\n' + body).normalize('NFKC').replace(/\s+/gu, '');
  if (!screenPosting({ title: page.title, body }).ok) return '本人の参加が必要';
  if (/成果報酬|成功報酬|歩合|売上連動|広告運用|日々の作業|運用代行|研修|受講料|立替|自己負担|登録料|外部連絡|LINE登録/iu.test(text))
    return '報酬条件または継続作業が対象外';
  if (!deliverables.get(key)?.test(text) ||
      /(?:記事)?本文(?:の)?(?:執筆|作成)|入稿|投稿代行|実機テスト|動画編集|商標調査|画像制作|デザイン制作/u.test(text))
    return '募集の範囲と納品物の一致を確認できない';
  // A reference to a product such as ChatGPT is not permission.
  if (!/(?:生成AI|AI|ChatGPT|Claude|Gemini)(?:の)?(?:利用|使用|活用)(?:は|も)?(?:可(?!否)|OK|歓迎)/iu.test(text) ||
      /(?:禁止|不可|お断り|要相談|事前承認|人(?:間)?(?:による|が|の)(?:校正|確認|検品|レビュー)|NG)/iu.test(text))
    return '生成AIの利用許可を確認できない';
  return null;
}

export function proposalHold(offer) {
  if (offer.source.ai !== 'allowed' || offer.unattended !== null)
    return offer.unattended || '自動応募の条件が未確認';
  return null;
}

export function progressText(report) {
  const waits = {
    trial: '試作待ち', proposal: '応募の許可待ち', applying: '応募の送信結果待ち',
    apply_check: '応募の送信結果待ち', applied: '取引と仮払い待ち', ordered: '制作待ち',
    draft: '独立検収または納品の許可待ち', delivering: '納品の送信結果待ち',
    deliver_check: '納品の送信結果待ち', person_needed: '本人の対応待ち（本人が要る条件が出たので停止中）', delivered: '購入者の受領待ち',
    accepted: '着金と直接費の照合待ち',
  };
  const connection = {
    keys_missing: '取引記録の署名元が未登録',
    keys_invalid: '署名元の登録内容を確認してください',
    keys_changed: '署名元が変更されています',
    keys_not_enrolled: '署名元の登録が未完了',
    connection_unavailable: '接続の確認に失敗',
    connector_unavailable: '専用ブラウザの準備待ち',
    login_required: 'ココナラへのログイン待ち',
    identity_unconfirmed: '本人確認待ち',
    bank_unconfirmed: '受取口座の確認待ち',
    owner_required: '本人名義の接続待ち',
    unconfirmed_sends: '過去の送信結果の照合待ち',
    route_unavailable: '売り場の許可を確認できません',
    unchecked: '定期運転の委任待ち',
  };
  const reasons = new Map(report.held.map(item => [item.id, item.reason ?? '工程の再確認']));
  return [
    report.connection === 'awaiting_signed_actions'
      ? '自動運転　接続を確認。案件ごとの署名と検収がそろった工程を進めます。'
      : '自動運転　外部送信を停止中（' + (connection[report.connection] ?? '接続待ち') + '）。準備と照合は継続します。',
    ...report.jobs.filter(job => Object.hasOwn(waits, job.state))
      .map(job => '#' + job.id + '　' + (reasons.get(job.id) ?? waits[job.state])),
  ];
}

// All arguments other than the local offer come from independently verified
// records. A human-required order stays on the original review path.
export const copyPolicy = 'copy-review/1';
export const copyNotice = 'ご同意いただいた場合は、商品名とコピーを生成AIで作成し、別の自動検査を通して、人の確認を挟まず納品します。商標や競合の調査は含みません。';
export function delegatedCopyReview(offer, route, approval, order, review) {
  return route === 'own' && offer.quantity === 1 && offer.scheme.key === 'copy' &&
    !proposalHold(offer) && offer.message.includes(copyNotice) &&
    approval?.unattended === true && approval.reviewPolicy === copyPolicy &&
    approval.ownerApproved === true && approval.platformPermitted === true && approval.allowed === true &&
    order?.reviewPolicy === copyPolicy && order.buyerApprovedAutomatedReview === true &&
    order.humanReviewRequired === false && order.aiAllowed === true && order.scopeAccepted === true &&
    order.status === 'funded' && order.gross === offer.price && order.redacted === true &&
    review?.reviewPolicy === copyPolicy && review.humanReviewed === false &&
    review.pass === true && review.contentChecked === true && review.rightsChecked === true &&
    review.scopeChecked === true && review.independent === true;
}

// Additional format checks cannot replace Jev's independent signed decision.
export function copyShape(text, material) {
  const labels = ['商品名案A', '商品名案B', 'キャッチコピー', '選定理由', '確認事項'];
  if (typeof material !== 'string' || !text.endsWith('\n')) return false;
  const anchor = material.match(/主題語「([^」]+)」/u)?.[1];
  const lines = text.slice(0, -1).split('\n');
  if (!anchor || lines.length !== labels.length ||
      /[\p{Cc}\p{Cf}]/u.test(lines.join('')) || /https?:|@|必ず売れ|売上保証/iu.test(text)) return false;
  const fields = labels.map((label, i) =>
    lines[i].startsWith(label + '　') ? lines[i].slice(label.length + 1).trim() : '');
  const [a, b, copy, reason] = fields;
  return fields.every(value => value.length >= 2 && value.length <= 240) &&
    a.normalize('NFKC') !== b.normalize('NFKC') && a.length <= 12 && b.length <= 12 &&
    copy.includes(anchor) && reason.length <= 80;
}
