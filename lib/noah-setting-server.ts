import { env } from 'cloudflare:workers';
import { requestUser } from './fund-store';
import { noahIsOperator, type NoahOperatorConfig } from './noah-operator';
import { noahSettingAllows, readNoahSetting } from './noah-setting-scope';

/**
 * 設定を、人ごとに読む（値の読み方は lib/noah-setting-scope.ts。`operator`＝運営の人だけ、`owner-v1:…`＝その印の本人だけ）。
 * 閉じている時と、全員に開いている時は、本人を読まない。サインインなし・本人を確かめられない時は、開いていない。
 */
export async function noahSettingOpenFor(request: Request, value: string | undefined): Promise<boolean> {
  const setting = readNoahSetting(value);
  if (!setting) return false;
  if (setting.everyone) return true;
  try { return await noahSettingOpenForOwner(await requestUser(request), value); } catch { return false; }
}
/** 本人が分かっている所（サーバーの中の仕事）で読む形。 */
export const noahSettingOpenForOwner = (owner: string, value: string | undefined): Promise<boolean> =>
  noahSettingAllows(readNoahSetting(value), owner, (who) => noahIsOperator(who, env as unknown as NoahOperatorConfig));
/** だれかに開いているか。定期の合図のように、本人ごとの行だけを進める所で使う（行は、開いている人しか作れない）。 */
export const noahSettingOpenForSome = (value: string | undefined): boolean => readNoahSetting(value) !== null;
