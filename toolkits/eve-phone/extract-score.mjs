const plain = t => t.normalize('NFKC').toLowerCase().replace(/[\s.,。、，"'「」]/gu, '');
const pairs = t => { const c = [...t]; return new Set(c.length < 2 ? c : c.slice(1).map((x, i) => c[i] + x)); };
// 数量、単位、日付などは部分一致にしない。小数点と、数の間の空白も残す。
const quantity = /[\p{N}〇一二三四五六七八九十百千万萬億亿两兩]/u;
const exact = text => text.normalize('NFKC').toLowerCase().trim().replace(/^the\s+/u, '').replace(/\s+/gu, ' ');
function near(a, b) {
  if (quantity.test(a) || quantity.test(b)) return exact(a) === exact(b);
  a = plain(a); b = plain(b);
  if (!a !== !b) return false;
  if (a === b || (a.includes(b) && b.length * 2 >= a.length) || (b.includes(a) && a.length * 2 >= b.length)) return true;
  const x = pairs(a), y = pairs(b);
  return Math.min(a.length, b.length) > 5 && 2 * [...x].filter(p => y.has(p)).length / (x.size + y.size) >= 0.6;
}

export function scoreExtract(want, read) {
  const rest = read.rows.map(row => row.values);
  let itemsOk = 0;
  for (const expected of want) {
    const i = rest.findIndex(values => values.length === expected.length && values.every((part, at) => near(part, expected[at])));
    if (i >= 0) { rest.splice(i, 1); itemsOk++; }
  }
  return { itemsOk, extra: rest.length, all: !read.missing && itemsOk === want.length && !rest.length };
}
