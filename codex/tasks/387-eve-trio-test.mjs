import { createInvestigationResult, generateDeliverable } from '../../lib/eve-investigation.mjs';

const trioMaterial = [
  {
    id: 'A',
    title: 'Changelog 1.2',
    version: '1.2',
    publicationDate: '2026-12-01',
    state: 'publicly-accessible',
    sourceType: 'changelog',
    body: 'Added widget.',
    claims: ['Exists']
  },
  {
    id: 'B',
    title: 'Manual 1.2.3',
    version: '1.2.3',
    publicationDate: '2026-12-01',
    state: 'login-required',
    sourceType: 'manual',
    body: 'Widget in toolbar.',
    claims: ['Toolbar']
  },
  {
    id: 'C',
    title: 'Notes 1.3',
    version: '1.3',
    publicationDate: '2026-12-15',
    state: 'url-only',
    sourceType: 'summary',
    body: 'Widget shipping soon!',
    claims: ['Early mention']
  }
];

const result = await createInvestigationResult({
  subject: 'Feature X - Trio',
  period: { from: '2026-12-01', to: '2026-12-31' },
  language: 'en',
  deliverable: 'markdown',
  materials: trioMaterial
});

console.log('=== Trio Material Markdown ===');
console.log(generateDeliverable(result));

console.log('\n=== Contradictions Breakdown ===');
console.log('Expected: 6 (3 title, 1 date, 2 version)');
console.log('Actual:', result.contradictions.length);
console.log('By field:');
const byField = {};
result.contradictions.forEach(c => {
  byField[c.field] = (byField[c.field] || 0) + 1;
});
Object.entries(byField).forEach(([f, n]) => console.log(`  ${f}: ${n}`));
