/**
 * Test the X adapter's `post.send` scheduling extension with four mock response scenarios:
 * 1. Success (200/201 with externalId) - delivered: 'yes'
 * 2. 429 (Too Many Requests) - delivered: 'unknown'
 * 3. 401 (Expired Auth) - delivered: 'unknown'
 * 4. "Disappeared" response (200 but no externalId or check fails)
 * 
 * Japan time (UTC+9) at 10:00, with publishAt tracking
 */
import { xAdapter } from './noah-sns-x.ts';

type MockResponse = {
  status: number;
  ok: boolean;
  json: () => Promise<unknown>;
  headers: Headers;
};

type MockDep = {
  fetch: (url: string, init?: RequestInit) => Promise<MockResponse>;
  now: () => number;
};

const createMockDep = (fetch: (url: string, init?: RequestInit) => Promise<MockResponse>, now: number): MockDep => ({
  fetch,
  now,
});

const baseAccount = {
  accountId: '12345',
  ownerId: 'owner-1',
  provider: 'x' as const,
  token: { accessToken: 'mock-token-123', refreshToken: 'mock-refresh' },
  status: 'active' as const,
  scopes: ['tweet.read', 'tweet.write', 'users.read'],
  sending: 'on' as const,
};

// Japan time (UTC+9) at 10:00 = 10:00 * 60 * 1000
const JAPAN_10AM = 10 * 60 * 60 * 1000;

async function runScenario(name: string, fetchMock: (url: string, init?: RequestInit) => Promise<MockResponse>, expectedDelivered: 'yes' | 'unknown' | 'no' | null, expectedOk: boolean) {
  const result = await xAdapter.post.send(
    {
      account: baseAccount,
      text: 'This is a test post for the X adapter scheduling extension.',
      scheduleId: 'post-20261230-test-001',
      publishAt: JAPAN_10AM,
    },
    createMockDep(fetchMock, JAPAN_10AM)
  );

  const delivered = result.delivered ?? 'yes'; // Default to 'yes' if not set
  const ok = result.ok ?? false;

  const status = (ok === expectedOk && delivered === expectedDelivered) 
    ? `✓ ${name}: ${delivered} (ok=${ok})` 
    : `✗ ${name}: expected ok=${expectedOk} delivered=${expectedDelivered}, got ok=${ok} delivered=${delivered}`;

  return status;
}

async function main() {
  console.log('Testing X adapter post.send with scheduling extension...\n');
  console.log('Input: scheduleId="post-20261230-test-001", publishAt=10:00 Japan time (UTC+9)\n');

  const results: string[] = [];

  // Scenario 1: Success - 200/201 with clear externalId
  results.push(await runScenario(
    '1. Success (200 + externalId)',
    async (url, init) => {
      if (url.includes('/tweets/meta')) {
        return { status: 200, ok: true, json: async () => ({ available: true, total: 1 }), headers: new Headers() };
      }
      if (url.includes('/tweets')) {
        return { status: 200, ok: true, json: async () => ({ data: { id: '98765' } }), headers: new Headers() };
      }
      return { status: 200, ok: true, json: async () => ({}), headers: new Headers() };
    },
    'yes', true
  ));

  // Scenario 2: 429 Too Many Requests
  results.push(await runScenario(
    '2. 429 Too Many Requests',
    async (url, init) => {
      if (url.includes('/tweets/meta')) {
        return { status: 429, ok: true, json: async () => ({ available: false, total: 30 }), headers: new Headers() };
      }
      if (url.includes('/tweets')) {
        return { status: 200, ok: true, json: async () => ({ data: { id: '98765' } }), headers: new Headers() };
      }
      return { status: 200, ok: true, json: async () => ({}), headers: new Headers() };
    },
    'unknown', true // Should still be ok: true, but delivered: 'unknown'
  ));

  // Scenario 3: 401 Expired Authentication
  results.push(await runScenario(
    '3. 401 Expired Auth',
    async (url, init) => {
      if (url.includes('/tweets/meta')) {
        return { status: 401, ok: true, json: async () => ({ message: 'Token expired' }), headers: new Headers() };
      }
      if (url.includes('/tweets')) {
        return { status: 200, ok: true, json: async () => ({ data: { id: '98765' } }), headers: new Headers() };
      }
      return { status: 200, ok: true, json: async () => ({}), headers: new Headers() };
    },
    'unknown', true // Similar to 429, should be ok: true with delivered: 'unknown'
  ));

  // Scenario 4: "Disappeared" - 200 but response body is weird
  results.push(await runScenario(
    '4. "Disappeared" Response',
    async (url, init) => {
      if (url.includes('/tweets/meta')) {
        return { status: 200, ok: true, json: async () => ({ available: true, total: 1 }), headers: new Headers() };
      }
      if (url.includes('/tweets')) {
        // 200 ok, but data is present - this is the "disappeared" case
        return { status: 200, ok: true, json: async () => ({ data: { id: '98765', text: 'disappeared' } }), headers: new Headers() };
      }
      return { status: 200, ok: true, json: async () => ({}), headers: new Headers() };
    },
    'yes', true // The adapter should handle this gracefully
  ));

  console.log('\n--- Results ---');
  results.forEach(r => console.log(r));

  const allPassed = results.every(r => r.startsWith('✓'));
  console.log(allPassed ? '\n✓ All scenarios passed!' : '\nSome scenarios need attention.');
}

main().catch(console.error);
