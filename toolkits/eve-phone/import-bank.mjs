// 前に作ったお手本を集めて、続きから使えるようにする。元のファイルは変えない。形が合う行だけを、同じ文章を除いて写す。
// 使い方: node import-bank.mjs --from=<探すフォルダ> --bank=<②のお手本> --extract=<⑤のお手本>
import fs from 'node:fs';
import path from 'node:path';
import { KINDS } from './extract-kinds.mjs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => { const s = a.replace(/^--/, ''), i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));
const skip = [arg.bank, arg.extract].map(p => path.resolve(p)), files = [];
(function walk(dir, depth) {
  let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const item of list) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) { if (depth < 4 && !/node_modules|python|llama|\.git/iu.test(item.name)) walk(full, depth + 1); }
    else if (/bank.*\.jsonl$/iu.test(item.name) && !skip.includes(path.resolve(full)) && fs.statSync(full).size < 60e6) files.push(full);
  }
})(arg.from, 0);
const lines = file => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }); } catch { return []; } };
const words = v => typeof v === 'string' && v.length > 0;
const isDesign = r => r && ['en', 'zh', 'ja'].includes(r.lang) && words(r.label) && words(r.text) && !r.fields;
const isExtract = r => { const k = KINDS.find(x => x.id === r?.kind)?.[r?.lang]; return !!k && words(r.text) && r.find === k[0] && JSON.stringify(r.fields) === JSON.stringify(k.slice(1)) && Array.isArray(r.rows) && r.rows.every(v => Array.isArray(v) && v.length === k.length - 1 && v.every(p => typeof p === 'string' && r.text.includes(p))); };
for (const [name, out, good] of [['②', arg.bank, isDesign], ['⑤', arg.extract, isExtract]]) {
  const seen = new Set(lines(out).map(r => r.text)); let body = '', added = 0;
  for (const file of files) for (const row of lines(file)) if (good(row) && !seen.has(row.text)) {
    seen.add(row.text); added++;
    body += JSON.stringify(good === isDesign ? { lang: row.lang, label: row.label, text: row.text, ...(row.focus ? { focus: row.focus } : {}) } : { kind: row.kind, hold: !!KINDS.find(x => x.id === row.kind).hold, lang: row.lang, find: row.find, fields: row.fields, text: row.text, rows: row.rows }) + '\n';
  }
  if (added) fs.appendFileSync(out, body);
  console.log(`${name} 前のお手本から ${added} 本を足しました。全部で ${seen.size} 本。`);
}
