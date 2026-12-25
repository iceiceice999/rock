/**
 * 予約投稿の、画面とサーバーの両方が使う純粋な関数（R-eve-sns-extension-03）。
 * 通信も保存もしない。返信のルール（lib/noah-sns-core.ts）とは別の仕組みで、投稿には相手がいない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { canonicalJson, looksLikeNoahSecret, sha256Hex } from './noah-connect-requirements.ts';
import { noahSnsFold, noahSnsHasControl, noahSnsReplyLength, NOAH_SNS_NEVER, NOAH_SNS_PROVIDERS, type NoahSnsPosting, type NoahSnsProvider } from './noah-sns-core.ts';

export const NOAH_SNS_POST_STATES = ['draft', 'scheduled', 'sending', 'posted', 'unknown', 'failed', 'cancelled'] as const;
export type NoahSnsPostState = (typeof NOAH_SNS_POST_STATES)[number];
export const NOAH_SNS_POST_CONFIRMATION = 'noah-sns-post/1';
/**
 * 数は候補である（変えるのは本人）。perAccountDay は、1 人・1 アカウント・1 日に出せる数（候補）。各社の上限より前で止めるため。
 * 各社の上限の数は、公式の文書で未確認。確かめた数がこれより小さい SNS では、下げてから開ける。
 */
export const NOAH_SNS_POST_LIMITS = { lateMs: 60 * 60_000, stuckMs: 10 * 60_000, confirmMs: 60 * 60_000, horizonDays: 90, active: 50, perAccountDay: 10, tickPerProvider: 10, tickMs: 20_000, sweep: 30 } as const;
/** 予約投稿を使えない SNS の理由（画面とサーバーで同じ文）。 */
export const NOAH_SNS_POST_UNCHECKED = 'この SNS に投稿する口を、公式の文書でまだ確かめていないので、予約投稿は使えません。';
export const NOAH_SNS_POST_WAITING = 'この SNS は公式の口の準備を待っているので、予約投稿はまだ使えません。';
/** 出せなかった・分からない理由（画面に出す文）。知らない符号は、分からないとだけ言う。 */
const REASONS: Record<string, string> = {
  late: '決めた時刻から 1 時間より遅れたので、出しませんでした。', stuck: '送っている途中で切れました。出たかどうかは、SNS で確かめてください。',
  approval: '承認した中身と違ったので、出しませんでした。', 'account-off': 'アカウントが外れているか、送信が止まっているので、出しませんでした。',
  'setup-required': 'この SNS の予約投稿はまだ使えないので、出しませんでした。', 'token-unavailable': 'アカウントをつなぎ直してください。出していません。',
  guard: '文が SNS の決まりに合わないので、出しませんでした。', budget: '1 日に出せる数を超えたので、出しませんでした。', 'rate-limited': 'SNS が混んでいて断られました。出していません。',
  'not-posted': 'SNS で確かめました。出ていません。', checking: '出たかどうかを確かめています。送り直していません。', trust: '任せ方の「人に見える所へ出す」の許可が無かったので、出しませんでした。',
  'trust-wait': '任せ方の「人に見える所へ出す」の許可を待っています。操作の設定で「許可する」を押すまで出しません。',
};
export function noahSnsPostReason(state: NoahSnsPostState, code: string | null): string | null {
  if (state === 'scheduled' && code === 'trust-wait') return REASONS[code];
  if (state !== 'failed' && state !== 'unknown') return null;
  return (code && Object.hasOwn(REASONS, code) ? REASONS[code] : null) ?? (state === 'failed' ? 'SNS に断られたので、出ていません。' : '出たかどうか分かりません。送り直していません。SNS で確かめてください。');
}
export type NoahSnsPostRules = Pick<NoahSnsPosting, 'maxChars' | 'weight' | 'maxImages'>;
export type NoahSnsPostDraft = { provider: NoahSnsProvider; accountId: string; body: string; imageRefs: string[]; localTime: string; timeZone: string };
export type NoahSnsPostContent = NoahSnsPostDraft & { publishAt: number };

/** その時刻の、UTC からの差（ミリ秒）。知らない時間帯は null。 */
function zoneOffset(at: number, timeZone: string): number | null {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
      .formatToParts(at).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(at / 1000) * 1000;
  } catch { return null; }
}
/**
 * 本人の時計の時刻（YYYY-MM-DDTHH:mm）を、ミリ秒に直す。夏時間の切り替えも、その日の差で見る。
 * 夏時間の始まりで飛ぶ時刻（存在しない時刻）と、形の違う物は null。2 回ある時刻は、先の方。
 */
export function noahSnsLocalToUtc(localTime: string, timeZone: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/u.exec(localTime);
  if (!m) return null;
  const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  if (new Date(wall).toISOString().slice(0, 16) !== localTime) return null;
  const found: number[] = [];
  for (const probe of [wall - 86_400_000, wall + 86_400_000]) {
    const offset = zoneOffset(probe, timeZone);
    if (offset === null) return null;
    if (zoneOffset(wall - offset, timeZone) === offset) found.push(wall - offset);
  }
  return found.length ? Math.min(...found) : null;
}

