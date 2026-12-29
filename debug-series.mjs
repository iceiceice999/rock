// Debug itemsAreASeries
function itemsAreASeries(items) {
  if (items.length <= 3) return true;
  const dates = new Set();
  for (const item of items) {
    const body = item.note || item.imageText || '';
    console.log(`  Item: '${body}'`);
    for (const match of body.matchAll(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+/gu)) {
      console.log(`    Match: [${match[0]}]`);
      dates.add(match[0]);
    }
  }
  console.log(`  Unique dates: [${[...dates].map(d => `'${d}'`).join(', ')}]`);
  const result = dates.size <= items.length / 2;
  console.log(`  Result: ${dates.size} <= ${items.length / 2} = ${result}`);
  return result;
}

console.log("Test 1 - 3 items (should always be true):");
itemsAreASeries([{ note: 'A' }, { note: 'B' }, { note: 'C' }]);

console.log("\nTest 2 - 4 items with 4 unique dates:");
itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }]);

console.log("\nTest 3 - 6 items with 6 unique dates:");
itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }, { note: 'May 12' }, { note: 'Jun 13' }]);

console.log("\nTest 4 - 7 items (just barely over half):");
itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }, { note: 'May 12' }, { note: 'Jun 13' }, { note: 'Jul 14' }]);