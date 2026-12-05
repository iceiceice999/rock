import assert from 'node:assert/strict';
import test from 'node:test';
import { noahPreviewCatalogUrl } from '../scripts/noah-public-catalog-preview.mjs';

void test('local catalog preview uses the public origin and keeps pagination parameters', () => {
  for (const path of ['/api/noah/discover?cursor=20.ab', '/api/noah/discover/project?id=example', '/api/noah/combinations']) {
    assert.equal(noahPreviewCatalogUrl('GET', path, 'localhost')?.href, 'https://avoado.si' + path);
  }
});

void test('catalog preview leaves private data, actions and other hosts with the normal server', () => {
  for (const path of ['/api/noah/profile', '/api/noah/agents', '/api/noah/discover/project?id=example&open=space', '/api/noah/discover/project?id=example&check=registration', '//example.org/api/noah/discover', '/\\example.org/api/noah/discover']) {
    assert.equal(noahPreviewCatalogUrl('GET', path, 'localhost'), null);
  }
  assert.equal(noahPreviewCatalogUrl('POST', '/api/noah/combinations', 'localhost'), null);
  assert.equal(noahPreviewCatalogUrl('GET', '/api/noah/discover', 'example.org'), null);
});
