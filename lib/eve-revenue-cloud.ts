import type { CloudOrders } from './eve-revenue-trade.ts';
import { prioritize } from './eve-revenue-roles.ts';
import { nextWork, checkProposals, describeWork, type EveWorkResult } from './eve-next-work.ts';
import { screenPosting } from './sky-gig-desk.ts';
import { readableVenue } from './noah-hands.ts';
import type { RankBoard, PoolReport } from './eve-revenue-pool.ts';
import { roles, revenueRules, inspectDraft, DRAFT_BOUNDARY, DRAFT_CRITERIA, type RevenueRole } from './eve-revenue-rules.ts';
import { engineeringInstructions } from './eve-agent-engineering.ts';
import {
  noahGenomeFuse,
  noahGenomeRoot,
  type NoahGenome,
} from './noah-genome.ts';
import {
  hasCurrentProfileConsent,
  type NoahProfile,
} from './noah-profile-contract.ts';
import {
  COCONALA_BOARD_URL,
  readCoconalaBoard,
  readCoconalaPublicPage,
  readCoconalaRequest,
} from './noah-coconala-pages.ts';
import type { StandingRuntime } from './noah-standing-engine.ts';
import { NOAH_CLOUD_LIMITS } from './noah-cloud-contract.ts';

const interval = 900000;
const draftGoal = '登録したスキルで対応できる募集の試作を準備する';
const encoder = new TextEncoder();
const fits = (text: string) => encoder.encode(text).length <= NOAH_CLOUD_LIMITS.promptBytes;
type Listing = {
  id: string;
  title: string;
  brief: string;
  budget: string;
  role: string;
};
type Version = { genome: NoahGenome; feedback: string; version: number };
type Trial = {
  listing: Listing;
  runId: string;
  since: number;
  revision: number;
  candidate: Version;
  retry: boolean;
};

function draftWork(listing: Listing, role: RevenueRole) {
  // The role, delivery and acceptance come from Eve, never from listing text.
  return {
    id: listing.id, description: listing.title.replace(/\s+/gu, ' ').trim(),
    owner: role[2] + 'の提案担当', input: '募集の題名と公開本文',
    output: role[3], acceptance: DRAFT_CRITERIA.join('／') + '。応募はしない。', conditions: [...DRAFT_CRITERIA],
    reason: '登録スキル「' + role[2] + '」と募集中の仕事が一致',
  };
}

function includePreviousDraft(prompt: string, previous: string) {
  const whole = prompt + '\n前回の試作（資料） ' + JSON.stringify(previous) + '\nこの条件に関わらない箇所はそのまま残してください。';
  if (fits(whole)) return whole;
  const chars = Array.from(previous);
  let shortest = 1, longest = chars.length - 1, result = prompt;
  while (shortest <= longest) {
    const count = Math.floor((shortest + longest) / 2);
    const excerpt = prompt + '\n前回の試作の抜粋（資料） ' + JSON.stringify(chars.slice(0, count).join('')) +
      '\n抜粋のうち修正条件に関わらない箇所を残してください。';
    if (fits(excerpt)) { result = excerpt; shortest = count + 1; }
    else longest = count - 1;
  }
  return result;
}
export type RevenueState = {
  owner: string;
  agentId: string;
  connectionId: string;
  digest: string;
  priority?: string;
  running: boolean;
  due: number;
  state: string;
  turns: number;
  planOnly?: boolean;
  orders?: CloudOrders;
  lastChecked?: number;
  proposed?: number;
  inferenceAttempts?: number;
  seen: string[];
  versions: Record<string, Version>;
  pending?: Trial;
  pool?: PoolReport;
  results: {
    id: string;
    title: string;
    budget: string;
    result: string;
    ref: string;
  }[];
};
export type RevenueDeps = {
  read(): Promise<{ value: RevenueState; etag: string } | null>;
  save(value: RevenueState, etag: string | null): Promise<string | null>;
  profile(owner: string): Promise<NoahProfile | null>;
  runtime: StandingRuntime;
  rank?: RankBoard;
  cancelPool?: (report?: PoolReport) => Promise<void>;
  discover(
    skills: string[],
    seen: string[],
    turn: number,
    rank?: (
      cards: ReturnType<typeof readCoconalaBoard>,
    ) => Promise<ReturnType<typeof readCoconalaBoard>>,
  ): Promise<Listing | undefined>;
  now(): number;
};

