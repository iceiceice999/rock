/**
 * 生まれの記録の台帳（noah_agent_births）を読む・書く（作業票 201 の 3.3）。
 *
 * - 書くのは、一覧に新しく載せる時（巡回の握手・名寄せ・手元からの取り込み・取り下げを戻す時）と、前からいる個体の写し（scripts/noah-agent-births-backfill.mjs）だけ。
 *   画面を開いた時（読む時）には書かない。
 * - 載せる前に書く。書けない時は例外になるので、載せる処理も失敗する（生まれの無い個体を、一覧に出さない）。
 * - 今ある行は変えない。違う値を渡しても、今の行を返す。
 * - 台帳に行が無いまま、もう載っている系列（切り替えを開ける前からいる個体）は、新しい個体として書かない。写しの道具と同じ関数（copyListed）で書く。
 *   一覧から下げる・書き換える前にも、先に写す（写す前に下がると、次に載る時に新しい個体として書かれ、姿が変わるため）。
 * - 切り替え NOAH_AGENT_BIRTHS が 'on' の時だけ動く（既定は閉。閉じている間は、この表を読みも書きもしない）。
 */
import { NOAH_BIRTH_START, noahBirthDate, noahBirthMaker, noahBirthRowHash, type NoahBirthRow } from './noah-agent-birth.ts';
import { noahAgentLine } from './noah-genome-lineage.ts';
import type { IntakeDb } from './noah-intake-db.ts';
import { noahPinTopic, type NoahPinTopic } from './noah-pins.ts';

export type NoahBirthInput = {
  line: string; born: string; topic: NoahPinTopic; maker: string;
  /** 台帳ができる前から載っていた個体の、最初の写し。種（たね）を空にする（絵がもう決まっているため）。 */
  existing?: boolean;
};
export const noahAgentBirthsOpen = (value: string | undefined) => value === 'on';

/** 1 文に結べる値（D1 は 100 個まで）と、1 回の書き込みの文（50 まで）の内側。COPY は、前からいる個体を 1 度に読む数。 */
const READ = 90, WRITE = 40, TRIES = 3, COPY = 360;
const COLUMNS = 'line,born,topic,seed,maker,seq,prev_sha256,row_sha256,created_at';
const seed = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
/** 同時に書いて、番号か名前がぶつかった時の失敗。 */
const collided = (error: unknown) => /UNIQUE constraint|out of order/u.test(error instanceof Error ? `${error.message} ${error.cause instanceof Error ? error.cause.message : ''}` : String(error));

