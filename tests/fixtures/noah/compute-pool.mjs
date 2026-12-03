import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fixture } from './intake.mjs';
import { POOL_DEFAULTS } from '../../../lib/noah-compute-pool-config.ts';
import { ownerScopeFor } from '../../../lib/owner-intent.ts';

// The same migrations as production, in order. The root and main lineages must match.
export function poolFixture(t) {
  const f = fixture(t);
  for (const name of ['0062_noah_shared_compute', '0067_noah_compute_pool']) {
    const sql = readFileSync(
      new URL(`../../../drizzle/${name}.sql`, import.meta.url),
      'utf8',
    );
    assert.equal(
      sql,
      readFileSync(
        new URL(`../../../drizzle-main/${name}.sql`, import.meta.url),
        'utf8',
      ),
    );
    f.sql.exec(sql);
    f.sql.exec(sql); // every statement is IF NOT EXISTS: replaying is harmless
  }
  return f;
}

export const poolConfig = (overrides = {}) => ({
  ...POOL_DEFAULTS,
  cohort: 'test',
  owners: null,
  ...overrides,
});

export const owners = (names) => Promise.all(names.map(ownerScopeFor));
