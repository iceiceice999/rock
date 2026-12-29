import { readFileSync } from 'node:fs';
import { validateSheet } from './lib/noah-proposal-scoring.ts';

const packet = JSON.parse(readFileSync('data/proposals/sample-run-20261231/packet.json', 'utf8'));
const sheet = JSON.parse(readFileSync('data/proposals/sample-run-20261231/sheets/A.json', 'utf8'));

const SCORE_MAX = 5;

console.log('=== Packet info ===');
console.log('Rubric criteria:', packet.rubric.criteria.map(c => c.id));
console.log('Rubric scale:', packet.rubric.scale);

console.log('\n=== Sheet info ===');
console.log('Sheet judge:', sheet.judge);
console.log('Sheet ranking:', sheet.ranking);

console.log('\n=== Score breakdown ===');
for (const score of sheet.scores) {
  console.log(`\nLabel: "${score.label}" (${typeof score.label})`);
  console.log('Criteria keys:', Object.keys(score.criteria));
  console.log('Criteria values:', Object.values(score.criteria));
  
  const allPoints = Object.values(score.criteria).every((point) => {
    const isInt = Number.isInteger(point);
    const inRange = point >= 0 && point <= SCORE_MAX;
    console.log(`  - ${point} (${typeof point}): isInt=${isInt}, inRange=${inRange}`);
    return isInt && inRange;
  });
  console.log('All valid:', allPoints);
}

console.log('\n=== Running validateSheet ===');
try {
  validateSheet(packet, sheet);
  console.log('Valid!');
} catch (e) {
  console.log('Error:', e.message);
}