import { sha256Hex } from './noah-connect-requirements.ts';
import { isNoahPackageRun, noahRunCriteriaValid, NOAH_PACKAGE_RUN_TEMPLATE } from './noah-package-run.ts';
import { workStore } from './work-store.ts';
import type { WorkJob } from './workflow.ts';

export type NoahMemorySelection = { id: string; revision: number; field: string; digest: string };

export function isMemorySelection(value: unknown): value is NoahMemorySelection {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 4 && typeof row.id === 'string' && /^[0-9a-f-]{36}$/i.test(row.id)
    && Number.isSafeInteger(row.revision) && Number(row.revision) > 0
    && typeof row.field === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/.test(row.field)
    && typeof row.digest === 'string' && /^[a-f0-9]{64}$/.test(row.digest);
}

// Reuse references an owner-accepted Work, never credentials, an approval or a private profile.
// Only the final text is eligible. A missing or edited original invalidates the reference.
export function packageMemory(db: Pick<D1Database, 'prepare'>) {
  const jobs = workStore(db);
  async function read(owner: string, packageId: string, job: WorkJob | null) {
    if (!isNoahPackageRun(job) || job.noahPackageRun.packageId !== packageId || job.status !== 'completed' || !job.noahPackageRun.inspection?.passed
      || job.noahPackageRun.state !== 'succeeded' || !job.events.some(e => e.command.action === 'complete')) return null;
    const step = [...job.noahPackageRun.steps].reverse().find(s => s.kind === 'agent');
    const output = step?.output;
    if (!output?.textSha256 || !step || output.askId !== step.attempts.at(-1)?.askId) return null;
    const row = await db.prepare("SELECT work_id FROM noah_asks WHERE owner_id=? AND id=? AND state='succeeded' AND finished_at IS NOT NULL")
      .bind(owner, output.askId).first<{ work_id: string }>();
    if (!row) return null;
    const saved = (await jobs.get(owner, row.work_id))?.noahRemote;
    const text = saved?.result?.text;
    if (!text || saved.state !== 'returned' || saved.result?.truncated || await sha256Hex(text) !== output.textSha256) return null;
    const criteria = noahRunCriteriaValid(job.noahPackageRun.criteria) ? job.noahPackageRun.criteria : undefined;
    return { id: job.id, revision: job.revision, digest: output.textSha256, text, acceptedAt: job.updatedAt, criteria };
  }
  return {
    async list(owner: string, packageId: string) {
      const rows = await db.prepare(`SELECT payload FROM work_jobs WHERE user_id=?
        AND json_extract(payload,'$.templateId')=? AND json_extract(payload,'$.status')='completed'
        AND json_extract(payload,'$.noahPackageRun.packageId')=? AND json_extract(payload,'$.noahPackageRun.inspection.passed')=1
        ORDER BY updated_at DESC,id DESC LIMIT 5`).bind(owner, NOAH_PACKAGE_RUN_TEMPLATE, packageId).all<{ payload: string }>();
      const entries = await Promise.all(rows.results.map(row => read(owner, packageId, JSON.parse(row.payload))));
      return entries.filter(entry => entry !== null);
    },
    async resolve(owner: string, packageId: string, ref: NoahMemorySelection, input: Record<string, unknown>) {
      const entry = await read(owner, packageId, await jobs.get(owner, ref.id));
      if (!entry || entry.revision !== ref.revision || entry.digest !== ref.digest ||
        !Object.hasOwn(input, ref.field) || input[ref.field] !== entry.text) return null;
      // Require an exact preview in the submitted form. Never silently append data to a prompt.
      return { ...input, [ref.field]: entry.text };
    },
  };
}
