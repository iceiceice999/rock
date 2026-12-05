// 「まだ誰も動かしていない」Agent（一覧の接続の札が unverified）を、1 つずつ動かして確かめる（task 129 の D6）。書き込みあり。
// scripts/noah-prod-check.mjs の unverified から呼ぶ（--write の時だけ）。本人の許可（2026-11-27）「D6 の確かめで、外の道具を呼んでよい」。
// 決まり:
// - ブラウザだけの本人として、知らない人と同じ API で行う（計画 → つなぐ → 道具の一覧 → 頼む → 成果を待つ → 切る）。
// - 呼ぶのは、読み取りだけと宣言され、入力の要らない道具を 1 つだけ、1 回。読み取りだけと宣言していない道具・入力の要る道具は呼ばない。
// - Noah の上限を守る（つなぐのは 6.5 秒おき、1 人 95 回まで。越えたら、2 つ目のブラウザだけの本人で行う）。
// - 頼んで成果が返った物は、Noah の決まりどおり「動いた」（L2）になる（lib/noah-ask.ts の markRan）。
// - 例外は入力の表（data/noah-tool-probe-inputs.json。--inputs で渡した時だけ）にある物。読み取りだけと宣言された「入力の要る」道具を、
//   表に書いた害の無い公開の入力で 1 回だけ呼ぶ（2026-12-04 の任された既定。task 146 の 8 章の 2）。成果に表の語が無ければ、動いたと数えない。
//   表を渡さない時の動きは、今までと同じ（入力の要らない道具だけ）。
import { randomUUID } from 'node:crypto';

const AUTH = /許可が要る|unauthori[sz]ed|authenticat|connect your .{0,40}account|api[ _-]?key|apikey|\b401\b|\b403\b|forbidden|token|sign ?in|login|subscription|credits?|quota/i;
// 入力は要らないと宣言しているのに、相手のサーバーが入力を求めた（宣言と違う）。
const INPUT = /required|validation|invalid (?:arg|input)|not valid|provide at least|say where|受け付けませんでした|give |da la/i;
const TRANSIENT = /rate limit|retry in|temporar|timed? ?out|try again later/i;

/** 1 件の記録を、表の分け方にする。 */
export function noahUnverifiedKind(row) {
  const error = String(row.error ?? '');
  const failed = ['tool-failed', 'ask-failed', 'ask-needs_user'].includes(row.result);
  if (row.result === 'works') return 'works';
  if (row.result === 'unexpected') return 'unexpected';
  if (row.result === 'input-tool-missing') return 'form-unusable';
  if (row.result === 'needs-key') return 'needs-key';
  if (failed && AUTH.test(error)) return 'needs-key';
  if (failed && TRANSIENT.test(error)) return 'transient';
  if (failed && INPUT.test(error)) return 'input-undeclared';
  if (row.result === 'needs-input') return 'needs-input';
  if (row.result === 'no-read-only-tool') return 'no-read-only-tool';
  if (['connect-failed', 'tools-error', 'plan-error'].includes(row.result)) return 'broken-connect';
  if (failed) return 'broken-tool';
  return 'other';
}

/** 一覧から、確かめる物を選ぶ。ids を渡した時は、札にかかわらずその物だけ（前の回で落ちた物の確かめ直し）。 */
export function noahUnverifiedTargets(families, { ids = [], limit = Infinity, inputs = null } = {}) {
  const wanted = new Set(ids);
  const picked = wanted.size ? families.filter((family) => wanted.has(family.id))
    : inputs ? families.filter((family) => inputs.has(family.id))
    : families.filter((family) => family.connect?.badge === 'unverified');
  return picked.slice(0, limit);
}

/** 入力の表（data/noah-tool-probe-inputs.json）を、Agent の ID から 1 行を引ける形にする。形の違う行は捨てる。 */
export function noahProbeInputTable(json) {
  const table = new Map();
  for (const entry of json?.entries ?? []) {
    if (typeof entry?.id !== 'string' || typeof entry?.tool !== 'string' || !entry.input || typeof entry.input !== 'object' || Array.isArray(entry.input)) continue;
    table.set(entry.id, { tool: entry.tool, input: entry.input, expect: typeof entry.expect === 'string' ? entry.expect : null });
  }
  return table;
}

