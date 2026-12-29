import { realpathSync } from 'node:fs';
import path from 'node:path';

// Use the directory of the current module
const moduleDir = path.dirname(new URL(import.meta.url).pathname);
const ROOT = realpathSync(moduleDir);
console.log('ROOT:', ROOT);

const file = 'data/proposals/sample-run-20261230/packet.json';
const target = path.resolve(file);
console.log('target:', target);

const relative = path.relative(ROOT, target);
console.log('relative:', relative);

const inside = relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
console.log('inside:', inside);