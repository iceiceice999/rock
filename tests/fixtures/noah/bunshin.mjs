import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createNoahBunshinService } from '../../../lib/noah-bunshin-api.ts';
import { createNoahBunshinStore } from '../../../lib/noah-bunshin-store.ts';
import { NOAH_BUNSHIN_CIPHER_INFO } from '../../../lib/noah-bunshin.ts';
import { noahSnsCipher } from '../../../lib/noah-sns-accounts.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../../../lib/owner-intent.ts';
import { d1 } from './sns.mjs';

export const ddl = readFileSync(new URL('../../../drizzle/0099_noah_bunshin.sql', import.meta.url), 'utf8');
// 0103 は、取り込みの印・モデルの回数・仮の OK を開けた理由・聞いた物の種類の表を足す（審議 noah-proxy の W-2・4・5・7）。
export const ddlScale = readFileSync(new URL('../../../drizzle/0103_noah_bunshin_scale.sql', import.meta.url), 'utf8');
export const ORIGIN = 'https://noah.test';
export const OWNER = 'bunshin-test-owner';
export const OTHER = 'bunshin-test-asker';
export const NOW = Date.UTC(2026, 11, 24, 3);
export const DAY = 86_400_000;

export function bunshinWorld(t, { open = true, replies = [], model = true, answerOpen = false, provisionalOpen = false, operators = [], dailyModelCalls } = {}) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(ddl);
  sql.exec(ddl);
  sql.exec(ddlScale);
  sql.exec(ddlScale);
  t.after(() => sql.close());
  const { db, writes } = d1(sql);
  const cipher = noahSnsCipher('ab'.repeat(32), NOAH_BUNSHIN_CIPHER_INFO);
  const prompts = [], notices = [];
  let time = NOW, next = 0, active = OWNER, authCalls = 0, code = 0;
  const service = createNoahBunshinService({
    open, answerOpen, provisionalOpen, dailyModelCalls,
    authenticate: async (request) => { authCalls++; return request.headers.get('x-bunshin-test-actor') ?? active; },
    store: createNoahBunshinStore({ db }),
    cipher,
    uuid: () => '00000000-0000-4000-8000-' + String(++next).padStart(12, '0'),
    code: () => (++code).toString(16).padStart(32, '0'),
    now: () => time,
    isOperator: async (owner) => operators.includes(owner),
    generate: model ? async (prompt) => {
      prompts.push(prompt);
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      return JSON.stringify(typeof reply === 'function' ? await reply(prompt) : reply ?? {});
    } : null,
    notify: async (who, source) => { notices.push({ who, source }); },
  });
  const make = async (method, body, headers, actor = active) => {
    const response = await service.handle(new Request(ORIGIN + '/api/noah/bunshin', {
      method, headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(actor), 'x-bunshin-test-actor': actor, ...headers },
      ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
    }));
    return { status: response.status, body: await response.json() };
  };
  return { sql, cipher, service, writes, prompts, notices, replies,
    get: () => make('GET'), post: (body, headers = {}) => make('POST', body, headers),
    getAs: (actor) => make('GET', undefined, {}, actor), postAs: (actor, body) => make('POST', body, {}, actor),
    rows: (table) => sql.prepare('SELECT * FROM noah_bunshin_' + table + ' ORDER BY rowid').all(),
    as: (owner) => { active = owner; }, advance: (ms) => { time += ms; }, calls: () => authCalls, now: () => time,
  };
}
