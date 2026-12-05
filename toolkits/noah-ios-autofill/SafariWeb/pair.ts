import { deviceProfilePath, noahOrigin, webExtension } from './web-extension.ts';
import { OWNER_SCOPE_HEADER } from '../../../lib/owner-intent.ts';

async function pair() {
  const response = await fetch('/api/noah/profile?view=companion-autofill', {
    credentials: 'same-origin', cache: 'no-store', redirect: 'error',
  });
  if (!response.ok) throw Error('profile');
  const profile = await response.json() as { ownerScope?: unknown } | null;
  const ownerScope = profile?.ownerScope;
  if (typeof ownerScope !== 'string' || !ownerScope) throw Error('owner');
  const issued = await fetch(deviceProfilePath, {
    method: 'POST', headers: { [OWNER_SCOPE_HEADER]: ownerScope },
    credentials: 'same-origin', cache: 'no-store', redirect: 'error',
  });
  if (!issued.ok) throw Error('pair');
  return issued.json();
}

const isolated = globalThis as typeof globalThis & { noahPairInstalled?: boolean };
if (location.origin === noahOrigin && !isolated.noahPairInstalled) {
  isolated.noahPairInstalled = true;
  webExtension.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== webExtension.runtime.id || message !== 'noah:pair-iphone') return;
    void pair().then(respond, () => respond(null));
    return true;
  });
}
