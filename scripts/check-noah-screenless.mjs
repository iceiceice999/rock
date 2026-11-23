import { pathToFileURL } from 'node:url';
import { RECIPES } from '../lib/noah-execution-contract.mjs';
import { auditNoahContainerArgs, auditNoahVmArgs } from '../lib/noah-screenless-audit.mjs';
import { containerArgs, engineArgs } from './noah-isolated-runtime.mjs';
import { terminalContainerArgs } from './noah-terminal-runtime.mjs';

export function checkNoahScreenless() {
  const results = Object.values(RECIPES).map(recipe => ({ name: recipe.key, violations: auditNoahContainerArgs(containerArgs('noah-run-x', 'image', recipe)) }));
  const volume = 'noah-terminal-00000000-0000-0000-0000-000000000000';
  for (const language of ['node', 'python']) for (const stage of [false, true]) {
    const args = terminalContainerArgs('n', 'image', volume, { root: '' }, language === 'python' ? 'main.py' : 'main.mjs', language, stage);
    results.push({ name: `${language}/${stage ? 'stage' : 'run'}`, violations: auditNoahContainerArgs(args, { stage }) });
  }
  results.push({ name: 'desktop', violations: auditNoahContainerArgs(terminalContainerArgs('n', 'image', volume, { root: '' }, 'main.py', 'python', false, true)) });
  results.push({ name: 'vm', violations: auditNoahVmArgs(engineArgs()) });
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const results = checkNoahScreenless(), failures = results.filter(r => r.violations.length);
    for (const failure of failures) console.error(`${failure.name}: ${failure.violations.join(' / ')}`);
    console.log(`Noah screenless: ${results.length - failures.length}/${results.length} launch configurations passed (not a live desktop observation).`);
    process.exitCode = failures.length ? 1 : 0;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
