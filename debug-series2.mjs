// Debug itemsAreASeries - trying different formulas
function itemsAreASeries(items, formula = 'half') {
  if (items.length <= 3) return true;
  const dates = new Set();
  for (const item of items) {
    const body = item.note || item.imageText || '';
    for (const match of body.matchAll(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d+/gu)) {
      dates.add(match[0]);
    }
  }
  const threshold = formula === 'half' ? items.length / 2 : Math.ceil(items.length / 2);
  const result = dates.size <= threshold;
  console.log(`  ${items.length} items, ${dates.size} unique dates, formula='${formula}' (threshold: ${threshold})`);
  console.log(`  Result: ${dates.size} <= ${threshold} = ${result}`);
  return result;
}

// Test 4 items with 4 unique dates
console.log("4 items, 4 unique dates:");
const test4a = itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }], 'half');
console.log(`  Expected: true, Got: ${test4a}, Match: ${test4a === true}`);

console.log("\n4 items, 4 unique dates (with Math.ceil):");
const test4b = itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }], 'ceil');
console.log(`  Expected: true, Got: ${test4b}, Match: ${test4b === true}`);

// What if we use ceil on items.length?
console.log("\n4 items, 4 unique dates (ceil items/2):");
console.log(`  Math.ceil(4/2) = ${Math.ceil(4/2)}`);
console.log(`  Math.ceil(4) = ${Math.ceil(4)}`);

// The magic formula: ceil(items.length / 2) where items.length is odd
console.log("\n5 items (odd), 5 unique dates:");
const test5 = itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }, { note: 'May 12' }], 'ceil');
console.log(`  5 <= Math.ceil(2.5) = 5 <= 3 = ${5 <= 3}`);

// What about using ceil on the dates.size instead?
console.log("\n4 items, 4 unique dates (ceil dates/2):");
const test4c = itemsAreASeries([{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }], 'ceil-dates');
console.log(`  Math.ceil(4/2) = ${Math.ceil(4/2)}`);