import { matchSkillFits, distinctSkillFits, skillMethod, type SkillFit } from './eve-skill-fit.ts';

/** A reference is neither a new Agent nor evidence of a connection. */
export function noahSkillFits(text: string): SkillFit[] {
  return matchSkillFits(text).filter(fit => fit.owner !== 'eve');
}

type SearchCard = { name: string; summary?: string; summaryJa?: string | null };

/** Only search the text of a visible card. Never infer a tool from a similar
 * project, its host, an execution id, or a shared part used by many tasks. */
export function noahSkillCardMatches(fit: SkillFit, card: SearchCard, searchWords?: string): boolean {
  if (fit.owner === 'eve') return false;
  const tool = fit.id.startsWith('T');
  const words = tool ? [fit.name, ...fit.aliases] : [fit.name, fit.goal, ...fit.aliases];
  return [card.name, card.summaryJa, card.summary, searchWords].some(field => {
    if (!field) return false;
    const normalized = field.slice(0, 4096).normalize('NFKC').toLowerCase();
    // Most entries do not contain any relevant word. Avoid running full
    // matching on every card; keep boundaries and ambiguous terms centralized.
    return words.some(word => normalized.includes(word.toLowerCase())) &&
      matchSkillFits(field).some(hit => hit.id === fit.id ||
        // A name such as ComfyUI can identify the named tool and its parent
        // skill. An explicitly requested tool must still match that tool.
        (!tool && hit.skillId === fit.skillId && hit.name === fit.name));
  });
}

/** Only reinterpret a complete, known label. Extra search words may be
 * essential constraints, so do not drop them to show more matches. */
export function noahNamedSkill(query: string): SkillFit | undefined {
  const fold = (value: string) => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  const key = fold(query);
  return noahSkillFits(key).find(fit =>
    [fit.id, fit.name, fit.goal, ...fit.aliases].some(word => fold(word) === key));
}

/** Keep ordinary to-do lists intact. The existing list helper can prepare a
 * job on explicit request; a checklist never means the job has run. */
export function noahChecklistSkill(text: string): SkillFit | undefined {
  const match = /^(.+?)(?:の|\s)(?:確認リスト|チェックリスト|段取り)(?:を)?(?:作って|出して|教えて)?[。！!]?$/u.exec(text.trim());
  return match ? noahNamedSkill(match[1]) : undefined;
}

/** Derive optional checks from the saved design only. Job input, retrieved
 * material and the model's prior output must never choose the procedure. */
export function noahSkillChecks(design: {
  name: string; summary: string; outcome: string; acceptance: string;
  steps: readonly { role: string; output: string }[]; build?: { instructions: string };
}): string {
  const existing = [design.name, design.summary, design.outcome, design.acceptance,
    ...design.steps.flatMap(step => [step.role, step.output]), design.build?.instructions ?? ''];
  const selected = distinctSkillFits([design.outcome, design.name, design.summary].flatMap(noahSkillFits));
  const checks = new Set<string>();
  for (const fit of selected.slice(0, 3)) {
    for (const hint of [fit.goal, skillMethod(fit), fit.check]) {
      if (hint && !existing.some(field => field.includes(hint))) checks.add(hint);
    }
  }
  return checks.size ? 'Optional procedure and checks only where consistent with the saved design. Report missing evidence. No tool access or approval: ' + JSON.stringify([...checks]) : '';
}
