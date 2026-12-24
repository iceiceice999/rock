/**
 * 画面・招待・広告の文に、入金の約束と、やめにくさの文が無い事を見張る。
 * 決まり: docs/precedents/rulings/noah-distribution.md の R-02（金額の目標は運営の中の数字。入金の約束として出さない）と、
 * docs/precedents/rulings/noah-free-paid.md の R-05（わざと不便にする仕掛けと、その文を作らない）、AGENTS.md §6。
 *
 * 読むのは、利用者に出る文字だけ（文字列・テンプレート・JSX の文）。注釈は読まない。
 * 見つけた時は、ファイルと行を全部出して、失敗で終わる。直し方は、文を直す事。例外を足さない。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** 目標の数字を持ってよい場所は、この 2 つだけ（R-noah-distribution-02）。やめにくさの文（stickiness）は、ここでも許さない。 */
export const TARGET_NUMBER_EXCEPTIONS = Object.freeze({
  'components/noah-teikibin-operator.tsx': '運営だけが見る、定期便の締めの画面（1 人に渡したい額の、初めの値）',
  'scripts/eve-revenue-plan.mjs': '運営の中の試算の道具（monthlyTarget）',
});

/** 差し込みの値（{amount}・${amount}・JSX の式）は、この 1 字に置き換えて、数字として読む。 */
const SLOT = '○';
const NUMBER = `(?:[0-9０-９${SLOT}〇◯一二三四五六七八九十百千数何][0-9０-９,，.．${SLOT}〇◯一二三四五六七八九十百千]*|\\{[A-Za-z0-9_]+\\})`;
/** これから入る、という言い方。「入りました」（済んだ事）と「もらえません」（打ち消し）は当てない。 */
const COMING = '(?:入る|入ります|入り続け|入ってく|もらえ(?!ま?せん|な[いく])|貰え(?!ま?せん|な[いく])|受け取れ(?!ま?せん|な[いく])|稼げ(?!ま?せん|な[いく])|かせげ(?!ま?せん|な[いく])|手に入(?!りませ|らな))';
const GAP = '[^。！？!?\\n]{0,10}?';

export const WORDING_RULES = Object.freeze([
  { id: 'promise', kind: 'money', label: '入金の約束（◯万円が入る・もらえる）', pattern: new RegExp(`${NUMBER}\\s*万\\s*円?${GAP}${COMING}`, 'gu') },
  { id: 'monthly-promise', kind: 'money', label: '毎月の入金の約束（月◯円が入る・もらえる）', pattern: new RegExp(`(?:毎月|月々|月に|月額|月)\\s*(?:[¥￥]\\s*${NUMBER}|${NUMBER}\\s*(?:万|千?\\s*円))${GAP}${COMING}`, 'gu') },
  { id: 'target', kind: 'money', label: '運営の中の目標の数字（月 30 万・50 万・70 万・200 万円）', pattern: /(?:毎月|月々|月に|月額|月収|月)\s*(?:30|50|70|200|３０|５０|７０|２００)\s*万/gu },
  { id: 'guaranteed', kind: 'money', label: '「必ず稼げる」の形', pattern: /(?:必ず|絶対に?|確実に|だれでも|誰でも)[^。！？!?\n]{0,8}?(?:稼げ|かせげ|儲か|もうか)(?!ま?せん|な[いく]|る(?:とは|わけ|こと[はを]?|事[はを]?)|らな)/gu },
  { id: 'stickiness', kind: 'exit', label: '「解約しにくい」「やめられない」の形', pattern: /解約(?:が|は|を)?し(?:にく|づら)|解約できな(?:い(?:よう|仕組)|くな|くす)|(?:やめ|辞め|止め)(?:られな[いく]|にく[いく]|づら[いく])/gu },
]);

