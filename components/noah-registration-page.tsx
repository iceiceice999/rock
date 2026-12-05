'use client';
import NoahRegistration from './noah-registration';
import { noahRegistrationIdentityFill } from './noah-identity-fill';

/** /noah/registration の頁。Apple・Google で名前とメールを入れる部品（鍵がある時だけ出る）を渡す。 */
export default function NoahRegistrationPage({ agentId }: { agentId: string }) {
  return <NoahRegistration agentId={agentId} identityFill={noahRegistrationIdentityFill} />;
}
