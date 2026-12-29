import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { noahPageRedirect } from '../services/sky-web/noah-page-routes.mjs';
import { COMPUTE_SHARING_TERMS_MARKDOWN } from '../app/noah/terms/compute-sharing-content.mjs';

const canonical = readFileSync(new URL('../docs/noah/terms-compute-sharing.md', import.meta.url), 'utf8');
const separator = '\n---\n\n';
const canonicalDisplayedSource = canonical.slice(canonical.indexOf(separator) + separator.length);

void test('the displayed compute-sharing terms source is exactly the canonical Markdown section', () => {
  assert.notEqual(canonical.indexOf(separator), -1, 'canonical terms must have a document separator');
  assert.equal(COMPUTE_SHARING_TERMS_MARKDOWN, canonicalDisplayedSource);
  assert.match(COMPUTE_SHARING_TERMS_MARKDOWN, /^1\. 「同意して参加する」を押すと、この規約に同意した事になります。$/mu);
  assert.doesNotMatch(COMPUTE_SHARING_TERMS_MARKDOWN, /Noah に登録すると、この規約に同意/u);
  assert.match(COMPUTE_SHARING_TERMS_MARKDOWN, /^## 計算共有の規約\n\n版: 2026-12-05\n/u);
});

void test('the Learn panel renders the canonical document and keeps legal prose Japanese', () => {
  const page = readFileSync(new URL('../app/noah/terms/compute-sharing/terms-document.tsx', import.meta.url), 'utf8');
  const route = readFileSync(new URL('../components/noah-learn-guide.tsx', import.meta.url), 'utf8');
  assert.match(page, /COMPUTE_SHARING_TERMS_MARKDOWN/u);
  assert.match(page, /parseComputeSharingTerms/u);
  assert.match(route, /guide === 'compute-sharing' \? <ComputeSharingTermsDocument \/>/u);
  assert.match(page, /data-terms-revision="2026-12-05" lang="ja" dir="ltr"/u);
  assert.doesNotMatch(page, /readFileSync|node:fs|process\.cwd/u);
});

void test('terms are public document paths and leave retired account entrypoints closed', () => {
  for (const path of ['/noah/terms', '/noah/terms/compute-sharing']) {
    assert.equal(mainPageStatus(path), 404);
    assert.equal(noahPageRedirect(path), '/noah/learn?guide=compute-sharing');
  }
  assert.equal(mainPageStatus('/noah/learn'), 200);
  assert.equal(mainPageStatus('/noah/terms/compute-sharing/other'), 404);
  assert.equal(mainPageStatus('/noah/account'), 410);
  assert.equal(mainPageStatus('/noah/account/login'), 410);
  assert.equal(mainPageStatus('/account'), 410);
});
