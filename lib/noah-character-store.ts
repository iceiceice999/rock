/**
 * キャラクターの持ち物・たまご・パズルの、D1 の読み書き（作業票 281。表は drizzle/0082_noah_characters.sql）。
 * 券を減らす・記録を書く・持ち物を足す・天井の数を直す、は 1 つの batch で行う（途中で止まって券だけ減る事が無い）。
 */
type Db = Pick<D1Database, 'prepare' | 'batch'>;
export type NoahPuzzleRow = { period_index: number; character_id: string; pieces: number; duplicates: number; last_day: string; completed_at: number | null };

export function createNoahCharacterStore(db: Db) {
  const sql = (statement: string, ...args: (string | number | null)[]) => db.prepare(statement).bind(...args);

  return {
    async owned(owner: string) {
      const rows = (await sql('SELECT character_id FROM noah_character_items WHERE owner_id=?', owner).all<{ character_id: string }>()).results;
      return new Set(rows.map((row) => row.character_id));
    },
    async worn(owner: string) {
      const rows = (await sql('SELECT slot,character_id FROM noah_character_worn WHERE owner_id=? ORDER BY slot', owner)
        .all<{ slot: string; character_id: string }>()).results;
      return Object.fromEntries(rows.map((row) => [row.slot, row.character_id])) as Record<string, string>;
    },
    async tickets(owner: string) {
      return (await sql('SELECT tickets FROM noah_egg_tickets WHERE owner_id=?', owner).first<{ tickets: number }>())?.tickets ?? 0;
    },
    async misses(owner: string, banner: string) {
      return (await sql('SELECT misses FROM noah_egg_pity WHERE owner_id=? AND banner_id=?', owner, banner).first<{ misses: number }>())?.misses ?? 0;
    },
    async puzzle(owner: string, period: number) {
      return sql('SELECT period_index,character_id,pieces,duplicates,last_day,completed_at FROM noah_puzzle_progress WHERE owner_id=? AND period_index=?',
        owner, period).first<NoahPuzzleRow>();
    },
    /** その Agent（家族の鍵）に、つなげた事がある（今つないでいなくてもよい）。 */
    async connectedBefore(owner: string, familyKey: string) {
      return !!await sql('SELECT 1 FROM noah_connections WHERE owner_id=? AND family_key=? LIMIT 1', owner, familyKey).first();
    },
    /** 運営だけが、券を配る。利用者が自分で増やす道は無い。 */
    async grantEggTickets(owner: string, count: number, now: number) {
      if (!Number.isSafeInteger(count) || count < 1 || count > 1000) throw new RangeError('count must be 1..1000');
      await sql(`INSERT INTO noah_egg_tickets(owner_id,tickets,updated_at) VALUES(?,?,?)
        ON CONFLICT(owner_id) DO UPDATE SET tickets=tickets+excluded.tickets, updated_at=excluded.updated_at`, owner, count, now).run();
      return this.tickets(owner);
    },
    /**
     * 同じ持ち主・同じ ref では 1 回だけ、券を配る文（作業票 287 の予測の賞。表は noah_egg_ticket_grants）。
     * 1 つ目の文が、配った印を「guard が真で、まだ無い時だけ」書く。2 つ目の文は、この nonce の印がある時だけ券を足す。
     * だから、2 回目・guard が偽の時は、券が増えない。呼ぶ側が、ほかの文と 1 つの batch にまとめる。
     */
    eggTicketGrantStatements(input: { owner: string; count: number; ref: string; nonce: string; now: number },
      guard: { sql: string; bind: (string | number | null)[] } = { sql: '1', bind: [] }) {
      const { owner, count, ref, nonce, now } = input;
      if (!Number.isSafeInteger(count) || count < 1 || count > 1000) throw new RangeError('count must be 1..1000');
      return [
        sql(`INSERT INTO noah_egg_ticket_grants(owner_id,ref,tickets,nonce,granted_at) SELECT ?,?,?,?,? WHERE ${guard.sql}
          ON CONFLICT(owner_id,ref) DO NOTHING`, owner, ref, count, nonce, now, ...guard.bind),
        sql(`INSERT INTO noah_egg_tickets(owner_id,tickets,updated_at)
          SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM noah_egg_ticket_grants WHERE owner_id=? AND ref=? AND nonce=?)
          ON CONFLICT(owner_id) DO UPDATE SET tickets=tickets+excluded.tickets, updated_at=excluded.updated_at`,
        owner, count, now, owner, ref, nonce),
      ];
    },
    /**
     * たまご 1 個。券が 1 枚以上あり、天井の数と「持っているか」が読んだ時と同じ時だけ書く
     * （同時に 2 回来ても、片方は書かない。かぶりの印が、うそにならない）。
     * 書いたら true。
     */
    async hatchEgg(input: {
      id: string; owner: string; banner: string; characterId: string; rarity: number; duplicate: boolean;
      missesBefore: number; nextMisses: number; now: number;
    }) {
      const { id, owner, banner, characterId, now } = input;
      const written = 'EXISTS(SELECT 1 FROM noah_egg_draws WHERE id=?)';
      const results = await db.batch([
        sql(`INSERT INTO noah_egg_draws(id,owner_id,banner_id,character_id,rarity,duplicate,paid_with,price_minor,misses_before,created_at)
          SELECT ?,?,?,?,?,?,'ticket',0,?,? WHERE COALESCE((SELECT tickets FROM noah_egg_tickets WHERE owner_id=?),0)>=1
          AND COALESCE((SELECT misses FROM noah_egg_pity WHERE owner_id=? AND banner_id=?),0)=?
          AND EXISTS(SELECT 1 FROM noah_character_items WHERE owner_id=? AND character_id=?)=?`,
          id, owner, banner, characterId, input.rarity, input.duplicate ? 1 : 0, input.missesBefore, now, owner, owner, banner, input.missesBefore,
          owner, characterId, input.duplicate ? 1 : 0),
        sql(`UPDATE noah_egg_tickets SET tickets=tickets-1, updated_at=? WHERE owner_id=? AND tickets>=1 AND ${written}`, now, owner, id),
        sql(`INSERT INTO noah_character_items(owner_id,character_id,source,obtained_at)
          SELECT ?,?,'egg',? WHERE ${written} ON CONFLICT(owner_id,character_id) DO NOTHING`, owner, characterId, now, id),
        sql(`INSERT INTO noah_egg_pity(owner_id,banner_id,misses) SELECT ?,?,? WHERE ${written}
          ON CONFLICT(owner_id,banner_id) DO UPDATE SET misses=excluded.misses`, owner, banner, input.nextMisses, id),
      ]);
      return (results[0]?.meta.changes ?? 0) === 1;
    },
    /**
     * パズルの 1 枚。同じ日に 2 回目は書かない。読んだ時と同じピースの数の時だけ書く。
     * そろったら、持ち物に足す（source は puzzle）。書いたら true。
     */
    async savePuzzlePiece(input: {
      owner: string; period: number; characterId: string; before: number; pieces: number; duplicate: boolean;
      day: string; completed: boolean; now: number;
    }) {
      const { owner, period, characterId, day, now } = input;
      const results = await db.batch([
        sql(`INSERT INTO noah_puzzle_progress(owner_id,period_index,character_id,pieces,duplicates,last_day,completed_at)
          VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner_id,period_index) DO UPDATE SET pieces=excluded.pieces,
          duplicates=noah_puzzle_progress.duplicates+excluded.duplicates, last_day=excluded.last_day, completed_at=excluded.completed_at
          WHERE noah_puzzle_progress.last_day<>excluded.last_day AND noah_puzzle_progress.pieces=? AND noah_puzzle_progress.pieces<>511`,
          owner, period, characterId, input.pieces, input.duplicate ? 1 : 0, day, input.completed ? now : null, input.before),
        sql(`INSERT INTO noah_character_items(owner_id,character_id,source,obtained_at)
          SELECT ?,?,'puzzle',? WHERE ?=1 AND EXISTS(SELECT 1 FROM noah_puzzle_progress WHERE owner_id=? AND period_index=? AND last_day=? AND pieces=?)
          ON CONFLICT(owner_id,character_id) DO NOTHING`,
          owner, characterId, now, input.completed ? 1 : 0, owner, period, day, input.pieces),
      ]);
      return (results[0]?.meta.changes ?? 0) === 1;
    },
    async wear(owner: string, slot: string, characterId: string, now: number) {
      await sql(`INSERT INTO noah_character_worn(owner_id,slot,character_id,updated_at) VALUES(?,?,?,?)
        ON CONFLICT(owner_id,slot) DO UPDATE SET character_id=excluded.character_id, updated_at=excluded.updated_at`, owner, slot, characterId, now).run();
    },
    async clearWorn(owner: string, slot: string) {
      await sql('DELETE FROM noah_character_worn WHERE owner_id=? AND slot=?', owner, slot).run();
    },
  };
}
export type NoahCharacterStore = ReturnType<typeof createNoahCharacterStore>;
