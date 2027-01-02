// 試験の問いを、学習の束へ混ぜないための一覧を作る。
// 使い方: node --experimental-strip-types make-ban.mjs --out=<Gitの外>/ban.txt
import fs from 'node:fs';
import { phoneLines } from '../../lib/eve-phone.ts';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const read = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), 'utf8'));
const requests = [...read('./hand.json').map(row => row[1]), ...read('./hand2.json').map(row => row[1]), ...read('../../data/eve-design-trial/goals.json').goals.map(row => row.text)];
fs.writeFileSync(arg.out, requests.flatMap(text => phoneLines(text)).join('\n') + '\n');
