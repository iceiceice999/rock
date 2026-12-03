#!/usr/bin/env node
// 外で広く使われているエージェント 100 個の調べ（task 149）。読むだけ。登録・契約・問い合わせはしない。
//
//   node scripts/noah-usability-study.mjs collect --out=<Git の外の dir>
//     3 つの公開の数字から集める（数字の種類ごとに別の組。違う種類を同じ順位に並べない）:
//       A GitHub の星（topic:mcp-server、星の多い順）40 個
//       B Hugging Face の Space のいいね（mcp-server の札、多い順）30 個
//       C npm の先週のダウンロード数（keywords:mcp-server）30 個
//     どの組も「1 つの仕事をする物」だけを残す（枠組み・SDK・一覧・見本・仲介は外す。下の noahStudyExcluded）。
//   node scripts/noah-usability-study.mjs code --in=<dir>/collected.json [--shelf=<agent-registry の JSON>] [--cards=data/noah-part-cards.json]
//     公式の 1 行の説明だけを読み、8 つの欄（負・証拠・きっかけ・範囲・道筋・部品・調整・入れる物）を、決まった語の表で判定する。
//     Noah の棚の全部（/api/noah/agent-registry の summary）と、部品のカードの説明にも同じ表を当て、並べて比べられるようにする。
//
// 判定は語の表（noahStudyFields）で行う。表と読み手の一致は、20 件を手で読んで data/noah-agent-usability-study.json の handCheck に残す。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** 8 つの欄（負・証拠・きっかけ・範囲・道筋・部品・調整・入れる物）。 */
export const NOAH_STUDY_FIELDS = ['pain', 'evidence', 'trigger', 'scope', 'route', 'parts', 'tailoring', 'inputs'];

export const NOAH_STUDY_GROUPS = [
  { id: 'github-stars', label: 'GitHub の星', size: 40 },
  { id: 'hf-likes', label: 'Hugging Face のいいね', size: 30 },
  { id: 'npm-weekly', label: 'npm の先週のダウンロード数', size: 30 },
];

/** 1 つの仕事をする物ではない（枠組み・SDK・一覧・見本・仲介・作る道具）。説明か名前で決める。 */
export function noahStudyExcluded(name, description) {
  const text = `${name} ${description}`.toLowerCase();
  return /\b(framework|sdk|library|toolkit|boilerplate|template|starter|inspector|proxy|gateway|registry|awesome|curated list|list of|collection of|platform for building|build(?:ing)? (?:mcp|agents?)|harness|marketplace|hub for|aggregat|platform|orchestrat|curriculum|transport|react hooks|js api for|node\.js api)/u.test(text)
    || !description.trim();
}

/**
 * 8 つの欄を、決まった語の表で判定する。説明に書かれていない欄は false（書かれていない）。
 * 負: 誰の・何の困りごとを消すかを言う。証拠: 返る物が確かめられる（出典・リンク・番号・点数・検証）。
 * きっかけ: いつ動くか（毎日・届いた時・変わった時）。範囲: 触ってよい所（読むだけ・手元だけ・権限・鍵無し）。
 * 道筋: 手順やつながり（A から B へ・工程・自動で順に）。部品: 使う外の物の名前（何の API・何の道具で）。
 * 調整: その人用（あなたの・好み・覚える）。入れる物: 何を渡せば動くか（URL・ファイル・番号・語で）。
 */
