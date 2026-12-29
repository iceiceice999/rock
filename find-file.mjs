import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\test-root';
console.log('Root exists:', existsSync(root));

if (existsSync(root)) {
  const dirs = readdirSync(root);
  console.log('Dirs:', dirs);
  dirs.forEach(d => {
    const full = join(root, d);
    const info = statSync(full);
    console.log(`  ${d} - ${info.isDirectory() ? 'dir' : 'file'}`);
    if (info.isDirectory()) {
      const files = readdirSync(full);
      console.log(`    Files: ${files.join(', ')}`);
    }
  });
}
