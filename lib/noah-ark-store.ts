/**
 * こどもの Ark と年輪の、D1 の読み書き（作業票 286。表は drizzle/0084_noah_ark_children.sql）。
 *
 * - 登録は、親 1 人につき、卒業していないこども 6 人まで。数えるのと書くのを 1 つの文で行う（同時に 2 つ来ても 7 人目は入らない）。
 * - 同じ登録の送り直し（同じ requestId）は、ID が同じになり、2 人目は入らない。
 * - 年輪は、親が画面を開いた時に、足りない月の分をまとめて足す（定時の処理は作らない）。主キー（child_id, month）で、同じ月は 2 回入らない。
 * - 消す時は、親・呼び名・生まれた年月を空にして、年輪の行だけを残す。消した登録の年輪は、新しい登録に移らない（ID が違う）。
 * - 呼び名は、記録（ログ）に書かない。
 * - 18 歳になった本人へ渡す時（表は drizzle/0149_noah_ark_handovers.sql）は、受け取った記録を書くのと、親の側の登録を消すのを、1 回の batch で行う。
 *   どちらかだけが残る事は無い。渡した後は、年輪の数だけが、受け取った人に見える。
 */
import { NOAH_ARK_LIMITS, noahArkGraduationMonth, noahArkRingsDue, type NoahArkState } from './noah-ark.ts';
import { teikibinMonthOf } from './noah-teikibin.ts';

type Db = Pick<D1Database, 'prepare' | 'batch'>;
export type NoahArkChildRow = {
  id: string; label: string; birth_month: string; registered_at: number; state: Exclude<NoahArkState, 'removed'>; rings: number;
};

