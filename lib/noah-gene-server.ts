import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahGeneMergeOpen } from './noah-gene';
import { createNoahGeneApi } from './noah-gene-api';
import { createNoahGeneParents } from './noah-gene-parents';
import { createNoahGeneStore } from './noah-gene-store';

/** 設定 NOAH_GENE_MERGE（`on` の時だけ開く。既定は閉。開けるのは本人）。 */
export function noahGeneOpen(): boolean {
  try { return noahGeneMergeOpen((env as unknown as { NOAH_GENE_MERGE?: string }).NOAH_GENE_MERGE); } catch { return false; }
}
export const noahGeneApi = () => createNoahGeneApi({
  open: noahGeneOpen(), authenticate: requestUser,
  parents: () => createNoahGeneParents({ db: database() }), store: () => createNoahGeneStore({ db: database() }),
});
