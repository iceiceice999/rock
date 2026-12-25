import type { ProfileField } from './noah-profile-contract.ts';
/** seal: 投函口の箱（作業票 292）の部品から入れる項目。execution: 'browser' の登録先だけが持てる。値は登録を実行する Worker だけが開ける。 */
export type RegistrationSealPart = 'number';
export type RegistrationField = { key: string; label: string; type: 'text' | 'email' | 'password' | 'file'; profileField?: ProfileField | 'identityDocument'; seal?: RegistrationSealPart; required: boolean; maxLength: number };
/** 本人確認の書類が要ると読める、公式の文の引用・URL（登録先の origin）・確かめた日。無い・90 日より古い時は、封を渡さない。 */
export type RegistrationIdentityBasis = { text: string; source: string; checkedOn: string };
export type RegistrationProvider = {
  id: string; name: string; agentIds: string[]; revision: number; providerOrigin: string;
  verificationUrl: string; termsUrl: string; termsVersion: string;
  executorName: string; executorOrigin: string; fields: RegistrationField[];
  accountState?: 'ready' | 'pending' | 'unavailable' | 'cooldown';
  retryAt?: number;
  requiresAccount?: boolean; notice?: string; execution?: 'browser'; mcpUrl?: string;
  identityBasis?: RegistrationIdentityBasis;
};
/** Agent の手が登録する時に、保存した登録情報から入れる項目（名前だけ）。パスワードと書類は入れない。先に署名する画面と、手の側が、同じ式を使う。 */
export const agentRegistrationFields = (fields: readonly RegistrationField[], saved: Partial<Record<ProfileField, string>>): RegistrationField[] =>
  fields.filter(f => !f.seal && f.type !== 'password' && f.type !== 'file' && f.profileField && f.profileField !== 'identityDocument' && saved[f.profileField]?.trim());
export type RegistrationState = 'running' | 'needs_user' | 'completed' | 'failed' | 'unknown';
export type RegistrationOutcome = RegistrationState | { state: 'failed'; retryAt: number };
export type RegistrationAvailability = 'ready' | 'pending' | 'unavailable' | { accountState: 'cooldown'; retryAt: number };
export type RegistrationRecord = {
  schema: 'noah-registration/1'; providerId: string; providerName: string; providerRevision: number; providerDigest: string;
  providerOrigin: string; agentId: string; requestDigest: string; termsVersion: string;
  state: RegistrationState; startedAt: number; lastCheckedAt: number; expiresAt: number;
  retryAt?: number;
  verification: 'registration_agent_reported';
};
export type RegistrationStatus = {
  id: string; providerName: string; providerOrigin: string; agentId: string; state: RegistrationState;
  expiresAt: number; verificationUrl: string | null; returnTo: string;
  retryAt?: number;
};
