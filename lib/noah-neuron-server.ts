/**
 * ニューロンの有料の仕組み（作業票 283）の、本番の部品。`cloudflare:workers` の env を読むのは、ここだけ。
 * 設定 NOAH_NEURON_PAID が on の時だけ作る。閉じている時は null（クラウド・キャラクター・残りの枠は、今の動きのまま）。
 * - 台帳: 計算枠の台帳（NOAH_COMPUTE_POOL の群）。みんなの計算の受付が閉じていても、台帳は読み書きする（drain と同じ設定で読む）。
 * - eSIM の人: lib/noah-plan-server.ts の noahPlanSource（定期便の台帳か eSIM の利用権。作業票 279）が true の人。
 * - 後払い: アキラ決済（NOAH_AKIRA=on で、決まりの形が正しい時だけ）。閉じている時は後払いにならない。
 */
import { env } from 'cloudflare:workers';
import { database } from './fund-store';
import { readPoolConfig } from './noah-compute-pool-config';
import { createNoahNeuronMeter, noahNeuronAkiraPostpay, type NoahNeuronMeter } from './noah-neuron-meter';
import { noahNeuronPaidOpen } from './noah-neuron';
import { noahPlanSource } from './noah-plan-server';
import { parseAkiraFlags, parseAkiraRules } from './noah-akira-config';
import { createNoahAkiraStore } from './noah-akira-store';
import { createNoahAkiraLines } from './noah-akira-lines';
import { akiraMonthOf } from './noah-akira';
import { ownerScopeFor } from './owner-intent';

export function noahNeuronMeter(): NoahNeuronMeter | null {
  const config = env as unknown as Record<string, string | undefined>;
  if (!noahNeuronPaidOpen(config)) return null;
  const pool = readPoolConfig(config) ?? readPoolConfig({ ...config, NOAH_COMPUTE_POOL: 'drain' });
  if (!pool) return null;
  const db = database();
  const plan = noahPlanSource(config);
  const flags = parseAkiraFlags(config);
  const rules = parseAkiraRules(config.NOAH_AKIRA_RULES);
  let postpay = null;
  if (flags.open && !rules.invalid) {
    const store = createNoahAkiraStore({ db, now: Date.now, rules, realm: flags.realm });
    const lines = createNoahAkiraLines(store, { db, now: Date.now, teikibin: null });
    postpay = noahNeuronAkiraPostpay(store, lines, akiraMonthOf, Date.now);
  }
  return createNoahNeuronMeter({ db, config: pool, isEsim: async (owner) => (await plan(owner)) === true, postpay });
}

/** アカウントのメニューのニューロンのカードの数（lib/noah-allowance-server.ts から、設定が開いている時だけ呼ぶ）。 */
export async function noahNeuronView(owner: string) {
  const meter = noahNeuronMeter();
  return meter ? meter.view(owner, await ownerScopeFor(owner), Date.now()) : null;
}
