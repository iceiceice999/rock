import { database, requestUser } from './fund-store.ts';
import { createNoahContestApi } from './noah-contest-api.ts';

export function noahContestApi() {
  return createNoahContestApi({ db: database(), authenticate: requestUser });
}
