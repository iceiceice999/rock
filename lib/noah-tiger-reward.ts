import {
  createNoahTigerGame, pressNoahTigerJump, releaseNoahTigerJump, startNoahTigerGame, stepNoahTigerGame,
} from './noah-tiger-game.ts';

export const TIGER_REWARD_FRAMES = 60 * 90;
export const TIGER_REWARD_RUNS = 1024;
export const TIGER_REWARD_TICKET = /^\d{4}-\d{2}-\d{2}\.[a-f0-9]{32}\.[a-f0-9]{64}$/u;
export const TIGER_DEVICE = /^[a-f0-9]{32}$/u;
export type TigerInput = [frame: number, pressed: 0 | 1];
export type TigerClaim = { ticket: string; run: number; frames: number; inputs: TigerInput[] };

export function tigerRandom(ticket: string, run: number) {
  let seed = parseInt(ticket.slice(-64, -56), 16) ^ Math.imul(run + 1, 0x9e3779b9);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ seed >>> 15, seed | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

export function isTigerClaim(value: unknown): value is TigerClaim {
  if (!value || typeof value !== 'object') return false;
  const { ticket, run, frames, inputs } = value as TigerClaim;
  if (typeof ticket !== 'string' || !TIGER_REWARD_TICKET.test(ticket)
    || !Number.isSafeInteger(run) || run < 0 || run >= TIGER_REWARD_RUNS
    || !Number.isSafeInteger(frames) || frames < 1 || frames > TIGER_REWARD_FRAMES
    || !Array.isArray(inputs) || inputs.length > 512) return false;
  let prior = 0;
  for (const input of inputs) {
    if (!Array.isArray(input) || input.length !== 2) return false;
    const [frame, pressed] = input;
    if (!Number.isSafeInteger(frame) || frame < prior || frame >= frames || (pressed !== 0 && pressed !== 1)) return false;
    prior = frame;
  }
  return true;
}

/** Count earned pickups from the same game rules and inputs, never a browser-supplied total. */
export function replayTigerCoins(claim: TigerClaim) {
  const game = createNoahTigerGame();
  const random = tigerRandom(claim.ticket, claim.run);
  startNoahTigerGame(game, random);
  let next = 0;
  for (let frame = 0; frame < claim.frames && game.phase === 'run'; frame++) {
    while (claim.inputs[next]?.[0] === frame) {
      if (claim.inputs[next++][1]) pressNoahTigerJump(game, random);
      else releaseNoahTigerJump(game);
    }
    stepNoahTigerGame(game, 1, { random });
  }
  return game.collectedCoins;
}

const DAY_MS = 86_400_000;

export function tigerMonthLimit(now: number, daily: number) {
  const date = new Date(now);
  const days = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  return Math.floor(daily * days / 100);
}

export function tigerTicketDate(ticket: string, now: number) {
  const day = ticket.slice(0, 10);
  const issued = Date.parse(day + 'T00:00:00.000Z');
  return Number.isFinite(issued) && new Date(issued).toISOString().slice(0, 10) === day
    && day.slice(0, 7) === new Date(now).toISOString().slice(0, 7)
    && issued <= now && now - issued < 7 * DAY_MS ? day : null;
}