export function revenueSkills(profile: NoahProfile | null) {
  if (
    !profile ||
    profile.paused ||
    !profile.reuseEnabled ||
    !hasCurrentProfileConsent(profile)
  )
    return [];
  return roles
    .filter(([, re]) => re.test(profile.fields.skills ?? ''))
    .map(([key]) => key);
}
export async function discoverRevenue(
  skills: string[],
  seen: string[],
  turn: number,
  rank?: (
    cards: ReturnType<typeof readCoconalaBoard>,
  ) => Promise<ReturnType<typeof readCoconalaBoard>>,
) {
  // 売り場の表（NOAH_VENUES）で読んでよい所だけ。この道が読めるのは、今はココナラの頁の形だけ。
  if (!readableVenue('coconala-requests')) return;
  const board = readCoconalaBoard(
    await readCoconalaPublicPage(COCONALA_BOARD_URL),
  ).filter((c) => c.open && !seen.includes(c.requestId));
  const cards = (rank ? await rank(board) : board).filter(
    (c) => !seen.includes(c.requestId),
  );
  const start = (turn * 4) % Math.max(cards.length, 1);
  for (const card of [...cards.slice(start), ...cards.slice(0, start)].slice(
    0,
    4,
  )) {
    const page = readCoconalaRequest(
      await readCoconalaPublicPage(card.url),
      card.url,
    );
    const brief = page.brief;
    const text = [page.title, page.category, brief, ...page.remarks].join(' ');
    if (
      !page.open ||
      page.requestId !== card.requestId ||
      page.title !== card.title ||
      !screenPosting({ title: page.title, body: text }).ok ||
      page.orderRate === null ||
      !brief ||
      !/[1-9１-９].*円/.test(page.budgetText) ||
      /AI.{0,12}(禁止|不可|お断り)|秘密保持|NDA|本人確認書類|アカウント貸|代理購入|外部連絡|医療行為|成人向け|武器|不正アクセス/iu.test(
        text,
      )
    )
      continue;
    const role = roles.find(
      ([key, re]) => skills.includes(key) && re.test(text),
    );
    if (role)
      return {
        id: page.requestId,
        title: page.title.slice(0, 200),
        budget: page.budgetText.slice(0, 100),
        brief: brief.slice(0, 1500),
        role: role[0],
      };
  }
}

