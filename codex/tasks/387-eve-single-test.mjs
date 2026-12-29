import { createInvestigationResult, generateDeliverable } from '../../lib/eve-investigation.mjs';

const singleMaterial = [
  {
    id: 'A',
    title: 'Single Changelog Entry',
    version: '1.2.0',
    publicationDate: '2026-12-01',
    state: 'publicly-accessible',
    sourceType: 'changelog',
    body: 'Added basic widget functionality.',
    claims: ['Widget exists'],
    evidence: ['line 42']
  }
];

const result = await createInvestigationResult({
  subject: 'Feature X - Single Source',
  period: { from: '2026-12-01', to: '2026-12-31' },
  language: 'en',
  deliverable: 'markdown',
  materials: singleMaterial
});

console.log('=== Single Material Markdown ===');
console.log(generateDeliverable(result));

console.log('\n=== Contradictions Count ===');
console.log('Expected: 0 (or empty array)');
console.log('Actual:', result.contradictions.length);
