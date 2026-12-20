// One public lead. Untrusted listing text never crosses the USB connection.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCoconalaPublicPage, readCoconalaRequest, postingFromCoconalaPage } from '../lib/noah-coconala-pages.ts';
import { readPostingConstraints } from '../lib/sky-gig-desk.ts';
import { day } from './eve-revenue-evidence.mjs';
import { developmentType, opportunityType, restrictedBrief } from './eve-revenue-scheme.mjs';

export function publicLead(page, now) {
  const kind = developmentType(page) ? 'dev' : opportunityType(page);
  if (!kind || restrictedBrief(page) || !/^[1-9]\d{0,8}$/u.test(page.requestId) || !page.open ||
      !Number.isInteger(page.applicants) || page.applicants < 0 || page.applicants > 65535 ||
      !page.brief || page.brief.length >= 12000) return null;
  const posting = postingFromCoconalaPage(page);
  const constraints = readPostingConstraints(posting);
  const amount = posting.budgetMaxYen;
  if (constraints.aiUse === 'not_allowed' || constraints.containsPersonalOrSecretData ||
      !Number.isSafeInteger(amount) || amount <= 0 || amount > 10000000 || !posting.closesOn) return null;
  const days = (Date.parse(posting.closesOn) - Date.parse(day(now))) / 86400000;
  if (!(days >= 1 && days <= 365)) return null;
  return [kind, page.requestId, amount, page.applicants, days, Math.floor(now / 1000)];
}

export async function relay(id, root, send = viaUsb, read = readCoconalaPublicPage) {
  const stopped = () => existsSync(join(root, 'STOP'));
  if (stopped() || !/^[1-9]\d{0,8}$/u.test(id)) return 'held';
  const url = 'https://coconala.com/requests/' + id;
  const record = publicLead(readCoconalaRequest(await read(url), url), Date.now());
  if (!record || stopped()) return 'held';
  return send(record);
}

function viaUsb(fields) {
  const python = join(homedir(), 'Documents/Eve-Cardputer/.venv/bin/python');
  const script = fileURLToPath(new URL('../systems/rock-star-os/targets/avocado-mini/noah-lite/work_relay.py', import.meta.url));
  return execFileSync(python, ['-B', script, ...fields.map(String)], {
    encoding: 'utf8', timeout: 20000, maxBuffer: 1024, stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

if (import.meta.main) {
  const root = join(homedir(), 'Library/Application Support/Noah/avokado-orders');
  console.log(await relay(process.argv[2] ?? '', root));
}
