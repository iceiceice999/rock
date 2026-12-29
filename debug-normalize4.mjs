// Inline version of normalizeDate for debugging
function normalizeDate(date) {
  const months = {
    Jan: '01', 'January': '01',
  };
  const normalized = months[date] || date;
  console.log(`  Input: '${date}' -> lookup result: '${normalized}'`);
  
  // If the month is already replaced with 2 digits, split on space
  const parts = normalized.split(' ');
  console.log(`  Parts: [${parts.map(s => `'${s}'`).join(', ')}]`);
  
  // Check if parts are 2 and both are 2 chars (month + day)
  if (parts.length === 2 && parts[0].length === 2 && parts[1].length === 2) {
    const [month, day] = parts;
    const dayPadded = day.length === 1 ? `0${day}` : day;
    const combined = `${month}${dayPadded}`;
    console.log(`  Combined: '${combined}'`);
    return combined;
  }
  
  // Fallback: take first 3 chars of month and add day
  const [month, day] = parts;
  const dayPadded = day.length === 1 ? `0${day}` : day;
  const combined = `${normalized.slice(0, 3)}${dayPadded}`;
  console.log(`  Fallback combined: '${combined}' (len: ${combined.length})`);
  return combined.length === 4 ? combined : normalized;
}

console.log("Test 'Jan 8' (3-char month, single digit day):");
const result = normalizeDate('Jan 8');
console.log(`Final: '${result}'\n`);

console.log("Test '01  8' (2-digit month, double space):");
const result2 = normalizeDate('01  8');
console.log(`Final: '${result2}'`);
