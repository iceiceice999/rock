// Let me understand the expected 4-char format
// 'Mar 8' -> 'Mar8' (month stays 3 chars, day drops leading zero)

function normalizeDate(date) {
  const months = {
    Jan: '01', 'January': '01',
    Mar: '03', 'March': '03',
    Dec: '12', 'Dec': '12',
  };
  const normalized = months[date] || date;
  const parts = normalized.split(' ');
  
  if (parts.length !== 2) return normalized;
  const [month, day] = parts;
  const dayPadded = day.length === 1 ? `0${day}` : day;
  const combined = `${normalized.slice(0, 3)}${dayPadded}`;
  
  console.log(`  '${date}' -> parts: [${parts.map(s => `'${s}'`).join(', ')}]`);
  console.log(`  Combined: '${combined}' (len: ${combined.length})`);
  
  return combined.length === 4 ? combined : normalized;
}

// What if the input is already 3-char month?
console.log("Test 1 - 'Mar 8' should become 'Mar8':");
normalizeDate('Mar 8');

console.log("\nTest 2 - 'Mar 12' stays 'Mar12':");
normalizeDate('Mar 12');

console.log("\nTest 3 - What about 'Mar  8' (double space)?");
normalizeDate('Mar  8');
