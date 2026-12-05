/**
 * 公開の判定の記録（1 枚）。監査（Codex チャット 215、2026-11-26）の 1 番。使い方は docs/noah/launch-record.md。
 * 版・配備の ID・migration の版・切り替え・G1〜G7（docs/noah/mvp-launch.md の 8 章）の結果と承認者と時刻を、1 枚の Markdown にまとめる。
 *
 * - 埋めるのは、リポジトリ・CI・渡された記録（審査者の数・合図の記録・ノエルの記入）から分かる所だけ。埋めた値には、全部に出典を付ける。
 * - 本番でしか分からない所は、空けたまま「ノエルの番」と書き、何をすればよいかを 1 行で添える。作り話で埋めない。
 * - 自動の確かめが通っても、本人の記入（承認）が無ければ、その G を合格にしない（AGENTS.md の 7: CI の成功は、本人の承認に昇格しない）。
 * 読むだけの純関数。ファイル・git・CI を読むのは scripts/noah-launch-record.mjs。
 */
import { noahPatrolG4, type NoahG4Wake, type NoahWakeLog } from './noah-patrol-record.ts';

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null);
const TURN = 'ノエルの番';

// ---------------------------------------------------------------------------
// G2（品揃え）の集計。監査の 4 番。
// ---------------------------------------------------------------------------

/** 数は候補（mvp-launch.md の G2）。 */
export const NOAH_G2 = { listed: 15_000, ran: 100 };
export type NoahG2 = { result: 'pass' | 'fail' | 'unknown'; at: number | null; unchecked: number | null; listed: number | null; ran: number | null; why: string };

/**
 * G2 を、審査者の数（`GET /api/noah/intake?state=1` の応答）から決める。使う数は 3 つだけで、ほかの数で代えない:
 * - `launch.unchecked`: 巡回が握手する候補のうち、まだ 1 回も握手していない数（lib/noah-launch-status.ts。量産・取り下げ・台帳から消えた候補は入らない）。0 が要る。
 * - `listed`: 一覧に載っている系列の数（lib/noah-intake-store.ts の counts()。listed=1・level 1 か 2・取り下げていない・隠していない。公開の一覧と同じ条件）。
 *   候補（台帳の記録）の数・握手の表の行の数・手元の巡回の書き出しの数では数えない。
 * - `confirmed.ran`: そのうち「動いた」（level 2）の系列の数。
 */
export function noahG2(state: unknown): NoahG2 {
  const root = object(state) ? state : {};
  const launch = object(root.launch) ? root.launch : null;
  const listed = count(root.listed), ran = object(root.confirmed) ? count(root.confirmed.ran) : null, unchecked = launch ? count(launch.unchecked) : null;
  const at = launch && typeof launch.at === 'number' && Number.isSafeInteger(launch.at) ? launch.at : null;
  if (listed === null || ran === null || unchecked === null) return { result: 'unknown', at, unchecked, listed, ran, why: '審査者の数が読めません（見張る数が数えられない時か、形が違う時）。' };
  const misses: string[] = [];
  if (unchecked !== 0) misses.push(`まだ握手していない候補が ${unchecked} 件あります（0 が要ります）`);
  if (listed < NOAH_G2.listed) misses.push(`載っている系列が ${listed} です（${NOAH_G2.listed} 以上が要ります）`);
  if (ran < NOAH_G2.ran) misses.push(`「動いた」が ${ran} です（${NOAH_G2.ran} 以上が要ります）`);
  return { result: misses.length ? 'fail' : 'pass', at, unchecked, listed, ran, why: misses.length ? `${misses.join('。')}。` : '3 つとも満たしています。' };
}

// ---------------------------------------------------------------------------
// 記録が出典に使う試験（ファイルと題）。行の番号は、作る時に探す（見つからなければ、記録に「見つからない」と出す）。
// ---------------------------------------------------------------------------

export const NOAH_LAUNCH_EVIDENCE = [
  { id: 'g3.target', path: 'tests/noah-mouth-remote.test.mjs', title: '接続先の検査: 内部向けの名前、転送、鍵の持ち出し' },
  { id: 'g3.internal', path: 'tests/noah-mouth-remote.test.mjs', title: '内部向けのアドレスの見分け' },
  { id: 'g3.form', path: 'tests/noah-form.test.mjs', title: '入力欄: 項目の形ごと' },
  { id: 'g3.limits', path: 'tests/noah-form.test.mjs', title: '頼む前・つなぐ前の上限: 上から順に、最初に越えた物を返す' },
  { id: 'g3.switches', path: 'tests/noah-launch-ops.test.mjs', title: 'switches: only the exact value true opens; any other shape stays closed and is reported to the operator' },
  { id: 'g3.screenless', path: 'tests/noah-screenless.test.mjs', title: '起動引数を緩めた変更は、検査で落ちる' },
  { id: 'g2.count', path: 'tests/noah-launch-record.test.mjs', title: 'G2: the listed count is the public list, page by page; candidates, withdrawn, hidden, deleted and unreachable do not count' },
  { id: 'g4.closed', path: 'tests/noah-patrol-g4.test.mjs', title: 'G4: a 200 {"disabled":true} wake is closed, never a success, and breaks the 72 hours' },
  { id: 'g4.window', path: 'tests/noah-patrol-g4.test.mjs', title: 'G4: 72 hours in a row at 99% or more, counting missing minutes as not success' },
  { id: 'g4.worker', path: 'tests/noah-patrol-g4.test.mjs', title: 'G4: the wake worker writes one line per run that tells ok, closed and failed apart' },
  { id: 'g5.notice', path: 'tests/noah-launch-ops.test.mjs', title: 'the notice for providers: in the help page as #bot, shown with the contact the owner decided, hidden while there is none; its numbers are the ones the code uses' },
  { id: 'g6.close', path: 'tests/noah-launch-ops.test.mjs', title: 'closing the switches: new connections and asks are refused, an ask in flight finishes, records stay; then the list; then the patrol' },
  { id: 'g6.flip', path: 'tests/noah-launch-boundary.test.mjs', title: 'G6 flip: an ask accepted just before closing runs once and finishes; the same moment on the closed side creates nothing' },
  { id: 'g6.resend', path: 'tests/noah-launch-boundary.test.mjs', title: 'G6 resend: the same operation sent again across closing and reopening never makes a second row, handshake or call' },
  { id: 'g6.stuck', path: 'tests/noah-launch-boundary.test.mjs', title: 'G6 stuck: while the patrol is closed nothing is swept, the owner can still stop, and the first wake after reopening sweeps without calling' },
  { id: 'a3.input', path: 'tests/sky-submission.test.mjs', title: 'Sky rejects stale, unsafe, or misleading listing input' },
  { id: 'a3.fails', path: 'tests/noah-publisher.test.mjs', title: 'publisher mutations fail closed on authentication, origin, stale owner, malformed and oversized inputs' },
  { id: 'a3.files', path: 'tests/noah-agent-upload.test.mjs', title: 'file limit, fake ZIP, malformed manifest and rights failures leave no blobs' },
  { id: 'a3.retry', path: 'tests/noah-publisher.test.mjs', title: 'publisher saves immutable owner-scoped specifications, idempotently retries, and never publishes on save' },
  { id: 'a3.uploadRetry', path: 'tests/noah-agent-upload.test.mjs', title: 'authenticated upload persists and identical retries are idempotent; changed payload is 409' },
  { id: 'a3.identity', path: 'tests/noah-publisher.test.mjs', title: 'all creation paths prevent taking another publisher identity by registering a different version of the same tool ID' },
  { id: 'a3.converge', path: 'tests/noah-agent-upload.test.mjs', title: 'concurrent identical uploads converge; conflicting upload never overwrites an accepted definition' },
  { id: 'a3.rejected', path: 'tests/noah-listing-rejection.test.mjs', title: 'a rejected listing reads the same everywhere: owner, reviewer, registry, feed and runtime; a second decision or a resubmission cannot change it' },
  { id: 'a9.launch4', path: 'tests/noah-launch-ops.test.mjs', title: 'what is applied to production: four migrations that only create tables and indexes; the patrol must not be opened before all four' },
  { id: 'a9.batch', path: 'tests/noah-migration-recovery.test.mjs', title: 'a failure inside one deployment rolls back every pending migration, keeps the ledger and the rows, and the next deployment applies all' },
  { id: 'a9.create', path: 'tests/noah-migration-recovery.test.mjs', title: 'a partial, unrecorded run of the launch migrations converges when the deployment runs again' },
  { id: 'a9.alter', path: 'tests/noah-migration-recovery.test.mjs', title: 'a partial, unrecorded column migration is refused without moving the ledger; removing the added empty columns lets it apply' },
  { id: 'a9.sites', path: 'tests/sites-owner-workspace-recovery.test.mjs', title: 'an incompatible partial community table fails without accepting the recovery watermark' },
] as const;
export type NoahLaunchEvidenceId = (typeof NOAH_LAUNCH_EVIDENCE)[number]['id'];
export type NoahLaunchEvidence = { id: string; path: string; title: string; line: number | null };