/** 文の問題を 1 つ返す（無ければ null）。リンクと連絡先は、本人が自分で書いた投稿なので止めない。 */
export function noahSnsPostProblem(body: string, rules: NoahSnsPostRules): string | null {
  if (!body.trim()) return '投稿の文を入れてください。';
  // 絵文字をつなぐ見えない文字（U+200D）だけは、投稿の文で使える。
  if (noahSnsHasControl(body.replace(/\u200d/gu, ''))) return '見えない文字や制御文字は使えません。';
  if (noahSnsReplyLength(body, rules.weight) > rules.maxChars) return '長さの上限を超えています。';
  if (looksLikeNoahSecret(body) || looksLikeNoahSecret(body.normalize('NFKC'))) return '鍵やパスワードのような文字列があります。';
  const folded = noahSnsFold(body);
  return NOAH_SNS_NEVER.some((word) => folded.includes(noahSnsFold(word))) ? 'お金がもうかる約束・病気が治る約束・法律の判断の言葉があります。' : null;
}
const bad = (message: string, field: string): never => { throw Object.assign(new NoahAgentError(message, 400), { field }); };
/** 下書きを確かめ、出す時刻を付けて返す。通らなければ NoahAgentError（400）。 */
export function requireNoahSnsPost(input: Record<string, unknown>, rules: NoahSnsPostRules, now: number): NoahSnsPostContent {
  const { provider, accountId, body, imageRefs, localTime, timeZone } = input;
  if (!NOAH_SNS_PROVIDERS.includes(provider as NoahSnsProvider)) bad('SNS を選んでください。', 'provider');
  if (typeof accountId !== 'string' || !/^[A-Za-z0-9_.:-]{1,120}$/u.test(accountId)) bad('つないだアカウントを選んでください。', 'accountId');
  if (typeof body !== 'string' || body.length > 20_000) return bad('投稿の文を入れてください。', 'body');
  const text = body.normalize('NFC').replace(/\r\n?/gu, '\n').trim(), problem = noahSnsPostProblem(text, rules);
  if (problem) bad(problem, 'body');
  if (!Array.isArray(imageRefs) || !imageRefs.every((ref) => typeof ref === 'string' && /^[A-Za-z0-9-]{1,64}$/u.test(ref)) || new Set(imageRefs).size !== imageRefs.length) return bad('画像を確かめてください。', 'imageRefs');
  if (imageRefs.length > rules.maxImages) bad(rules.maxImages ? '画像の数が多すぎます。' : 'この SNS では、今は文だけを出せます。', 'imageRefs');
  if (typeof localTime !== 'string' || typeof timeZone !== 'string' || !timeZone || timeZone.length > 64) return bad('出す日時を入れてください。', 'localTime');
  const publishAt = noahSnsLocalToUtc(localTime, timeZone);
  if (publishAt === null) return bad('その日時はありません（夏時間で飛ぶ時刻など）。別の時刻を選んでください。', 'localTime');
  if (publishAt <= now) bad('これから来る日時を選んでください。', 'localTime');
  if (publishAt > now + NOAH_SNS_POST_LIMITS.horizonDays * 86_400_000) bad('90 日先までの日時を選んでください。', 'localTime');
  return { provider: provider as NoahSnsProvider, accountId: accountId as string, body: text, imageRefs: imageRefs as string[], localTime, timeZone, publishAt };
}
/** 承認の指紋。文・画像・時刻・出る先のどれかが変わると、違う値になる。 */
export const noahSnsPostSha256 = (post: NoahSnsPostContent) => sha256Hex(canonicalJson({
  provider: post.provider, accountId: post.accountId, body: post.body, imageRefs: post.imageRefs, localTime: post.localTime, timeZone: post.timeZone, publishAt: post.publishAt,
}));

// ---- 画面の、通信しない部分 ----
/** 一覧の札の言葉と色。 */
export const NOAH_SNS_POST_STATE_LABELS: Record<NoahSnsPostState, { label: string; tone: 'ok' | 'warning' | 'error' | 'muted' }> = {
  draft: { label: 'まだ予約していない下書き', tone: 'muted' }, scheduled: { label: '予約済み', tone: 'ok' }, sending: { label: '送っている', tone: 'warning' }, posted: { label: '出した', tone: 'ok' },
  unknown: { label: '出たか分かりません', tone: 'warning' }, failed: { label: '出ませんでした', tone: 'error' }, cancelled: { label: '取り消した', tone: 'muted' },
};
type PostProviderView = { provider: NoahSnsProvider; label: string; status: string; posting: (NoahSnsPostRules & { scope: string }) | null };
type PostAccountView = { provider: NoahSnsProvider; accountId: string; username: string; status: string; sending: string; scopes: readonly string[] };
export type NoahSnsPostTarget = { provider: NoahSnsProvider; accountId: string; label: string; name: string; posting: NoahSnsPostRules & { scope: string } };
/** 予約投稿の出る先。選べる物と、つないであるのに選べない物（理由つき）に分ける。外したアカウントは出さない。 */
export function noahSnsPostTargets(providers: readonly PostProviderView[], accounts: readonly PostAccountView[]) {
  const ready: NoahSnsPostTarget[] = [], blocked: { provider: NoahSnsProvider; accountId: string; label: string; name: string; reason: string }[] = [];
  for (const account of accounts) {
    const view = providers.find((item) => item.provider === account.provider);
    if (!view || account.status === 'revoked') continue;
    const item = { provider: account.provider, accountId: account.accountId, label: view.label, name: account.username ? `@${account.username}` : account.accountId };
    if (!view.posting) blocked.push({ ...item, reason: NOAH_SNS_POST_UNCHECKED });
    else if (view.status !== 'ready') blocked.push({ ...item, reason: NOAH_SNS_POST_WAITING });
    else if (account.status !== 'active') blocked.push({ ...item, reason: 'アカウントをつなぎ直すと使えます。' });
    else if (account.sending !== 'on') blocked.push({ ...item, reason: '送信を止めています。「全部をまた動かす」を押すと使えます。' });
    else if (!account.scopes.includes(view.posting.scope)) blocked.push({ ...item, reason: '投稿の権限がありません。アカウントをつなぎ直すと使えます。' });
    else ready.push({ ...item, posting: view.posting });
  }
  return { ready, blocked };
}
