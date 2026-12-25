/**
 * 生まれの記録（作業票 201。設計は docs/noah/agent-genome.md の 3.6・3.7）。通信も保存もしない関数だけ。乱数も使わない。
 *
 * 個体の姿は、個体の名前・生まれた日・生まれた時の分野・種（たね）・親で決まる。
 * 台帳（noah_agent_births。drizzle/0123_noah_agent_births.sql）は、このうち後から作り直せない 3 つを、個体ごとに 1 回だけ決めて持つ。
 * 図鑑に種を足しても、分野の言葉を直しても、台帳に載っている個体の姿は変わらない。
 * 読み書きは lib/noah-agent-birth-store.ts。
 */
import { NOAH_DEX_FIRST } from './noah-creature-dex.ts';
import { noahSha256 } from './noah-genome.ts';
import type { NoahBirth } from './noah-genome-lineage.ts';
import type { NoahPinTopic } from './noah-pins.ts';

/** 台帳の 1 行。 */
export type NoahBirthRow = {
  line: string; born: string; topic: NoahPinTopic; seed: string; maker: string;
  seq: number; prev_sha256: string; row_sha256: string; created_at: number;
};
/** 最初の行の「1 つ前の hash」。 */
export const NOAH_BIRTH_START = '0'.repeat(64);

/** 行の hash。1 つ前の行の hash を含むので、途中の行を消したり入れ替えたりすると、後の行と合わなくなる。 */
export function noahBirthRowHash(row: Pick<NoahBirthRow, 'line' | 'born' | 'topic' | 'seed' | 'maker' | 'seq' | 'prev_sha256'>): string {
  return noahSha256(JSON.stringify(['noah-birth/1', row.line, row.born, row.topic, row.seed, row.maker, row.seq, row.prev_sha256]));
}

/** 生まれた日（UTC の日付）。図鑑を開く前に載った個体と、日付が分からない個体は、図鑑を最初に開いた日。 */
export function noahBirthDate(listedAt: number | null | undefined): string {
  if (typeof listedAt !== 'number' || !Number.isFinite(listedAt) || listedAt <= 0) return NOAH_DEX_FIRST;
  const day = new Date(listedAt).toISOString().slice(0, 10);
  return day < NOAH_DEX_FIRST ? NOAH_DEX_FIRST : day;
}

/** 一覧の Agent の、作った人の印。記録の上限（80 文字）を越える長い id は、hash にして入れる。 */
export function noahBirthMaker(id: string): string {
  const maker = `agent:${id}`;
  return maker.length <= 80 ? maker : `agent:${noahSha256(id)}`;
}

/** 一覧の Agent の生まれ。台帳の行があれば、その行だけで決まる（今のカードの分野は使わない）。無ければ、図鑑を最初に開いた日・今の分野・空の種（たね）。 */
export function noahAgentBirth(agent: { id: string; topic: string }, ledger?: NoahBirth | null): NoahBirth {
  if (ledger) return { born: ledger.born, topic: ledger.topic, seed: ledger.seed ?? '', maker: ledger.maker ?? noahBirthMaker(agent.id) };
  return { born: NOAH_DEX_FIRST, topic: agent.topic, seed: '', maker: noahBirthMaker(agent.id) };
}

/** 台帳の点検。番号の順に並べた行を渡すと、合わない所を返す（無ければ空）。中身は返さない（番号と理由だけ）。 */
export function noahBirthProblems(rows: readonly NoahBirthRow[]): { seq: number; code: 'SEQ' | 'PREV' | 'ROW' }[] {
  const problems: { seq: number; code: 'SEQ' | 'PREV' | 'ROW' }[] = [];
  let prev = NOAH_BIRTH_START;
  for (const [index, row] of rows.entries()) {
    if (row.seq !== index + 1) problems.push({ seq: row.seq, code: 'SEQ' });
    if (row.prev_sha256 !== prev) problems.push({ seq: row.seq, code: 'PREV' });
    if (row.row_sha256 !== noahBirthRowHash(row)) problems.push({ seq: row.seq, code: 'ROW' });
    prev = row.row_sha256;
  }
  return problems;
}
