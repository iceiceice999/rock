/**
 * キャラクターの入口 GET・POST /api/noah/characters（作業票 281。設計: docs/noah/pass-cabin-ark-20261213.md の 9 章）。
 *
 * - 開くのは NOAH_CHARACTERS=on の時だけ。閉じている時、GET は { open: false }、POST は 404。
 * - 乱数は、入口で 1 回だけ作り、数として純関数（noahEggDraw・noahPuzzleDraw）に渡す。
 * - たまごの代は、今は「たまご券」だけ。円で払う道は、口（paid_with = 'yen'）だけで、閉じている。
 * - たまごから、パズルのキャラクターは出ない（lib/noah-egg.ts）。お金や券で、ピースを集める道は無い。
 * - かぶりは、ニューロンに変わる。足す道は、トラのゲームのごほうびと同じ（lib/noah-tiger-reward.ts のコイン 1 枚 = 1 日の枠の 1%）。
 */
import catalog from '../data/noah-characters.json' with { type: 'json' };
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NOAH_FREE_CLOUD_LIMITS } from './noah-cloud-contract.ts';
import { NOAH_EGG_DUPLICATE_COINS, noahEggDraw, noahEggOdds, type NoahBanner, type NoahCharacter } from './noah-egg.ts';
import { noahCharacterDrawable, noahCharacterListed } from './noah-character-license.ts';
import { createNoahCharacterStore } from './noah-character-store.ts';
import {
  NOAH_PUZZLE_DUPLICATE_COINS, NOAH_PUZZLE_FULL, NOAH_PUZZLE_PIECES, noahPuzzleDay, noahPuzzleDraw, noahPuzzleFor, noahPuzzlePeriod,
} from './noah-puzzle.ts';

export const NOAH_CHARACTERS = catalog.characters as NoahCharacter[];
export const NOAH_BANNERS = catalog.banners as NoahBanner[];
export const NOAH_PUZZLE_ORDER = catalog.puzzles.order as string[];
/** トラのゲームのコイン 1 枚のニューロン（1 日の枠の 1%）。 */
export const NOAH_COIN_NEURONS = Math.floor(NOAH_FREE_CLOUD_LIMITS.ownerDailyNeurons / 100);

export type NoahCharacterGrant = (owner: string, run: string, coins: number) => Promise<{ granted: number }>;
export type NoahCharacterDependencies = {
  /** 開いている時だけ渡す。閉じている時は null（DB に触らない）。 */
  db: D1Database | null; now: () => number; uuid?: () => string;
  /** 0 以上 1 未満の数を返す。入口の中で、1 回の要求につき 1 回だけ呼ぶ。 */
  rand: () => number;
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  reviewers: readonly string[];
  /** ニューロンを足す（トラのゲームのごほうびと同じ道）。足せた分だけを返す。使えない時は granted 0。 */
  grantNeurons: NoahCharacterGrant;
  /** eSIM を始めた時の券を配るか（NOAH_CHARACTER_ESIM_TICKET=on の時だけ true）。無ければ閉。開ける前の条件は docs/services/noah-characters.md。 */
  esimTicket?: boolean;
  /** eSIM を始めているか。無い・読めない時は、eSIM の券を配らない。 */
  hasEsim?: (owner: string) => Promise<boolean>;
  characters?: NoahCharacter[]; banners?: NoahBanner[]; puzzleOrder?: string[];
};

const HEADERS = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });
/** 着せる所。agent: の後は、Agent の家族の鍵（noah_intake_families.id。3〜400 字。'mcp-registry:ac.mizan/registry' や 'bulk:ns@host' の形）。空白と制御文字は入れない。 */
const SLOT = /^(?:companion|agent:[\x21-\x7e]{3,400})$/u;
const ID = /^[a-z0-9][a-z0-9-]{0,80}$/u;
/** 券の配りの番号（理由ごと）。gift: は自動で届く券、forecast-prize: は予測の賞（lib/noah-forecast-prize-api.ts）の番号なので、手の配りには使わせない。 */
const REF = /^(?!gift:|forecast-prize:)[a-z0-9][a-z0-9:._-]{2,119}$/u;
/** 自動で届く券。理由ごとに 1 人 1 回・1 枚ずつ（候補）。esim は、esimTicket が開いている時だけ届く（既定は閉）。 */
export const NOAH_TICKET_GIFTS = Object.freeze({ open: 'gift:first-open', result: 'gift:first-result', esim: 'gift:esim-start' });
export const NOAH_TICKET_GIFT_COUNT = 1;

