// Debug normalizeDate
function normalizeDate(date) {
  const months = {
    Jan: '01', 'January': '01',
    Feb: '02', 'February': '02',
    Mar: '03', 'March': '03',
    Apr: '04', 'April': '04',
    May: '05', 'May': '05',
    Jun: '06', 'June': '06',
    Jul: '07', 'July': '07',
    Aug: '08', 'August': '08',
    Sep: '09', 'September': '09',
    Oct: '10', 'October': '10',
    Nov: '11', 'November': '11',
    Dec: '12', 'Dec': '12',
  };
  const normalized = months[date] || date;
  console.log(`  Input: '${date}'`);
  console.log(`  Normalized: '${normalized}'`);
  const parts = normalized.split(' ');
  console.log(`  Parts (${parts.length}):`, parts);
  if (parts.length !== 2) {
    console.log(`  Not 2 parts, returning: '${normalized}'`);
    return normalized;
  }
  const [month, day] = parts;
  console.log(`  Month: '${month}', Day: '${day}'`);
  const dayPadded = day.length === 1 ? `0${day}` : day;
  console.log(`  Day padded: '${dayPadded}'`);
  const combined = `${normalized.slice(0, 3)}${dayPadded}`;
  console.log(`  Combined: '${combined}'`);
  const result = combined.length === 4 ? combined : normalized;
  console.log(`  Result: '${result}'`);
  return result;
}

console.log("Test 1: 'Jan  8' (two spaces)");
const r1 = normalizeDate('Jan  8');
console.log(`Result: '${r1}'`);

console.log("\nTest 2: 'Jan8' (no space)");
const r2 = normalizeDate('Jan8');

console.log("\nTest 3: 'Jan 8' (one space)");
const r3 = normalizeDate('Jan 8');
