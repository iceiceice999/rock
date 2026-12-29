// Debug itemsAreASeries - trace with match[1]
function itemsAreASeries(items) {
  if (items.length <= 3) return true;
  const dates = new Set();
  for (const item of items) {
    const body = item.note || item.imageText || '';
    console.log(`  Item '${body}'`);
    for (const match of body.matchAll(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+/gu)) {
      console.log(`    Match [${match[0]}] -> Month [${match[1]}]`);
      dates.add(match[1]);
    }
  }
  console.log(`  Unique months: [${[...dates].map(d => `'${d}'`).join(', ')}]`);
  const result = dates.size <= items.length / 2;
  console.log(`  Result: ${dates.size} <= ${items.length / 2} = ${result}`);
  return result;
}

// Test 1 - 3 items (should always be true)
console.log("Test 1 - 3 items (should be true):");
itemsAreASeries([{ note: 'A' }, { note: 'B' }, { note: 'C' }]);

// Test 2 - 4 items with 4 unique months
console.log("\nTest 2 - 4 items, 4 unique months:");
itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }]);

// Test 3 - 6 items with 6 unique months
console.log("\nTest 3 - 6 items, 6 unique months:");
itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }, { note: 'May 12' }, { note: 'Jun 13' }]);