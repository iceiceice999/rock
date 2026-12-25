/**
 * 応援した人の段（W-company-capital-4・5。R-company-capital-03）。NOAH_SUPPORT の中だけで動く（入口は lib/noah-akira-api.ts の support.*）。
 * - 段は保存しない。照合済みの応援（明細の行が paid）があるかを、読むたびに決める。返金・取り消しをすると、次に読む時には外れている。
 * - 額は読まない。1 円でも 100,000 円でも、何回応援しても、同じ段。
 * - 開く物は、作った人が選ぶ。今は 2 つ（要望を 1 月に 1 つ・名前）。1 日の回数・優先の順番・重いモデルは変えない。
 * - 「新しい版を先に試せる」は、まだ開けない（いつも閉）。載せていない Agent を、応援した人にだけ見せて接続させる門が無いため（docs/services/noah-support.md）。
 * - 選んだ事が効くのは、選んだ人が今も作った人である間だけ。名義が移ったら、新しい作った人が選び直すまで、全部閉じる。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { akiraMonthOf } from './noah-akira.ts';
import { noahAgentRange, type NoahSupporterPerks } from './noah-cabin.ts';

/** 要望の字数・名前の字数・一度に返す件数の上限（候補）。 */
export const NOAH_SUPPORTER_LIMITS = Object.freeze({ request: 500, name: 30, names: 50, inbox: 50 });

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const TABLES = ['noah_supporter_names', 'noah_supporter_perks', 'noah_supporter_requests'];

type PerksRow = { monthly_request: number; name_listed: number };
type RequestRow = { id: string; owner_id: string; family_key: string; month: string; body: string; created_at: number };

function refOf(value: unknown) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < 3 || text.length > 300 || /\s/u.test(text)) throw new NoahAgentError('Agent を確かめてください。', 400);
  return text;
}

const flagOf = (value: unknown) => {
  if (typeof value !== 'boolean') throw new NoahAgentError('操作の項目を確認してください。', 400);
  return value;
};

/** 画面に出す文。見えない制御の文字を断る（改行は、要望の時だけ通す）。 */
function textOf(value: unknown, max: number, multiline: boolean, message: string) {
  const text = typeof value === 'string' ? value.replaceAll('\r\n', '\n').trim() : '';
  const checked = multiline ? text.replaceAll('\n', '') : text;
  if (!text || text.length > max || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(checked)) throw new NoahAgentError(message, 400);
  return text;
}