export function createNoahCharacterApi(deps: NoahCharacterDependencies) {
  // 許諾の記録が無い、外の権利元の物は、載せない。
  const characters = (deps.characters ?? NOAH_CHARACTERS).filter(noahCharacterListed);
  const banners = deps.banners ?? NOAH_BANNERS;
  // パズルに回すのは、track が puzzle の物だけ（データを間違えても、たまごの物をパズルに混ぜない）。
  const puzzleIds = new Set(characters.filter((character) => character.track === 'puzzle').map((character) => character.id));
  const order = (deps.puzzleOrder ?? NOAH_PUZZLE_ORDER).filter((id) => puzzleIds.has(id));
  // 閉じている時は、DB に触らない（db は開いている時だけ渡される）。
  const store = createNoahCharacterStore(deps.db as D1Database);
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const byId = new Map(characters.map((character) => [character.id, character]));

  async function grant(owner: string, run: string, coins: number) {
    let granted = 0;
    try { granted = (await deps.grantNeurons(owner, run, coins)).granted; } catch { granted = 0; }
    return { granted, capped: granted < coins * NOAH_COIN_NEURONS };
  }

  /** 今、新しく引ける物だけ（許諾の期限が切れた物は、たまごから出さず、割合の表にも出さない）。 */
  const drawable = (at: number) => characters.filter((character) => noahCharacterDrawable(character, at));
  /** 期間のキャラクター。許諾が期間の終わりまで続かない物は、次の物にする（途中で絵が変わらない）。 */
  const readyPuzzle = (period: { index: number; endsAt: number }) => {
    const ready = (id: string) => noahCharacterDrawable(byId.get(id)!, period.endsAt - 1);
    for (let step = 0; step < order.length; step++) {
      const id = noahPuzzleFor(period.index + step, order);
      if (ready(id)) return id;
    }
    return null;
  };
  /** 引ける物が 1 つも無い期間は、ここで止まる。 */
  const puzzleFor = (period: { index: number; endsAt: number }) => readyPuzzle(period) ?? noahPuzzleFor(period.index, []);

  /** まだ届いていない券。表が無い・読めない時は、無しとする（キャラクターの画面は止めない）。 */
  async function gifts(owner: string) {
    const check = async (value: Promise<boolean> | undefined) => { try { return await value === true; } catch { return false; } };
    try {
      const granted = await store.grantedRefs(owner, Object.values(NOAH_TICKET_GIFTS));
      const [result, esim] = await Promise.all([
        granted.has(NOAH_TICKET_GIFTS.result) ? false : check(store.hasResult(owner)),
        // 閉じている間は、eSIM を読まず、印も書かない（後で開けた時に、1 回だけ届く）。
        deps.esimTicket !== true || granted.has(NOAH_TICKET_GIFTS.esim) ? false : check(deps.hasEsim?.(owner)),
      ]);
      return [...(granted.has(NOAH_TICKET_GIFTS.open) ? [] : [NOAH_TICKET_GIFTS.open]), ...(result ? [NOAH_TICKET_GIFTS.result] : []), ...(esim ? [NOAH_TICKET_GIFTS.esim] : [])];
    } catch { return []; }
  }

  /** どの画面でも使う、軽い答え: 着せた姿と、今日のピースを引けるか。本人の分だけ。 */
  async function wornView(owner: string, at: number) {
    const period = noahPuzzlePeriod(at);
    const puzzle = readyPuzzle(period); // 無い期間でも、着せた姿は返す。
    const [worn, owned, row] = await Promise.all([store.worn(owner), store.owned(owner), store.puzzle(owner, period.index)]);
    return {
      open: true,
      worn: Object.fromEntries(Object.entries(worn).flatMap(([slot, id]) => {
        const look = byId.get(id);
        return look ? [[slot, { id: look.id, name: look.name, image: look.image, holder: look.holder }]] : [];
      })),
      canDrawToday: puzzle !== null && (row?.pieces ?? 0) !== NOAH_PUZZLE_FULL && !owned.has(puzzle) && row?.last_day !== noahPuzzleDay(at),
    };
  }

  async function view(owner: string, at: number) {
    const period = noahPuzzlePeriod(at);
    const characterId = puzzleFor(period);
    const [owned, stored, worn, tickets, row, last, agents, waiting] = await Promise.all([
      store.owned(owner), store.stored(owner), store.worn(owner), store.tickets(owner), store.puzzle(owner, period.index),
      store.lastDraw(owner), store.connectedAgents(owner), gifts(owner),
    ]);
    const pieces = row?.pieces ?? 0;
    const alreadyOwned = owned.has(characterId);
    return {
      open: true,
      characters: characters.map((character) => ({
        id: character.id, name: character.name, rarity: character.rarity, image: character.image, track: character.track,
        holder: character.holder, owned: owned.has(character.id), stored: stored.has(character.id),
      })),
      worn, tickets, agents, gifts: waiting.length,
      lastDraw: last && byId.has(last.character_id) ? { characterId: last.character_id, duplicate: last.duplicate === 1, at: last.created_at } : null,
      odds: banners.map((banner) => ({ bannerId: banner.id, name: banner.name, ...noahEggOdds(banner, drawable(at)) })),
      puzzle: {
        characterId, pieces, pieceCount: NOAH_PUZZLE_PIECES, dayIndex: period.dayIndex, endsAt: period.endsAt,
        completed: pieces === NOAH_PUZZLE_FULL || alreadyOwned,
        canDrawToday: pieces !== NOAH_PUZZLE_FULL && !alreadyOwned && row?.last_day !== noahPuzzleDay(at),
      },
    };
  }

  async function puzzleDraw(owner: string, at: number, rand: number) {
    const period = noahPuzzlePeriod(at);
    const characterId = puzzleFor(period);
    const day = noahPuzzleDay(at);
    const row = await store.puzzle(owner, period.index);
    if ((await store.owned(owner)).has(characterId)) return json({ error: 'already_owned' }, 409);
    if (row?.last_day === day) return json({ error: 'already_drawn_today' }, 409);
    const before = row?.pieces ?? 0;
    if (before === NOAH_PUZZLE_FULL) return json({ error: 'already_owned' }, 409);
    const draw = noahPuzzleDraw({ pieces: before, dayIndex: period.dayIndex, rand });
    const saved = await store.savePuzzlePiece({
      owner, period: period.index, characterId, before, pieces: draw.pieces, duplicate: draw.duplicate, day, completed: draw.completed, now: at,
    });
    if (!saved) return json({ error: 'already_drawn_today' }, 409);
    const neurons = draw.duplicate ? await grant(owner, `puzzle:${period.index}:${day}`, NOAH_PUZZLE_DUPLICATE_COINS) : { granted: 0, capped: false };
    return json({ piece: draw.piece, duplicate: draw.duplicate, pieces: draw.pieces, completed: draw.completed, characterId, name: byId.get(characterId)!.name, ...neurons });
  }

  async function eggDraw(owner: string, at: number, rand: number, input: Record<string, unknown>) {
    const bannerId = typeof input.bannerId === 'string' ? input.bannerId : banners[0]?.id;
    const banner = banners.find((candidate) => candidate.id === bannerId);
    if (!banner) return json({ error: 'invalid_banner' }, 400);
    const [tickets, owned, misses] = await Promise.all([store.tickets(owner), store.owned(owner), store.misses(owner, banner.id)]);
    if (tickets < 1) return json({ error: 'no_tickets' }, 409);
    const draw = noahEggDraw({ banner, characters: drawable(at), owned, misses, rand });
    const id = uuid();
    const written = await store.hatchEgg({
      id, owner, banner: banner.id, characterId: draw.characterId, rarity: draw.rarity, duplicate: draw.duplicate,
      missesBefore: misses, nextMisses: draw.nextMisses, now: at,
    });
    if (!written) return json({ error: 'retry' }, 409);
    const neurons = draw.duplicate ? await grant(owner, `egg:${id}`, NOAH_EGG_DUPLICATE_COINS) : { granted: 0, capped: false };
    const character = byId.get(draw.characterId)!;
    return json({
      characterId: draw.characterId, name: character.name, rarity: draw.rarity, duplicate: draw.duplicate,
      tickets: tickets - 1, nextMisses: draw.nextMisses, ...neurons,
    });
  }

  return async (request: Request) => {
    if (!deps.open) return request.method === 'GET' ? json({ open: false }) : json({ error: 'not_found' }, 404);
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: 'method' }, 405);
      let owner: string;
      try { owner = await deps.authenticate(request); } catch (error) {
        if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'signin' }, 401);
        throw error;
      }
      const at = deps.now();
      const url = new URL(request.url);
      if (request.method === 'GET') return json(await (url.searchParams.get('view') === 'worn' ? wornView : view)(owner, at));
      if (request.headers.get('origin') !== url.origin) return json({ error: 'origin' }, 403);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'invalid_request' }, 415);
      const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, 2048)));
      if (!input || typeof input !== 'object' || Array.isArray(input)) return json({ error: 'invalid_request' }, 400);
      const body = input as Record<string, unknown>;
      const rand = deps.rand(); // 1 回の要求で 1 回だけ。
      switch (body.action) {
        case 'puzzle.draw': return await puzzleDraw(owner, at, rand);
        case 'egg.draw': return await eggDraw(owner, at, rand, body);
        case 'wear': case 'wear.clear': {
          const slot = body.slot;
          if (typeof slot !== 'string' || !SLOT.test(slot)) return json({ error: 'invalid_slot' }, 400);
          if (body.action === 'wear.clear') { await store.clearWorn(owner, slot); return json({ worn: await store.worn(owner) }); }
          const characterId = body.characterId;
          if (typeof characterId !== 'string' || !ID.test(characterId)) return json({ error: 'invalid_character' }, 400);
          if (!(await store.owned(owner)).has(characterId)) return json({ error: 'not_owned' }, 403);
          if (slot.startsWith('agent:') && !(await store.connectedBefore(owner, slot.slice(6)))) return json({ error: 'not_connected' }, 403);
          if (!await store.wear(owner, slot, characterId, at)) return json({ error: 'stored' }, 409);
          return json({ worn: await store.worn(owner) });
        }
        // しまう・戻す（R-noah-character-10）。行は消さない。しまっても「持っている」ので、同じ物を引けば、かぶり。
        case 'store': case 'restore': {
          const characterId = body.characterId;
          if (typeof characterId !== 'string' || !ID.test(characterId)) return json({ error: 'invalid_character' }, 400);
          if (!(await store.owned(owner)).has(characterId)) return json({ error: 'not_owned' }, 403);
          if (body.action === 'store') await store.putAway(owner, characterId, at);
          else await store.takeOut(owner, characterId);
          return json({ stored: [...await store.stored(owner)], worn: await store.worn(owner) });
        }
        // 届く券を受け取る。枚数と理由は、入口が決める（本人は選べない）。何回送っても、理由ごとに 1 回だけ。
        case 'tickets.claim': {
          const granted = await store.grantEggTicketsOnce(owner, (await gifts(owner)).map((ref) => ({ ref, count: NOAH_TICKET_GIFT_COUNT })), at, uuid);
          return json({ granted, tickets: await store.tickets(owner) });
        }
        case 'tickets.grant': {
          if (!deps.reviewers.includes(owner)) return json({ error: 'forbidden' }, 403);
          const { ownerId, count, reason, ref } = body;
          if (typeof ownerId !== 'string' || !ownerId || ownerId.length > 256 || typeof reason !== 'string' || !reason || reason.length > 200
            || !Number.isSafeInteger(count) || (count as number) < 1 || (count as number) > 1000) return json({ error: 'invalid_request' }, 400);
          // ref（配りの番号）を付けると、同じ番号は 1 回だけ足す。画面や道具から配る時は、いつも付ける。
          if (ref !== undefined) {
            if (typeof ref !== 'string' || !REF.test(ref)) return json({ error: 'invalid_request' }, 400);
            const granted = await store.grantEggTicketsOnce(ownerId, [{ ref, count: count as number }], at, uuid);
            return json({ granted, tickets: await store.tickets(ownerId) });
          }
          return json({ tickets: await store.grantEggTickets(ownerId, count as number, at) });
        }
        default: return json({ error: 'invalid_action' }, 400);
      }
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: 'invalid_request' }, 400);
      return json({ error: 'unavailable' }, 503);
    }
  };
}

/** 運営が、券を配る関数（作業票 281）。入口の tickets.grant と同じ書き込み。 */
export function grantEggTickets(db: D1Database, owner: string, count: number, _reason: string, now = Date.now()) {
  return createNoahCharacterStore(db).grantEggTickets(owner, count, now);
}
