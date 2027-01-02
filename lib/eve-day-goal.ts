/** 「候補を一つ選ぶ」までを扱う。予定の登録、相手の同意、権限を表す状態は持たない。 */
export type DayKind = 'meeting' | 'focus';
export type Window = readonly [number, number];
type Request = { kind: DayKind; date: string; minutes: number };
type Facts = { mine: Window[]; peer: Window[]; busy: Window[] };
type Snapshot = Request & Facts & { version: number; picked: Window | null };
export type DayGoal = Snapshot & { history: Snapshot[] };
export type DayResult =
  | { state: 'missing'; source: 'mine' | 'peer' }
  | { state: 'expired' | 'conflict' }
  | { state: 'candidate' | 'picked'; slot: Window; mine: Window; peer: Window | null };

export function localDay(now: Date, offset = 0): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

const valid = (w: Window) => Array.isArray(w) && w.length === 2 && w.every(Number.isInteger)
  && w[0] >= 0 && w[1] <= 1440 && w[0] < w[1];
const overlaps = (a: Window, b: Window) => a[0] < b[1] && b[0] < a[1];
const contains = (outer: Window, inner: Window) => outer[0] <= inner[0] && outer[1] >= inner[1];
const same = (a: Window | null, b: Window) => a?.[0] === b[0] && a[1] === b[1];

export function showTime(minute: number): string {
  return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
}

export function showWindow(w: Window): string {
  return showTime(w[0]) + '–' + showTime(w[1]);
}

/** 無効な区間だけを捨てると誤った候補が出る。変更一件を全体で検証する。 */
export function readWindows(input: string): Window[] {
  const text = input.normalize('NFKC').trim();
  if (!text) return [];
  if (text.length > 500) throw Error('一度に入力できるのは500文字までです。');
  const parts = text.replace(/\s*[-~〜–ー−]\s*/gu, '-').split(/[ ,、\n]+/u);
  if (parts.length > 24) throw Error('時間帯は24件まで入力できます。');
  const ranges = parts.map((part): Window => {
    const m = /^(\d{1,2}):([0-5]\d)-(\d{1,2}):([0-5]\d)$/u.exec(part);
    if (m) {
      const w: Window = [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])];
      if (valid(w)) return w;
    }
    throw Error('同じ日の空き時間を 10:00-11:30 の形で入力してください。');
  });
  return ranges.sort((a,b) => a[0] - b[0]).reduce<Window[]>((all,w) => {
    const last = all.at(-1);
    if (last && w[0] <= last[1]) all[all.length - 1] = [last[0], Math.max(w[1], last[1])];
    else all.push(w);
    return all;
  }, []);
}

