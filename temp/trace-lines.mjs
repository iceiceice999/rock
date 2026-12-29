import { readFileSync } from 'fs';

const content = readFileSync('lib/eve-schedules.ts', 'utf8');
const lines = content.split('\n');

function analyzeLine(lineNum, line) {
  console.log(`\n=== Line ${lineNum}: ${JSON.stringify(line)} ===`);
  
  // Find outer template start
  const outerStart = line.indexOf('sql', 11);
  const afterOuterStart = line.substring(outerStart + 3);
  console.log(`After outer sql: ${JSON.stringify(afterOuterStart)}`);
  
  // Find inner template's backtick (should be the first backtick)
  const firstBacktick = afterOuterStart.indexOf('`');
  const innerContent = afterOuterStart.substring(firstBacktick + 1);
  console.log(`Inner content: ${JSON.stringify(innerContent)}`);
  
  // Find where the inner template ends
  const innerEnd = innerContent.lastIndexOf('`');
  const innerEnding = innerContent.substring(innerEnd);
  console.log(`Inner ending sequence: ${JSON.stringify(innerEnding)}`);
}

console.log('Analyzing line 231 (the IN-clause line):');
analyzeLine(230, lines[230]);

console.log('\nAnalyzing line 242 (the working ID line):');
analyzeLine(241, lines[241]);