export function createNoahArkStore(db: Db) {
  const sql = (statement: string, ...args: (string | number | null)[]) => db.prepare(statement).bind(...args);

  async function children(owner: string) {
    return (await sql(
      `SELECT c.id, c.label, c.birth_month, c.registered_at, c.state, (SELECT COUNT(*) FROM noah_ark_rings r WHERE r.child_id=c.id) AS rings
         FROM noah_ark_children c WHERE c.parent_owner_id=? AND c.state IN ('active','graduated') ORDER BY c.registered_at, c.id`,
      owner,
    ).all<NoahArkChildRow>()).results ?? [];
  }

  return {
    children,

    /**
     * 画面を開いた時に呼ぶ。18 歳の誕生月が来たこどもを「卒業」にし、足りない年輪をまとめて足す。
     * 年輪は、消していない登録にだけ足す（同じ時に消されたら、足さない）。
     */
    async sync(owner: string, now: number) {
      const rows = await children(owner);
      const month = teikibinMonthOf(now);
      const statements: D1PreparedStatement[] = [];
      for (const row of rows) {
        if (row.state === 'active' && noahArkGraduationMonth(row.birth_month) <= month) {
          statements.push(sql("UPDATE noah_ark_children SET state='graduated' WHERE id=? AND parent_owner_id=? AND state='active'", row.id, owner));
        }
        const due = noahArkRingsDue(row.registered_at, row.birth_month, now);
        // 年輪は、付けるべき月の中にしか入らないので、数が同じなら全部ある。
        if (due.length === row.rings) continue;
        statements.push(sql(
          `INSERT OR IGNORE INTO noah_ark_rings(child_id, month)
             SELECT ?, value FROM json_each(?)
              WHERE EXISTS (SELECT 1 FROM noah_ark_children WHERE id=? AND parent_owner_id=? AND state IN ('active','graduated'))`,
          row.id, JSON.stringify(due), row.id, owner,
        ));
      }
      // 1 人に 2 文まで・6 人まで（卒業した子を含めても、D1 の 1 回 50 文の内）。
      for (let index = 0; index < statements.length; index += 50) await db.batch(statements.slice(index, index + 50));
      return statements.length ? children(owner) : rows;
    },

    /** 登録する。6 人目までだけ書く。同じ ID が既にあれば書かない。書いたら 'added'、既にあれば 'exists'、上限なら 'full'。 */
    async add(input: { id: string; owner: string; label: string; birthMonth: string; now: number }) {
      const { id, owner, now } = input;
      const changes = (await sql(
        `INSERT OR IGNORE INTO noah_ark_children(id, parent_owner_id, label, birth_month, registered_at, state, removed_at)
           SELECT ?, ?, ?, ?, ?, 'active', NULL
            WHERE (SELECT COUNT(*) FROM noah_ark_children WHERE parent_owner_id=? AND state='active') < ?`,
        id, owner, input.label, input.birthMonth, now, owner, NOAH_ARK_LIMITS.children,
      ).run()).meta.changes ?? 0;
      if (changes === 1) return 'added' as const;
      return (await sql('SELECT 1 AS found FROM noah_ark_children WHERE id=?', id).first()) ? 'exists' as const : 'full' as const;
    },

    /**
     * 消す。親・呼び名・生まれた年月を空にし、年輪の行は残す。本人のこどもで、まだ消していない時だけ効く。
     * 効いたら true（2 回目と、本人のこどもでない時は false）。
     */
    async remove(owner: string, id: string, now: number) {
      const changes = (await sql(
        `UPDATE noah_ark_children SET state='removed', removed_at=?, parent_owner_id=NULL, label=NULL, birth_month=NULL
          WHERE id=? AND parent_owner_id=? AND state IN ('active','graduated')`,
        now, id, owner,
      ).run()).meta.changes ?? 0;
      return changes === 1;
    },

    /** 渡すための合言葉を置く（指紋だけ）。卒業した本人のこどもだけ。まだ渡していない間は、新しい合言葉で古い物が使えなくなる。 */
    async offer(owner: string, id: string, codeSha256: string, until: number) {
      return ((await sql(
        `INSERT INTO noah_ark_handovers(child_id, code_sha256, code_until)
           SELECT id, ?, ? FROM noah_ark_children WHERE id=? AND parent_owner_id=? AND state='graduated'
           ON CONFLICT(child_id) DO UPDATE SET code_sha256=excluded.code_sha256, code_until=excluded.code_until WHERE received_at IS NULL`,
        codeSha256, until, id, owner,
      ).run()).meta.changes ?? 0) === 1;
    },

    /** 受け取る。合言葉が期限の内で、親ではない人だけ。1 つの合言葉は 1 回だけ効く。渡した年輪の数を返す（受け取れない時は null）。 */
    async receive(receiver: string, codeSha256: string, now: number) {
      const found = await sql('SELECT child_id FROM noah_ark_handovers WHERE code_sha256=?', codeSha256).first<{ child_id: string }>();
      if (!found) return null;
      const id = found.child_id;
      const [taken] = await db.batch([
        sql(
          `UPDATE noah_ark_handovers SET receiver_owner_id=?, received_at=?, rings=(SELECT COUNT(*) FROM noah_ark_rings WHERE child_id=?), code_sha256=NULL, code_until=NULL
            WHERE child_id=? AND code_sha256=? AND code_until>? AND received_at IS NULL
              AND EXISTS (SELECT 1 FROM noah_ark_children WHERE id=? AND state='graduated' AND parent_owner_id<>?)`,
          receiver, now, id, id, codeSha256, now, id, receiver,
        ),
        sql(
          `UPDATE noah_ark_children SET state='removed', removed_at=?, parent_owner_id=NULL, label=NULL, birth_month=NULL
            WHERE id=? AND state='graduated' AND EXISTS (SELECT 1 FROM noah_ark_handovers WHERE child_id=? AND received_at IS NOT NULL)`,
          now, id, id,
        ),
      ]);
      if ((taken.meta.changes ?? 0) !== 1) return null;
      return Number((await sql('SELECT rings FROM noah_ark_handovers WHERE child_id=?', id).first<{ rings: number }>())?.rings ?? 0);
    },

    /** 自分が受け取った記録（新しい順）。だれから受け取ったかは持っていない。 */
    async received(owner: string) {
      return (await sql('SELECT rings, received_at FROM noah_ark_handovers WHERE receiver_owner_id=? ORDER BY received_at DESC, child_id LIMIT 20', owner)
        .all<{ rings: number; received_at: number }>()).results ?? [];
    },
  };
}
export type NoahArkStore = ReturnType<typeof createNoahArkStore>;
