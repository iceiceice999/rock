// 作業票 415 の束 3 までに確かめた 11 部品を、現在の表と別に固定する。
export const original = {
  'compliance.check': ['eve-part:ad-check'],
  'content.article': ['eve-part:article-writer'],
  'content.image': ['eve-part:eyecatch-image'],
  'content.script': ['eve-part:script-writer'],
  'publish.blog': ['eve-part:blog-package'],
  'research.market': ['eve-part:keyword-research'],
  'research.offer': ['eve-part:offer-compare'],
  'research.terms': ['eve-part:terms-reader'],
  'site.build': ['eve-part:lp-builder'],
  'site.host': ['eve-part:static-bundle'],
  'tracking.results': ['eve-part:results-csv'],
};

// 各束を順に重ね、ひとつ前までの数と、新しく進める設計図を同時に点検する。
export const additions = [
  { parts: { 'publish.sns': ['eve-part:sns-package'] }, complete: 183 },
  { parts: { 'product.digital': ['eve-part:digital-product'] }, complete: 273 },
  { parts: { 'tool.spec': ['eve-part:small-tool-spec'], 'tool.build': ['eve-part:small-tool-builder'], 'tool.test': ['eve-part:small-tool-test'] }, complete: 273 },
];
