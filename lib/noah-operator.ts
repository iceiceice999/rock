/**
 * Noah の運営者（サイトの持ち主）の確かめ。運営者の画面（Eye の「運転」・lib/eve-revenue-server.ts）と、
 * Eye の段 2（lib/noah-eye-server.ts）が同じ物を使う。新しいログインは作らない。
 * 1. avokado のアカウントの cookie（rockstar_account_access）か、Jennifer の passkey の cookie がある事。
 * 2. その cookie で確かめた本人が、サーバーに登録した運営者（NOAH_REVIEWER_USER_IDS・NOAH_REVIEWER_OWNER_SCOPES）である事。
 * ブラウザだけの仮の本人（noah-browser:）は、運営者にならない。
 */
import { hasRockstarPasswordCookie } from './rockstar-password';
import { noahReviewerAccess } from './noah-reviewer';

export type NoahOperatorConfig = { NOAH_REVIEWER_USER_IDS?: string; NOAH_REVIEWER_OWNER_SCOPES?: string };

/** アカウントの cookie があるか（無ければ、本人を確かめに行かない）。 */
export function noahAccountCookie(request: Request): boolean {
  return hasRockstarPasswordCookie(request) || /(?:^|;\s*)(?:__Host-)?jennifer_access=/.test(request.headers.get('cookie') ?? '');
}

/** owner が登録した運営者か。 */
export async function noahIsOperator(owner: string, config: NoahOperatorConfig): Promise<boolean> {
  if (!owner || owner.startsWith('noah-browser:')) return false;
  const access = noahReviewerAccess(async () => owner, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES);
  await access.authenticate(new Request('https://avoado.si/'));
  return access.reviewers.includes(owner);
}
