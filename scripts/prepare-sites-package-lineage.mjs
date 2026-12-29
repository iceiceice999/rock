import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncSitesPackageSourceLineage } from './sites-migration-lineage.mjs';
import { stageEveDesignAdapter } from './stage-eve-design-adapter.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hosting = JSON.parse(
  await readFile(resolve(root, '.openai', 'hosting.json'), 'utf8'),
);
const result = await syncSitesPackageSourceLineage({
  root,
  projectId: hosting.project_id,
});

process.stdout.write(`Sites package source prepared from ${result.migrationDirectory}\n`);

if (hosting.project_id === 'appgprj_6abdfad4c5648191bcae957913bd02fa') {
  const adapter = await stageEveDesignAdapter(root);
  process.stdout.write('Eve design adapter verified: ' + adapter + '\n');
}
