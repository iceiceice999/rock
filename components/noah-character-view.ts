/**
 * キャラクターの画面（作業票 281 の 2.5）の、純な読み方。入口 GET /api/noah/characters の答えを、1 つずつ確かめて読む。
 * open が true でない答え・壊れた答えは null（画面は何も描かない）。
 */
export const NOAH_CHARACTERS_API = '/api/noah/characters';
const DAY_MS = 86_400_000;

export type NoahClosetCharacter = { id: string; name: string; rarity: 1 | 2 | 3; image: string; track: 'egg' | 'puzzle'; owned: boolean; stored: boolean };
/** つないだ事がある Agent。key は家族の鍵、name は読めない時 null。 */
export type NoahClosetAgent = { key: string; name: string | null };
export type NoahClosetOdds = { bannerId: string; name: string; rarities: { rarity: 1 | 2 | 3; count: number; rate: number }[]; characters: { characterId: string; rarity: 1 | 2 | 3; rate: number }[]; pityAt: number };
export type NoahCloset = {
  characters: NoahClosetCharacter[];
  worn: Record<string, string>;
  tickets: number;
  agents: NoahClosetAgent[];
  /** まだ受け取っていない券の数。 */
  gifts: number;
  /** 最後にたまごから出た物（通信が切れても、ここで結果を知れる）。 */
  lastDraw: { characterId: string; duplicate: boolean; at: number } | null;
  odds: NoahClosetOdds[];
  puzzle: { characterId: string; pieces: number; dayIndex: number; endsAt: number; completed: boolean; canDrawToday: boolean };
};

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= max;
const rarity = (value: unknown): value is 1 | 2 | 3 => value === 1 || value === 2 || value === 3;
const rate = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
const text = (value: unknown, max = 400) => typeof value === 'string' && value.length > 0 && value.length <= max;
/** 絵の場所は、自分の場所（/noah/characters/…）だけ。外の場所や、変な文字は使わない。 */
const image = (value: unknown) => typeof value === 'string' && /^\/noah\/characters\/[a-z0-9-]{1,80}\.(?:webp|png|svg)$/u.test(value);

/** 入口が受け取る Agent の鍵の形（lib/noah-character-api.ts の SLOT と同じ）。 */
const AGENT_KEY = /^[\x21-\x7e]{3,400}$/u;

export function readNoahCloset(body: unknown): NoahCloset | null {
  if (!object(body) || body.open !== true) return null;
  if (!Array.isArray(body.characters) || !object(body.worn) || !count(body.tickets) || !Array.isArray(body.odds) || !object(body.puzzle)) return null;
  const characters = body.characters.flatMap((item): NoahClosetCharacter[] => object(item) && text(item.id, 100) && text(item.name) && rarity(item.rarity)
    && (item.track === 'egg' || item.track === 'puzzle') && typeof item.owned === 'boolean'
    ? [{ id: item.id as string, name: item.name as string, rarity: item.rarity, image: image(item.image) ? item.image as string : '', track: item.track, owned: item.owned, stored: item.stored === true }]
    : []);
  const ids = new Set(characters.map(character => character.id));
  const worn = Object.fromEntries(Object.entries(body.worn).filter(([slot, id]) => text(slot, 406) && typeof id === 'string' && ids.has(id))) as Record<string, string>;
  const odds = body.odds.flatMap((item): NoahClosetOdds[] => {
    if (!object(item) || !text(item.bannerId, 100) || !text(item.name) || !Array.isArray(item.rarities) || !Array.isArray(item.characters) || !count(item.pityAt, 1000)) return [];
    const rarities = item.rarities.flatMap(row => object(row) && rarity(row.rarity) && count(row.count, 1000) && rate(row.rate) ? [{ rarity: row.rarity, count: row.count as number, rate: row.rate as number }] : []);
    const list = item.characters.flatMap(row => object(row) && typeof row.characterId === 'string' && ids.has(row.characterId) && rarity(row.rarity) && rate(row.rate)
      ? [{ characterId: row.characterId, rarity: row.rarity, rate: row.rate as number }] : []);
    return [{ bannerId: item.bannerId as string, name: item.name as string, rarities, characters: list, pityAt: item.pityAt as number }];
  });
  const agents = (Array.isArray(body.agents) ? body.agents : []).flatMap((item): NoahClosetAgent[] => object(item) && typeof item.key === 'string' && AGENT_KEY.test(item.key)
    ? [{ key: item.key, name: text(item.name) ? item.name as string : null }] : []);
  const last = body.lastDraw;
  const lastDraw = object(last) && typeof last.characterId === 'string' && ids.has(last.characterId) && typeof last.duplicate === 'boolean' && count(last.at, 8.64e15)
    ? { characterId: last.characterId, duplicate: last.duplicate, at: last.at as number } : null;
  const puzzle = body.puzzle;
  if (!text(puzzle.characterId, 100) || !ids.has(puzzle.characterId as string) || !count(puzzle.pieces, 511) || !count(puzzle.dayIndex, 400)
    || !count(puzzle.endsAt) || typeof puzzle.completed !== 'boolean' || typeof puzzle.canDrawToday !== 'boolean') return null;
  return {
    characters, worn, tickets: body.tickets as number, agents, gifts: count(body.gifts) ? body.gifts as number : 0, lastDraw, odds,
    puzzle: {
      characterId: puzzle.characterId as string, pieces: puzzle.pieces as number, dayIndex: puzzle.dayIndex as number,
      endsAt: puzzle.endsAt as number, completed: puzzle.completed, canDrawToday: puzzle.canDrawToday,
    },
  };
}

