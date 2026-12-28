import { env } from 'cloudflare:workers';
import { noahSettingOpenFor } from './noah-setting-server';

/** 最初の画面を Eve にするか（設定 EVE_HOME）。閉じている時と全員に開いている時は、本人を読まない。読めない時は、閉じている。 */
export async function eveHomeOpenFor(request: Request): Promise<boolean> {
  try { return await noahSettingOpenFor(request, (env as unknown as { EVE_HOME?: string }).EVE_HOME); }
  catch { return false; }
}