/**
 * 表の 1 行を、道具の入力欄に合わせる。入力欄に無い項目は送らない。必須の欄が表で埋まらない時は null（呼ばない）。
 * form は GET /api/noah/connect/[id]/tools の 1 件の form（lib/noah-form.ts の NoahToolForm）。
 */
export function noahProbeFormInput(form, input) {
  if (!form?.usable || !Array.isArray(form.fields)) return null;
  const out = {};
  for (const field of form.fields) {
    if (Object.prototype.hasOwnProperty.call(input, field.name)) out[field.name] = input[field.name];
    else if (field.required) return null;
  }
  return out;
}

/** 成果の文に、表の語が入っているか。語が無い行は、空でない成果が返っただけで足りる。 */
export function noahProbeExpected(text, expect) {
  if (!expect) return typeof text === 'string' && text.trim().length > 0;
  return new RegExp(expect, 'iu').test(String(text ?? ''));
}

/** 表の道具を選ぶ。読み取りだけと宣言され、入力欄にでき、確かめの要らない物だけ。選べない時は、理由の文を返す。 */
export function noahProbeTableTool(list, entry) {
  const named = list.find((one) => one.name === entry.tool);
  if (!named) return { reason: '表の道具が一覧に無い' };
  if (!named.readOnly || named.needsConfirm) return { reason: '読み取りだけと宣言されていない' };
  if (!named.usable) return { reason: `入力欄にできない（${named.reason ?? '不明'}）` };
  const input = noahProbeFormInput(named.form, entry.input);
  if (!input) return { reason: '必須の欄が表で埋まらない' };
  return { tool: named, input };
}

