import { createInvestigationResult, generateDeliverable, isEveInvestigationState, isEveInvestigationFailure } from './lib/eve-investigation.ts';

console.log('=== Eve Investigation Agent Validation ===\n');

// Test 1: Basic creation with 3 materials
console.log('Test 1: Three-material contradiction detection');
const testMaterials = [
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
  materials: testMaterials
});

// Validation checks
console.log('✓ Materials count:', result.materials.length, '(expected 3)');
console.log('✓ Stages.all true:', result.stages.existence && result.stages.acquisition && result.stages.bodyVerification && result.stages.conclusion);
console.log('✓ Contradictions count:', result.contradictions.length, '(expected 7)');

// Count contradiction types
const titleCount = result.contradictions.filter(c => c.field === 'title').length;
const dateCount = result.contradictions.filter(c => c.field === 'date').length;
const versionCount = result.contradictions.filter(c => c.field === 'version').length;

console.log('  - Title contradictions:', titleCount, '(expected 3)');
console.log('  - Date contradictions:', dateCount, '(expected 2)');
console.log('  - Version contradictions:', versionCount, '(expected 2)');

// Test 2: State classification
console.log('\nTest 2: State classification');
console.log('  - A state:', result.materials[0].state, '(expected: publicly-accessible)');
console.log('  - B state:', result.materials[1].state, '(expected: login-required)');
console.log('  - C state:', result.materials[2].state, '(expected: url-only)');

// Test 3: ID preservation
console.log('\nTest 3: ID preservation');
console.log('  - A id:', result.materials[0].id, '(expected: A)');
console.log('  - B id:', result.materials[1].id, '(expected: B)');
console.log('  - C id:', result.materials[2].id, '(expected: C)');

// Test 4: Markdown generation
console.log('\nTest 4: Markdown deliverable');
const markdown = await generateDeliverable(result);
console.log('  - Has subject header:', markdown.includes('# Feature X in version 1.2'));
console.log('  - Has Materials section:', markdown.includes('## Materials'));
console.log('  - Has Contradictions section:', markdown.includes('## Contradictions'));

// Test 5: Type guards
console.log('\nTest 5: Type guards');
console.log('  - isEveInvestigationState("publicly-accessible"):', isEveInvestigationState('publicly-accessible'));
console.log('  - isEveInvestigationFailure("retrieval-failure"):', isEveInvestigationFailure('retrieval-failure'));

// Test 6: ID fallback (when id is missing)
console.log('\nTest 6: ID fallback for missing identifiers');
const materialsWithFallback = [
  { id: 'A', title: 'First' },
  { title: 'Second' },  // Should become mat-1
  { id: 'C', title: 'Third' }
];
const fallbackResult = await createInvestigationResult({
  subject: 'Fallback Test',
  materials: materialsWithFallback
});
console.log('  - First id:', fallbackResult.materials[0].id, '(expected: A)');
console.log('  - Second id:', fallbackResult.materials[1].id, '(expected: mat-1)');
console.log('  - Third id:', fallbackResult.materials[2].id, '(expected: C)');

// Summary
console.log('\n=== Validation Complete ===');
if (result.materials.length === 3 && result.contradictions.length === 7) {
  console.log('SUCCESS: Core contradiction detection working!');
} else {
  console.log('WARNING: Some values differ from expectations');
}
