import { readPoolConfig } from './noah-compute-pool-config.ts';
import { ownerScopeFor, readOwnerScope } from './owner-intent.ts';

// A dedicated operator cohort is available only on explicitly enabled deployments.
// Never turn a public drain, an explicit off or a malformed public configuration back on.
export async function resolveOperatorPool(settings: Record<string, unknown>) {
  if (
    settings.NOAH_COMPUTE_POOL !== undefined ||
    settings.NOAH_COMPUTE_OPERATOR_POOL !== 'on'
  )
    return { operatorOnly: false, config: readPoolConfig(settings) };
  const list = (key: string) =>
    typeof settings[key] === 'string'
      ? settings[key]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  const users = list('NOAH_REVIEWER_USER_IDS').filter(
    (id) => !id.startsWith('noah-browser:'),
  );
  const owners = [
    ...new Set([
      ...(await Promise.all(users.map(ownerScopeFor))),
      ...list('NOAH_REVIEWER_OWNER_SCOPES').filter(readOwnerScope),
    ]),
  ];
  if (!owners.length) return { operatorOnly: true, config: null };
  return {
    operatorOnly: true,
    config: readPoolConfig(
      {
        NOAH_COMPUTE_POOL: 'on',
        NOAH_COMPUTE_POOL_COHORT: 'operator',
        NOAH_COMPUTE_POOL_OWNER_SCOPES: owners.join(','),
        NOAH_COMPUTE_POOL_COMPANY: 'on',
        // One waiting company lot. Do not raise it before the production round trip of task 185.
        NOAH_COMPUTE_POOL_COMPANY_BACKLOG_MAX: '1',
        NOAH_COMPUTE_POOL_COMPANY_MINT_DAILY: '0',
      },
      { canaryReward: 0, mintDailyCap: 0 },
    ),
  };
}
