// 続けて任せる・手・Dove・「稼ぐ」を、本物の組み立て（lib/noah-standing-server.ts・lib/noah-hands-server.ts・lib/eve-earn-server.ts と入口の route）で通す試験の台（作業票 412）。
// 偽物は、cloudflare:workers・D1（メモリの SQLite）・クラウドの RPC・登録情報の置き場・eSIM の利用・公開の募集の読み取りだけ。外へは 1 回も送らない。
import { readFileSync } from 'node:fs';
import { loadRouteFixture } from '../../helpers/load-route-fixture.mjs';
import { emptyNoahProfile, PROFILE_CONSENT_VERSION } from '../../../lib/noah-profile-contract.ts';
import { NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../../../lib/noah-cloud-contract.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../../../lib/owner-intent.ts';
import { fixture } from './intake.mjs';

const root = new URL('../../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const real = (id) => import(new URL(`lib/${id}.ts`, root).href);
export const STANDING_KEY = 'ef'.repeat(32), HANDS_KEY = 'ab'.repeat(32), AT = 'https://avoado.si';
export const OPERATOR = 'owner-operator', GUEST = 'owner-guest';
export const MIGRATIONS = ['0060_noah_first_earning', '0083_noah_standing', '0094_noah_hands', '0095_noah_hand_dispatches', '0115_noah_standing_turns', '0116_noah_standing_digest', '0140_noah_hand_applications', '0142_noah_standing_purpose'];
/** 登録情報（再利用に同意済み。氏名とメールがある）。 */
export const profileOf = (patch = {}) => ({ ...emptyNoahProfile(), fields: { name: 'ひみつ はなこ', email: 'himitsu@example.test', skills: '記事作成' }, reuseEnabled: true, consents: [{ version: PROFILE_CONSENT_VERSION, at: 1, action: 'save', fields: [], documents: [] }], ...patch });

/**
 * env は、設定の上書き。owner は、今サインインしている本人（world.owner を替えると替わる。null はサインインなし）。
 * people は、本人ごとの登録情報。seats は、eSIM の人。
 */
export async function earnWorld(t, { env = {}, migrations = MIGRATIONS, page = async () => { throw Error('読んではいけない'); }, waits = 1 } = {}) {
  const f = fixture(t);
  for (const name of migrations) for (const statement of read(`drizzle/${name}.sql`).split('--> statement-breakpoint')) if (statement.replace(/--.*$/gmu, '').trim()) f.sql.exec(statement);
  const world = { owner: OPERATOR, people: new Map(), seats: new Set([OPERATOR]), denied: null, chat: null };
  const values = {
    NOAH_STANDING: 'on', NOAH_STANDING_KEY: STANDING_KEY, NOAH_HANDS: 'on', NOAH_HANDS_KEY: HANDS_KEY, NOAH_DOVE: 'on', NOAH_WORK_SHARE_PUBLIC_READ: 'true',
    EVE_EARN_PHRASE: 'on', NOAH_CLOUD_MODE: 'free', NOAH_CLOUD_URL: 'https://noah-free-cloud-agents.example.workers.dev', NOAH_CLOUD_KEY: 'c'.repeat(32), NOAH_REVIEWER_USER_IDS: OPERATOR, ...env,
  };
  const requestUser = async () => { if (!world.owner) throw new Error('UNAUTHORIZED'); return world.owner; };
  // クラウドの偽物。つなぐと「用意中」になり、waits 回聞かれた後に「接続済み」になる。
  const rpc = [], connections = new Map(), jobs = new Map();
  const distribution = NOAH_CLOUD_PROFILES.hermes.sha256, version = NOAH_CLOUD_PROFILES.hermes.version;
  const entry = { cloudProfile: 'hermes', card: { id: NOAH_EVE_HERMES_PROJECT, feedbackId: NOAH_EVE_HERMES_PROJECT, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
  const cloud = {
    db: f.db, now: () => Date.now(), receiptKey: 'k'.repeat(40), freeRuntime: true, profiles: undefined, directory: async () => [entry],
    authorize: async () => { if (world.denied) throw world.denied; },
    runtime: async (input) => {
      rpc.push(input);
      const connection = connections.get(input.project) ?? null;
      const shown = (c) => c && { id: c.id, state: c.state };
      if (input.action === 'status') {
        if (connection?.state === 'preparing' && (connection.waits -= 1) <= 0) connection.state = 'connected';
        return Response.json({ connection: shown(connection) });
      }
      if (input.action === 'connect') { if (!connection) connections.set(input.project, { id: input.id, state: 'preparing', waits }); return Response.json({ connection: shown(connections.get(input.project)) }, { status: 202 }); }
      if (input.action === 'start') { jobs.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: input.profile, version, distribution, mode: 'run', state: 'running', calls: 0 }); return Response.json(jobs.get(input.jobId)); }
      if (input.action === 'job') return jobs.has(input.jobId) ? Response.json(jobs.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
      return Response.json({ error: 'invalid_action' }, { status: 400 });
    },
  };
  const loaded = new Map([
    ['cloudflare:workers', { env: values, waitUntil: () => {} }],
    ['fund-store', { requestUser, database: () => f.db }],
    ['noah-cloud-server', { noahCloudDependencies: () => cloud }],
    ['noah-push-server', { noahPushService: () => ({ notifyOwner: async () => false }) }],
    ['noah-daily-digest-server', { noahDigestedSince: () => async () => false }],
    ['noah-plan-server', { noahPlanSource: () => async (owner) => world.seats.has(owner) }],
    ['noah-profile-server', { noahProfileStore: () => ({ load: async (owner) => ({ profile: world.people.get(owner) ?? profileOf() }), authorize: async () => {} }) }],
    ['esim-cloud-access', { esimCloudAccessStore: () => ({ listActive: async (owner) => (world.seats.has(owner) ? [{}] : []) }) }],
    ['noah-registration-runtime-server', { noahRegistrationRuntime: () => ({ providers: [] }) }],
    ['noah-identity-seal-server', { noahIdentitySealEnabled: () => false, noahIdentitySealStore: () => null, noahIdentityStage: () => async () => 'tell' }],
    ['noah-reward-lens-server', { noahRewardOrder: async () => null }],
    ['noah-trust-server', { noahTrustService: () => ({ open: false }) }],
    ['noah-create-server', { noahCreateRunForEarn: async () => null }],
    ['noah-sns-store', { createNoahSnsStore: () => ({ listAccounts: async () => [] }) }],
    ['noah-proposal-scoring-server', { noahProposalScoring: () => null }],
    // 入口の route だけが読む部品。
    ['noah-intake-server', { noahIntakeDependencies: () => ({}) }], ['eve-shelf-server', { eveShelfServer: () => ({ choose: async () => null, notice: () => undefined }) }],
    ['eve-one-tap-server', { eveNeedTypeTrialOpen: () => false, eveOneTapConfig: () => ({ open: false }), eveOneTapConfigFor: async () => ({ open: false }) }], ['eve-build-record-server', { eveBuildRecorder: () => undefined }],
    ['noah-agent-directory-server', { noahAgentDirectory: async () => [] }], ['noah-gene-server', { noahGeneOpen: () => false }],
  ]);
  // 読む部品だけ、公開の頁の代わりに渡した物を使う（本物の読み取り・選び方・応募の手は、そのまま）。
  loaded.set('noah-hands-executors', { ...await real('noah-hands-executors'), readVenuePublicPage: page });
  // 相談と設計のビルドのクラウドだけ、渡した返事にする（world.chat）。
  loaded.set('noah-cloud-api', { ...await real('noah-cloud-api'), noahCloudRuntime: () => async (input) => (input.action === 'eve-build' ? Response.json({ id: input.id, model: input.buildModel, instructions: '募集を読み、選び、応募の文を作る。' }) : Response.json(world.chat)) });
  // 組み立ての file は、cloudflare:workers を読むので、この台で読み込む。ほかの部品は本物。
  const servers = ['noah-standing-server', 'noah-hands-server', 'noah-hands-device-server', 'noah-hands-after-service', 'eve-earn-server'];
  const modules = async (path) => {
    const deps = { has: (name) => map.has(name), get: (name) => { const id = map.get(name); return loaded.get(id); } }, map = new Map();
    for (const [, name] of read(path).matchAll(/(?:from|import\() ?'([^']+)'/gu)) {
      const id = name.replace(/^(?:\.\/|@\/lib\/)/u, '');
      map.set(name, id);
      if (!loaded.has(id) && !servers.includes(id)) loaded.set(id, await real(id));
    }
    return deps;
  };
  // 組み立ては互いを読むので、先に入れ物を置き、中身を後から入れる（使うのは、呼ばれた時）。
  const boxes = Object.fromEntries(servers.map((id) => [id, {}]));
  for (const id of servers) loaded.set(id, new Proxy(boxes[id], { get: (box, key) => (Object.hasOwn(box, key) || typeof key === 'symbol' ? box[key] : (...args) => box[key](...args)) }));
  for (const id of servers) { const path = `lib/${id}.ts`; Object.assign(boxes[id], loadRouteFixture(new URL(path, root), await modules(path))); }
  const route = async (path) => loadRouteFixture(new URL(`app/api/${path}/route.ts`, root), await modules(`app/api/${path}/route.ts`));
  const routes = Object.fromEntries(await Promise.all(['noah/standing', 'noah/hands', 'noah/hands/after', 'noah/hands/device', 'noah/personal-agents', 'noah/eve-chat', 'eve/earn'].map(async (path) => [path, await route(path)])));
  /** 本人の要求を 1 つ送る。返すのは、状態・headers・本文。 */
  const send = async (path, body, { headers = {}, query = '' } = {}) => {
    const init = body === undefined ? {} : { method: 'POST', headers: { Origin: AT, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(world.owner ?? ''), ...headers }, body: JSON.stringify(body) };
    const response = await routes[path][body === undefined ? 'GET' : 'POST'](new Request(`${AT}/api/${path}${query}`, init));
    const text = await response.text();
    return { status: response.status, headers: Object.fromEntries(response.headers), text, get body() { return JSON.parse(text); } };
  };
  const count = (table, where = '1 = 1') => Number(f.sql.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get().n);
  /** 動いている実行に、クラウドの返事を入れて、次の合図で受ける。 */
  const answer = async (text, state = 'returned') => {
    for (const job of jobs.values()) if (job.state === 'running') jobs.set(job.id, { ...job, state, calls: 1, ...(state === 'returned' ? { result: { text, files: [], exitCode: 0, calls: 1, operationCount: 0 } } : { error: 'x' }) });
  };
  return { f, world, env: values, rpc, jobs, connections, cloud, servers: boxes, send, count, answer, service: () => boxes['noah-standing-server'].noahStandingService(), starts: () => rpc.filter((call) => call.action === 'start') };
}
