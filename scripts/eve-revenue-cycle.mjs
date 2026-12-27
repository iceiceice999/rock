import { createHash } from 'node:crypto';
import { hasCurrentProfileConsent } from '../lib/noah-profile-contract.ts';
import { noahGenomeRoot, noahGenomeFuse } from '../lib/noah-genome.ts';
import { buildEngineeringAgent } from '../lib/eve-agent-engineering.ts';
import { readNoahArchive } from '../lib/noah-source-archive.ts';

import { roles, revenueRules, inspectDraft } from '../lib/eve-revenue-rules.ts';
export function registration(view) {
  if (
    !view?.ownerScope ||
    view.browserOwned !== false ||
    !view.available ||
    view.paused !== false ||
    !view.reuseEnabled ||
    !Array.isArray(view.consents) ||
    !hasCurrentProfileConsent(view)
  )
    throw Error('登録情報の利用待ち');
  const skills = roles
    .filter(([, pattern]) => pattern.test(view.fields?.skills ?? ''))
    .map(([key]) => key);
  if (!skills.length) throw Error('対応スキル待ち');
  return {
    owner: createHash('sha256').update(view.ownerScope).digest('hex'),
    revision: view.revision,
    skills,
  };
}

export function setup(db) {
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS agents (owner TEXT, role TEXT, version INTEGER, genome TEXT, feedback TEXT, zip BLOB,
      PRIMARY KEY(owner,role,version));
    CREATE TABLE IF NOT EXISTS work (owner TEXT, id TEXT, title TEXT, budget TEXT, role TEXT, version INTEGER,
      result TEXT, state TEXT, checks TEXT, elapsed INTEGER, created INTEGER, PRIMARY KEY(owner,id));`);
}

// Execute only the freshly compiled Noah message builder, never code from a listing or the database.
async function execute(agent, row, infer, signal, operation) {
  const file = readNoahArchive(agent.bytes).find((f) => f.name === 'agent.mjs');
  const { messages } = await import(
    'data:text/javascript;base64,' + Buffer.from(file.bytes).toString('base64')
  );
  return infer(
    agent.selection.model,
    messages(JSON.stringify({ title: row.title, brief: row.visible_text })),
    signal,
    ['課題', '試作', '検収', '提案', '確認事項'],
    operation,
  );
}

export async function cycle({
  db,
  profile,
  discover,
  infer,
  signal,
  owner,
  turn,
  assertActive = () => {},
}) {
  async function check() {
    signal.throwIfAborted();
    const next = await profile();
    assertActive();
    signal.throwIfAborted();
    if (next.owner !== owner) throw Error('本人の変更');
    return next;
  }
  const current = await check();
  const seen = db
    .prepare(
      'SELECT id FROM work WHERE owner=? ORDER BY created DESC LIMIT 500',
    )
    .all(owner)
    .map((r) => r.id);
  const [scanned, rows] = await discover(seen, turn, signal);
  let saved = 0;
  for (const row of rows.slice(0, 2)) {
    const {
      request_id: id,
      title,
      visible_text: brief,
      displayed_budget: budget,
    } = row;
    if (
      !/^\d+$/.test(id) ||
      !/[1-9１-９]/.test(budget) ||
      !/円/.test(budget) ||
      db.prepare('SELECT 1 FROM work WHERE owner=? AND id=?').get(owner, id)
    )
      continue;
    const role = roles.find(
      ([key, re]) =>
        current.skills.includes(key) &&
        re.test(title + ' ' + row.category + ' ' + brief),
    );
    if (!role) continue;
    const key = role[0];
    const latest = db
      .prepare(
        'SELECT version,genome,feedback FROM agents WHERE owner=? AND role=? ORDER BY version DESC LIMIT 1',
      )
      .get(owner, key);
    let version = latest?.version ?? 1;
    let feedback = latest?.feedback ?? '';
    let genome = latest && JSON.parse(latest.genome);
    const pending = [];
    const checks = [];
    const started = Date.now();
    let output;
    for (let attempt = 0; attempt < 2; attempt++) {
      if ((await check()).revision !== current.revision)
        throw Error('登録情報の変更');
      const agent = buildEngineeringAgent(revenueRules(role, feedback));
      if (!genome || attempt) {
        const header = {
          ref: 'eve-offer-' + key + '@' + version,
          born: new Date().toISOString().slice(0, 10),
          maker: 'eve',
          topic: key,
        };
        genome = !genome
          ? noahGenomeRoot(header)
          : noahGenomeFuse({
              ...header,
              born: genome.born, // 新しい版でも、生まれた日は変えない。
              previous: genome,
              units: [
                { key: 'self', inherit: genome.active[0].origin },
                { key: 'revision-' + version },
              ],
            });
        pending.push([
          owner,
          key,
          version,
          JSON.stringify(genome),
          feedback,
          agent.bytes,
        ]);
      }
      const operation = key === 'code' ? 'code' : key === 'translation' ? 'synthesize' : 'plan';
      output = await execute(agent, row, infer, signal, attempt ? 'revise' : operation);
      const errors = inspectDraft(output, brief);
      checks.push({ version, errors });
      if (!errors.length || attempt || feedback === errors.join('。')) break;
      feedback = errors.join('。');
      version++;
    }
    if ((await check()).revision !== current.revision)
      throw Error('登録情報の変更');
    signal.throwIfAborted();
    db.exec('BEGIN IMMEDIATE');
    try {
      assertActive();
      const ok = !checks.at(-1).errors.length;
      // A failed challenger cannot displace the previous route.
      for (const args of pending) {
        if (args[2] === 1 || ok)
          db.prepare('INSERT INTO agents VALUES (?,?,?,?,?,?)').run(...args);
      }
      db.prepare('INSERT INTO work VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        owner,
        id,
        title,
        budget,
        key,
        ok ? version : null,
        ok ? output : null,
        ok ? '本人確認待ち' : '要再設計',
        JSON.stringify(checks),
        Date.now() - started,
        Date.now(),
      );
      db.exec('COMMIT');
      saved++;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return { scanned, saved };
}
