import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { noahEsimAccessHref, noahStaffSignInHref } from '../lib/noah-navigation.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = (dir, keep) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return files(path, keep);
  return keep(entry.name) ? [path] : [];
});

void test('Noah consumer screens do not offer account sign-in or registration', () => {
  const screens = [
    ...files('components', (name) => /^noah.*\.tsx$/.test(name)),
    ...files('app/noah', (name) => name.endsWith('.tsx')).filter((path) => !path.startsWith('app/noah/review/')),
  ];
  assert.ok(screens.length > 50);
  for (const path of screens) {
    const source = readFileSync(join(root, path), 'utf8');
    assert.doesNotMatch(source, /\/signin-with-chatgpt|noahStaffSignInHref|RockstarAccount/, path);
  }
  const compute = readFileSync(join(root, 'components/noah-shared-compute.tsx'), 'utf8');
  assert.match(compute, /noahEsimAccessHref\('\/noah\/shared-compute'\)/);
});

void test('Noah eSIM and protected review have distinct destinations', () => {
  assert.equal(noahEsimAccessHref('/noah/shared-compute'), '/noah/esim?returnTo=%2Fnoah%2Fshared-compute');
  assert.equal(noahStaffSignInHref('/noah/review/intake'), '/signin-with-chatgpt?return_to=%2Fnoah%2Freview%2Fintake');
});