export function createNoahSupporterStore(deps: {
  db: D1Database; realm: string; now: () => number;
  /** 今の作った人（lib/noah-support-store.ts の creatorOf と同じ物）。 */
  creatorOf: (agentRef: string) => Promise<string | null>;
}) {
  const { db, realm } = deps;
  const stmt = (query: string, ...args: unknown[]) => db.prepare(query).bind(...args);
  const one = <T>(query: string, ...args: unknown[]) => stmt(query, ...args).first<T>();
  const all = async <T>(query: string, ...args: unknown[]) => (await stmt(query, ...args).all<T>()).results ?? [];
  /** 照合済みの応援がある、の条件。返金した行は refunded、取り消した行は void なので、どちらも外れる。 */
  const verified = (owner: string, family: string, realmArg: string, more = '') => `EXISTS (SELECT 1 FROM noah_supports s
    JOIN noah_akira_lines l ON l.id=s.line_id WHERE l.realm=${realmArg} AND l.state='paid' AND s.state<>'cancelled'
      AND s.owner_id=${owner} AND s.family_key=${family}${more})`;
  /**
   * 名前（n の行）を出してよい、の条件。名前を選んだ時に照合済みだった応援が、今も照合済みである事。
   * 返金の後に、もう一度応援しても、前の名前は出ない（本人が、もう一度選んだ時だけ出る）。
   */
  const nameChosen = (realmArg: string) => verified('n.owner_id', 'n.family_key', realmArg,
    ' AND (SELECT p.paid_at FROM noah_akira_statements p WHERE p.id=l.statement_id) <= n.created_at');
  /**
   * 今の作った人が、その物を開いている、の条件。creator は、直前に読んだ作った人。
   * 名義の記録（あれば勝つ）を、書く文の中でもう一度読む。読んだ後に名義が移っても、通さない。
   */
  const openedByMaker = (flag: 'monthly_request' | 'name_listed', family: string, creator: string, realmArg: string) => `EXISTS (
    SELECT 1 FROM noah_supporter_perks WHERE family_key=${family} AND ${flag}=1 AND creator_owner_id=${creator})
    AND COALESCE((SELECT owner_id FROM noah_akira_titles WHERE realm=${realmArg} AND agent_ref=${family}
      ORDER BY effective_at DESC, created_at DESC LIMIT 1), ${creator})=${creator}`;

  async function ready() {
    const row = await one<{ n: number }>(
      "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN (SELECT value FROM json_each(?))", JSON.stringify(TABLES),
    );
    return Number(row?.n ?? 0) === TABLES.length;
  }

  async function supported(ownerId: string, agentRef: string) {
    return Number((await one<{ yes: number }>(`SELECT ${verified('?2', '?3', '?1')} AS yes`, realm, ownerId, agentRef))?.yes ?? 0) === 1;
  }

  /** 開いている物。今の作った人が選んだ行だけを読む（前の作った人の行・作った人が分からない時は、全部閉）。 */
  async function choice(agentRef: string, creator: string | null): Promise<NoahSupporterPerks> {
    const row = await one<PerksRow>('SELECT monthly_request, name_listed FROM noah_supporter_perks WHERE family_key=? AND creator_owner_id=?', agentRef, creator);
    return { earlyVersion: false, monthlyRequest: row?.monthly_request === 1, nameListed: row?.name_listed === 1 };
  }

  /** 詳細に出す物。本人の段と、その人に見せてよい物だけ。本人の名前は、段が外れた後も返す（自分で消せるように）。 */
  async function view(agentRefValue: unknown, ownerId: string | null) {
    if (!(await ready())) return null;
    const agentRef = refOf(agentRefValue);
    const creator = await deps.creatorOf(agentRef);
    const perks = await choice(agentRef, creator);
    const isSupporter = ownerId !== null && await supported(ownerId, agentRef);
    const isCreator = ownerId !== null && creator === ownerId;
    const range = noahAgentRange({ hasPass: false, hasCabin: false, supported: isSupporter, supporterPerks: perks, perks: null });
    const names = perks.nameListed ? await all<{ name: string }>(
      `SELECT n.name FROM noah_supporter_names n WHERE n.family_key=?2 AND ${nameChosen('?1')} ORDER BY n.created_at, n.owner_id LIMIT ?3`,
      realm, agentRef, NOAH_SUPPORTER_LIMITS.names,
    ) : [];
    const mine = ownerId !== null ? await one<{ name: string; shown: number }>(
      `SELECT n.name, ${nameChosen('?1')} AS shown FROM noah_supporter_names n WHERE n.owner_id=?2 AND n.family_key=?3`, realm, ownerId, agentRef,
    ) : null;
    const sent = isSupporter ? await one<{ id: string }>(
      'SELECT id FROM noah_supporter_requests WHERE owner_id=? AND family_key=? AND month=?', ownerId, agentRef, akiraMonthOf(deps.now()),
    ) : null;
    const inbox = isCreator ? await all<RequestRow>(
      'SELECT * FROM noah_supporter_requests WHERE creator_owner_id=? AND family_key=? ORDER BY created_at DESC, id LIMIT ?', ownerId, agentRef, NOAH_SUPPORTER_LIMITS.inbox,
    ) : [];
    return {
      supporter: range.tier === 'supporter', isCreator, perks,
      earlyAgentRef: null,
      requestSent: sent !== null, name: mine?.name ?? null, nameShown: perks.nameListed && mine?.shown === 1, names: names.map((row) => row.name),
      // 送った人の口座の番号は、作った人にも返さない。
      inbox: inbox.map((row) => ({ id: row.id, body: row.body, createdAt: row.created_at })),
    };
  }

  async function open() {
    if (!(await ready())) throw new NoahAgentError('見つかりません。', 404);
  }

  /** 開く物を選ぶ。作った人だけ。新しい版は、まだ開けないので断る（保存したように見せない）。 */
  async function setPerks(ownerId: string, input: { agentRef: unknown; earlyAgentRef: unknown; monthlyRequest: unknown; nameListed: unknown }) {
    await open();
    const agentRef = refOf(input.agentRef);
    const monthlyRequest = flagOf(input.monthlyRequest), nameListed = flagOf(input.nameListed);
    if ((await deps.creatorOf(agentRef)) !== ownerId) throw new NoahAgentError('作った人だけが選べます。', 403);
    if (input.earlyAgentRef !== null) throw new NoahAgentError('新しい版を先に試せるようにする事は、まだできません。', 409);
    await stmt(
      `INSERT INTO noah_supporter_perks (family_key, creator_owner_id, early_agent_ref, monthly_request, name_listed, updated_at) VALUES (?, ?, NULL, ?, ?, ?)
        ON CONFLICT(family_key) DO UPDATE SET creator_owner_id=excluded.creator_owner_id, early_agent_ref=excluded.early_agent_ref,
          monthly_request=excluded.monthly_request, name_listed=excluded.name_listed, updated_at=excluded.updated_at`,
      agentRef, ownerId, monthlyRequest ? 1 : 0, nameListed ? 1 : 0, deps.now(),
    ).run();
    return agentRef;
  }

  /** 作った人への要望。1 人が 1 つの Agent に 1 月 1 件。段と「開いているか」は、書く文の中でもう一度見る（同時に返金・変更されても通さない）。 */
  async function request(ownerId: string, input: { request: unknown; agentRef: unknown; body: unknown }) {
    await open();
    const agentRef = refOf(input.agentRef);
    if (typeof input.request !== 'string' || !ID.test(input.request)) throw new NoahAgentError('要望の番号を確かめてください。', 400);
    const id = input.request;
    const body = textOf(input.body, NOAH_SUPPORTER_LIMITS.request, true, '要望の文を確かめてください。');
    const month = akiraMonthOf(deps.now());
    const creator = await deps.creatorOf(agentRef);
    if (!creator || creator === ownerId) throw new NoahAgentError('この Agent には、要望を送れません。', 403);
    const written = await stmt(
      `INSERT INTO noah_supporter_requests (id, owner_id, family_key, creator_owner_id, month, body, created_at)
        SELECT ?4, ?2, ?3, ?5, ?6, ?7, ?8 WHERE ${verified('?2', '?3', '?1')}
          AND ${openedByMaker('monthly_request', '?3', '?5', '?1')}
        ON CONFLICT DO NOTHING`,
      realm, ownerId, agentRef, id, creator, month, body, deps.now(),
    ).run();
    if (written.meta.changes === 1) return { agentRef, duplicate: false };
    const prior = await one<RequestRow>('SELECT * FROM noah_supporter_requests WHERE id=?', id);
    if (prior) {
      if (prior.owner_id === ownerId && prior.family_key === agentRef && prior.body === body) return { agentRef, duplicate: true };
      throw new NoahAgentError('同じ番号の要望が、違う内容であります。', 409);
    }
    if (await one('SELECT id FROM noah_supporter_requests WHERE owner_id=? AND family_key=? AND month=?', ownerId, agentRef, month)) {
      throw new NoahAgentError('今月の要望は、もう送りました。', 409);
    }
    throw new NoahAgentError('要望は、応援した人だけが送れます。', 403);
  }

  /** 「応援した人」に出す名前。本人が出すと選んだ時だけ書き、やめたら消す（やめる操作は、段が外れた後でもできる）。 */
  async function setName(ownerId: string, input: { agentRef: unknown; name: unknown }) {
    await open();
    const agentRef = refOf(input.agentRef);
    if (input.name === null) {
      await stmt('DELETE FROM noah_supporter_names WHERE owner_id=? AND family_key=?', ownerId, agentRef).run();
      return agentRef;
    }
    const name = textOf(input.name, NOAH_SUPPORTER_LIMITS.name, false, '名前を確かめてください。');
    if (/:\/\/|@|www\./iu.test(name)) throw new NoahAgentError('名前に、リンクや連絡先は書けません。', 400);
    // 選び直した時は、選んだ時刻も新しくする（nameChosen が、この時刻を見る）。
    const written = await stmt(
      `INSERT INTO noah_supporter_names (owner_id, family_key, name, created_at)
        SELECT ?2, ?3, ?4, ?5 WHERE ${verified('?2', '?3', '?1')}
          AND ${openedByMaker('name_listed', '?3', '?6', '?1')}
        ON CONFLICT(owner_id, family_key) DO UPDATE SET name=excluded.name, created_at=excluded.created_at`,
      realm, ownerId, agentRef, name, deps.now(), await deps.creatorOf(agentRef),
    ).run();
    if (written.meta.changes !== 1) throw new NoahAgentError('名前は、応援した人だけが出せます。', 403);
    return agentRef;
  }

  return { ready, supported, view, setPerks, request, setName };
}
