import extract from '../data/eve-shelf-exams/extract-v1.json' with { type: 'json' };
import classify from '../data/eve-shelf-exams/classify-v1.json' with { type: 'json' };
import synthesize from '../data/eve-shelf-exams/synthesize-v1.json' with { type: 'json' };
import reformat from '../data/eve-shelf-exams/reformat-v1.json' with { type: 'json' };
import plan from '../data/eve-shelf-exams/plan-v1.json' with { type: 'json' };
import { eveChatWorkload } from './eve-chat.ts';
import { evePersonalPlan, type PersonalPlan } from './eve-personal-build.ts';

const examples = { extract, classify, synthesize, plan, reformat };
const outputTerms = {
  extract: ['作業', '担当', '期限'],
  classify: ['札', '理由'],
  synthesize: ['同じ所', '違う所'],
  plan: ['日付', '金額'],
  reformat: ['品名', '数量', '納期'],
};

// Only the built instructions are scored here. The shelf exams score executed work.
export function eveBuildExample(design: PersonalPlan) {
  const workload = eveChatWorkload(design);
  const example = examples[workload].designs[0];
  const examplePlan = evePersonalPlan(example.plan);
  if (!examplePlan) throw new Error('Invalid Eve build example');
  const terms = [...outputTerms[workload], ...example.fixedPhrases];
  return { plan: examplePlan, passes: (instructions: string | null) =>
    instructions !== null && terms.every(term => instructions.includes(term)) };
}
