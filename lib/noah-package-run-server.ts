import { env } from 'cloudflare:workers';
import { noahIntakeDependencies } from './noah-intake-server';
import { parseNoahShelfFlags } from './noah-shelf';
/** パッケージの実行の入口の依存（task 126 の 3.3）。頼む流れ（lib/noah-intake-server.ts）と同じ依存に、棚の切り替えを足す。 */
export function noahPackageRunDependencies() {
  return { ...noahIntakeDependencies(), shelfFlags: parseNoahShelfFlags(env as unknown as Record<string, string | undefined>) };
}
