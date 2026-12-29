import { createInvestigationResult, runInvestigationCycle, generateDeliverable } from '../../lib/eve-investigation.mjs';

// Test all 3 state patterns together
const trioMaterial = [
  {
    id: 'A',
    title: 'Public Changelog',
    version: '1.2.3',
    publicationDate: '2026-12-03',
    state: 'publicly-accessible',
    sourceType: 'changelog',
    body: 'Added widget.',
    claims: ['Exists']
  },
  {
    id: 'B',
    title: 'Manual Entry',
    version: '1.2.3',
    publicationDate: '2026-12-03',
    state: 'login-required',
    sourceType: 'manual',
    body: 'Widget in toolbar.',
    claims: ['Toolbar']
  },
  {
    id: 'C',
    title: 'Dev Notes',
    version: '1.2',
    publicationDate: '2026-11-30',
    state: 'url-only',
    sourceType: 'summary',
    body: 'Shipping soon!',
    claims: ['Early']
  }
];

const result = await createInvestigationResult({
  subject: 'State Pattern Trio',
  period: { from: '2026-11-30', to: '2026-12-31' },
  language: 'en',
  deliverable: 'markdown',
  materials: trioMaterial
});

// Run existence cycle to trigger access_verified injection
runInvestigationCycle(result, 'existence');

console.log('=== State Pattern Verification ===\n');

console.log('Material states before/after existence cycle:');
result.materials.forEach((m, idx) => {
  console.log(`  ${m.id}: state="${m.state}", evidence=[${m.evidence.map(e => `"${e}"`).join(', ')}]`);
});

console.log('\n=== Contradiction Pairs ===');
result.contradictions.forEach((c, idx) => {
  const pair = c.field === 'title' ? `title` : c.field === 'date' ? `date` : `version`;
  console.log(`  ${idx + 1}. ${pair}: "${c.materialA}" vs "${c.materialB}" (${c.resolution})`);
});

console.log('\n=== State Consistency Check ===');
// Verify all 3 states are present
const states = result.materials.map(m => m.state);
const hasPublic = states.includes('publicly-accessible');
const hasLogin = states.includes('login-required');
const hasUrl = states.includes('url-only');

console.log(`  Has publicly-accessible: ${hasPublic}`);
console.log(`  Has login-required: ${hasLogin}`);
console.log(`  Has url-only: ${hasUrl}`);

// Verify access_verified was injected
const hasAccessVerified = result.materials.find(m => m.state === 'login-required' && m.evidence.includes('access_verified'));
console.log(`\n  Login material has access_verified: ${!!hasAccessVerified}`);

console.log('\n=== Final Markdown ===');
console.log(generateDeliverable(result));
