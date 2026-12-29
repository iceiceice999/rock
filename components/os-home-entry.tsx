import { eveOneTapConfig } from '@/lib/eve-one-tap-server';
import { EVE_HOME_HREF } from '@/lib/eve-home-href';
import { EveOneTapProvider } from './eve-one-tap';
import NoahShell from './noah-shell';
import { NoahLocaleProvider } from './noah-locale';
import NoahHome from './noah-home';
import NoahStandingPump from './noah-standing-pump';
import OsHomeGate from './os-home-gate';

// # はサーバーに届かない。ブラウザーが最初の HTML を読む時に、指定のないトップだけで移動を始める。
const eveFirstPaint = `if(location.pathname==='/'&&!location.search&&!location.hash)location.replace(${JSON.stringify(EVE_HOME_HREF)})`;

/**
 * avoado.si のホーム。1 回押しで作る流れの設定（EVE_MAKE_ONE_TAP）を環境変数から読んで渡すため、サーバーの部品にする。
 * アプリ内からの移動など、初期 HTML が実行されない場合も OsHomeGate が行き先を判定する。
 */
export default function OsHomeEntry({ eveHome = false }: { eveHome?: boolean }) {
  // 続けて任せる Agent の部品（作業票 290）は殻の外に置く。殻は安全の測定（scripts/web-security-evidence.mjs）の入力なので、触らない。
  return <>
    {eveHome && <script dangerouslySetInnerHTML={{ __html: eveFirstPaint }} />}
    <EveOneTapProvider value={eveOneTapConfig()}><NoahLocaleProvider><OsHomeGate eveHome={eveHome}><NoahShell mode="public"><NoahHome mode="public" /></NoahShell><NoahStandingPump /></OsHomeGate></NoahLocaleProvider></EveOneTapProvider>
  </>;
}
