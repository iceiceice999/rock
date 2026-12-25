// Shared types and small helpers of the letting-go screen (components/noah-letting-go*.tsx).
import { APP_NAME } from '@/toolkits/noah-letting-go/record.mjs';

export type Place = { label: string; kind: 'home' | 'cloud' | 'external'; folder: string };
export type Card = {
  name: string;
  doingNow: string[];
  livePlans: string[];
  people: string[];
  finished: string[];
  letGoExamples: string[];
  keepExamples: string[];
  updatedAt: string | null;
};
export type Item = {
  id: string;
  rel: string;
  rootName: string;
  name: string;
  ext: string;
  size: number;
  modifiedAt: string;
  lastOpenedAt: string | null;
  category: string;
  basis: string;
  what: string;
  evidence: string;
  reason: string;
  question: string;
  verdict: 'candidate' | 'unsure' | 'keep' | 'unread';
  /** Google に持ち主を確かめられない物。候補に出ても移さない。 */
  fixed: boolean;
  later: boolean;
  cloudOnly: boolean;
  readable: boolean;
};
export type Bundle = { rel: string; kind: string };
export type Batch = { root: string; batch: string; movedAt: string; count: number; askToEmpty: boolean; items: { id: string; rel: string }[]; /** Google ドライブのまとまり。日付のフォルダは無い。 */ drive?: boolean };
export type DoctorRow = { name: string; ok: boolean | null; detail: string };
/** 7B より小さいモデル。本人が選んだ時だけ使う（R-noah-letting-go-03）。 */
export type SmallModel = { tag: string; sizeGB: number; installed: boolean };
export type DoctorModel = {
  status: 'ready' | 'missing' | 'insufficient' | 'not-running';
  message: string | null;
  hint: string | null;
  compared: boolean;
  note: string | null;
  smaller: SmallModel[];
  usingSmaller: boolean;
  memoryTight: boolean;
  running: boolean;
  version: string | null;
  installed: string[];
  remote?: string[];
  use: string | null;
  recommend: string | null;
  better: string | null;
  sizeGB: number | null;
  vision: boolean;
};
/** Google ドライブの許可の状態（toolkits/noah-letting-go/drive.mjs の driveNotice）。canAsk は、許可を受け取る入口ができるまで false。 */
export type DriveNotice = {
  permission: 'none' | 'read' | 'write';
  next: 'read' | 'write' | null;
  why: string | null;
  canAsk: boolean;
  message: string;
  status?: string;
  waiting?: number;
  needsFolder?: string[];
};
export type Counts = Record<'let-go' | 'unsure' | 'keep' | 'protect' | 'unjudged', number>;
export type Thing = {
  thingId: string;
  at: string;
  what: string;
  category: string;
  reason: string;
  answer: string;
  done: string | null;
  thumbBase64?: string | null;
};
export type ToolResult = {
  status: string;
  writes: string;
  message?: string;
  places?: Place[];
  profile?: Card;
  jobId?: string;
  model?: string | DoctorModel | null;
  vision?: boolean;
  done?: number;
  total?: number;
  counts?: Counts;
  perHour?: number | null;
  items?: Item[];
  next?: number;
  more?: boolean;
  reportId?: string;
  bundles?: Bundle[];
  bundleCount?: number;
  cloudOnlyCount?: number;
  cloudOnlyBytes?: number;
  features?: { things?: boolean };
  recommend?: string | null;
  sizeGB?: number | null;
  smaller?: SmallModel[];
  drive?: DriveNotice;
  item?: Item;
  rows?: DoctorRow[];
  mime?: string;
  dataBase64?: string;
  moved?: { id: string }[];
  skipped?: { id: string; rel?: string; reason: string }[];
  batches?: Batch[];
  restored?: { id: string }[];
  farewell?: string[];
  thingId?: string;
  what?: string;
  ask?: string;
  category?: string;
  reason?: string;
  question?: string;
  thing?: Thing;
  things?: Thing[];
};
/** Calls one tool of the agent on this PC (prepare + execute). Reading tools run on one click. */
export type Call = (tool: string, args: Record<string, unknown>) => Promise<ToolResult>;

