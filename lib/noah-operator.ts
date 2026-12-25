/**
 * Noah の運営者（サイトの持ち主）の確かめ。運営者の画面（Eye の「運転」・lib/eve-revenue-server.ts）と、
 * Eye の段 2（lib/noah-eye-server.ts）が同じ物を使う。新しいログインは作らない。
 * 本人は lib/eve-revenue-identity.ts の revenueAccount（Noah と同じ確かめ。eSIM の会員も含む）で決め、
 * その本人が、サーバーに登録した運営者（NOAH_REVIEWER_USER_IDS・NOAH_REVIEWER_OWNER_SCOPES）である時だけ真。
 * ブラウザだけの仮の本人（noah-browser:）は、運営者にならない。
 */
import { noahReviewerAccess } from './noah-reviewer.ts';

export type NoahOperatorConfig = { NOAH_REVIEWER_USER_IDS?: string; NOAH_REVIEWER_OWNER_SCOPES?: string };

/** owner が登録した運営者か。 */
export async function noahIsOperator(owner: string, config: NoahOperatorConfig): Promise<boolean> {
  if (!owner || owner.startsWith('noah-browser:')) return false;
  const access = noahReviewerAccess(async () => owner, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES);
  await access.authenticate(new Request('https://avoado.si/'));
  return access.reviewers.includes(owner);
}
