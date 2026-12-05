import { vaultFromProfileFields, type AutofillVault } from '../../../lib/noah-autofill-fields.ts';
import { OWNER_SCOPE_HEADER } from '../../../lib/owner-intent.ts';
import { NOAH_COMPANION_CONTACT_FIELDS } from '../../../lib/noah-profile-contract.ts';

const profileURL = 'https://avoado.si/api/noah/profile?view=companion-autofill';

async function readCompanion(ownerScope?: string) {
  const response = await fetch(profileURL, {
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5_000),
    headers: ownerScope ? { [OWNER_SCOPE_HEADER]: ownerScope } : undefined,
  });
  if (!response.ok) throw Error('Noah profile unavailable');
  return await response.json() as { ownerScope?: string; fields?: Record<string, unknown> };
}

export async function connectCompanion(): Promise<string> {
  const { ownerScope } = await readCompanion();
  if (typeof ownerScope !== 'string' || !ownerScope) throw Error('Noah owner unavailable');
  return ownerScope;
}

export async function getCompanionVault(ownerScope: string): Promise<AutofillVault> {
  try {
    const profile = await readCompanion(ownerScope);
    if (profile.ownerScope !== ownerScope || !profile.fields) return {};
    const fields = profile.fields;
    return vaultFromProfileFields(Object.fromEntries(NOAH_COMPANION_CONTACT_FIELDS.flatMap(field =>
      typeof fields[field] === 'string' ? [[field, fields[field]]] : [])));
  } catch {
    return {};
  }
}
