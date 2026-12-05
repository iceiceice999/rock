import { isTigerClaim, replayTigerCoins, tigerMonthLimit, tigerTicketDate } from '../../lib/noah-tiger-reward.ts';

const encoder = new TextEncoder();
const payload = (owner, day, device) => encoder.encode(`noah-tiger/v1:${owner}:${day}:${device}`);
const hmac = (secret, usage) => crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);

export async function issueTigerTicket(owner, device, secret, now) {
  const day = new Date(now).toISOString().slice(0, 10);
  const signed = await crypto.subtle.sign('HMAC', await hmac(secret, 'sign'), payload(owner, day, device));
  const signature = Array.from(new Uint8Array(signed), byte => byte.toString(16).padStart(2, '0')).join('');
  return { ticket: `${day}.${device}.${signature}`, owner };
}

export async function checkTigerClaim(owner, secret, claim, now) {
  if (!isTigerClaim(claim)) return { error: 'invalid_game', status: 400 };
  const day = tigerTicketDate(claim.ticket, now);
  if (!day) return { error: 'game_ticket_expired', status: 410 };
  const [, device, hex] = claim.ticket.split('.');
  const signature = Uint8Array.from(hex.match(/../gu), byte => parseInt(byte, 16));
  if (!await crypto.subtle.verify('HMAC', await hmac(secret, 'verify'), signature, payload(owner, day, device))) {
    return { error: 'invalid_game_ticket', status: 403 };
  }
  return { run: `${day}:${device}:${claim.run}`, coins: replayTigerCoins(claim) };
}

export function tigerRewardState(saved, day) {
  const month = day.slice(0, 7);
  if (saved?.month !== month) return { month, day, earned: 0, spent: 0, spentToday: 0, runs: {} };
  return saved.day === day ? saved : { ...saved, day, spentToday: 0 };
}

export function grantTigerReward(reward, run, coins, now, daily) {
  const previous = reward.runs[run] ?? 0;
  const cap = tigerMonthLimit(now, daily);
  const granted = Math.min(cap - reward.earned, Math.max(0, coins - previous) * Math.floor(daily / 100));
  if (granted <= 0) return { granted: 0, cap };
  reward.runs[run] = coins;
  reward.earned += granted;
  return { granted, cap };
}

export const tigerDailyLimit = (daily, reward) =>
  daily + (reward ? reward.earned - reward.spent + reward.spentToday : 0);

export function spendTigerReward(reward, used, neurons, daily) {
  const extra = Math.max(0, used + neurons - daily) - Math.max(0, used - daily);
  const spent = Math.min(extra, reward.earned - reward.spent);
  reward.spent += spent;
  reward.spentToday += spent;
}
