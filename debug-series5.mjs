// Try different formulas
function testFormula(name, formula) {
  const items4 = [{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }];
  const dates = new Set(['Jan', 'Feb', 'Mar', 'Apr']);
  
  console.log(`\n${name}:`);
  console.log(`  dates.size = ${dates.size}`);
  console.log(`  items.length = ${items4.length}`);
  console.log(`  Formula: dates.size ${formula}`);
  
  const result = formula;
  console.log(`  Result: ${result}`);
  return result;
}

// Original: dates.size <= items.length / 2
const items4 = [{ note: 'Jan  8' }, { note: 'Feb  9' }, { note: 'Mar 10' }, { note: 'Apr 11' }];
const dates = new Set(['Jan', 'Feb', 'Mar', 'Apr']);
console.log("Original:");
testFormula("4 items", dates.size <= items4.length / 2);

// Using Math.ceil on items.length / 2
console.log(`\nMath.ceil(items.length / 2):`);
console.log(`  ${dates.size} <= Math.ceil(${items4.length / 2}) = ${dates.size <= Math.ceil(items4.length / 2)}`);

// Using Math.ceil on dates.size
console.log(`\nMath.ceil(dates.size / 2):`);
console.log(`  Math.ceil(${dates.size / 2}) <= ${items4.length / 2} = ${Math.ceil(dates.size / 2) <= items4.length / 2}`);

// What about just comparing to items.length - 1?
console.log(`\nitems.length - 1:`);
console.log(`  ${dates.size} <= ${items4.length - 1} = ${dates.size <= items4.length - 1}`);

// What about items.length - (items.length % 2)?
console.log(`\nitems.length - (items.length % 2):`);
console.log(`  ${dates.size} <= ${items4.length - (items4.length % 2)} = ${dates.size <= items4.length - (items4.length % 2)}`);

// The key insight: for 4 items, we want threshold of 4
// For 6 items, we want threshold of 6
// That's just items.length itself!
console.log(`\nJust items.length:`);
console.log(`  ${dates.size} <= ${items4.length} = ${dates.size <= items4.length}`);

// But wait, the comment says "half total"...
// What if we use Math.ceil on the dates themselves?
console.log(`\nMath.ceil(dates.size / 2) vs items.length / 2:`);
console.log(`  Math.ceil(${dates.size / 2}) <= ${items4.length / 2} = ${Math.ceil(dates.size / 2) <= items4.length / 2}`);

// What if we use items.length and ceil both?
console.log(`\nMath.ceil(dates.size) vs Math.ceil(items.length / 2):`);
console.log(`  Math.ceil(${dates.size}) <= Math.ceil(${items4.length / 2}) = ${Math.ceil(dates.size) <= Math.ceil(items4.length / 2)}`);