export function noahStudyFields(description) {
  const text = ` ${String(description ?? '').normalize('NFKC').toLowerCase()} `;
  const has = (pattern) => pattern.test(text);
  // 英語の語と、日本語の語（棚の説明は日本語で書かれているので、同じ表を当てられるように）。
  return {
    pain: has(/\b(without|instead of|so you (?:don't|never|can)|no more|stop |avoid|save[sd]? (?:time|hours)|manual(?:ly)?|tedious|hassle|problem|pain|struggl|frustrat|tired of|never again|for (?:developers|teams|people|users|anyone|non-technical|beginners)|who need)/u)
      || has(/困|手間|面倒|悩み|不便|せずに|しなくて|代わりに|省く|省ける|楽に|迷わ|わからない人|分からない人|向けの/u)
      || has(/\b(alternative to|zero subscriptions?|no subscriptions?)\b|alternative —|open-source [a-z]+ alternative/u),
    evidence: has(/(?<!open[- ])\bsource[sd]?\b|\b(citation|cite[sd]?|link[sd]? to|verified|verif(?:y|ies)|proof|evidence|score[sd]?|grade[sd]?|report[sd]?|audit|receipt|official|test(?:s|ed)?\b|accurate|benchmark|backtest|lint(?:er|s)?|catch(?:es)?|detect(?:s|ion)?|deterministic|rules? (?:covering|check))/u)
      || has(/出典|根拠|検証|確認済|確かめ|スコア|点数|採点|レポート|報告書|公式|引用|証拠|監査|正確/u),
    trigger: has(/\b(daily|weekly|hourly|schedul|cron|webhook|on (?:every|each|push|commit|change)|when (?:a|an|new|you)|whenever|real[- ]time|monitor|watch(?:es|ing)?|alert|notif)/u)
      || has(/毎日|毎週|定期|予約|通知|監視|見張|届いたら|変わったら|更新されたら|リアルタイム|常時/u),
    scope: has(/\b(read[- ]only|permission|sandbox|safe(?:ly)?|secure(?:ly)?|local(?:ly)?|privacy|private|no api key|without (?:an )?api key|offline|on[- ]device|self[- ]hosted|access control)/u)
      || has(/読み取り|読むだけ|権限|ローカル|端末内|手元|鍵不要|鍵なし|安全|オフライン|プライバシー|自前/u),
    route: has(/\b(step|pipeline|workflow|end[- ]to[- ]end|from .{1,40} to |then |→|->|chain|orchestrat|automat)/u)
      || has(/手順|工程|パイプライン|ワークフロー|自動化|自動で|一気通貫|から.{1,20}まで|順に/u),
    parts: has(/\b(using|via|powered by|built on|with (?:the )?[a-z0-9.-]+ (?:api|sdk)|api\b|playwright|puppeteer|selenium|github|slack|notion|google|postgres|sqlite|redis|aws|azure|stripe|figma|jira|linear|discord|telegram|youtube|spotify|openai|claude|gemini)/u)
      || has(/経由|使って|を使う|連携/u),
    tailoring: has(/\b(your|personal(?:ized|ised)?|custom(?:ize|ise|ized|ised)?|tailor|preferences?|memory|remember|learns?)\b/u)
      || has(/あなたの|自分の|個人|好み|記憶|覚え|カスタム|専用/u),
    inputs: has(/\b(url|urls|link|file[s]?|pdf|image[s]?|video[s]?|repo(?:sitory|'s)?|code|query|queries|keyword|address|domain|number|id[s]?\b|text|prompt|question|csv|spreadsheet|document[s]?|chat(?:ting)?|endpoints?|scan|configs?)\b/u)
      || has(/ファイル|画像|動画|音声|リポジトリ|検索語|住所|番号|文章|テキスト|質問|資料|書類|表|データを入れ|链接|一个链接/u),
  };
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function getJson(url, headers = {}) {
  const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 Noah-usability-study', ...headers }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`);
  return response.json();
}

async function collectGithub(size, checkedAt) {
  // gh は、この環境の GitHub の鍵で読む（回数の制限が緩い）。読むだけ。
  const raw = execFileSync('gh', ['api', 'search/repositories?q=topic:mcp-server&sort=stars&order=desc&per_page=100'], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  const items = JSON.parse(raw).items ?? [];
  const out = [];
  for (const item of items) {
    const description = String(item.description ?? '').replace(/\s+/gu, ' ').trim();
    if (item.archived || item.fork || noahStudyExcluded(item.full_name, description)) continue;
    out.push({ group: 'github-stars', name: item.full_name, description, metric: 'stars', value: item.stargazers_count, source: item.html_url, checkedAt });
    if (out.length >= size) break;
  }
  return out;
}

async function collectHf(size, checkedAt) {
  const items = await getJson('https://huggingface.co/api/spaces?filter=mcp-server&sort=likes&direction=-1&limit=120&full=true');
  const out = [];
  for (const item of items) {
    const short = String(item.cardData?.short_description ?? '').replace(/\s+/gu, ' ').trim();
    const description = short || String(item.cardData?.title ?? '').replace(/\s+/gu, ' ').trim();
    if (noahStudyExcluded(item.id, description)) continue;
    // 説明が無く題だけの物は、題を説明として読まない（題の語で欄を当てない）。
    out.push({ group: 'hf-likes', name: item.id, description, titleOnly: !short || undefined, metric: 'likes', value: item.likes ?? 0, source: `https://huggingface.co/spaces/${item.id}`, checkedAt });
    if (out.length >= size) break;
  }
  return out;
}

async function collectNpm(size, checkedAt) {
  const found = [];
  for (let from = 0; from < 500; from += 250) {
    const page = await getJson(`https://registry.npmjs.org/-/v1/search?text=keywords:mcp-server&size=250&from=${from}`);
    found.push(...(page.objects ?? []).map((object) => object.package));
    if ((page.objects ?? []).length < 250) break;
  }
  const candidates = found.filter((pkg) => !noahStudyExcluded(pkg.name, String(pkg.description ?? '')));
  const rows = [];
  for (const pkg of candidates) {
    try {
      const downloads = await getJson(`https://api.npmjs.org/downloads/point/last-week/${pkg.name.replace('/', '%2F')}`);
      rows.push({ group: 'npm-weekly', name: pkg.name, description: String(pkg.description ?? '').replace(/\s+/gu, ' ').trim(), metric: 'weekly-downloads', value: downloads.downloads ?? 0,
        source: `https://www.npmjs.com/package/${pkg.name}`, checkedAt });
    } catch { /* 読めない物は数えない */ }
    await sleep(120);
  }
  return rows.sort((a, b) => b.value - a.value).slice(0, size);
}

export async function noahStudyCollect({ checkedAt = new Date().toISOString().slice(0, 10), log = () => undefined } = {}) {
  // 組ごとに少し多めに集め、重なりを外してから、決まった数に切る。
  const github = await collectGithub(50, checkedAt); log(`github ${github.length}`);
  const hf = await collectHf(45, checkedAt); log(`hf ${hf.length}`);
  const npm = await collectNpm(45, checkedAt); log(`npm ${npm.length}`);
  return { schema: 'noah-agent-usability-study/1', checkedAt, groups: NOAH_STUDY_GROUPS, items: noahStudyDedupe([...github, ...hf, ...npm]) };
}

/**
 * 同じ物が 2 つの組に入った時は、先の組（星 → いいね → ダウンロード）だけに残す。同じかどうかは、名前の最後の部分（小文字）で見る。
 * 同じ組の中は、名前全体で見る（別の作者の同じ名前の物は、別の物）。そのあと、組ごとに決まった数に切る。
 */
export function noahStudyDedupe(items) {
  const byGroup = new Map(NOAH_STUDY_GROUPS.map((group) => [group.id, []]));
  const owners = new Map();
  for (const item of items) {
    const tail = item.name.toLowerCase().replace(/^@/u, '').split('/').pop();
    const full = item.name.toLowerCase();
    const first = owners.get(tail);
    if (first && first.group !== item.group) continue;
    const list = byGroup.get(item.group);
    if (!list || list.some((row) => row.name.toLowerCase() === full)) continue;
    if (!first) owners.set(tail, item);
    list.push(item);
  }
  return NOAH_STUDY_GROUPS.flatMap((group) => byGroup.get(group.id).slice(0, group.size));
}

/** 説明の文の並びに表を当て、欄ごとに書かれている数を数える。 */
export function noahStudyCount(descriptions) {
  const coded = descriptions.map((text) => noahStudyFields(text ?? ''));
  return { count: coded.length, written: Object.fromEntries(NOAH_STUDY_FIELDS.map((field) => [field, coded.filter((row) => row[field]).length])) };
}

/** 組ごとに、欄が書かれている数と、書かれている物・いない物の利用の数字の中央値を出す。 */
export function noahStudySummary(items) {
  const median = (values) => { if (!values.length) return null; const sorted = [...values].sort((a, b) => a - b); const mid = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2; };
  const fields = NOAH_STUDY_FIELDS;
  const groups = {};
  for (const group of new Set(items.map((item) => item.group))) {
    const rows = items.filter((item) => item.group === group);
    groups[group] = { count: rows.length, fields: {} };
    for (const field of fields) {
      const yes = rows.filter((row) => row.fields[field]);
      const no = rows.filter((row) => !row.fields[field]);
      groups[group].fields[field] = { written: yes.length, medianIfWritten: median(yes.map((row) => row.value)), medianIfNot: median(no.map((row) => row.value)) };
    }
  }
  const all = {};
  for (const field of fields) all[field] = items.filter((item) => item.fields[field]).length;
  return { total: items.length, written: all, groups };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const flag = (name) => args.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
  if (args[0] === 'collect') {
    const out = resolve(flag('out') ?? '.');
    mkdirSync(out, { recursive: true });
    const report = await noahStudyCollect({ log: (line) => console.error(line) });
    writeFileSync(join(out, 'collected.json'), JSON.stringify(report, null, 1));
    console.log(JSON.stringify({ items: report.items.length, byGroup: Object.fromEntries(NOAH_STUDY_GROUPS.map((group) => [group.id, report.items.filter((item) => item.group === group.id).length])) }));
  } else if (args[0] === 'code') {
    const collected = JSON.parse(readFileSync(resolve(flag('in')), 'utf8'));
    const items = collected.items.map((item) => ({ ...item, fields: noahStudyFields(item.titleOnly ? '' : item.description) }));
    const result = { ...collected, coding: 'noahStudyFields（scripts/noah-usability-study.mjs）。公式の 1 行の説明だけを読む。', items, summary: noahStudySummary(items) };
    // 同じ表を、Noah の側にも当てる（並べて比べるため）。棚は Noah が調べた時の覚え書き、部品のカードは提供元が道具に書いた説明。
    const shelfPath = flag('shelf');
    if (shelfPath) {
      const registry = JSON.parse(readFileSync(resolve(shelfPath), 'utf8'));
      result.comparisons = { ...result.comparisons, noahShelf: { text: 'products[].summary', asOf: registry.asOf ?? null, ...noahStudyCount(registry.products.map((row) => row.summary)) } };
    }
    const cardsPath = flag('cards');
    if (cardsPath) {
      const cards = JSON.parse(readFileSync(resolve(cardsPath), 'utf8'));
      result.comparisons = { ...result.comparisons, partCards: { text: 'cards[].description', ...noahStudyCount(cards.cards.map((row) => row.description)) } };
    }
    console.log(JSON.stringify(result, null, 1));
  } else {
    console.error('使い方: node scripts/noah-usability-study.mjs collect --out=<dir> | code --in=<dir>/collected.json [--shelf=<agent-registry の JSON>] [--cards=data/noah-part-cards.json]');
    process.exit(2);
  }
}
