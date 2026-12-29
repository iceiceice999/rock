import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

const ROOT = realpathSync(path.resolve(path.dirname(import.meta.url), '..'));
console.log('ROOT:', ROOT);

const options = { run: 'data/proposals/sample-run-20261230' };

function realTarget(file) {
  const target = path.resolve(file);
  console.log('  target:', target);
  if (realpathSync(target)) {
    const resolved = realpathSync(target);
    console.log('  resolved:', resolved);
    return resolved;
  }
  const parent = path.dirname(target);
  console.log('  parent:', parent);
  return parent === target ? target : path.join(realpathSync(parent), path.basename(target));
}

const machinePath = path.join(options.run, 'machine.json');
console.log('Input:', machinePath);
const target = realTarget(machinePath);
console.log('Final target:', target);
console.log('Inside ROOT?', target.startsWith(ROOT));