/**
 * 3 × 3 の箱。番号は 1〜9。持っているかと、絵の切り出しの位置（%）。
 * 絵は background-size: 300% で 3 倍に広げる。その時の位置 p% は「箱の幅 × 2 × p / 100」だけ絵をずらすので、
 * 列 c（0〜2）・行 r（0〜2）の切り出しは、ちょうど (50c)% (50r)%。ピース 1 が絵の左上、ピース 9 が右下。
 */
export function noahPuzzleTiles(pieces: number) {
  return Array.from({ length: 9 }, (_, index) => ({
    number: index + 1,
    held: (pieces & (1 << index)) !== 0,
    position: `${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%`,
  }));
}

/** 9 枚そろったか（そろった時は、切れ目の無い 1 枚の絵で出す）。入口が completed を返した時も、そろった形にする。 */
export const noahPuzzleWhole = (pieces: number, completed = false) => completed || (pieces & 0b111111111) === 0b111111111;

export const noahPuzzleHeld = (pieces: number) => noahPuzzleTiles(pieces).filter(tile => tile.held).length;

/** 期間の残りの日数（今日を入れる）。終わりの時刻を過ぎていれば 0。 */
export function noahPuzzleDaysLeft(endsAt: number, now: number) {
  return Math.max(0, Math.ceil((endsAt - now) / DAY_MS));
}

/** 割合を、画面に出す形（例 5%・1.25%）。小数は 2 桁まで、後ろの 0 は出さない。 */
export function noahOddsPercent(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(value);
}

/** 星の印（★の数）。 */
export const noahStars = (value: 1 | 2 | 3) => '★'.repeat(value);

export type NoahClosetNotice = { source: string; values?: Record<string, string | number> };

/**
 * 押した後に出す 1 行。name は日本語の元の名前（画面で訳す）。何も出さない時は null。
 * うその数は出さない: ニューロンは、入口が返した granted の数だけ。0 なら「増えませんでした」。一部だけ足せた時は、残りを足せなかった事も出す。
 * wasWorn は、しまう前に着ていたか。
 */
