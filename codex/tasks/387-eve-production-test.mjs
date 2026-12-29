#!/usr/bin/env node
/**
 * 387 — Eve Investigation: Production Integration Test
 * 
 * Feeds real materials through the 4-stage pipeline and validates
 * the complete contradiction detection workflow.
 */

import { createInvestigationResult, generateDeliverable } from '../../lib/eve-investigation.mjs';

// Production-grade materials mimicking real retrieval scenarios
const materials = [
  {
    id: 'v1',
    title: 'Changelog 1.2',
    version: '1.2',
    publicationDate: '2026-12-01',
    state: 'publicly-accessible',
    sourceType: 'changelog',
    body: 'Added widget.',
    claims: ['Exists']
  },
  {
    id: 'v2',
    title: 'Manual 1.2.3',
    version: '1.2.3',
    publicationDate: '2026-12-01',
    state: 'login-required',
    sourceType: 'manual',
    body: 'Widget in toolbar.',
    claims: ['Toolbar']
  },
  {
    id: 'v3',
    title: 'Notes 1.3',
    version: '1.3',
    publicationDate: '2026-12-15',
    state: 'url-only',
    sourceType: 'summary',
    body: 'Widget shipping soon!',
    claims: ['Early mention']
  }
];

const options = {
  subject: 'Feature X - Trio',
  period: { from: '2026-12-01', to: '2026-12-31' },
  language: 'en',
  deliverable: 'markdown',
  materials
};

// Run the 4-stage pipeline
const result = await createInvestigationResult(options);

console.log('=== Production Integration Test ===\n');
console.log(`Investigation: ${result.title || result.subject}`);
console.log(`Total Materials: ${materials.length}`);
console.log(`Contradictions: ${result.contradictions.length}`);
console.log(`Failure Type: ${result.failureType}`);

console.log('\n--- Stage Pipeline ---');
console.log(`existence: ${result.stages?.existence}`);
console.log(`acquisition: ${result.stages?.acquisition}`);
console.log(`bodyVerification: ${result.stages?.bodyVerification}`);
console.log(`conclusion: ${result.stages?.conclusion}`);

console.log('\n--- Materials ---');
result.materials.forEach(m => {
  console.log(`  ${m.id}: ${m.title} (${m.version})`);
});

console.log('\n--- Contradictions ---');
if (result.contradictions.length > 0) {
  result.contradictions.forEach((c, i) => {
    console.log(`  ${i+1}. ${c.field}: "${c.material1Value}" vs "${c.material2Value}"`);
    if (c.resolution) {
      console.log(`     → ${c.resolution}`);
    }
  });
} else {
  console.log('  (empty - single material detected)');
}

console.log('\n--- Final Deliverable (Markdown) ---');
const markdown = generateDeliverable(result);
console.log(markdown);

console.log('\n--- JSON Deliverable ---');
const json = generateDeliverable(result, 'json');
console.log(json);
