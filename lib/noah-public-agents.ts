/**
 * 公益の Agent の印（R-noah-payments-04、W-noah-payments-5 の 1 段目）。付けるのも外すのも運営だけ（入口 lib/noah-akira-api.ts が審査者を確かめる）。
 * - 印が付いた Agent への応援では、応援する人が決済の実費を上乗せして、応援の額を全部、作った人へ渡す形を選べる（lib/noah-support-store.ts）。
 * - 印は、税の扱いを表さない。法人の形と税に関わる 2 段目は、専門家の確かめの後（docs/services/noah-public-fund.md）。
 * - 外した印の行も残す。同じ操作を 2 回送っても、結果は 1 回分。
 */
import { NoahAgentError } from './noah-agent-upload.ts';

function agentRefOf(value: unknown) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < 3 || text.length > 300) throw new NoahAgentError('Agent を確かめてください。', 400);
  return text;
}

function reasonOf(value: unknown) {
  const text = typeof value === 'string' ? value.trim() : '';
  const length = Array.from(text).length;
  if (length < 10 || length > 400) throw new NoahAgentError('理由を 10〜400 字で書いてください。', 400);
  return text;
}

export function createNoahPublicAgents(deps: { db: D1Database; now: () => number }) {
  const { db } = deps;

  /** 表があるか。まだ当てていない DB では、どの Agent にも印が無いと読む。 */
  async function ready() {
    const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='noah_public_agents'").first<{ name: string }>();
    return row?.name === 'noah_public_agents';
  }

  async function marked(agentRef: string) {
    if (!(await ready())) return false;
    return (await db.prepare('SELECT id FROM noah_public_agents WHERE family_key=? AND removed_at IS NULL').bind(agentRef).first<{ id: string }>()) !== null;
  }

  async function mark(actor: string, input: { agentRef?: unknown; reason?: unknown }) {
    const agentRef = agentRefOf(input.agentRef);
    const reason = reasonOf(input.reason);
    const written = await db.prepare(
      `INSERT INTO noah_public_agents (id, family_key, reason, marked_by, marked_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(family_key) WHERE removed_at IS NULL DO NOTHING`,
    ).bind(crypto.randomUUID(), agentRef, reason, actor, deps.now()).run();
    return { agentRef, publicGood: true, duplicate: written.meta.changes !== 1 };
  }

  async function unmark(actor: string, input: { agentRef?: unknown; reason?: unknown }) {
    const agentRef = agentRefOf(input.agentRef);
    const reason = reasonOf(input.reason);
    const written = await db.prepare(
      'UPDATE noah_public_agents SET removed_by=?, removed_at=?, removed_reason=? WHERE family_key=? AND removed_at IS NULL',
    ).bind(actor, deps.now(), reason, agentRef).run();
    return { agentRef, publicGood: false, duplicate: written.meta.changes !== 1 };
  }

  return { ready, marked, mark, unmark };
}
