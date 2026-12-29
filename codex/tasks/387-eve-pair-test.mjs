import { createInvestigationResult, generateDeliverable } from '../../lib/eve-investigation.mjs';

const pairMaterial = [
  {
    id: 'A',
    title: 'Changelog Entry',
    version: '1.2.0',
    publicationDate: '2026-12-01',
    state: 'publicly-accessible',
    sourceType: 'changelog',
    body: 'Added basic widget functionality.',
    claims: ['Widget exists'],
    evidence: ['line 42']
  },
  {
    id: 'B',
    title: 'Manual Entry',
    version: '1.2.0',
    publicationDate: '2026-12-15',
    state: 'login-required',
    sourceType: 'manual',
    body: 'The widget is in the toolbar.',
    claims: ['Toolbar presence'],
    evidence: ['registration']
  }
];

const result = await createInvestigationResult({
  subject: 'Feature X - Two Sources',
  period: { from: '2026-12-01', to: '2026-12-31' },
  language: 'en',
  deliverable: 'markdown',
  materials: pairMaterial
});

console.log('=== Two Material Markdown ===');
console.log(generateDeliverable(result));

console.log('\n=== Contradictions Count ===');
console.log('Expected: 2 (1 title, 1 date - versions match)');
console.log('Actual:', result.contradictions.length);
console.log('By field:');
const byField = {};
result.contradictions.forEach(c => {
  byField[c.field] = (byField[c.field] || 0) + 1;
});
Object.entries(byField).forEach(([f, n]) => console.log(`  ${f}: ${n}`));
