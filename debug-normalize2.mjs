import { normalizeDate } from './lib/noah-inbox.ts';

const tests = [
  'Jan 8',       // single space, single digit day
  'Jan  8',      // double space, single digit day
  'Jan 12',      // single space, double digit day  
  'Jan  12',     // double space, double digit day
  'March 8',     // longer month
  'Mar 8',       // short month
];

for (const input of tests) {
  const result = normalizeDate(input);
  console.log(`Input: '${input}' -> Output: '${result}'`);
}
