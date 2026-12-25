// What AMC may repair with nobody watching. The fence, the switch and the kinds
// live here only. Every kind is decided by a machine check, never by a model.
import { basename, dirname, join, normalize, relative } from 'node:path/posix';

export const repairKindNames = Object.freeze([
  'annotation',
  'doc-link',
  'unused-import',
]);
// Closed by default. AMC_AUTO_REPAIR is a comma separated list of kinds. One
// unknown name closes all of them, so a typo cannot widen the scope.
export function repairKinds(value) {
  const names = String(value ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  return names.every((name) => repairKindNames.includes(name))
    ? [...new Set(names)]
    : [];
}

// Never repaired unattended, by any kind. Too wide is fine, too narrow is not.
const fence = [
  [
    '保全',
    /^(?:archive|docs\/(?:evidence|timeline|precedents))\/|(?:^|[./_-])(?:pro|princeton|private[-_]?pixel|matou|robo[-_]?data[-_]?bank)(?:[./_-]|$)/i,
  ],
  [
    'お金',
    /wallet|billing|pay|checkout|stripe|pric(?:e|ing)|settle|invoice|revenue|refund|subscri|ledger|credit|money|purchase|charge|payout|fund|teikibin|akira|prize|forecast|resale|valuation|reward|cabin|(?<!l)earn|market|commerce|allowance|benefit|contract|(?:^|[./_-])(?:costs?|fees?|plans?)(?:[./_-]|$)/i,
  ],
  [
    '本人確認',
    /auth|log-?in|sign-?in|session|passkey|password|credential|identity|account|owner|permission|token|secret|security|trust|delegat|consent|pairing|receipt|signature|entitlement|profile|invite|registration|seal|access|(?:^|[./_-])keys?(?:[./_-]|$)/i,
  ],
  [
    '外への送信',
    /mail|sms|push|noti(?:fy|fication)|webhook|send|outbound|deliver|publish|publication|social|sns|outbox|likes|executor|hands|broker|connect|mcp|deploy|release|\/api\/|(?:^|[./_-])post(?:[./_-]|$)/i,
  ],
  ['migration', /drizzle|migrat|(?:^|\/)db\/|database|schema|\.sql$/i],
  [
    '設定',
    /(?:^|\/)\.|config|setting|wrangler|(?:^|\/)(?:package|tsconfig)|\.(?:jsonc?|toml|ya?ml|ini|cfg|conf|lock|plist|env)$|\.d\.ts$|(?:^|\/)(?:AGENTS|CLAUDE|SKILL)\.md$|(?:^|[./_-])(?:env|flags?)(?:[./_-]|$)/i,
  ],
  ['AMC と判定役', /amc|jev|spider|eve-cloud-model/i],
];
// A harmless file name can still hold code that sends, pays or reads settings.
const fencedCode =
  /\bfetch\b|requestUser|crypto\.subtle|D1Database|sendBeacon|XMLHttpRequest|WebSocket|EventSource|process\.env|import\.meta\.env|node:(?:net|tls|https?|dgram|child_process)|\.prepare\s*\(|stripe|passkey|['"]use server['"]/i;

/** The reason a file is fenced off, or null. */
export function neverAuto(path, text = '') {
  for (const [reason, pattern] of fence) if (pattern.test(path)) return reason;
  return /\.[cm]?[jt]sx?$/.test(path) && fencedCode.test(text)
    ? '中身が送信・お金・本人確認・設定に触れる'
    : null;
}

// The only places each kind may touch (候補: starts narrow). A file outside this
// list is never a candidate, whatever its name or contents. The fence above
// still applies inside it.
const screens = /^(?:components\/[\w\-./]+\.tsx|lib\/noah-i18n-[\w-]+\.ts)$/;
const allowed = {
  annotation: screens,
  'doc-link':
    /^docs\/(?!(?:structure|evidence|archive|precedents|contracts)\/|product-baseline\.md$)(?!.*(?:legal|privacy|terms|licen[sc]e|contract|agreement|consent|compliance|規約|法務|契約)).+\.md$/i,
  'unused-import': screens,
};
/** Whether a kind may touch this path at all. */
export function autoPlace(kind, path) {
  return (
    Object.hasOwn(allowed, kind) && allowed[kind].test(path) && !neverAuto(path)
  );
}
export function autoEligible(task, path, kind, text) {
  return Boolean(
    (task.mode ?? 'assigned') === 'assigned' &&
    task.paths.includes(path) &&
    task.owner &&
    task.reviewer &&
    task.owner !== task.reviewer &&
    task.reviewerRoleId === 'DEV11' &&
    autoPlace(kind, path) &&
    !neverAuto(path, text),
  );
}

/** Applies one repair. An empty `after` deletes the line (imports only). */
export function applyRepair(text, { kind, line, before, after }) {
  const lines = text.split('\n');
  if (
    !['doc-link', 'unused-import'].includes(kind) ||
    !Number.isSafeInteger(line) ||
    line < 1 ||
    lines[line - 1] !== before ||
    typeof after !== 'string' ||
    before === after ||
    before.length > 360 ||
    after.length > 360 ||
    /[\p{Cc}\u2028\u2029]/u.test(after) ||
    (!after.trim() && (after !== '' || kind !== 'unused-import'))
  )
    throw Error('Invalid repair');
  if (after) lines[line - 1] = after;
  else lines.splice(line - 1, 1);
  return lines.join('\n');
}

const folders = new WeakMap();
function foldersOf(files) {
  if (!folders.has(files)) {
    const all = new Set(['.']);
    for (const file of files)
      for (let dir = dirname(file); !all.has(dir); dir = dirname(dir))
        all.add(dir);
    folders.set(files, all);
  }
  return folders.get(files);
}
const blank = (part) => ' '.repeat(part.length);
const commonName = /^(?:readme|index|page|route|layout|skill|agents|claude)\./i;

// A relative link to a file that is gone, when exactly one tracked file has the
// same name. Anchors, queries, folders and anything ambiguous are left alone.
export function brokenLink(path, text, window, files) {
  const lines = text.split('\n');
  const here = dirname(path);
  const alive = (target) => files.has(target) || foldersOf(files).has(target);
  let fenced = '';
  let comment = false;
  for (let i = 0; i < lines.length && i < window.end; i++) {
    const mark = lines[i].match(
      /^[\s>]*(?:[-*+]\s+|\d+[.)]\s+)?(`{3,}|~{3,})/,
    )?.[1];
    if (mark) {
      if (!fenced) fenced = mark;
      else if (mark[0] === fenced[0] && mark.length >= fenced.length)
        fenced = '';
      continue;
    }
    if (fenced) continue;
    let line = lines[i].replace(/<!--[\s\S]*?--!?>/g, blank);
    if (comment) {
      const end = line.indexOf('-->');
      if (end < 0) continue;
      comment = false;
      line = blank(line.slice(0, end + 3)) + line.slice(end + 3);
    }
    const open = line.indexOf('<!--');
    if (open >= 0) {
      comment = true;
      line = line.slice(0, open);
    }
    if (i < window.first || lines[i].length > 300 || /^(?: {4}|\t)/.test(line))
      continue;
    line = line.replace(/(`+)(?!`).*?(?<!`)\1(?!`)/g, blank);
    for (const link of line.matchAll(
      /(?<!\\)\[[^[\]]*\]\(([^()\s<>]+)(?:\s+"[^"]*")?\)/dg,
    )) {
      const written = link[1];
      if (/^(?:[a-z][a-z\d+.-]*:|\/|#)|[?#%\\]|\/$/i.test(written)) continue;
      const target = normalize(join(here, written));
      if (
        target.startsWith('..') ||
        /(?:^|\/)(?:work|node_modules|dist|build)\//.test(target) ||
        alive(target) ||
        // Written from the repository root: text meant for a root document.
        alive(normalize(written))
      )
        continue;
      const name = basename(target);
      if (commonName.test(name) || !name.includes('.')) continue;
      const same = [...files].filter((file) => basename(file) === name);
      if (
        same.length !== 1 ||
        same[0] === path ||
        /^(?:archive|docs\/evidence)\//.test(same[0])
      )
        continue;
      const next =
        (written.startsWith('./') && !relative(here, same[0]).startsWith('.')
          ? './'
          : '') + relative(here, same[0]);
      if (/[\s()<>?#%\\]/.test(next) || !alive(normalize(join(here, next))))
        continue;
      const [start, end] = link.indices[1];
      return {
        kind: 'doc-link',
        line: i + 1,
        before: lines[i],
        after: lines[i].slice(0, start) + next + lines[i].slice(end),
      };
    }
  }
  return null;
}

// One imported name that appears nowhere else in the file, not even in a
// comment. The emitted JavaScript must stay identical. `import 'x'` is never
// a candidate: it is there for its side effects.
export async function unusedImport(path, text, window) {
  if (/@jsx|declare\s+(?:module|global)/.test(text)) return null;
  const { default: ts } = await import('typescript');
  const parse = (source) =>
    ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const emit = (source) =>
    ts.transpileModule(source, {
      fileName: path,
      compilerOptions: {
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.Preserve,
      },
    }).outputText;
  const file = parse(text);
  if (file.parseDiagnostics.length) return null;
  const lines = text.split('\n');
  const lineOf = (pos) => file.getLineAndCharacterOfPosition(pos).line;
  for (const node of file.statements) {
    if (!ts.isImportDeclaration(node) || !node.importClause) continue;
    if (/\.(?:css|scss|json)$/.test(node.moduleSpecifier.text)) continue;
    const clause = node.importClause;
    const named =
      clause.namedBindings && ts.isNamedImports(clause.namedBindings)
        ? [...clause.namedBindings.elements]
        : [];
    const all = [
      ...(clause.name ? [clause] : []),
      ...(clause.namedBindings && !named.length ? [clause.namedBindings] : []),
      ...named,
    ].filter((item) => item.name);
    const rest = text.slice(0, node.getStart()) + text.slice(node.end);
    const unused = all.filter(
      ({ name }) =>
        name.text !== 'React' &&
        !new RegExp(
          '(?<![\\w$])' + name.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w$])',
        ).test(rest),
    );
    if (!unused.length) continue;
    const first = lineOf(node.getStart());
    const oneLine = first === lineOf(node.end);
    let at;
    let after;
    if (oneLine && unused.length === all.length) {
      at = first;
      if (lines[at].trim() !== node.getText()) continue;
      after = '';
    } else {
      const item = unused.find((one) => named.includes(one));
      if (!item || named.length < 2) continue;
      at = lineOf(item.getStart());
      const written = item.getText();
      if (!oneLine) {
        if (lines[at].trim().replace(/,$/, '') !== written) continue;
        after = '';
      } else {
        const list = clause.namedBindings;
        const base = file.getPositionOfLineAndCharacter(at, 0);
        after =
          lines[at].slice(0, list.getStart() - base) +
          '{ ' +
          named
            .filter((one) => one !== item)
            .map((one) => one.getText())
            .join(', ') +
          ' }' +
          lines[at].slice(list.end - base);
      }
    }
    if (at < window.first || at >= window.end || lines[at].length > 300)
      continue;
    // A comment here (a lint exception, a reason) belongs to a person.
    if (
      /\/\*|\/\/ /.test(lines[at]) ||
      /^\s*(?:\/\/|\/?\*)/.test(lines[at - 1] ?? '')
    )
      continue;
    const edit = {
      kind: 'unused-import',
      line: at + 1,
      before: lines[at],
      after,
    };
    const changed = applyRepair(text, edit);
    const next = parse(changed);
    if (
      !next.parseDiagnostics.length &&
      ts.isExternalModule(next) &&
      emit(changed) === emit(text)
    )
      return edit;
  }
  return null;
}

export async function findRepair(task, path, text, window, files, kinds) {
  if (kinds.includes('doc-link') && autoEligible(task, path, 'doc-link', text))
    return brokenLink(path, text, window, files);
  if (
    kinds.includes('unused-import') &&
    autoEligible(task, path, 'unused-import', text)
  )
    return unusedImport(path, text, window);
  return null;
}