export function startDayGoal(request: Request): DayGoal {
  const { kind, date, minutes } = request;
  if ((kind !== 'meeting' && kind !== 'focus') || !/^\d{4}-\d{2}-\d{2}$/u.test(date)
    || localDay(new Date(date + 'T12:00:00')) !== date || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
    throw Error('日付と所要時間を確認してください。');
  return { kind, date, minutes, version: 1, mine: [], peer: [], busy: [], picked: null, history: [] };
}

/** 目的・日付・長さの変更は本人の操作でだけ行う。別の日に前日の情報を流用しない。 */
export function reviseDayGoal(goal: DayGoal, next: Request): DayGoal {
  const fresh = startDayGoal(next);
  if (goal.kind === next.kind && goal.date === next.date && goal.minutes === next.minutes) return goal;
  const { history, ...snapshot } = goal;
  if (goal.date === next.date) {
    fresh.mine = goal.mine;
    if (next.kind === goal.kind) {
      fresh.peer = goal.peer;
      fresh.busy = goal.busy;
    }
  }
  return { ...fresh, version: goal.version + 1, history: [...history, snapshot].slice(-5) };
}

export function updateAvailability(goal: DayGoal, who: 'mine' | 'peer' | 'busy', text: string): DayGoal {
  if (who === 'peer' && goal.kind !== 'meeting') throw Error('相手を含まない目的です。');
  const ranges = readWindows(text);
  if (JSON.stringify(goal[who]) === JSON.stringify(ranges)) return goal;
  return { ...goal, [who]: ranges, picked: null };
}

function firstMinute(date: string, now: Date): number {
  const today = localDay(now);
  if (today !== date) return today < date ? 0 : 1440;
  return now.getHours() * 60 + now.getMinutes() + (now.getSeconds() || now.getMilliseconds() ? 1 : 0);
}

/** 候補生成とは別に、入力された両者の時間帯・所要時間・除外・時計を照合する。 */
export function checkDaySlot(goal: DayGoal, slot: Window, now: Date) {
  if (!valid(slot) || slot[1] - slot[0] !== goal.minutes || slot[0] < firstMinute(goal.date, now)
      || goal.busy.some(other => overlaps(other, slot))) return null;
  const mine = goal.mine.find(w => contains(w, slot));
  const peer = goal.kind === 'meeting' ? goal.peer.find(w => contains(w, slot)) : null;
  if (!mine || (goal.kind === 'meeting' && !peer)) return null;
  return { mine, peer: peer ?? null };
}

export function dayResult(goal: DayGoal, now: Date): DayResult {
  const earliest = firstMinute(goal.date, now);
  if (earliest + goal.minutes > 1440) return { state: 'expired' };
  if (!goal.mine.length) return { state: 'missing', source: 'mine' };
  if (goal.kind === 'meeting' && !goal.peer.length) return { state: 'missing', source: 'peer' };
  for (const a of goal.mine) {
    for (const b of goal.kind === 'meeting' ? goal.peer : [a]) {
      let start = Math.max(earliest, a[0], b[0]);
      const end = Math.min(a[1], b[1]);
      for (const [from, to] of goal.busy) {
        if (from >= start + goal.minutes) break;
        start = Math.max(start, to);
      }
      if (start + goal.minutes > end) continue;
      const slot: Window = [start, start + goal.minutes];
      const proof = checkDaySlot(goal, slot, now);
      if (proof) return { state: same(goal.picked, slot) ? 'picked' : 'candidate', slot, ...proof };
    }
  }
  return { state: 'conflict' };
}

/** 古い画面の候補を受け入れたり、新しい候補へ無断で差し替えたりしない。 */
export function decideDaySlot(goal: DayGoal, shown: Window, action: 'pick' | 'exclude', now: Date): DayGoal {
  const current = dayResult(goal, now);
  if (!('slot' in current) || !same(current.slot, shown)) throw Error('空き時間が変わりました。新しい候補を確認してください。');
  if (action === 'pick') return { ...goal, picked: shown };
  return updateAvailability(goal, 'busy', [...goal.busy, shown].map(showWindow).join(' '));
}

/** 入力した原文は再開データにしない。本人が保存した時点の数値・種別と、直近の版だけ。 */
function decodeSnapshot(value: unknown): Snapshot {
  if (!value || typeof value !== 'object') throw Error('記録の形式を確認できません。');
  const s = value as Snapshot;
  const clean = startDayGoal(s);
  if (!Number.isSafeInteger(s.version) || s.version < 1) throw Error('版が不明です。');
  for (const key of ['mine','peer','busy'] as const) {
    const ranges = s[key];
    if (!Array.isArray(ranges) || ranges.length > 24 || !ranges.every(valid)
      || (key === 'peer' && clean.kind === 'focus' && ranges.length)) throw Error('無効な時間帯です。');
    clean[key] = readWindows(ranges.map(showWindow).join(' '));
  }
  const { kind, date, minutes, mine, peer, busy } = clean;
  // 復帰データは提案の材料に限定し、確定の権限にしない。
  return { kind, date, minutes, mine, peer, busy, version: s.version, picked: null };
}

export function packDayGoal(goal: DayGoal, now: Date): string {
  return JSON.stringify({
    schema: 'eve-day/1', day: localDay(now), zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    current: decodeSnapshot(goal), history: goal.history.map(decodeSnapshot),
  });
}

export function unpackDayGoal(raw: string, now: Date): DayGoal | null {
  try {
    if (raw.length > 12000) return null;
    const data = JSON.parse(raw);
    if (data?.schema !== 'eve-day/1' || data.day !== localDay(now)
      || data.zone !== Intl.DateTimeFormat().resolvedOptions().timeZone
      || !Array.isArray(data.history) || data.history.length > 5) return null;
    const current = decodeSnapshot(data.current);
    const history: Snapshot[] = data.history.map(decodeSnapshot);
    if (history.some((h, i) => h.version !== current.version - history.length + i)) return null;
    return { ...current, history };
  } catch { return null; }
}

/** 文は入口を提案するためだけに読む。日付・長さが曖昧なら推測で決めない。 */
export function suggestDayGoal(raw: string, now: Date): Request | null {
  const text = raw.normalize('NFKC').trim();
  if (text.length > 200 || /[「」『』？?]|例文|取消|取り消|やめ|しない|不要|送信|予約|登録|メール|招待|連絡|明後日|来週|毎日|日後|以降|以前|午前|午後|\d時|\d:|\d月|\d日/u.test(text)) return null;
  // 追加の条件や別の依頼を黙って落とさない。解釈できない文は通常の相談に残す。
  const verb = /(?:決めたい|決めて|探して|探したい|見つけて|取りたい|確保したい|作りたい|空けたい|ほしい)[。!]?$/u;
  if (!verb.test(text)) return null;
  const rest = text.replace(verb, '').replace(/今日中に|今日|明日|打ち合わせ|打合せ|会議|面談|ミーティング|集中|作業|読書|勉強|運動|散歩|ひとり|一人|二人|2人|時間帯|時間|候補|空き|予定|日時|日程|枠|だけ|取れる|できる|する|ひとつ|一つ|1つ|[0-9]+分|[、 はのがにをでと]/gu, '');
  if (rest) return null;
  const times = [...text.matchAll(/(\d+)\s*分/gu)];
  const days = text.replace(/^今日中に[、 ]?/u, '').match(/今日|明日/gu);
  if (days?.length !== 1 || times.length !== 1 || /時間半|\d\s*時間|[.−-]\d|未満|以上|以内/u.test(text)) return null;
  const minutes = Number(times[0][1]);
  if (minutes < 1 || minutes > 1440) return null;
  const meeting = /会議|打ち合わせ|打合せ|面談|ミーティング|二人|2人/u.test(text);
  const focus = /集中|作業|読書|運動|勉強|ひとり|一人|散歩/u.test(text);
  if (meeting === focus) return null;
  return { kind: meeting ? 'meeting' : 'focus', date: localDay(now, days[0] === '明日' ? 1 : 0), minutes };
}

/** 既存の一回の仕事と同じ受入条件を、画面と試験が共有する。 */
export function dayContract(goal: DayGoal): import('./eve-goal-contract.ts').EveGoal {
  const shared = goal.kind === 'meeting';
  return {
    goal: goal.date + ' に' + (shared ? '二人で話せる' : '集中できる') + goal.minutes + '分を一つ選ぶ',
    trigger: { kind: 'once' },
    inputs: shared ? ['自分の空き時間', '相手の空き時間'] : ['自分の空き時間'],
    outputs: ['開始と終了の時刻', '照合した時間帯'],
    acceptance: [shared ? '二人の空き時間に収まる' : '自分の空き時間に収まる', '必要な長さがあり、埋まった時間と重ならない', '本人が候補を選ぶ'],
    end: { achieved: true, ownerStop: true, until: null, runs: 1 },
    dailyRuns: 1,
  };
}
