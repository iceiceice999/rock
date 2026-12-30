import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { createNoahRentalApi, createNoahRentalStore, noahRentalOpen } from './noah-rental';

/** 貸し出し（作業票 417 の E5）の、本番のつなぎ。設定 NOAH_AGENT_RENTAL が 'on' の時だけ。既定は閉。開けるのは本人。 */
export function noahRentalStore() {
  return noahRentalOpen((env as unknown as Record<string, string | undefined>).NOAH_AGENT_RENTAL) ? createNoahRentalStore(database()) : null;
}
export const noahRentalApi = () => createNoahRentalApi({ store: noahRentalStore(), authenticate: requestUser });
