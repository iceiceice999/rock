import { normalizeDate } from './lib/noah-inbox.ts';

const tests = [
  'Jan  8',
  'March  8', 
  'Dec  8',
  'January  8',
  'March 12',
  'December  1',
  'Jan  1',
  'Jan 8',
];

for (const input of tests) {
  const result = normalizeDate(input);
  console.log(`Input: '${input}' -> Output: '${result}' (len: ${result.length})`);
}
