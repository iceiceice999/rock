import { machineGates } from './lib/noah-proposal-scoring.ts';

const candidate = {
  id: 'structure-first',
  text: "This proposal structures the 30% complete not as a deficit, but as an architectural choice. We build a scaffold that demonstrates systematic thinking while leaving deliberate gaps for discovery. Each section references the next, creating momentum without claiming perfection. The evidence shows we've mapped the system's bones while acknowledging the flesh will arrive through engagement."
};

const posting = { title: '30 Pages', body: 'A fictional opportunity', questions: [] };
const facts = { allowedPhrases: ['systematic', 'discovery'] };

console.log('Testing machineGates with candidate:', candidate.id);
const result = machineGates(candidate, posting, facts);
console.log('Result:', JSON.stringify(result, null, 2));
