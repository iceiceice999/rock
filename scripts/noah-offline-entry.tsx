import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EveOffline } from '@/components/eve-offline';
import { NoahLocaleProvider } from '@/components/noah-locale';
import { NoahTigerOffline } from '@/components/noah-tiger-game';
import { useTigerRewardSync } from '@/components/noah-tiger-reward';
import { eveBrowserReady, eveBrowserSelected } from '@/lib/eve-in-browser';

function OfflineGame() {
  useTigerRewardSync(true);
  return <NoahTigerOffline />;
}
/** エヴァの画面を開こうとした時で、頭脳がこの端末に届いていれば、そのまま相談できる。ほかは今までどおり。 */
function Offline() {
  const [eve, setEve] = useState(false);
  useEffect(() => { if (location.pathname.startsWith('/noah/engineering') && eveBrowserSelected()) void eveBrowserReady().then(setEve); }, []);
  return eve ? <EveOffline /> : <OfflineGame />;
}

createRoot(document.getElementById('noah-offline')!).render(
  <NoahLocaleProvider><Offline /></NoahLocaleProvider>,
);