// ---------------------------------------------------------------------------
// 渡す物（scripts/noah-launch-record.mjs が集める）と、ノエルの記入の形。
// ---------------------------------------------------------------------------

export type NoahLaunchSwitch = { name: string; meaning: string; open: boolean | string; reader: string };
export type NoahLaunchFacts = {
  /** 作った時刻（ミリ秒）。 */
  generatedAt: number;
  repo: {
    head: string; tree: string; branch: string | null; committedAt: string | null;
    /** origin/main と比べた結果。比べられなければ null。 */
    main: { sha: string; same: boolean } | null;
    /** drizzle-main/meta/_journal.json の行（tag と when）。drizzle/ の写しと同じか。 */
    migrations: { tag: string; when: number }[]; mirrorsEqual: boolean;
    /** D8 の宛先（lib/noah-bot-notice.ts の NOAH_REPORT_CONTACT の label）。無ければ null。 */
    contact: string | null;
    /** 切り替えと、コードの既定（空の環境変数を、本物の読み方に通した値）。 */
    switches: NoahLaunchSwitch[];
    /** NOAH_LAUNCH_EVIDENCE の行の番号（見つからなければ null）。 */
    evidence: NoahLaunchEvidence[];
  };
  /** CI の結果（GitHub の check-runs）。無ければ null。pending は、無い理由の文。 */
  ci: { runs: { name: string; status: string; conclusion: string | null; headSha: string; completedAt: string | null }[]; source: string } | null;
  ciPending: string | null;
  /** 審査者の数（GET /api/noah/intake?state=1 の応答）。読んだ順。 */
  states: { json: unknown; source: string }[];
  /** 合図の記録（lib/noah-patrol-record.ts の noahWakeRecords で読んだ物）。 */
  wake: { log: NoahWakeLog; source: string } | null;
  /** ノエルの記入（JSON）。 */
  entries: { json: unknown; source: string } | null;
};

type Signed = { by: string; at: string; note: string | null };
type GateEntry = Signed & { result: 'pass' | 'fail' };
type Entries = {
  sites: { version: string | null; sourceSha: string | null; sourceTree: string | null; deploymentId: string | null; readAt: string | null } | null;
  worker: { deploymentId: string | null; keyPlaced: boolean | null; readAt: string | null } | null;
  d1: { lastCreatedAt: number | null; bookmark: string | null; readAt: string | null } | null;
  switches: { values: Record<string, string>; readAt: string | null } | null;
  gates: Partial<Record<'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6', GateEntry>>;
  decisions: Partial<Record<'D5' | 'D6' | 'D7', Signed & { answer: string }>>;
  untouched: (Signed & { from: string; to: string }) | null;
  phone: { device: string; os: string; browser: string; network: string; stoppedProvider: string; cases: number; passed: number; at: string; by: string } | null;
  withdrawals: { receipt: string; reason: string; handler: string; reply: string; relist: string; at: string }[];
};

const KNOWN = {
  root: ['sites', 'worker', 'd1', 'switches', 'gates', 'decisions', 'untouched', 'phone', 'withdrawals'],
  sites: ['version', 'sourceSha', 'sourceTree', 'deploymentId', 'readAt'],
  worker: ['deploymentId', 'keyPlaced', 'readAt'],
  d1: ['lastCreatedAt', 'bookmark', 'readAt'],
  switches: ['values', 'readAt'],
  gate: ['result', 'by', 'at', 'note'],
  decision: ['answer', 'by', 'at', 'note'],
  untouched: ['from', 'to', 'by', 'at', 'note'],
  phone: ['device', 'os', 'browser', 'network', 'stoppedProvider', 'cases', 'passed', 'at', 'by'],
  withdrawal: ['receipt', 'reason', 'handler', 'reply', 'relist', 'at'],
};

