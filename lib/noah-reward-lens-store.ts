import { REWARD_PRESETS, combineRewardWeights, rankNoahRewards, readRewardWeights, type RewardWeights } from './noah-reward-lens.ts';

type Saved = { id: string; name: string; weights: string; parent_a: string | null; parent_b: string | null; active: number; revision: number };
type RewardSet = { id: string; name: string; weights: RewardWeights; parents: string[]; revision: number };
const presets = REWARD_PRESETS.map(set => ({ ...set, parents: [], revision: 0 }));

export function noahRewardLensStore(db: D1Database) {
  async function state(owner: string) {
    const { results } = await db.prepare('SELECT id, name, weights, parent_a, parent_b, active, revision FROM noah_reward_lens_sets WHERE owner_id = ? ORDER BY created_at, id').bind(owner).all<Saved>();
    const sets: RewardSet[] = results.filter(row => row.parent_a !== '@preset').map(row => ({
      id: row.id, name: row.name, weights: readRewardWeights(JSON.parse(row.weights)) ?? {},
      parents: [row.parent_a, row.parent_b].filter((id): id is string => id !== null), revision: row.revision,
    }));
    const active = results.find(row => row.active !== 0);
    const selected = [...sets, ...presets].find(set => set.id === (active?.parent_a === '@preset' ? active.name : active?.id)) ?? presets[0];
    return { selected, sets, presets };
  }

  async function view(owner: string) {
    const stored = await state(owner);
    const ranked = rankNoahRewards(stored.selected.weights, new Date().toISOString().slice(0, 10));
    return { ...stored, ranked, history: null };
  }

  async function change(owner: string, body: Record<string, unknown>) {
    const now = Date.now();
    const id = typeof body.id === 'string' ? body.id : '';
    const current = await state(owner);
    const matching = current.sets.find(set => set.id === id);
    if (body.action === 'remove') {
      if (!matching || matching.revision !== body.revision) return false;
      const result = await db.prepare(`DELETE FROM noah_reward_lens_sets WHERE owner_id = ? AND id = ? AND revision = ? AND COALESCE(parent_a, '') <> '@preset'`)
        .bind(owner, id, body.revision).run();
      return result.meta.changes === 1;
    }
    if (body.action === 'use') {
      const preset = presets.find(set => set.id === id);
      if (!preset && (!matching || matching.revision !== body.revision)) return false;
      const clear = db.prepare(`UPDATE noah_reward_lens_sets SET active = 0 WHERE owner_id = ? AND active = 1 AND (? = 1 OR EXISTS (SELECT 1 FROM noah_reward_lens_sets WHERE owner_id = ? AND id = ? AND revision = ? AND COALESCE(parent_a, '') <> '@preset'))`)
        .bind(owner, preset ? 1 : 0, owner, id, matching?.revision ?? 0);
      const clearPreset = db.prepare(`DELETE FROM noah_reward_lens_sets WHERE owner_id = ? AND parent_a = '@preset' AND (? = 1 OR EXISTS (SELECT 1 FROM noah_reward_lens_sets WHERE owner_id = ? AND id = ? AND revision = ? AND COALESCE(parent_a, '') <> '@preset'))`)
        .bind(owner, preset ? 1 : 0, owner, id, matching?.revision ?? 0);
      const activate = preset
        ? db.prepare("INSERT INTO noah_reward_lens_sets (id, owner_id, name, weights, parent_a, active, created_at, updated_at) VALUES (?, ?, ?, '{}', '@preset', 1, ?, ?)").bind(crypto.randomUUID(), owner, id, now, now)
        : db.prepare(`UPDATE noah_reward_lens_sets SET active = 1 WHERE owner_id = ? AND id = ? AND revision = ? AND COALESCE(parent_a, '') <> '@preset'`).bind(owner, id, matching!.revision);
      const results = await db.batch([clear, clearPreset, activate]);
      return results[2].meta.changes === 1;
    }
    if (body.action !== 'save' && body.action !== 'combine') return false;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || Array.from(name).length > 40) return false;
    let weights = readRewardWeights(body.weights);
    let first: RewardSet | undefined, second: RewardSet | undefined;
    if (body.action === 'combine') {
      const sets = [...current.sets, ...presets];
      first = sets.find(set => set.id === body.parentA);
      second = sets.find(set => set.id === body.parentB);
      if (!first || !second || first.id === second.id || id) return false;
      weights = combineRewardWeights(first.weights, second.weights);
    }
    if (!weights) return false;
    if (id && (!matching || matching.revision !== body.revision)) return false;
    const result = id
      ? await db.prepare(`UPDATE noah_reward_lens_sets SET name = ?, weights = ?, revision = revision + 1, updated_at = ? WHERE owner_id = ? AND id = ? AND revision = ? AND COALESCE(parent_a, '') <> '@preset'`)
        .bind(name, JSON.stringify(weights), now, owner, id, matching!.revision).run()
      : await db.prepare(`INSERT INTO noah_reward_lens_sets (id, owner_id, name, weights, parent_a, parent_b, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM noah_reward_lens_sets WHERE owner_id = ? AND COALESCE(parent_a, '') <> '@preset') < 5`)
        .bind(crypto.randomUUID(), owner, name, JSON.stringify(weights), first?.id ?? null, second?.id ?? null, now, now, owner).run();
    return result.meta.changes === 1;
  }
  return { view, change };
}