/** 1 つの文に当てる。当たった決まりと、文の中の場所を返す。 */
export function findWording(text) {
  const hits = [];
  for (const rule of WORDING_RULES) for (const match of text.matchAll(rule.pattern)) hits.push({ rule: rule.id, kind: rule.kind, label: rule.label, index: match.index, match: match[0] });
  return hits;
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/**
 * TypeScript・JavaScript・JSX から、画面に出うる文を取り出す（注釈は入らない）。
 * 「月<strong>30</strong>万円が入る」のように、途中で要素や値が挟まる文も、つないで読む。
 */
export function copyFromSource(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : /\.m?js$/u.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  const found = [];
  const push = (node, text) => { if (/[\u3040-\u30ff\u3400-\u9fff]/u.test(text)) found.push({ text, line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1, start: node.getStart(tree), end: node.getEnd() }); };
  const template = (node) => node.head.text + node.templateSpans.map((span) => SLOT + span.literal.text).join('');
  const jsxText = (node) => {
    if (ts.isJsxText(node)) return node.text.replace(/\s*\n\s*/gu, '');
    if (ts.isJsxExpression(node)) {
      const value = node.expression;
      if (!value) return '';
      if (ts.isStringLiteralLike(value)) return value.text;
      if (ts.isTemplateExpression(value)) return template(value);
      // t('文') の形は、文そのものとして読む。
      if (ts.isCallExpression(value) && value.arguments[0] && ts.isStringLiteralLike(value.arguments[0])) return value.arguments[0].text;
      return SLOT;
    }
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) return node.children.map(jsxText).join('');
    return '';
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isStringLiteralLike(node)) push(node, node.text);
    else if (ts.isTemplateExpression(node)) push(node, template(node));
    else if (ts.isJsxElement(node) || ts.isJsxFragment(node)) push(node, jsxText(node));
    // 'あ' + 'い' のように、足し算でつないだ文も、1 つの文として読む。
    else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken && !(ts.isBinaryExpression(node.parent) && node.parent.operatorToken.kind === ts.SyntaxKind.PlusToken)) {
      const parts = [];
      const join = (part) => {
        if (ts.isBinaryExpression(part) && part.operatorToken.kind === ts.SyntaxKind.PlusToken) { join(part.left); join(part.right); }
        else parts.push(ts.isStringLiteralLike(part) ? part.text : ts.isTemplateExpression(part) ? template(part) : SLOT);
      };
      join(node);
      push(node, parts.join(''));
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

/** HTML・Astro から、注釈・script・style を除いた文を、行ごとに取り出す（タグは消してつなぐ）。 */
export function copyFromMarkup(source) {
  const blank = (match) => match.replace(/[^\n]/gu, '');
  const text = source.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/giu, blank).replace(/<[^>]*>/gu, blank);
  return text.split('\n').flatMap((line, index) => (line.trim() ? [{ text: line, line: index + 1, start: index, end: index }] : []));
}

/** 1 つのファイルを見る。例外の場所では、お金の決まりだけを外す。 */
export function checkWordingFile(file, source) {
  const copy = /\.(?:html|astro|md)$/u.test(file) ? copyFromMarkup(source) : copyFromSource(file, source);
  const hits = copy.flatMap(({ text, line, start, end }) => findWording(text)
    .filter((hit) => !(hit.kind === 'money' && Object.hasOwn(TARGET_NUMBER_EXCEPTIONS, file)))
    .map((hit) => ({ ...hit, start, end, line: line + lineOf(text, hit.index) - 1 })));
  // 入れ子の JSX は、外側と内側で同じ文を 2 回読む。内側で当たった文は、外側の分を出さない（行を正しく出すため）。
  return hits
    .filter((outer) => !hits.some((inner) => inner.rule === outer.rule && inner.match === outer.match
      && inner.start >= outer.start && inner.end <= outer.end && inner.end - inner.start < outer.end - outer.start))
    .map(({ line, rule, label, match }) => ({ file, line, rule, label, match }));
}

const SOURCE = /\.(?:tsx?|mjs|jsx?)$/u;
/** lib のうち、画面・招待・広告にそのまま出る文を持つ所。禁止の言葉の表（投稿の検査など）は、文ではないので入れない。 */
const LIB_COPY = /^lib\/(?:.*i18n[^/]*|eye\/.*|noah-(?:invites?|launch|storefront|bot-notice|detail-share|agent-share|profile-share|revenue-pack|featured-cards)[^/]*)\.ts$/u;

export function wordingTarget(path) {
  if (Object.hasOwn(TARGET_NUMBER_EXCEPTIONS, path)) return true;
  if (/^(?:app|components)\//u.test(path)) return SOURCE.test(path) || path.endsWith('.html');
  if (LIB_COPY.test(path)) return true;
  // 公開の頁（広告・入口の頁を含む）。
  return /^(?:public|sites)\/.*\.(?:html|astro)$/u.test(path);
}

export function checkWording(files, read) {
  return files.filter(wordingTarget).flatMap((file) => checkWordingFile(file, read(file)));
}

export const wordingReport = (hits) => hits.map((hit) => `${hit.file}:${hit.line}: ${hit.label}: 「${hit.match}」`);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'app', 'components', 'lib', 'public', 'sites', 'scripts'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0').filter(Boolean);
  const read = (file) => { try { return readFileSync(resolve(root, file), 'utf8'); } catch (error) { if (error.code === 'ENOENT') return ''; throw error; } };
  const hits = checkWording(files, read);
  if (hits.length) {
    console.error(`noah wording: ${hits.length} 件。文を、照合済みの着金だけを書く形に直すか、約束を消してください（例外は足さない）。`);
    console.error(wordingReport(hits).join('\n'));
    process.exitCode = 1;
  } else console.log(`noah wording: ${files.filter(wordingTarget).length} files, no income promise and no lock-in wording`);
}
