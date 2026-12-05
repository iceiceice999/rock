import { createRoot } from 'react-dom/client';
import { NoahLocaleProvider } from '@/components/noah-locale';
import { NoahTigerOffline } from '@/components/noah-tiger-game';
import { useTigerRewardSync } from '@/components/noah-tiger-reward';

function OfflineGame() {
  useTigerRewardSync(true);
  return <NoahTigerOffline />;
}

createRoot(document.getElementById('noah-offline')!).render(
  <NoahLocaleProvider><OfflineGame /></NoahLocaleProvider>,
);