export async function revenueTick(deps: RevenueDeps) {
  const row = await deps.read(),
    now = deps.now();
  if (!row?.value.running || row.value.due > now) return;
  const s = row.value;
  s.due = now + 300000;
  const lease = await deps.save(s, row.etag);
  if (!lease) return;
  const finish = async (state: string, delay = interval) => {
    s.state = state;
    s.due = deps.now() + delay;
    if (!delay) {
      delete s.priority;
      s.running = false;
      if (s.orders) s.orders.enabled = false;
      await deps.cancelPool?.(s.pool);
    }
    await deps.save(s, lease);
  };
  const profile = await deps.profile(s.owner);
  const skills = revenueSkills(profile);
  if (!profile || !skills.length) return finish('登録情報の利用停止', 0);
  const connection = await deps.runtime.inspect(s.owner, s.agentId);
  if (
    !connection.connected ||
    connection.digest !== s.digest ||
    connection.connectionId !== s.connectionId
  )
    return finish('接続の変更', 0);
  let listing: Listing | undefined,
    candidate: Version | undefined,
    retry = false;
  let failedDraft: { criteria: string[]; previous: string | null } | undefined;
  if (s.pending) {
    const p = s.pending;
    if (p.revision !== profile.revision) return finish('登録情報の変更', 0);
    const job = await deps.runtime.poll(s.owner, {
      agentId: s.agentId,
      runId: p.runId,
    });
    if (
      !job ||
      !['returned', 'failed', 'cancelled', 'unknown'].includes(job.state)
    ) {
      return now - p.since > 1800000
        ? finish('実行結果不明', 0)
        : finish('実行中', 60000);
    }
    if (job.state === 'unknown') return finish('実行結果不明', 0);
    if ((await deps.profile(s.owner))?.revision !== p.revision)
      return finish('登録情報の変更', 0);
    listing = p.listing;
    const result =
      job.state === 'returned' ? (job.text?.trim().slice(0, 2500) ?? '') : '';
    const errors = inspectDraft(result, listing.brief);
    delete s.pending;
    if (!errors.length || p.retry || !result) {
      s.seen = [listing.id, ...s.seen];
      if (!errors.length) s.versions[listing.role] = p.candidate;
      s.results.unshift({
        id: listing.id,
        title: listing.title,
        budget: listing.budget,
        result: errors.length ? '要再設計' : result,
        ref: p.candidate.genome.ref,
      });
      s.results.length = Math.min(s.results.length, 10);
      return finish(errors.length ? '要再設計' : '本人確認待ち');
    }
    if (s.planOnly) return finish('前の試作を確認してください', 0);
    retry = true;
    failedDraft = { criteria: errors, previous: errors.includes(DRAFT_BOUNDARY) ? null : result };
    const version = p.candidate.version + 1;
    const previous = p.candidate.genome;
    candidate = {
      version,
      feedback: errors.join('。'),
      genome: noahGenomeFuse({
        ref: 'eve-offer-' + listing.role + '@' + version,
        previous,
        born: previous.born, // 作り直しは同じ個体の新しい版。日付をまたいでも、生まれた日は変えない。
        maker: 'eve',
        topic: listing.role,
        units: [
          { key: 'self', inherit: previous.active[0].origin },
          { key: 'revision-' + version },
        ],
      }),
    };
  } else {
    const excluded = [...new Set([...s.seen, ...s.results.map(r => r.id)])];
    listing = await deps.discover(
      skills,
      excluded,
      s.turns,
      deps.rank
        ? async (cards) => {
            const result = await deps.rank!(
              cards,
              s.pool,
              async () =>
                (await deps.read())?.etag === lease &&
                (await deps.profile(s.owner))?.revision === profile.revision,
              s.owner,
            );
            s.pool = result.report;
            return prioritize(
              result.cards,
              skills.includes(s.priority ?? '') ? s.priority : undefined,
            );
          }
        : (cards) =>
            Promise.resolve(
              prioritize(
                cards,
                skills.includes(s.priority ?? '') ? s.priority : undefined,
              ),
            ),
    );
    s.lastChecked = deps.now();
    if (s.pool?.via === 'waiting') {
      s.state = s.pool.reason;
      // A device answers within minutes. The neurons come back once a day, so look less often.
      s.due = deps.now() + (s.pool.jobId ? 60000 : interval);
      if (!(await deps.save(s, lease))) await deps.cancelPool?.(s.pool);
      return;
    }
    s.turns++;
    if (!listing || excluded.includes(listing.id)) return finish('次回待ち');
    candidate = s.versions[listing.role] ?? {
      version: 1,
      feedback: '',
      genome: noahGenomeRoot({
        ref: 'eve-offer-' + listing.role + '@1',
        born: new Date(now).toISOString().slice(0, 10),
        maker: 'eve',
        topic: listing.role,
      }),
    };
  }
  const role = roles.find(
    ([key]) => key === listing.role && skills.includes(key),
  );
  if (!role) return finish('対応外', 0);
  const original = draftWork(listing, role);
  const results: EveWorkResult[] = failedDraft ? [{ goal: draftGoal, work: original,
    state: 'rejected', missing: failedDraft.criteria }] : [];
  const batch = nextWork({
    goal: draftGoal, active: [], done: s.seen, acceptance: original.conditions, results, incoming: [original],
  });
  if (!batch.candidates.length) return finish('次回待ち');
  const [work] = checkProposals(batch, [{ id: batch.candidates[0].id }]);
  if (s.planOnly) {
    if ((await deps.profile(s.owner))?.revision !== profile.revision) return finish('登録情報の変更', 0);
    s.seen.unshift(listing.id);
    s.results.unshift({ id: listing.id, title: listing.title, budget: listing.budget,
      result: describeWork(work), ref: candidate.genome.ref });
    s.results.length = Math.min(s.results.length, 10);
    s.proposed = (s.proposed ?? 0) + 1;
    return finish('仕事案の確認待ち');
  }
  const instructions = engineeringInstructions(
    revenueRules(role, candidate.feedback),
  );
  const repair = failedDraft ? '\n修正する条件 ' + JSON.stringify(work.conditions) : '';
  const basePrompt =
    instructions +
    '\n公開資料 ' +
    JSON.stringify({ title: work.description, brief: listing.brief }) + repair;
  if (!fits(basePrompt)) return finish('前の試作を確認してください', 0);
  const prompt = failedDraft?.previous ? includePreviousDraft(basePrompt, failedDraft.previous) : basePrompt;
  const runId = crypto.randomUUID();
  s.pending = {
    listing,
    runId,
    since: deps.now(),
    revision: profile.revision,
    candidate,
    retry,
  };
  s.state = '実行中';
  s.inferenceAttempts = (s.inferenceAttempts ?? 0) + 1;
  s.due = deps.now() + 60000;
  // Persist the id before dispatch. An interrupted request can only be polled.
  const ticket = await deps.save(s, lease);
  if (
    !ticket ||
    (await deps.profile(s.owner))?.revision !== profile.revision ||
    (await deps.read())?.etag !== ticket
  )
    return;
  const result = await deps.runtime.start(s.owner, {
    agentId: s.agentId,
    connectionId: s.connectionId,
    runId,
    label: '募集の試作',
    prompt: () => prompt,
  });
  if (result.kind === 'attention' || result.kind === 'not-started') {
    delete s.pending;
    s.inferenceAttempts--;
    s.running = result.kind === 'not-started' && result.why !== 'other';
    if (!s.running && s.orders) s.orders.enabled = false;
    s.state = result.why;
    s.due = deps.now() + interval;
    await deps.save(s, ticket);
  }
}
