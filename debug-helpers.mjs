// Debug the four helper functions
import { normalizeDate, itemsAreDuplicates, selectPrimaryItem, itemsAreASeries } from './lib/noah-inbox.ts';

console.log('=== normalizeDate ===');
const test1 = normalizeDate('Jan  8');
console.log(`  'Jan  8' => '${test1}' (expected 'Jan8')`);

const test2 = normalizeDate('March  8');
console.log(`  'March  8' => '${test2}' (expected 'Mar8')`);

console.log('\n=== itemsAreDuplicates ===');
const test3 = itemsAreDuplicates({ note: 'Hello', imageText: 'Hi' }, { note: 'Hello', imageText: 'Hi' });
console.log(`  Same note+imageText: ${test3} (expected true)`);

const test4 = itemsAreDuplicates({ note: 'Hello' }, { note: 'Hello' });
console.log(`  Same note only: ${test4} (expected true)`);

console.log('\n=== selectPrimaryItem ===');
const test5 = selectPrimaryItem([{ note: 'Long note' }, { url: 'https://x' }]);
console.log(`  Body vs URL: ${JSON.stringify(test5)} (expected { note: 'Long note' })`);

console.log('\n=== itemsAreASeries ===');
const test6 = itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }]);
console.log(`  4 items, 4 unique dates: ${test6} (expected true)`);

// Debug the formula
const dates = new Set(['Jan', 'Feb', 'Mar', 'Apr']);
console.log(`\nDebug formula: dates.size=${dates.size}, items.length=4`);
console.log(`  dates.size / 2 = ${dates.size / 2}`);
console.log(`  Math.ceil(dates.size / 2) = ${Math.ceil(dates.size / 2)}`);
console.log(`  items.length / 2 = ${4 / 2}`);
console.log(`  Math.ceil(dates.size / 2) <= items.length / 2 = ${Math.ceil(dates.size / 2) <= 4 / 2}`);

// What if we compare to Math.ceil(items.length / 2)?
console.log(`  Math.ceil(dates.size / 2) <= Math.ceil(4 / 2) = ${Math.ceil(dates.size / 2) <= Math.ceil(4 / 2)}`);