export function createNoahBirthStore({ db, now = Date.now }: { db: IntakeDb; now?: () => number }) {
  /** まとめて読む（1 体ずつ読まない）。行の無い個体は、返す表に入らない。 */
  async function birthsOf(lines: readonly string[]): Promise<Map<string, NoahBirthRow>> {
    const keys = [...new Set(lines)], found = new Map<string, NoahBirthRow>();
    for (let index = 0; index < keys.length; index += READ) {
      const part = keys.slice(index, index + READ);
      const rows = (await db.prepare(`SELECT ${COLUMNS} FROM noah_agent_births WHERE line IN (${part.map(() => '?').join(',')})`).bind(...part).all<NoahBirthRow>()).results;
      for (const row of rows) found.set(row.line, row);
    }
    return found;
  }
  const birthOf = async (line: string) => (await birthsOf([line])).get(line) ?? null;

  /** 行の無い個体だけを、渡した順に足して、全部の行を返す。番号がぶつかった時は、読み直してやり直す（続けて 3 回まで）。 */
  async function ensureMany(inputs: readonly NoahBirthInput[]): Promise<{ rows: Map<string, NoahBirthRow>; added: number }> {
    const wanted = new Map<string, NoahBirthInput>();
    for (const input of inputs) if (!wanted.has(input.line)) wanted.set(input.line, input);
    const rows = await birthsOf([...wanted.keys()]);
    let added = 0;
    for (let failures = 0; ;) {
      const missing = [...wanted.values()].filter((input) => !rows.has(input.line)).slice(0, WRITE);
      if (!missing.length) return { rows, added };
      const last = await db.prepare('SELECT seq,row_sha256 FROM noah_agent_births ORDER BY seq DESC LIMIT 1').first<{ seq: number; row_sha256: string }>();
      let seq = last?.seq ?? 0, prev = last?.row_sha256 ?? NOAH_BIRTH_START;
      const at = now(), next = missing.map((input): NoahBirthRow => {
        const body = { line: input.line, born: input.born, topic: input.topic, seed: input.existing ? '' : seed(), maker: input.maker, seq: seq += 1, prev_sha256: prev };
        prev = noahBirthRowHash(body);
        return { ...body, row_sha256: prev, created_at: at };
      });
      try {
        // batch は 1 つの transaction。途中で失敗すると、1 行も残らない。
        await db.batch(next.map((row) => db.prepare(`INSERT INTO noah_agent_births(${COLUMNS}) VALUES(?,?,?,?,?,?,?,?,?)`)
          .bind(row.line, row.born, row.topic, row.seed, row.maker, row.seq, row.prev_sha256, row.row_sha256, row.created_at)));
        for (const row of next) rows.set(row.line, row);
        added += next.length; failures = 0;
      } catch (error) {
        failures += 1;
        if (!collided(error) || failures >= TRIES) throw error;
        for (const [line, row] of await birthsOf(missing.map((input) => input.line))) rows.set(line, row);
      }
    }
  }
  const ensure = async (input: NoahBirthInput) => (await ensureMany([input])).rows.get(input.line)!;

  /** 一覧に新しく載せる Agent（名前と説明が手元にある時）。生まれた日は今日、分野は今のカードの分野。 */
  const ensureListed = (agents: readonly { id: string; name: string; summary: string }[]) => ensureMany(agents.map((agent) => ({
    line: noahAgentLine(agent.id), born: noahBirthDate(now()), topic: noahPinTopic(agent.name, agent.summary), maker: noahBirthMaker(agent.id),
  })));
  /** 一覧に新しく載せる系列（id だけが手元にある時）。名前と説明は、系列の代表の候補から読む。 */
  async function ensureFamilies(ids: readonly string[]) {
    const keys = [...new Set(ids)];
    for (let index = 0; index < keys.length; index += READ) {
      const part = keys.slice(index, index + READ);
      const agents = (await db.prepare(`SELECT f.id,c.name,c.summary FROM noah_intake_families f JOIN noah_intake_candidates c ON c.id=f.representative_id
        WHERE f.id IN (${part.map(() => '?').join(',')}) ORDER BY f.id`).bind(...part).all<{ id: string; name: string; summary: string }>()).results;
      await ensureListed(agents);
    }
  }
  /** 前からいる個体を写す時の決まり（作業票 201 の 3.4）: 生まれた日は、代表の候補を最初に見つけた日。分野は今のカードの分野。種（たね）は空。 */
  const ensureExisting = (agents: readonly { id: string; name: string; summary: string; first_seen_at: number }[]) => ensureMany(agents.map((agent) => ({
    line: noahAgentLine(agent.id), born: noahBirthDate(agent.first_seen_at), topic: noahPinTopic(agent.name, agent.summary), maker: noahBirthMaker(agent.id), existing: true,
  })));
  /**
   * もう載っていて（listed=1）、台帳に行の無い系列を、古い順（同じ時刻なら id の順）に写す。写しの道具と、切り替えが開いている時の製品の道の両方が使う。
   * families（系列の id）か representatives（代表の候補の id）を渡すと、その中だけ。more が false を返したら、そこで止めて done: false（書いた行は残り、次は続きから）。
   */
  async function copyListed({ families, representatives, more = () => true }: { families?: readonly string[]; representatives?: readonly string[]; more?: () => boolean } = {}): Promise<{ added: number; done: boolean }> {
    const keys = families ?? representatives, column = families ? 'f.id' : 'f.representative_id';
    const parts: (readonly string[] | null)[] = keys ? Array.from({ length: Math.ceil(keys.length / READ) }, (_, index) => keys.slice(index * READ, (index + 1) * READ)) : [null];
    let added = 0;
    for (const part of parts) for (;;) {
      const agents = (await db.prepare(`SELECT f.id,c.name,c.summary,c.first_seen_at FROM noah_intake_families f JOIN noah_intake_candidates c ON c.id=f.representative_id
        WHERE f.listed=1 AND NOT EXISTS (SELECT 1 FROM noah_agent_births b WHERE b.line='p:'||f.id)${part ? ` AND ${column} IN (${part.map(() => '?').join(',')})` : ''}
        ORDER BY c.first_seen_at,f.id LIMIT ${COPY}`).bind(...part ?? []).all<{ id: string; name: string; summary: string; first_seen_at: number }>()).results;
      if (!agents.length) break;
      if (!more()) return { added, done: false };
      added += (await ensureExisting(agents)).added;
    }
    return { added, done: true };
  }
  return { birthOf, birthsOf, ensure, ensureMany, ensureListed, ensureFamilies, ensureExisting, copyListed };
}
