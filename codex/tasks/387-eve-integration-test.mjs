import { createInvestigationResult, runInvestigationCycle, generateDeliverable } from '../../lib/eve-investigation.mjs';

const materials = [
  {
    id: 'A',
    title: 'Public Changelog v1.2.3',
    version: '1.2.3',
    publicationDate: '2026-12-03',
    state: 'publicly-accessible',
    sourceType: 'changelog',
    body: 'Added Feature X: A magical widget that...',
    claims: ['Feature X exists'],
    evidence: ['line 42']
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
  deliverable: 'json',
  materials: materials
});

console.log('=== Initial Result ===');
console.log(generateDeliverable(result));

console.log('\n=== Running Cycle: existence ===');
runInvestigationCycle(result, 'existence');
console.log(generateDeliverable(result));

console.log('\n=== Running Cycle: acquisition ===');
runInvestigationCycle(result, 'acquisition');
console.log(generateDeliverable(result));

console.log('\n=== Running Cycle: bodyVerification ===');
runInvestigationCycle(result, 'bodyVerification');
console.log(generateDeliverable(result));

console.log('\n=== Running Cycle: conclusion ===');
runInvestigationCycle(result, 'conclusion');
console.log(generateDeliverable(result));

console.log('\n=== Final JSON Output ===');
console.log(generateDeliverable(result));
