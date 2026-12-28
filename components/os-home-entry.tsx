import { eveOneTapConfig } from '@/lib/eve-one-tap-server';
import { EveOneTapProvider } from './eve-one-tap';
import NoahShell from './noah-shell';
import { NoahLocaleProvider } from './noah-locale';
import NoahHome from './noah-home';
import NoahStandingPump from './noah-standing-pump';
import OsHomeGate from './os-home-gate';

/**
 * avoado.si のホーム。1 回押しで作る流れの設定（EVE_MAKE_ONE_TAP）を環境変数から読んで渡すため、サーバーの部品にする。
 * 行き先を決めて、開くまで待つ所は、ブラウザーの部品（os-home-gate.tsx）が受け持つ。
 */
export default function OsHomeEntry({ eveHome = false }: { eveHome?: boolean }) {
  // 続けて任せる Agent の部品（作業票 290）は殻の外に置く。殻は安全の測定（scripts/web-security-evidence.mjs）の入力なので、触らない。
  return <EveOneTapProvider value={eveOneTapConfig()}><NoahLocaleProvider><OsHomeGate eveHome={eveHome}><NoahShell mode="public"><NoahHome mode="public" /></NoahShell><NoahStandingPump /></OsHomeGate></NoahLocaleProvider></EveOneTapProvider>;
}
