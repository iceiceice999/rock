import { compareRows } from '../../lib/eve-work-compare.ts';
import { text } from 'node:stream/consumers';

// stdin is a bounded JSON document, never a shell argument or source of code.
try {
  const { rows, pages } = JSON.parse(await text(process.stdin));
  process.stdout.write(JSON.stringify(compareRows(rows, pages)));
} catch {
  process.exitCode = 1;
}
