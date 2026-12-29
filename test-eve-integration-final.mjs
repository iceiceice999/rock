import { createInvestigationResult, generateDeliverable } from './lib/eve-investigation.mjs';

const materials = [
  {
    id: 'A',
    title: 'Public Changelog v1.2.3',
    version: '1.2.3',
    publicationDate: '2026-12-03',
    state: 'publicly-accessible',
    sourceType: 'changelog',
    body: 'Added Feature X: A magical widget that...',
    claims: ['Feature X exists', 'Works in all modes'],
    evidence: ['line 42', 'line 43']
  },
  {
    id: 'B',
    title: 'Feature X Manual',
    version: '1.2.3',
    publicationDate: '2026-12-03',
    state: 'login-required',
    sourceType: 'manual',
    body: 'The widget appears in the toolbar.',
    claims: ['Toolbar presence'],
    evidence: ['registration']
  },
  {
    id: 'C',
    title: 'Dev Notes - November',
    version: '1.2',
    publicationDate: '2026-11-30',
    state: 'url-only',
    sourceType: 'summary',
    body: 'Feature X shipping next week!',
    claims: ['Early mention'],
    evidence: ['slack']
  }
];

const result = await createInvestigationResult({
  subject: 'Feature X in version 1.2',
  period: { from: '2026-11-30', to: '2026-12-31' },
  language: 'en',
  deliverable: 'markdown',
  materials
});

// Pretty print the result object
console.log('=== RESULT OBJECT ===');
console.log(JSON.stringify(result, null, 2));

console.log('\n\n=== MARKDOWN DELIVERABLE ===');
console.log(generateDeliverable(result, 'markdown'));

console.log('\n\n=== JSON DELIVERABLE ===');
console.log(generateDeliverable(result, 'json'));

// Validate expectations
console.log('\n\n=== VALIDATION ===');
console.log('Expected 3 materials:', result.materials.length === 3 ? '✓' : '✗');
console.log('Expected 4 stages true:', result.stages.existence && result.stages.acquisition && result.stages.bodyVerification && result.stages.conclusion ? '✓' : '✗');
console.log('Expected 7 contradictions:', result.contradictions.length === 7 ? '✓' : '✗ (' + result.contradictions.length + ')');
console.log('Expected failureType:', result.failureType === 'retrieval-failure' ? '✓' : '✗');
console.log('Expected subject:', result.subject === 'Feature X in version 1.2' ? '✓' : '✗');

// Count contradiction types
const titleCount = result.contradictions.filter(c => c.field === 'title').length;
const dateCount = result.contradictions.filter(c => c.field === 'date').length;
const versionCount = result.contradictions.filter(c => c.field === 'version').length;

console.log(`Title contradictions (expected 3): ${titleCount} ${titleCount === 3 ? '✓' : '✗'}`);
console.log(`Date contradictions (expected 2): ${dateCount} ${dateCount === 2 ? '✓' : '✗'}`);
console.log(`Version contradictions (expected 2): ${versionCount} ${versionCount === 2 ? '✓' : '✗'}`);