export function readResult(value: unknown): ToolResult {
  const structured = (value as { structuredContent?: unknown } | null)?.structuredContent;
  if (!structured || typeof structured !== 'object' || Array.isArray(structured) || typeof (structured as ToolResult).status !== 'string')
    throw new Error(`${APP_NAME}から、読める答えが返りませんでした。`);
  return structured as ToolResult;
}

export function messageOf(error: unknown) {
  const text = error instanceof Error ? error.message : '';
  // The connector's guard refuses words that look like a phone or card number.
  if (/SENSITIVE_DATA_BLOCKED/.test(text)) return '電話番号やカードの番号に見える数字は、PC へ送れません。メモから数字を消して、もう一度押してください。';
  return text || '操作を完了できませんでした。';
}

export function lines(text: string) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function day(value: string | null | undefined) {
  return value ? value.slice(0, 10) : '—';
}

/** Days since an ISO date, or null. */
export function daysSince(value: string | null | undefined, now = Date.now()) {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? Math.floor((now - time) / 86_400_000) : null;
}

/**
 * One connector call at a time. The connector re-reads the tool list on every
 * prepare, and a second call at the same moment makes the first one fail
 * (409 observation_superseded) and drops the connection. Small pictures wait
 * until no other call is waiting, so the person's own actions go first.
 */
export function createCallQueue() {
  const urgent: (() => void)[] = [];
  const later: (() => void)[] = [];
  let running = false;
  const next = () => {
    if (running) return;
    const start = urgent.shift() ?? later.shift();
    if (!start) return;
    running = true;
    start();
  };
  return function run<T>(task: () => Promise<T>, { background = false } = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      (background ? later : urgent).push(() => {
        task()
          .then(resolve, reject)
          .finally(() => {
            running = false;
            next();
          });
      });
      next();
    });
  };
}

/** 始める画面に出す文（W-noah-letting-go-7）。 */
export const ON_THIS_MAC = '中身は、この Mac の中だけで読みます。外の会社の AI は、その会社の機械の中で動くので、使うと中身を送る事になります。だから使いません。';

/** Google ドライブの許可の状態と、次の許可を何に使うか（R-noah-letting-go-10）。 */
export function driveText({ message, next, why }: DriveNotice) {
  return why && !message.includes(why) ? `${message}${next === 'write' ? '書く' : '読む'}許可は、${why}。` : message;
}

/** Google ドライブの中のフォルダか。Mac の側の isGoogleDrivePath（drive.mjs）と同じ場所を、画面が知る書き方（~/）でも見る。 */
export function inGoogleDrive(folder: string) {
  const path = folder.normalize('NFC');
  return (
    /\/Library\/CloudStorage\/GoogleDrive-[^/]+(\/|$)/.test(path) ||
    /^\/Volumes\/GoogleDrive(-[^/]+)?(\/|$)/.test(path) ||
    /^(~|\/Users\/[^/]+)\/(My Drive|マイドライブ|Google Drive|Google ドライブ)( ?\([^/)]*\))?(\/|$)/.test(path)
  );
}

/** 選んだフォルダのうち、Google ドライブだけにある名前（Item の rootName と比べる）。ほかの場所にも同じ名前がある時は入れない。 */
export function driveRootNames(folders: string[]) {
  const nameOf = (folder: string) => folder.normalize('NFC').split('/').filter(Boolean).pop() ?? '';
  const others = new Set(folders.filter((folder) => !inGoogleDrive(folder)).map(nameOf));
  return folders.filter(inGoogleDrive).map(nameOf).filter((name) => !others.has(name));
}

/** 件数と一緒に見せる大きさ（雲の上だけにある物を、落とすか決めるため）。 */
export function sizeText(bytes: number) {
  if (bytes >= 1e9) return `約 ${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `約 ${Math.round(bytes / 1e6)} MB`;
  return `約 ${Math.max(1, Math.round(bytes / 1e3))} KB`;
}