export function noahClosetNotice(action: string, status: number, result: unknown, names: ReadonlyMap<string, string>, wasWorn = false): NoahClosetNotice | null {
  const body = object(result) ? result : {};
  const granted = count(body.granted) ? body.granted as number : 0;
  const duplicate = (kind: 'ピース' | 'キャラクター'): NoahClosetNotice => granted > 0
    ? body.capped === true ? { source: `持っていた${kind}でした。ニューロン{granted}に変わりました。残りは足せませんでした。`, values: { granted } } : { source: `持っていた${kind}でした。ニューロン{granted}に変わりました。`, values: { granted } }
    : { source: `持っていた${kind}でした。今月の上限のため、ニューロンは増えませんでした。` };
  if (action === 'puzzle.draw') {
    if (status === 409 && body.error === 'already_drawn_today') return { source: '今日のピースは引きました。また明日。' };
    if (status !== 200) return { source: 'うまくいきませんでした。もう一度試してください。' };
    if (body.completed === true && typeof body.characterId === 'string') return { source: 'そろいました！ {name}を持てました。', values: { name: names.get(body.characterId) ?? '' } };
    if (body.duplicate === true) return duplicate('ピース');
    return count(body.piece, 8) ? { source: 'ピース{number}が出ました。', values: { number: (body.piece as number) + 1 } } : null;
  }
  if (action === 'egg.draw') {
    if (status === 409 && body.error === 'no_tickets') return { source: 'たまご券がありません。' };
    if (status !== 200) return { source: 'うまくいきませんでした。もう一度試してください。' };
    if (body.duplicate === true) return duplicate('キャラクター');
    return typeof body.characterId === 'string' && names.has(body.characterId) ? { source: '{name}が出ました！', values: { name: names.get(body.characterId)! } } : null;
  }
  if (action === 'store' && status === 200) return { source: wasWorn ? 'しまいました。着ていたので、外れました。' : 'しまいました。「しまった物」から戻せます。' };
  if (action === 'restore' && status === 200) return { source: '戻しました。' };
  if (action === 'tickets.claim') return status === 200 && granted > 0 ? { source: 'たまご券が{count}枚届きました。', values: { count: granted } } : null;
  if (action === 'wear' && status === 409 && body.error === 'stored') return { source: 'しまった物は、戻してから着せてください。' };
  return status === 200 ? null : { source: 'うまくいきませんでした。もう一度試してください。' };
}

// ---- その日の最初にホームを開いた時に、今日のピースを 1 回だけ自動で引く判断（W-noah-character-4）。1 日は UTC で、入口の「1 日 1 回」と同じ区切り。 ----
export const NOAH_DAILY_PIECE_ACTION = 'puzzle.draw';

/** 本人が今見ている（裏の tab・先読みではない）。 */
export const noahPageLooking = (page: { visibilityState?: string; prerendering?: boolean } | undefined) =>
  page?.visibilityState === 'visible' && page.prerendering !== true;

/** 引いてよいか。設定が閉じている時・サインインしていない時・読めない時は、view が null。 */
export const noahDailyPieceReady = (looking: boolean, view: { canDrawToday: boolean } | null) => looking && view?.canDrawToday === true;

/**
 * 自動で引く係。同じ日に何回呼んでも、引く要求は 1 回だけ（途中の時は、同じ答えを待つ）。
 * 断られた時（409 など）や失敗は、null で黙って終わる。見えていない時と、読めなかった時（view が null）は試した事にせず、次に見えた時にもう一度呼べる。
 */
export function createNoahDailyPiece<Result>(deps: {
  now: () => number;
  looking: () => boolean;
  readView: () => Promise<{ canDrawToday: boolean } | null>;
  draw: () => Promise<{ status: number; result: Result }>;
}) {
  let triedDay = '';
  let running: Promise<Result | null> | null = null;
  async function attempt() {
    try {
      const view = await deps.readView().catch(() => null);
      if (!view || !deps.looking()) { triedDay = ''; return null; }
      if (!noahDailyPieceReady(true, view)) return null;
      const answer = await deps.draw();
      return answer.status === 200 ? answer.result : null;
    } catch { return null; }
  }
  return (): Promise<Result | null> => {
    if (running) return running;
    const today = new Date(deps.now()).toISOString().slice(0, 10);
    if (!deps.looking() || triedDay === today) return Promise.resolve(null);
    triedDay = today;
    running = attempt().finally(() => { running = null; });
    return running;
  };
}
