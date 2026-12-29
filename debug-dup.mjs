// Debug itemsAreDuplicates
function itemsAreDuplicates(a, b) {
  console.log(`  A: ${JSON.stringify(a)}`);
  console.log(`  B: ${JSON.stringify(b)}`);
  console.log(`  A has url: ${!!a.url}, B has url: ${!!b.url}`);
  
  if (!a.url && !b.url) {
    console.log(`  No URLs, checking note+imageText`);
    return a.note === b.note && a.imageText === b.imageText;
  }
  
  const combinedA = `${a.note || ''}${a.imageText || ''}${a.url || ''}`;
  const combinedB = `${b.note || ''}${b.imageText || ''}${b.url || ''}`;
  console.log(`  Combined A: '${combinedA}'`);
  console.log(`  Combined B: '${combinedB}'`);
  return combinedA === combinedB;
}

console.log("Test 1: Same note + imageText");
const r1 = itemsAreDuplicates({ note: 'Hello', imageText: 'Hi' }, { note: 'Hello', imageText: 'Hi' });
console.log(`Result: ${r1}`);

console.log("\nTest 2: Same note only");
const r2 = itemsAreDuplicates({ note: 'Hello' }, { note: 'Hello' });
console.log(`Result: ${r2}`);

console.log("\nTest 3: Combined string - note A vs note A");
const r3 = itemsAreDuplicates({ note: 'A' }, { note: 'A' });
console.log(`Result: ${r3}`);

console.log("\nTest 4: Combined string - note A vs note B");
const r4 = itemsAreDuplicates({ note: 'A' }, { note: 'B' });
console.log(`Result: ${r4}`);
