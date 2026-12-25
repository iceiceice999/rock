/** 冷える道の試し（作業票 241）の道具で共通に使う物。本番のコードからは使わない。 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** 集める規約の 6 種類（作業票 241 の手順 1）。 */
export const KINDS = ['アフィリエイトの ASP', 'ブログやサイトを作るサービス', 'EC とフリマ', 'クラウドソーシングとスキルの販売', 'SNS と動画の配信', '決済とポイント'];
export const USER_AGENT = 'NoahBot/1 (eve-part; +https://avoado.si/noah/help#bot)';
export const PER_KIND = 10;
export const MIN_CHARS = 3_000;
export const MAX_CHARS = 60_000;
export const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

/** `--名前 値` の引数を読む。 */
export function args(argv, defaults = {}) {
  const out = { ...defaults };
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error(`引数が読めません: ${argv[i]}`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}

export const readJsonl = (path) => readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
export function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
export const writeJsonl = (path, rows) => writeText(path, rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
export const readDoc = (work, doc) => {
  const path = `${work}/docs/${doc}.txt`;
  if (!existsSync(path)) throw new Error(`規約の文がありません: ${path}`);
  return readFileSync(path, 'utf8');
};
