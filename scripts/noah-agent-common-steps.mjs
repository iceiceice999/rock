// Count definitions, not live jobs. One vote per blueprint per capability.
// Keep instant examples and cloud runtimes separate from business plans.
import { noahBlueprints, noahBlueprintLevels } from '../lib/noah-business.ts';
import { NOAH_WISH_CAST } from '../lib/noah-wish-cast.ts';
import { noahInstant, NOAH_INSTANT_IDS } from '../lib/noah-wish-instant.ts';
import { NOAH_CLOUD_PROFILES } from '../lib/noah-cloud-contract.ts';
import { EVE_GOAL_TRIGGERS } from '../lib/eve-goal-contract.ts';

const plans = noahBlueprints();
const families = [...new Set(plans.map(p => p.model))];
const count = pred => plans.filter(pred).length;
const uses = (plan, capability) => plan.steps.some(step => step.capability === capability);
const capabilities = [...new Set(plans.flatMap(p => p.steps.map(s => s.capability).filter(Boolean)))];
const needs = capabilities.map(capability => {
  const hits = count(plan => uses(plan, capability));
  // Check sensitivity to the large number of variations in a single business model.
  const alwaysWithin = families.filter(family => plans.every(p => p.model !== family || uses(p, capability))).length;
  return { capability, hits, alwaysWithin };
}).sort((a,b) => b.hits - a.hits);
const steps = plans.flatMap(p => p.steps);
// Blueprints declare no trigger. Infer it from the capability; every other step runs once.
const stepTriggers = { 'calendar.schedule': 'at', 'tracking.results': 'every', 'oshi.watch': 'new' };
const triggers = Object.fromEntries(EVE_GOAL_TRIGGERS.map(kind => [kind,
  steps.filter(step => (stepTriggers[step.capability] ?? 'once') === kind).length]));
const examples = NOAH_INSTANT_IDS.map(id => noahInstant(id, NOAH_WISH_CAST[id].example, new Date(2026, 11, 25, 9)));
console.log(JSON.stringify({
  business: {
    plans: plans.length, unique: new Set(plans.map(p => p.id)).size, families: families.length,
    steps: steps.length, triggers,
    withInputsAndOutputs: steps.filter(s => s.flow?.inputs?.length && s.flow.outputs?.length).length,
    withParallelBranches: count(p => noahBlueprintLevels(p.steps).some(level => level.length > 1)),
    withHumanOrTap: count(p => p.steps.some(s => ['human','tap'].includes(s.kind))),
    capabilities: needs.length, common: needs.filter(item => item.hits === plans.length).map(item => item.capability), needs,
  },
  instant: { examples: examples.length, triggers: { once: examples.length }, returned: examples.filter(v => v?.blocks.length && !v.ask).length, clarify: examples.filter(v => v?.ask).length },
  cloud: { profiles: Object.keys(NOAH_CLOUD_PROFILES).length },
}, null, 2));
