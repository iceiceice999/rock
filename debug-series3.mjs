// Check what the dates actually look like
const items4 = [
  { note: 'Jan  8' },  // 'Jan  8' - 3 chars?
  { note: 'Feb  9' },  // 'Feb  9'
  { note: 'Mar 10' },  // 'Mar 10'
  { note: 'Apr 11' },  // 'Apr 11'
];

const items2 = [
  { note: 'A' },
  { note: 'B' },
  { note: 'C' },
];

console.log("Item 0 note length:", items4[0].note.length);
console.log("Item 1 note length:", items4[1].note.length);
console.log("Item 2 note length:", items4[2].note.length);
console.log("Item 3 note length:", items4[3].note.length);

// What if the match captures just the month?
const regex = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+/gu;
const testString = 'Jan  8';
console.log(`\nRegex matches for '${testString}':`);
for (const match of testString.matchAll(regex)) {
  console.log(`  Full match [0]: '${match[0]}' (len: ${match[0].length})`);
  console.log(`  Month [1]: '${match[1]}'`);
}

// What if we just extract the month name?
console.log("\nExtracting just month names:");
const dates = new Set();
for (const item of items4) {
  const body = item.note || '';
  for (const match of body.matchAll(regex)) {
    dates.add(match[1]);  // Just the month name
  }
}
console.log(`  Unique months: [${[...dates].map(d => `'${d}'`).join(', ')}]`);
console.log(`  4 items, 3 unique months: 3 <= 2 = ${3 <= 2}`);