/** ノエルの記入を読む。知らない項目・形の違う値は、使わずに、知らせに出す（黙って捨てない）。 */
export function noahLaunchEntries(json: unknown, warnings: string[]): Entries {
  const empty: Entries = { sites: null, worker: null, d1: null, switches: null, gates: {}, decisions: {}, untouched: null, phone: null, withdrawals: [] };
  if (json === undefined || json === null) return empty;
  if (!object(json)) { warnings.push('ノエルの記入が JSON の object ではありません。使いません。'); return empty; }
  const unknown = (where: string, value: Record<string, unknown>, known: readonly string[]) => {
    for (const key of Object.keys(value)) if (!known.includes(key)) warnings.push(`ノエルの記入の ${where}${key} は、知らない項目です。使いません。`);
  };
  const text = (value: unknown, where: string, max = 200): string | null => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string' && value.trim() && value.length <= max && !Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 || char === '|')) return value.trim();
    warnings.push(`ノエルの記入の ${where} は、${max} 字までの 1 行の文にしてください（「|」は使えません）。使いません。`);
    return null;
  };
  const time = (value: unknown, where: string): string | null => {
    const read = text(value, where, 40);
    if (read === null) return null;
    if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2}| ?JST)?)?$/.test(read)) return read;
    warnings.push(`ノエルの記入の ${where} は、日付と時刻（例 2026-12-05T10:00+09:00）にしてください。使いません。`);
    return null;
  };
  const signed = (value: unknown, where: string, known: readonly string[]): (Signed & Record<string, unknown>) | null => {
    if (value === undefined) return null;
    if (!object(value)) { warnings.push(`ノエルの記入の ${where} が object ではありません。使いません。`); return null; }
    unknown(`${where}.`, value, known);
    const by = text(value.by, `${where}.by`, 60), at = time(value.at, `${where}.at`);
    if (!by || !at) { warnings.push(`ノエルの記入の ${where} には、誰が（by）と、いつ（at）が要ります。使いません。`); return null; }
    return { ...value, by, at, note: text(value.note, `${where}.note`, 300) };
  };
  unknown('', json, KNOWN.root);
  const out = { ...empty, gates: {}, decisions: {}, withdrawals: [] } as Entries;
  if (object(json.sites)) {
    unknown('sites.', json.sites, KNOWN.sites);
    out.sites = { version: text(json.sites.version, 'sites.version', 40), sourceSha: text(json.sites.sourceSha, 'sites.sourceSha', 64), sourceTree: text(json.sites.sourceTree, 'sites.sourceTree', 64), deploymentId: text(json.sites.deploymentId, 'sites.deploymentId', 200), readAt: time(json.sites.readAt, 'sites.readAt') };
  }
  if (object(json.worker)) {
    unknown('worker.', json.worker, KNOWN.worker);
    const keyPlaced = json.worker.keyPlaced;
    if (keyPlaced !== undefined && typeof keyPlaced !== 'boolean') warnings.push('ノエルの記入の worker.keyPlaced は true か false です（鍵の値は書かない）。使いません。');
    out.worker = { deploymentId: text(json.worker.deploymentId, 'worker.deploymentId', 200), keyPlaced: typeof keyPlaced === 'boolean' ? keyPlaced : null, readAt: time(json.worker.readAt, 'worker.readAt') };
  }
  if (object(json.d1)) {
    unknown('d1.', json.d1, KNOWN.d1);
    const last = json.d1.lastCreatedAt;
    if (last !== undefined && count(last) === null) warnings.push('ノエルの記入の d1.lastCreatedAt は、__drizzle_migrations の created_at の数です。使いません。');
    out.d1 = { lastCreatedAt: count(last), bookmark: text(json.d1.bookmark, 'd1.bookmark', 200), readAt: time(json.d1.readAt, 'd1.readAt') };
  }
  if (object(json.switches)) {
    unknown('switches.', json.switches, KNOWN.switches);
    const values: Record<string, string> = {};
    if (object(json.switches.values)) for (const [name, value] of Object.entries(json.switches.values)) {
      if (!/^NOAH_[A-Z0-9_]{1,60}$/.test(name)) { warnings.push(`ノエルの記入の switches.values.${name} は、Noah の切り替えの名前ではありません。使いません。`); continue; }
      if (/KEY|SECRET|TOKEN/.test(name)) { warnings.push(`ノエルの記入の switches.values.${name} は鍵です。値を記録に書かないので、使いません（置いたかどうかは worker.keyPlaced）。`); continue; }
      const read = text(value, `switches.values.${name}`, 200);
      if (read !== null) values[name] = read;
    }
    out.switches = { values, readAt: time(json.switches.readAt, 'switches.readAt') };
  }
  if (json.gates !== undefined) {
    if (!object(json.gates)) warnings.push('ノエルの記入の gates が object ではありません。使いません。');
    else for (const [id, value] of Object.entries(json.gates)) {
      if (!['G1', 'G2', 'G3', 'G4', 'G5', 'G6'].includes(id)) { warnings.push(`ノエルの記入の gates.${id} は使いません（G7 は decisions の D5〜D7 と、リポジトリの D8 で決まります）。`); continue; }
      const read = signed(value, `gates.${id}`, KNOWN.gate);
      if (!read) continue;
      if (read.result !== 'pass' && read.result !== 'fail') { warnings.push(`ノエルの記入の gates.${id}.result は pass か fail です。使いません。`); continue; }
      out.gates[id as keyof Entries['gates']] = { by: read.by, at: read.at, note: read.note, result: read.result };
    }
  }
  if (json.decisions !== undefined) {
    if (!object(json.decisions)) warnings.push('ノエルの記入の decisions が object ではありません。使いません。');
    else for (const [id, value] of Object.entries(json.decisions)) {
      if (!['D5', 'D6', 'D7'].includes(id)) { warnings.push(`ノエルの記入の decisions.${id} は使いません（D8 はリポジトリで決まっています）。`); continue; }
      const read = signed(value, `decisions.${id}`, KNOWN.decision);
      const answer = read ? text(read.answer, `decisions.${id}.answer`, 300) : null;
      if (read && answer) out.decisions[id as 'D5' | 'D6' | 'D7'] = { by: read.by, at: read.at, note: read.note, answer };
      else if (read) warnings.push(`ノエルの記入の decisions.${id} には、決めた事（answer）が要ります。使いません。`);
    }
  }
  if (json.untouched !== undefined) {
    const read = signed(json.untouched, 'untouched', KNOWN.untouched);
    const from = read ? time(read.from, 'untouched.from') : null, to = read ? time(read.to, 'untouched.to') : null;
    if (read && from && to) out.untouched = { by: read.by, at: read.at, note: read.note, from, to };
    else if (read) warnings.push('ノエルの記入の untouched には、始め（from）と終わり（to）が要ります。使いません。');
  }
  if (json.phone !== undefined) {
    if (!object(json.phone)) warnings.push('ノエルの記入の phone が object ではありません。使いません。');
    else {
      unknown('phone.', json.phone, KNOWN.phone);
      const p = json.phone;
      const fields = { device: text(p.device, 'phone.device', 100), os: text(p.os, 'phone.os', 100), browser: text(p.browser, 'phone.browser', 100), network: text(p.network, 'phone.network', 200), stoppedProvider: text(p.stoppedProvider, 'phone.stoppedProvider', 200), at: time(p.at, 'phone.at'), by: text(p.by, 'phone.by', 60) };
      const cases = count(p.cases), passed = count(p.passed);
      if (Object.values(fields).some((value) => value === null) || cases === null || passed === null || passed > cases) warnings.push('ノエルの記入の phone には、device・os・browser・network・stoppedProvider・cases・passed（cases 以下）・at・by が全部要ります。使いません。');
      else out.phone = { ...(fields as Record<keyof typeof fields, string>), cases, passed };
    }
  }
  if (json.withdrawals !== undefined) {
    if (!Array.isArray(json.withdrawals)) warnings.push('ノエルの記入の withdrawals は並びにしてください。使いません。');
    else json.withdrawals.forEach((value, index) => {
      if (!object(value)) { warnings.push(`ノエルの記入の withdrawals[${index}] が object ではありません。使いません。`); return; }
      unknown(`withdrawals[${index}].`, value, KNOWN.withdrawal);
      const row = { receipt: text(value.receipt, `withdrawals[${index}].receipt`, 100), reason: text(value.reason, `withdrawals[${index}].reason`, 300), handler: text(value.handler, `withdrawals[${index}].handler`, 60), reply: text(value.reply, `withdrawals[${index}].reply`, 300), relist: text(value.relist, `withdrawals[${index}].relist`, 200), at: time(value.at, `withdrawals[${index}].at`) };
      if (Object.values(row).some((field) => field === null)) warnings.push(`ノエルの記入の withdrawals[${index}] には、receipt・reason・handler・reply・relist・at が全部要ります。使いません。`);
      else out.withdrawals.push(row as Entries['withdrawals'][number]);
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 記録（構造）。
// ---------------------------------------------------------------------------

export type NoahGateId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6' | 'G7';
export type NoahLaunchGate = {
  id: NoahGateId; title: string; need: string;
  /** 自動の確かめ（リポジトリ・CI・渡された記録から）。'none' は、自動で確かめる物が無い G。 */
  auto: { result: 'pass' | 'fail' | 'unknown' | 'none'; text: string; source: string | null };
  /** 本人の確かめと承認（ノエルの記入から）。 */
  human: GateEntry | null;
  passed: boolean;
  /** 残っている時の、ノエルがする事（1 行）。 */
  todo: string | null;
};
export type NoahLaunchRow = { label: string; value: string; source: string };
export type NoahLaunchRecord = {
  generatedAt: number;
  gates: NoahLaunchGate[];
  versions: NoahLaunchRow[];
  migrations: NoahLaunchRow[];
  switches: { name: string; meaning: string; code: string; production: string; source: string }[];
  decisions: { id: 'D5' | 'D6' | 'D7' | 'D8'; topic: string; value: string; source: string; decided: boolean }[];
  phone: NoahLaunchRow[];
  withdrawals: Entries['withdrawals'];
  g2: NoahG2 | null;
  g4: { wake: NoahG4Wake | null; sameHost: { result: 'pass' | 'fail' | 'unknown'; readings: { at: number; value: number }[]; text: string }; untouched: Entries['untouched'] } ;
  audit: { no: number; topic: string; now: string; evidence: string }[];
  todo: string[];
  warnings: string[];
};

const GATES: Record<NoahGateId, { title: string; need: string; todo: string }> = {
  G1: { title: '一周', need: '本番で、審査者の account と幅 390 の実機のブラウザで、3 種の Agent（押すだけ／入力あり／確かめが要る道具）の一周が、PC の前に座らずに終わる。',
    todo: 'iPhone の Safari と Android の Chrome で、審査者として spec-90 の 5 章の 13 行を通し、端末・OS・ブラウザ・通信の条件・止めた相手と結果を phone に、合否を gates.G1 に記入する。' },
  G2: { title: '品揃え', need: `まだ握手していない候補が 0。載っている系列が ${NOAH_G2.listed.toLocaleString('en-US')} 以上。「動いた」が ${NOAH_G2.ran} 以上。`,
    todo: '審査者で /api/noah/intake?state=1 を開いて保存し、--state で渡す（数は自動で判定）。数を見てから gates.G2 に記入する。' },
  G3: { title: '守り', need: '`npm run verify` が通る（CI）。守りの試験が tests/ で動いている。本番の Worker から、内部向けのアドレスを指す名前へ届かない事を 1 回確かめた。',
    todo: '本番の Worker から内部向けの名前（例 localhost・10.0.0.1）へ届かない事を 1 回確かめて gates.G3 に記入する（spec-86 の 10.3）。' },
  G4: { title: '巡回', need: '72 時間、人が触らずに動いた。合図の成功が 99% 以上（閉じていた回・失敗・記録の無い分は成功に数えない）。同じ接続先への握手が 1 時間に 1 回を越えた記録が 0。',
    todo: '巡回を開けて 72 時間後に、Cloudflare の Workers Logs から noah-patrol-wake の記録を書き出して --wake-log で渡し、その間に配備・切り替え・鍵の変更・取り込みをしていない事を untouched に、合否を gates.G4 に記入する。' },
  G5: { title: '窓口', need: '`/noah/help#bot` に、名乗り・何を読むか・取り下げと報告の宛先がある。取り下げの操作で、一覧・検索・詳細から消え、握手が止まる事を本番で 1 回確かめた。',
    todo: '審査者の画面で 1 件を取り下げ、一覧・検索・詳細・直リンク・公開の API・つないでいる人の依頼から消える事を確かめ、受付番号・理由・担当・返答・再掲載の承認を withdrawals に、合否を gates.G5 に記入する。' },
  G6: { title: '止め方', need: '切り替えを閉じると、一覧が審査者だけになり、新しい依頼が受け付けられない事を、本番で 1 回確かめた。',
    todo: '本番で NOAH_ASK_FORM と NOAH_INTAKE_PUBLIC を閉じて配り直し、一覧が審査者だけ・新しい接続と依頼が 503・進んでいる依頼は最後まで進む事を確かめ、開け直した後の再送も見て gates.G6 に記入する。' },
  G7: { title: '本人の許可', need: 'D5〜D8（mvp-launch.md の 7 章。task 129 の D 番号とは別）が決まっている。', todo: '' },
};
const DECISIONS: Record<'D5' | 'D6' | 'D7', { topic: string; todo: string }> = {
  D5: { topic: 'Cloudflare の契約（巡回は Workers の有料の枠が前提）', todo: 'Cloudflare の Billing の画面で Workers Paid に入っているかを見て、decisions.D5 に記入する（無料の枠では巡回を開けない。D1 の書き込みは 1 日 10 万行まで）。' },
  D6: { topic: '巡回を起こす Worker の配備と、合図の鍵', todo: '巡回を起こす Worker を配ってよいかを決めて decisions.D6 に記入し、配った時は配備の ID と鍵を置いた事（値は書かない）を worker に記入する（services/noah-patrol-wake/README.md）。' },
  D7: { topic: '本番 D1 への migration', todo: '本番 D1 の __drizzle_migrations の最後の行と、Time Travel の復旧点を読んで d1 に記入し、当ててよいかを決めて decisions.D7 に記入する（途中で失敗した時は docs/noah/launch-record.md の 5 章）。' },
};

const jst = (ms: number) => {
  const d = new Date(ms + 9 * 3_600_000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} JST`;
};
const short = (sha: string) => sha.slice(0, 12);

export function noahLaunchRecord(facts: NoahLaunchFacts): NoahLaunchRecord {
  const warnings: string[] = [];
  const entriesSource = facts.entries ? `ノエルの記入（${facts.entries.source}）` : '';
  const entries = noahLaunchEntries(facts.entries?.json ?? null, warnings);
  const todo: string[] = [];
  const evidence = new Map(facts.repo.evidence.map((item) => [item.id, item]));
  const cite = (...ids: string[]) => ids.map((id) => {
    const item = evidence.get(id);
    if (!item) return `（${id} が見つからない）`;
    return item.line === null ? `${item.path}（「${item.title}」が見つからない）` : `${item.path}:${item.line}`;
  }).join('、');
  const missingEvidence = facts.repo.evidence.filter((item) => item.line === null);
  for (const item of missingEvidence) warnings.push(`出典の試験「${item.title}」が ${item.path} に見つかりません。記録の出典を直してください。`);
  const found = (...ids: string[]) => ids.every((id) => evidence.get(id)?.line != null);

  // --- 審査者の数（G2・G4 の同じ接続先・切り替えの今の値） ---
  const states = facts.states.map((state) => ({ ...state, launch: object(state.json) && object(state.json.launch) ? state.json.launch : null }));
  for (const state of states) if (!state.launch) warnings.push(`審査者の数（${state.source}）に、見張る数（launch）がありません。数えられない時は、もう一度読んでください。`);
  const latest = [...states].reverse().find((state) => state.launch && typeof state.launch.at === 'number') ?? null;
  // 見張る数が数えられなかった読み取りしか無い時も、その読み取りで「未」と、その理由を出す（「渡していない」と言わない）。
  const g2From = latest ?? states.at(-1) ?? null;
  const g2 = g2From ? noahG2(g2From.json) : null;

  // --- G4 ---
  const wake = facts.wake ? noahPatrolG4(facts.wake.log.records) : null;
  if (facts.wake && (facts.wake.log.unclassified || facts.wake.log.unreadable)) warnings.push(`合図の記録のうち、noah-wake の行が無い出来事 ${facts.wake.log.unclassified} 件・読めない行 ${facts.wake.log.unreadable} 件は、数えていません（成功に見せない）。`);
  const span = wake?.window ?? wake?.range ?? null;
  const readings = states.flatMap((state) => state.launch && typeof state.launch.at === 'number' && count(state.launch.hostsProbedTwice) !== null ? [{ at: state.launch.at, value: count(state.launch.hostsProbedTwice)! }] : []);
  const inside = span ? readings.filter((reading) => reading.at >= span.from && reading.at < span.to) : [];
  const sameHost: NoahLaunchRecord['g4']['sameHost'] = !span ? { result: 'unknown', readings, text: '合図の記録が無いので、見る範囲が決まりません。' }
    : !inside.length ? { result: 'unknown', readings, text: '見る範囲の中で読んだ「同じ接続先へ、1 時間に 2 回以上握手した数」がありません（直近 59 分だけを数える数なので、範囲の中で何回か読む）。' }
    : inside.some((reading) => reading.value > 0) ? { result: 'fail', readings, text: `範囲の中で ${inside.length} 回読み、0 でない時がありました。` }
    : { result: 'pass', readings, text: `範囲の中で ${inside.length} 回読み、全部 0（読んだ時の直近 59 分ずつ。範囲の全部を覆うには毎時読む）。` };

  // --- CI（G3） ---
  const verifyRuns = facts.ci ? facts.ci.runs.filter((run) => run.name === 'verify') : [];
  const otherSha = verifyRuns.filter((run) => run.headSha !== facts.repo.head);
  if (otherSha.length) warnings.push(`CI の結果のうち ${otherSha.length} 件は、この記録の SHA（${short(facts.repo.head)}）の物ではないので使いません。`);
  const ours = verifyRuns.filter((run) => run.headSha === facts.repo.head);
  const finished = ours.filter((run) => run.status === 'completed').sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)));
  const ci: NoahLaunchGate['auto'] = !facts.ci ? { result: 'unknown', text: `全体の verify: 未（${facts.ciPending ?? 'CI の結果を渡していない。--fetch-ci か --ci で渡す'}）`, source: null }
    : !ours.length ? { result: 'unknown', text: '全体の verify: 未（この SHA の verify の結果が無い）', source: facts.ci.source }
    : ours.some((run) => run.status !== 'completed') ? { result: 'unknown', text: '全体の verify: 未（まだ動いている）', source: facts.ci.source }
    : finished.at(-1)!.conclusion === 'success' ? { result: 'pass', text: `全体の verify: 通った（${finished.at(-1)!.completedAt ?? '時刻なし'}）`, source: facts.ci.source }
    : { result: 'fail', text: `全体の verify: 通らない（${finished.at(-1)!.conclusion ?? '結果なし'}）`, source: facts.ci.source };

  // --- G1〜G7 ---
  const gate = (id: Exclude<NoahGateId, 'G7'>, auto: NoahLaunchGate['auto'], autoOk: boolean): NoahLaunchGate => {
    const human = entries.gates[id] ?? null;
    const passed = autoOk && human?.result === 'pass';
    return { id, title: GATES[id].title, need: GATES[id].need, auto, human, passed, todo: passed ? null : GATES[id].todo };
  };
  const decided = (id: 'D5' | 'D6' | 'D7') => !!entries.decisions[id];
  const contact = facts.repo.contact;
  const g4Text = !wake ? '合図の記録を渡していない。' : wake.passed ? `合図: ${wake.window!.percent}%（${jst(wake.window!.from)}〜${jst(wake.window!.to)}、閉じていた 0 分）。同じ接続先: ${sameHost.text}` : `合図: ${wake.why} 同じ接続先: ${sameHost.text}`;
  const gates: NoahLaunchGate[] = [
    gate('G1', { result: 'none', text: '自動で確かめる物は無い（本番の実機だけ）。', source: null }, true),
    gate('G2', g2 ? { result: g2.result, text: `${g2.why}（握手していない ${g2.unchecked ?? '?'}・載っている ${g2.listed ?? '?'}・動いた ${g2.ran ?? '?'}）`, source: `審査者の数（${g2From!.source}、${g2.at === null ? '時刻なし' : jst(g2.at)}）` } : { result: 'unknown', text: '審査者の数を渡していない。', source: null }, g2?.result === 'pass'),
    gate('G3', { result: ci.result === 'pass' ? (found('g3.target', 'g3.internal', 'g3.form', 'g3.limits', 'g3.switches', 'g3.screenless') ? 'pass' : 'fail') : ci.result, text: `${ci.text}。守りの試験: ${cite('g3.target', 'g3.internal', 'g3.form', 'g3.limits', 'g3.switches', 'g3.screenless')}`, source: ci.source }, ci.result === 'pass' && found('g3.target', 'g3.internal', 'g3.form', 'g3.limits', 'g3.switches', 'g3.screenless')),
    gate('G4', { result: !wake ? 'unknown' : wake.passed && sameHost.result === 'pass' ? 'pass' : wake.passed ? sameHost.result : 'fail', text: g4Text, source: facts.wake ? `合図の記録（${facts.wake.source}）${inside.length ? `・審査者の数 ${inside.length} 回` : ''}` : null }, !!wake?.passed && sameHost.result === 'pass' && !!entries.untouched),
    gate('G5', { result: contact ? 'pass' : 'fail', text: contact ? `宛先は ${contact}。窓口の文の試験: ${cite('g5.notice')}` : '宛先が無い（節が出ない）。', source: contact ? 'lib/noah-bot-notice.ts の NOAH_REPORT_CONTACT' : null }, !!contact && found('g5.notice')),
    gate('G6', { result: found('g6.close', 'g6.flip', 'g6.resend', 'g6.stuck') ? 'pass' : 'unknown', text: `手元の試験（本番の確かめではない）: ${cite('g6.close', 'g6.flip', 'g6.resend', 'g6.stuck')}`, source: '試験のファイル（CI の verify で動く）' }, found('g6.close', 'g6.flip', 'g6.resend', 'g6.stuck')),
  ];
  const g7Passed = !!contact && decided('D5') && decided('D6') && decided('D7');
  gates.push({ id: 'G7', title: GATES.G7.title, need: GATES.G7.need, auto: { result: g7Passed ? 'pass' : contact ? 'unknown' : 'fail', text: contact ? `D8 は決まっている（${contact}。2026-11-21 の本人の決定）。D5〜D7: ${(['D5', 'D6', 'D7'] as const).map((id) => `${id} ${decided(id) ? '記入あり' : '未'}`).join('・')}` : 'D8 の宛先が無い。', source: 'lib/noah-bot-notice.ts・docs/noah/spec-97-launch-ops.md の 11.7' }, human: null, passed: g7Passed, todo: g7Passed ? null : `${(['D5', 'D6', 'D7'] as const).filter((id) => !decided(id)).join('・')} を決めて記入する（下の表）。` });
  if (wake?.passed && !entries.untouched) warnings.push('G4 の合図は通っていますが、人が触らなかった事（untouched）の記入がありません。');
  // G7 の残りは、下の D5〜D7 の行に 1 つずつ書く（同じ事を 2 回書かない）。
  for (const item of gates) if (item.todo && item.id !== 'G7') todo.push(`${item.id}（${item.title}）: ${item.todo}`);

  // --- 版と配備 ---
  const sites = entries.sites, worker = entries.worker;
  const turn = (what: string) => `${TURN}（${what}）`;
  const treeMatch = sites?.sourceTree ? (sites.sourceTree === facts.repo.tree ? '同じ（照合した）' : `違う（Sites ${short(sites.sourceTree)}・main ${short(facts.repo.tree)}）。公開しない`) : turn('Sites の source で git rev-parse HEAD^{tree}');
  if (sites?.sourceTree && sites.sourceTree !== facts.repo.tree) warnings.push('Sites の source の tree が、この記録の main の tree と違います（AGENTS.md の 8: 有効にする前に照合する）。');
  const versions: NoahLaunchRow[] = [
    { label: 'main の SHA', value: `${facts.repo.head}${facts.repo.main ? (facts.repo.main.same ? '（origin/main と同じ）' : `（origin/main は ${short(facts.repo.main.sha)}。違う）`) : '（origin/main と比べていない）'}`, source: 'git rev-parse HEAD' },
    { label: 'main の tree', value: facts.repo.tree, source: "git rev-parse 'HEAD^{tree}'" },
    { label: 'commit の時刻', value: facts.repo.committedAt ?? '—', source: 'git log -1 --format=%cI' },
    { label: 'Sites の版', value: sites?.version ?? turn('Sites の画面で、有効な版を読む'), source: sites?.version ? entriesSource : '—' },
    { label: 'Sites の source の commit', value: sites?.sourceSha ?? turn('Sites の画面で読む'), source: sites?.sourceSha ? entriesSource : '—' },
    { label: 'Sites と main の tree の照合', value: treeMatch, source: sites?.sourceTree ? `${entriesSource}・git` : '—' },
    { label: 'Sites の配備の ID', value: sites?.deploymentId ?? turn('Sites の画面で読む'), source: sites?.deploymentId ? entriesSource : '—' },
    { label: '巡回を起こす Worker の配備の ID', value: worker?.deploymentId ?? turn('配った時に wrangler の出力か Cloudflare の画面で読む'), source: worker?.deploymentId ? entriesSource : '—' },
    { label: '合図の鍵（NOAH_PATROL_WAKE_KEY）', value: worker?.keyPlaced === undefined || worker?.keyPlaced === null ? turn('置いたかだけを書く。値は書かない') : worker.keyPlaced ? '置いた（値は記録に書かない）' : '置いていない', source: worker?.keyPlaced === undefined || worker?.keyPlaced === null ? '—' : entriesSource },
  ];
  if (!sites?.version || !sites?.sourceTree || !sites?.deploymentId) todo.push('版: Sites の画面で、有効な版・source の commit と tree・配備の ID を読んで sites に記入する（tree は main と照合する。AGENTS.md の 8）。');

  // --- migration ---
  const journal = facts.repo.migrations, last = journal.at(-1) ?? null;
  const production = entries.d1?.lastCreatedAt ?? null;
  const at = production === null ? null : journal.findIndex((entry) => entry.when === production);
  if (production !== null && at === -1) warnings.push(`本番の __drizzle_migrations の created_at（${production}）が、journal に無い値です。記入か本番の台帳を確かめてください。`);
  const pending = production === null ? null : journal.filter((entry) => entry.when > production);
  const migrations: NoahLaunchRow[] = [
    { label: 'リポジトリの最後', value: last ? `${last.tag}（when ${last.when}、${journal.length} 本）` : '—', source: 'drizzle-main/meta/_journal.json' },
    { label: 'drizzle/ と drizzle-main/ の journal', value: facts.repo.mirrorsEqual ? '同じ' : '違う（統合の前に直す）', source: '2 つの _journal.json を比べた' },
    { label: '本番の最後', value: production === null ? turn('本番 D1 で SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1') : at !== null && at >= 0 ? `${journal[at].tag}（created_at ${production}）` : `created_at ${production}（journal に無い値）`, source: production === null ? '—' : `${entriesSource}・journal` },
    { label: '本番にまだ当たっていない物', value: pending === null ? TURN : pending.length ? pending.map((entry) => entry.tag).join('・') : '無い', source: pending === null ? '—' : '上の 2 行から計算' },
    { label: 'Time Travel の復旧点', value: entries.d1?.bookmark ?? turn('当てる前に wrangler d1 time-travel info で読む'), source: entries.d1?.bookmark ? entriesSource : '—' },
  ];
  if (production === null || !entries.d1?.bookmark) todo.push('migration: 本番 D1 の __drizzle_migrations の最後の created_at と、Time Travel の復旧点を読んで d1 に記入する（読むだけ。当てるのは D7 の後）。');

  // --- 切り替え ---
  const flagsNow = latest?.launch && object(latest.launch.flags) ? latest.launch.flags : null;
  const fromState: Record<string, unknown> = flagsNow ? { NOAH_PATROL_ENABLED: flagsNow.patrol, NOAH_INTAKE_PUBLIC: flagsNow.intakePublic, NOAH_ASK_FORM: flagsNow.askForm, NOAH_PROBE_L2: flagsNow.probeL2 } : {};
  const switches = facts.repo.switches.map((item) => {
    const written = entries.switches?.values[item.name];
    const seen = fromState[item.name];
    const production = written !== undefined ? written : typeof seen === 'boolean' ? (seen ? '開（true）' : '閉') : turn('Sites の環境変数の画面で読む');
    const source = written !== undefined ? `${entriesSource}${entries.switches?.readAt ? `、${entries.switches.readAt}` : ''}` : typeof seen === 'boolean' ? `審査者の数（${latest!.source}）の launch.flags` : '—';
    return { name: item.name, meaning: item.meaning, code: typeof item.open === 'boolean' ? (item.open ? '開' : '閉（値が true の時だけ開く）') : item.open, production, source: `${source}／既定: ${item.reader}` };
  });
  if (switches.some((item) => item.production.startsWith(TURN))) todo.push('切り替え: Sites の環境変数の画面で、表の切り替えの今の値を読んで switches.values に記入する（鍵の値は書かない）。');

  // --- D5〜D8 ---
  const decisions: NoahLaunchRecord['decisions'] = (['D5', 'D6', 'D7'] as const).map((id) => {
    const entry = entries.decisions[id];
    if (!entry) todo.push(`${id}（${DECISIONS[id].topic}）: ${DECISIONS[id].todo}`);
    return { id, topic: DECISIONS[id].topic, value: entry ? `${entry.answer}（${entry.by}、${entry.at}）` : TURN, source: entry ? entriesSource : '—', decided: !!entry };
  });
  decisions.push({ id: 'D8', topic: '取り下げ・報告の窓口の宛先', value: contact ? `${contact}（2026-11-21 に本人が決定）` : '無い', source: 'lib/noah-bot-notice.ts の NOAH_REPORT_CONTACT・docs/structure/07-decisions-from-minutes.md', decided: !!contact });

  // --- スマホの受入（監査の 2 番）と取り下げの記録（7 番） ---
  const p = entries.phone;
  const phone: NoahLaunchRow[] = p ? [
    { label: '端末・OS・ブラウザ', value: `${p.device}・${p.os}・${p.browser}`, source: entriesSource },
    { label: '通信の条件', value: p.network, source: entriesSource },
    { label: '止めた相手（止めた時の動きを見る Provider）', value: p.stoppedProvider, source: entriesSource },
    { label: '13 行の結果', value: `${p.passed}／${p.cases}（${p.at}、${p.by}）`, source: entriesSource },
  ] : [{ label: '端末・OS・ブラウザ・通信の条件・止めた相手・13 行の結果', value: TURN, source: '—' }];

  // --- 監査（チャット 215）の 1〜9 番 ---
  const audit: NoahLaunchRecord['audit'] = [
    { no: 1, topic: '公開の判定の記録', now: 'この 1 枚。埋めた値には出典を付け、本番の値は空けて「ノエルの番」と書く。', evidence: 'lib/noah-launch-record.ts・scripts/noah-launch-record.mjs' },
    { no: 2, topic: '本番のスマホの受入 13 ケース', now: p ? `記入あり（${p.passed}／${p.cases}）。` : `${TURN}。G1 の行と、下の「スマホの受入」の表。`, evidence: 'docs/noah/spec-90-phone-only-loop.md の 5 章' },
    { no: 3, topic: '外の Agent の登録申請（入力の不備・再送・重複・拒否）', now: '入力の不備・再送・重複は前からある試験が確かめている。拒否の時の状態の一致は試験を足した。', evidence: cite('a3.input', 'a3.fails', 'a3.files', 'a3.retry', 'a3.uploadRetry', 'a3.identity', 'a3.converge', 'a3.rejected') },
    { no: 4, topic: 'G2 の集計の固定', now: g2 ? `noahG2 で判定（${g2.result}）。` : 'noahG2 で判定する（審査者の数を渡す）。', evidence: `lib/noah-launch-record.ts の noahG2・${cite('g2.count')}` },
    { no: 5, topic: 'G3 の全体の verify', now: ci.text, evidence: ci.source ?? '—' },
    { no: 6, topic: 'G4 の数え方（200 の disabled を成功にしない）と 72 時間', now: wake ? (wake.passed ? '合図の記録で合格。' : `合図の記録で未合格: ${wake.why}`) : '数え方は作った。本番の記録は、巡回を開けた後。', evidence: `lib/noah-patrol-record.ts・services/noah-patrol-wake/worker.ts・${cite('g4.closed', 'g4.window', 'g4.worker')}` },
    { no: 7, topic: 'G5 の本番の取り下げ（既存の接続・直リンク・公開 API）と、受付番号・理由・担当・返答・再掲載の承認', now: entries.withdrawals.length ? `記入 ${entries.withdrawals.length} 件。` : `${TURN}。G5 の行と「取り下げの記録」の表。`, evidence: 'docs/noah/spec-97-launch-ops.md の 5 章' },
    { no: 8, topic: 'G6 の閉鎖・再開の境界（切り替えと同時の依頼・再送・滞留）', now: '手元の試験で確かめた。本番の 1 回は G6 の行。', evidence: cite('g6.close', 'g6.flip', 'g6.resend', 'g6.stuck') },
    { no: 9, topic: 'G7 の D5〜D7 の承認と本番の適用の記録、migration が途中で失敗した時の戻し方', now: `D5〜D7: ${(['D5', 'D6', 'D7'] as const).map((id) => `${id} ${decided(id) ? '記入あり' : '未'}`).join('・')}。戻し方の手順は docs/noah/launch-record.md の 5 章。`, evidence: cite('a9.launch4', 'a9.batch', 'a9.create', 'a9.alter', 'a9.sites') },
  ];
  return { generatedAt: facts.generatedAt, gates, versions, migrations, switches, decisions, phone, withdrawals: entries.withdrawals, g2, g4: { wake, sameHost, untouched: entries.untouched }, audit, todo, warnings };
}

// ---------------------------------------------------------------------------
// 1 枚の Markdown。
// ---------------------------------------------------------------------------

const cell = (value: string) => value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const RESULT: Record<string, string> = { pass: '通った', fail: '通らない', unknown: '未', none: '—' };

export function noahLaunchRecordMarkdown(record: NoahLaunchRecord): string {
  const lines: string[] = [];
  const table = (head: string[], rows: string[][]) => {
    lines.push(`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`);
    for (const row of rows) lines.push(`| ${row.map(cell).join(' | ')} |`);
    lines.push('');
  };
  const passed = record.gates.filter((gate) => gate.passed).length;
  lines.push('# Noah 公開の判定の記録', '');
  lines.push(`作った時刻: ${jst(record.generatedAt)}（\`npm run noah:launch:record\`）。合格した G: ${passed}／7。**${passed === 7 ? '全部の G が合格です。' : '公開の条件は、まだそろっていません。'}**`, '');
  lines.push('空欄は「ノエルの番」です。作り話で埋めていません。自動の確かめが通っても、ノエルの記入（承認）が無い G は合格にしません。使い方と数え方は docs/noah/launch-record.md。', '');
  lines.push('## 1. 判定（G1〜G7。docs/noah/mvp-launch.md の 8 章）', '');
  table(['#', '確かめる事', '自動の確かめ', '出典', '承認した人・時刻', '判定'], record.gates.map((gate) => [
    `${gate.id} ${gate.title}`, gate.need, `${RESULT[gate.auto.result]}: ${gate.auto.text}`, gate.auto.source ?? '—',
    gate.human ? `${gate.human.by}・${gate.human.at}（${RESULT[gate.human.result]}${gate.human.note ? `。${gate.human.note}` : ''}）` : gate.id === 'G7' ? '下の D5〜D8' : TURN,
    gate.passed ? '合格' : '未',
  ]));
  lines.push('## 2. 版と配備', '');
  table(['物', '値', '出典'], record.versions.map((row) => [row.label, row.value, row.source]));
  lines.push('## 3. migration', '');
  table(['物', '値', '出典'], record.migrations.map((row) => [row.label, row.value, row.source]));
  lines.push('## 4. 切り替え', '');
  table(['切り替え', '意味', 'コードの既定', '本番の値', '出典'], record.switches.map((row) => [`\`${row.name}\``, row.meaning, row.code, row.production, row.source]));
  lines.push('## 5. 本人の許可（G7。mvp-launch.md の 7 章の D5〜D8）', '');
  table(['#', '決める事', '決めた事', '出典'], record.decisions.map((row) => [row.id, row.topic, row.value, row.source]));
  lines.push('## 6. 巡回（G4）の数え方の結果', '');
  const wake = record.g4.wake;
  if (!wake) lines.push(`合図の記録を渡していません（${TURN}）。`, '');
  else {
    table(['物', '値'], [
      ['見た範囲', wake.range ? `${jst(wake.range.from)}〜${jst(wake.range.to)}（${wake.minutes.expected} 分）` : '—'],
      ['分ごとの結果', `成功 ${wake.minutes.ok}・閉じていた ${wake.minutes.closed}・失敗 ${wake.minutes.failed}・記録なし ${wake.minutes.missing}`],
      ['合図の成功（範囲の全部）', wake.percent === null ? '—' : `${wake.percent}%（閉じていた・失敗・記録なしは成功に数えない）`],
      ['72 時間の窓', wake.window ? `${jst(wake.window.from)}〜${jst(wake.window.to)}: 成功 ${wake.window.percent}%・閉じていた ${wake.window.closed} 分（${wake.window.passed ? '合格' : '未合格'}）` : '—'],
      ['いちばん長い、記録の無い時間・失敗の続いた時間・閉じていた回数', `${wake.longestSilenceMinutes} 分・${wake.longestFailedMinutes} 分・${wake.closedSpells} 回`],
      ['同じ接続先への握手', record.g4.sameHost.text],
      ['人が触らなかった事', record.g4.untouched ? `${record.g4.untouched.from}〜${record.g4.untouched.to}（${record.g4.untouched.by}、${record.g4.untouched.at}${record.g4.untouched.note ? `。${record.g4.untouched.note}` : ''}）` : TURN],
    ]);
  }
  lines.push('## 7. スマホの受入（G1・監査の 2 番）', '');
  table(['物', '値', '出典'], record.phone.map((row) => [row.label, row.value, row.source]));
  lines.push('## 8. 取り下げの記録（G5・監査の 7 番）', '');
  if (!record.withdrawals.length) lines.push(`記入はありません（${TURN}）。`, '');
  else table(['受付番号', '理由', '担当', '返答', '再掲載の承認', '時刻'], record.withdrawals.map((row) => [row.receipt, row.reason, row.handler, row.reply, row.relist, row.at]));
  lines.push('## 9. 監査（Codex チャット 215、2026-11-26）の 1〜9 番の今', '');
  table(['#', '項目', '今', '根拠'], record.audit.map((row) => [String(row.no), row.topic, row.now, row.evidence]));
  lines.push('## 10. ノエルの番（1 行ずつ）', '');
  if (!record.todo.length) lines.push('残っている物はありません。', '');
  else { record.todo.forEach((item, index) => lines.push(`${index + 1}. ${item}`)); lines.push(''); }
  if (record.warnings.length) {
    lines.push('## 11. 知らせ', '');
    for (const warning of record.warnings) lines.push(`- ${warning}`);
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