export async function noahProdUnverified({ origin, limit = Infinity, ids = [], inputs = null, log = () => undefined }) {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const person = () => {
    const p = { cookie: '', scope: null, connects: 0 };
    p.call = async (path, { method = 'GET', body } = {}) => {
      const headers = { Origin: origin, Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 Noah-prod-check' };
      if (p.cookie) headers.Cookie = p.cookie;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (p.scope && method !== 'GET') headers['X-Rock-Owner-Scope'] = p.scope;
      const response = await fetch(origin + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'manual', signal: AbortSignal.timeout(90_000) });
      const set = response.headers.get('set-cookie');
      if (set?.startsWith('__Host-noah_access=')) p.cookie = set.split(';')[0];
      let data = null;
      try { data = await response.json(); } catch { /* not json */ }
      return { status: response.status, data };
    };
    p.start = async () => { await p.call('/api/noah/session', { method: 'POST' }); p.scope = (await p.call('/api/noah/profile')).data?.ownerScope ?? null; return p; };
    return p;
  };
  // 一覧を全部読む（20 件ずつ）。
  const families = [];
  for (let cursor = '', page = 0; page < 60; page++) {
    const listed = await fetch(`${origin}/api/noah/intake${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    if (!listed.ok) break;
    const data = await listed.json();
    families.push(...(data.items ?? []));
    cursor = data.next ?? data.cursor ?? data.nextCursor ?? '';
    if (!cursor) break;
    await sleep(300);
  }
  const targets = noahUnverifiedTargets(families, { ids, limit, inputs });
  let current = await person().start();
  let people = 1, lastConnect = 0;
  const rows = [];
  for (const family of targets) {
    if (current.connects >= 95) { current = await person().start(); people++; }
    const row = { id: family.id, name: family.name ?? null };
    try {
      const plan = await current.call(`/api/noah/connect-plan?agent=${encodeURIComponent(family.id)}`);
      if (plan.status !== 200) { row.result = 'plan-error'; row.error = plan.data?.error ?? null; }
      else if ((plan.data?.cost?.taps ?? 0) > 0 || (plan.data?.cost?.typed ?? 0) > 0) row.result = 'needs-key';
      else {
        const wait = 6500 - (Date.now() - lastConnect);
        if (wait > 0) await sleep(wait);
        lastConnect = Date.now();
        const connectionId = randomUUID();
        const connected = await current.call('/api/noah/connect', { method: 'POST', body: { id: connectionId, agentId: family.id, planSha256: plan.data.planSha256 } });
        current.connects++;
        if (connected.data?.state !== 'connected') { row.result = 'connect-failed'; row.error = connected.data?.error ?? null; }
        else {
          const tools = await current.call(`/api/noah/connect/${connectionId}/tools`);
          const list = tools.data?.tools ?? [];
          const tool = list.find((one) => one.usable && one.readOnly && one.required === 0 && !one.needsConfirm);
          const entry = inputs?.get(family.id) ?? null;
          if (tools.status !== 200) { row.result = 'tools-error'; row.error = tools.data?.error ?? null; }
          else if (entry) {
            // 入力の表にある物: 表の道具を、表の入力で 1 回だけ（上の決まりの例外。--inputs を渡した時だけ）。
            const picked = noahProbeTableTool(list, entry);
            if (!picked.tool) { row.result = 'input-tool-missing'; row.error = picked.reason; }
            else {
              row.tool = picked.tool.name;
              row.input = Object.keys(picked.input);
              const askId = randomUUID();
              const accepted = await current.call('/api/noah/ask', { method: 'POST', body: { id: askId, connectionId, form: { tool: picked.tool.name, toolSha256: picked.tool.sha256, input: picked.input }, screen: null } });
              if (accepted.status !== 202) { row.result = 'ask-refused'; row.error = accepted.data?.error ?? null; }
              else {
                let state = null, detail = null;
                for (let i = 0; i < 25 && !['succeeded', 'failed', 'needs_user', 'stopped'].includes(state); i++) {
                  await sleep(2500);
                  detail = await current.call(`/api/noah/ask/${askId}`);
                  state = detail.data?.state ?? null;
                }
                const text = detail?.data?.result?.text ?? '';
                row.chars = text.length;
                row.error = detail?.data?.error ?? detail?.data?.end?.message ?? null;
                row.result = state === 'succeeded' ? (noahProbeExpected(text, entry.expect) ? 'works' : 'unexpected') : state === 'failed' ? 'tool-failed' : `ask-${state ?? 'timeout'}`;
                // 部品のカードを書く人が読むための先頭だけ（この記録は Git に入れない。全文は出さない）。
                row.head = text.replace(/\s+/gu, ' ').slice(0, 280);
              }
            }
          }
          else if (!tool) row.result = list.some((one) => one.readOnly) ? 'needs-input' : 'no-read-only-tool';
          else {
            row.tool = tool.name;
            const askId = randomUUID();
            const accepted = await current.call('/api/noah/ask', { method: 'POST', body: { id: askId, connectionId, form: { tool: tool.name, toolSha256: tool.sha256, input: {} }, screen: null } });
            if (accepted.status !== 202) { row.result = 'ask-refused'; row.error = accepted.data?.error ?? null; }
            else {
              let state = null, detail = null;
              for (let i = 0; i < 25 && !['succeeded', 'failed', 'needs_user', 'stopped'].includes(state); i++) {
                await sleep(2500);
                detail = await current.call(`/api/noah/ask/${askId}`);
                state = detail.data?.state ?? null;
              }
              row.chars = (detail?.data?.result?.text ?? '').length;
              row.error = detail?.data?.error ?? detail?.data?.end?.message ?? null;
              row.result = state === 'succeeded' ? 'works' : state === 'failed' ? 'tool-failed' : `ask-${state ?? 'timeout'}`;
            }
          }
          const now = await current.call(`/api/noah/connect/${connectionId}`);
          await current.call(`/api/noah/connect/${connectionId}`, { method: 'POST', body: { action: 'disconnect', revision: now.data?.revision } });
        }
      }
    } catch (error) {
      row.result = 'script-error';
      row.error = String(error?.message ?? error).slice(0, 200);
    }
    row.kind = noahUnverifiedKind(row);
    rows.push(row);
    log(`${rows.length}/${targets.length} ${row.kind} ${family.id}`);
  }
  const counts = {};
  for (const row of rows) counts[row.kind] = (counts[row.kind] ?? 0) + 1;
  // ids で頼んだのに一覧に無い物（もう一覧から外れた物）。
  const missing = ids.filter((id) => !families.some((family) => family.id === id));
  return { ok: rows.every((row) => row.kind !== 'other'), listed: families.length, unverified: targets.length, people, counts, missing, rows };
}
