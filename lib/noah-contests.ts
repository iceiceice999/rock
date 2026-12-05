import type { NoahContest } from './noah-editorial.ts';
import { noahContestPhase } from './noah-editorial.ts';
import { noahReleaseCoverUrl } from './noah-cover.ts';
import { NoahAgentError } from './noah-agent-upload.ts';

type ContestDb = Pick<D1Database, 'prepare'>;
export type NoahContestEntryState = 'submitted' | 'published' | 'rejected' | 'withdrawn' | 'winner';
export type NoahContestEntryInput = {
  packageKey: string;
  agentVersion: string;
  manifestSha256: string;
  demoDurationSeconds: number;
  description: string;
  rulesVersion: string;
  idempotencyKey: string;
};
export type NoahContestEntry = {
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  templateId: 'noah-contest-entry';
  contestId: string;
  contestSlug: string;
  packageKey: string;
  agentVersion: string;
  manifestSha256: string;
  agentName: string;
  agentAuthor: string;
  demoDurationSeconds: number;
  description: string;
  rulesVersion: string;
  state: NoahContestEntryState;
  submittedAt: string;
  withdrawnAt: string | null;
  reviewedAt: string | null;
  publicAt: string | null;
  awardId: string | null;
};
export type NoahPublicContestEntry = Pick<NoahContestEntry,
  'id' | 'packageKey' | 'agentVersion' | 'manifestSha256' | 'agentName' | 'agentAuthor' | 'demoDurationSeconds' | 'description' | 'publicAt' | 'awardId'> & {
  agentHref: string;
  coverUrl: string;
};
export type NoahContestEligibleAgent = { packageKey: string; version: string; manifestSha256: string; name: string; coverUrl: string };

const packageKeyPattern = /^[a-z0-9]+(?:[.-][a-z0-9]+)+@[0-9]+\.[0-9]+\.[0-9]+$/u;
const semverPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;
const shaPattern = /^[a-f0-9]{64}$/u;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

