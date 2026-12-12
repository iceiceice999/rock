import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (name) => readFileSync(new URL(`../components/${name}`, import.meta.url), 'utf8');

void test('detail pages place the guide above details and listing information after reviews', () => {
  const template = source('noah-detail-template.tsx');
  // task 276: 掲載中の Agent は、予測市場の並び（if (market) の枝。components/noah-market-detail.tsx）。
  // 今までの並び（掲載していない Agent など）は、その枝の後ろの return の中で確かめる。
  const classic = template.indexOf('\n  return <main', template.indexOf('if (market) return'));
  assert.ok(classic > 0, '今までの並びの return');
  const guide = template.indexOf('<NoahUsageGuide');
  const details = template.indexOf('<section className={styles.overview}', classic);
  const reviews = template.indexOf('<DetailFeedback', classic);
  const listing = template.indexOf('{listingInfo}', classic);
  assert.ok(guide >= 0 && guide < details && details < reviews && reviews < listing);
  assert.doesNotMatch(template, /relatedRail|<aside/);
  assert.doesNotMatch(source('noah-pin-extras.tsx'), /pins\?related/);
});

void test('registered media stays owned by the detail template and non-video public records get a truthful labeled guide', () => {
  const template = source('noah-detail-template.tsx');
  const publicDetail = source('noah-public-detail.tsx');
  const fallback = source('noah-detail-fallback.tsx');
  assert.match(template, /assignedVideo \? <video[^>]+autoPlay loop muted playsInline/s);
  assert.match(publicDetail, /<NoahDetailFallback operation=\{entry\.summary\} runnable=\{runnable\} agent=\{agent\}/);
  // 仕様書 251 の 3.5（2026-12-11）と引き継ぎ書 4.3 の 2 の 4: 設計図の無い詳細の 3 段の札も、ほかの詳細と同じ番号（1・2・3）に。
  assert.match(fallback, /className=\{`\$\{styles\.flowLabel\} \$\{styles\.stepNumber\}`\} aria-hidden="true">\{index \+ 1\}<\/span>/);
  for (const label of ['入力', '操作', '出力']) assert.doesNotMatch(fallback, new RegExp(`\\['${label}',`));
  assert.match(fallback, /公開されている設計図はまだありません/);
  assert.match(publicDetail, /<NoahRegistrationSheet agentId=\{id\}/, 'existing registration action remains');
  assert.match(publicDetail, /利用費用：/, 'existing cost display remains');
  assert.match(publicDetail, /配布元・出典/, 'source links remain');
});

void test('ready and discover text alternatives label input, operation and output without replacing their actions', () => {
  const ready = source('noah-detail-plain.tsx');
  const guided = source('noah-guided-detail.tsx');
  // 仕様書 251 の 3.5（2026-12-11）: 3 段の札は「入力・操作・出力」から番号（1・2・3）に。読み上げは <ol> の番号と重なるので、札は読ませない。
  for (const text of [ready, guided]) {
    assert.match(text, /className=\{`\$\{(?:styles|plain)\.flowLabel\} \$\{(?:styles|plain)\.stepNumber\}`\} aria-hidden="true">\{index \+ 1\}<\/span>/);
    for (const label of ['入力', '操作', '出力']) assert.doesNotMatch(text, new RegExp(`t\\('(?:手順の)?${label}'\\)`));
  }
  assert.match(guided, /action=\{workspace \? <button/);
});