async function digest(value: string) {
  const result = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function entryId(contestId: string, owner: string, packageKey: string, version: string) {
  const value = await digest(`noah-contest-entry/1\0${contestId}\0${owner}\0${packageKey}\0${version}`);
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-4${value.slice(13, 16)}-a${value.slice(17, 20)}-${value.slice(20, 32)}`;
}

function cleanText(value: unknown, min: number, max: number, label: string) {
  if (typeof value !== 'string') throw new NoahAgentError(`${label}を確認してください。`);
  const text = value.trim();
  if (text.length < min || text.length > max || Array.from(text).some(character => character.charCodeAt(0) < 32 && character !== '\n'))
    throw new NoahAgentError(`${label}を${min}〜${max}文字で入力してください。`);
  return text;
}

export function parseNoahContestEntry(value: unknown): NoahContestEntryInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('応募内容を確認してください。');
  const input = value as Record<string, unknown>;
  const keys = ['packageKey', 'agentVersion', 'manifestSha256', 'demoDurationSeconds', 'description', 'rulesVersion', 'idempotencyKey'];
  if (Object.keys(input).some(key => !keys.includes(key)) || keys.some(key => !(key in input))) throw new NoahAgentError('応募内容に不足または未対応の項目があります。');
  if (typeof input.packageKey !== 'string' || !packageKeyPattern.test(input.packageKey)) throw new NoahAgentError('公開中のAgent版を選んでください。');
  if (typeof input.agentVersion !== 'string' || !semverPattern.test(input.agentVersion)) throw new NoahAgentError('Agentの版を確認してください。');
  if (typeof input.manifestSha256 !== 'string' || !shaPattern.test(input.manifestSha256)) throw new NoahAgentError('Agent版の確認情報を読み直してください。');
  if (typeof input.demoDurationSeconds !== 'number' || !Number.isFinite(input.demoDurationSeconds) || input.demoDurationSeconds < 5 || input.demoDurationSeconds > 8)
    throw new NoahAgentError('デモは5〜8秒にしてください。');
  if (typeof input.rulesVersion !== 'string' || !/^[a-z0-9][a-z0-9.-]{0,39}$/u.test(input.rulesVersion)) throw new NoahAgentError('規約版を確認してください。');
  if (typeof input.idempotencyKey !== 'string' || !uuidPattern.test(input.idempotencyKey)) throw new NoahAgentError('応募操作を読み直して、もう一度確認してください。');
  return {
    packageKey: input.packageKey,
    agentVersion: input.agentVersion,
    manifestSha256: input.manifestSha256,
    demoDurationSeconds: input.demoDurationSeconds,
    description: cleanText(input.description, 20, 600, 'デモの説明'),
    rulesVersion: input.rulesVersion,
    idempotencyKey: input.idempotencyKey,
  };
}

function publicEntry(entry: NoahContestEntry): NoahPublicContestEntry {
  const { id, packageKey, agentVersion, manifestSha256, agentName, agentAuthor, demoDurationSeconds, description, publicAt, awardId } = entry;
  return {
    id, packageKey, agentVersion, manifestSha256, agentName, agentAuthor, demoDurationSeconds, description, publicAt, awardId,
    agentHref: `/noah?${new URLSearchParams({ package: packageKey })}`,
    coverUrl: noahReleaseCoverUrl(packageKey, manifestSha256, true),
  };
}

export function noahContestStore(db: ContestDb, now = Date.now) {
  async function row(owner: string, id: string) {
    const found = await db.prepare("SELECT payload FROM work_jobs WHERE id=? AND user_id=? AND json_extract(payload,'$.templateId')='noah-contest-entry'")
      .bind(id, owner).first<{ payload: string }>();
    return found ? JSON.parse(found.payload) as NoahContestEntry : null;
  }
  return {
    async submit(owner: string, contest: NoahContest, input: NoahContestEntryInput) {
      if (noahContestPhase(contest, now()) !== 'open') throw new NoahAgentError('この企画は応募を受け付けていません。規約ページで現在の状態を確認してください。', 409);
      if (input.rulesVersion !== contest.rulesVersion) throw new NoahAgentError('規約が更新されています。規約を読み直してください。', 409);
      const packageRow = await db.prepare(`SELECT manifest FROM sky_tool_packages p WHERE p.package_key=? AND p.version=? AND p.user_id=?
        AND p.manifest_sha256=? AND p.status='verified' AND p.published_at IS NOT NULL
        AND EXISTS(SELECT 1 FROM sky_tool_package_reviews r WHERE r.package_key=p.package_key AND r.manifest_sha256=p.manifest_sha256
          AND r.decision='verified' AND (r.expires_at IS NULL OR r.expires_at>?))`)
        .bind(input.packageKey, input.agentVersion, owner, input.manifestSha256, now()).first<{ manifest: string }>();
      if (!packageRow) throw new NoahAgentError('本人が所有し、現在公開中の同じAgent版を確認できません。', 409);
      const manifest = JSON.parse(packageRow.manifest) as { name?: unknown; developer?: { displayName?: unknown }; cover?: { type?: unknown } };
      if (!manifest.cover || !['video/mp4', 'video/webm'].includes(String(manifest.cover.type)))
        throw new NoahAgentError('このAgent版には公開中の動画表紙がありません。5〜8秒の表紙を確認してから応募してください。', 409);
      const id = await entryId(contest.id, owner, input.packageKey, input.agentVersion);
      const at = new Date(now()).toISOString();
      const entry: NoahContestEntry = {
        id, revision: 1, createdAt: at, updatedAt: at, templateId: 'noah-contest-entry', contestId: contest.id, contestSlug: contest.slug,
        packageKey: input.packageKey, agentVersion: input.agentVersion, manifestSha256: input.manifestSha256,
        agentName: cleanText(manifest.name, 2, 80, 'Agent名'), agentAuthor: cleanText(manifest.developer?.displayName, 2, 80, '作者名'),
        demoDurationSeconds: input.demoDurationSeconds, description: input.description, rulesVersion: input.rulesVersion,
        state: 'submitted', submittedAt: at, withdrawnAt: null, reviewedAt: null, publicAt: null, awardId: null,
      };
      const saved = await db.prepare(`INSERT INTO work_jobs(id,user_id,payload,revision,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
        .bind(id, owner, JSON.stringify(entry), entry.revision, entry.updatedAt).run();
      const current = await row(owner, id);
      if (!current) throw new NoahAgentError('応募を保存できませんでした。入力を残したまま再試行してください。', 503);
      const same = current.contestId === entry.contestId && current.packageKey === entry.packageKey && current.agentVersion === entry.agentVersion &&
        current.manifestSha256 === entry.manifestSha256 && current.demoDurationSeconds === entry.demoDurationSeconds && current.description === entry.description && current.rulesVersion === entry.rulesVersion;
      if (!same) throw new NoahAgentError('同じAgent版には別の応募が保存されています。自分の応募を開いてください。', 409);
      if (current.state === 'withdrawn' || current.state === 'rejected') throw new NoahAgentError('取り下げまたは審査終了した応募は再送できません。', 409);
      return { entry: current, created: saved.meta.changes === 1 };
    },
    async own(owner: string, contest: NoahContest) {
      const rows = await db.prepare("SELECT payload FROM work_jobs WHERE user_id=? AND json_extract(payload,'$.templateId')='noah-contest-entry' AND json_extract(payload,'$.contestId')=? ORDER BY updated_at DESC,id")
        .bind(owner, contest.id).all<{ payload: string }>();
      return rows.results.map(item => JSON.parse(item.payload) as NoahContestEntry);
    },
    async eligibleAgents(owner: string): Promise<NoahContestEligibleAgent[]> {
      const rows = await db.prepare(`SELECT p.package_key AS packageKey,p.version,p.manifest_sha256 AS manifestSha256,p.manifest
        FROM sky_tool_packages p WHERE p.user_id=? AND p.status='verified' AND p.published_at IS NOT NULL
        AND json_extract(p.manifest,'$.cover.type') IN ('video/mp4','video/webm')
        AND EXISTS(SELECT 1 FROM sky_tool_package_reviews r WHERE r.package_key=p.package_key AND r.manifest_sha256=p.manifest_sha256
          AND r.decision='verified' AND (r.expires_at IS NULL OR r.expires_at>?)) ORDER BY p.published_at DESC,p.package_key LIMIT 100`)
        .bind(owner, now()).all<{ packageKey: string; version: string; manifestSha256: string; manifest: string }>();
      return rows.results.flatMap(item => {
        const manifest = JSON.parse(item.manifest) as { name?: unknown };
        return typeof manifest.name === 'string' ? [{ packageKey: item.packageKey, version: item.version, manifestSha256: item.manifestSha256,
          name: manifest.name, coverUrl: noahReleaseCoverUrl(item.packageKey, item.manifestSha256, true) }] : [];
      });
    },
    async withdraw(owner: string, contest: NoahContest, id: string, revision: number) {
      const current = await row(owner, id);
      if (!current || current.contestId !== contest.id) throw new NoahAgentError('自分の応募が見つかりません。', 404);
      if (current.revision !== revision) throw new NoahAgentError('応募が更新されています。読み直してください。', 409);
      if (current.state === 'winner') throw new NoahAgentError('公表済みの結果は応募画面から変更できません。運営記録を確認してください。', 409);
      if (current.state === 'withdrawn') return current;
      const at = new Date(now()).toISOString(), next: NoahContestEntry = { ...current, revision: current.revision + 1, updatedAt: at, withdrawnAt: at, state: 'withdrawn', publicAt: null, awardId: null };
      const result = await db.prepare("UPDATE work_jobs SET payload=?,revision=?,updated_at=? WHERE id=? AND user_id=? AND revision=? AND json_extract(payload,'$.templateId')='noah-contest-entry'")
        .bind(JSON.stringify(next), next.revision, next.updatedAt, id, owner, revision).run();
      if (result.meta.changes !== 1) throw new NoahAgentError('応募が更新されています。読み直してください。', 409);
      return next;
    },
    async publicEntries(contest: NoahContest): Promise<NoahPublicContestEntry[]> {
      const rows = await db.prepare("SELECT payload FROM work_jobs WHERE json_extract(payload,'$.templateId')='noah-contest-entry' AND json_extract(payload,'$.contestId')=? AND json_extract(payload,'$.state') IN ('published','winner') ORDER BY json_extract(payload,'$.publicAt'),id LIMIT 200")
        .bind(contest.id).all<{ payload: string }>();
      return rows.results.map(item => publicEntry(JSON.parse(item.payload) as NoahContestEntry));
    },
    async results(contest: NoahContest): Promise<NoahPublicContestEntry[]> {
      if (!contest.resultsPublishedAt || now() < Date.parse(contest.resultsPublishedAt)) return [];
      return (await this.publicEntries(contest)).filter(entry => entry.awardId !== null);
    },
    async stats(contest: NoahContest) {
      const result = await db.prepare(`SELECT COUNT(*) AS entries,COUNT(DISTINCT user_id) AS authors,
        SUM(CASE WHEN json_extract(payload,'$.state')='winner' THEN 1 ELSE 0 END) AS winners
        FROM work_jobs WHERE json_extract(payload,'$.templateId')='noah-contest-entry' AND json_extract(payload,'$.contestId')=?
        AND json_extract(payload,'$.state') IN ('published','winner')`).bind(contest.id).first<{ entries: number; authors: number; winners: number | null }>();
      return { entries: Number(result?.entries ?? 0), authors: Number(result?.authors ?? 0), winners: Number(result?.winners ?? 0), measuredAt: new Date(now()).toISOString() };
    },
    /** Review/admin callers must independently prove authority; the public route never exposes this mutation. */
    async recordReview(owner: string, contest: NoahContest, id: string, input: { authorized: boolean; decision: 'publish' | 'reject' | 'winner'; awardId?: string }) {
      if (!input.authorized) throw new NoahAgentError('審査権限を確認できません。', 403);
      const current = await row(owner, id);
      if (!current || current.contestId !== contest.id || !['submitted', 'published'].includes(current.state)) throw new NoahAgentError('審査できる応募が見つかりません。', 409);
      const awardId = input.decision === 'winner' ? input.awardId ?? '' : null;
      if (input.decision === 'winner' && !contest.awards.some(award => award.id === awardId)) throw new NoahAgentError('企画に登録された賞を選んでください。', 409);
      const at = new Date(now()).toISOString();
      const next: NoahContestEntry = { ...current, revision: current.revision + 1, updatedAt: at, reviewedAt: at,
        state: input.decision === 'winner' ? 'winner' : input.decision === 'publish' ? 'published' : 'rejected',
        publicAt: input.decision === 'reject' ? null : current.publicAt ?? at, awardId };
      const result = await db.prepare('UPDATE work_jobs SET payload=?,revision=?,updated_at=? WHERE id=? AND user_id=? AND revision=?')
        .bind(JSON.stringify(next), next.revision, next.updatedAt, id, owner, current.revision).run();
      if (result.meta.changes !== 1) throw new NoahAgentError('応募が更新されています。読み直してください。', 409);
      return next;
    },
  };
}
