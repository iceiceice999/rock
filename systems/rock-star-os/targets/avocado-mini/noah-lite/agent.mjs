import { pathToFileURL } from 'node:url';
import { evePersonalPlan, readEveDeviceBuild } from '../../../../../lib/eve-personal-build.ts';
import { intent } from './route.mjs';

const OWNER = /^owner-v1:[a-f0-9]{64}$/u;
const UTTERANCE = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

/** 保存は送ったが、できたか確かめられない。失敗とも、止めたとも言わない。 */
export class Unsure extends Error {
  constructor() { super('できたか確かめられませんでした。Noahで確かめてください。'); }
}

export async function createConfirmedAgent({ request, utterance, port, confirm }, cookie, transport = fetch, tell = () => {}) {
  if (confirm !== true || typeof request !== 'string' || !request.trim() || Array.from(request).length > 48
      || intent(request) !== 'agent' || !UTTERANCE.test(utterance ?? '') || !Number.isInteger(port)
      || port < 1 || port > 65535 || !cookie || /[\r\n]/u.test(cookie)) throw new Error('Agent request invalid');
  const origin = `http://127.0.0.1:${port}`;
  const base = { Cookie: cookie, Origin: origin };
  const send = (path, body, owner, wait = 8000) => transport(origin + path, {
    redirect: 'error', signal: AbortSignal.timeout(wait),
    ...(body ? { method: 'POST', headers: { ...base, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': owner }, body: JSON.stringify(body) } : { headers: base }),
  });
  const personal = '/api/noah/personal-agents';
  const read = await send(personal);
  if (!read.ok) throw new Error('Agent owner unavailable');
  const { ownerScope, agents } = await read.json();
  if (!OWNER.test(ownerScope ?? '') || !Array.isArray(agents)) throw new Error('Agent owner unavailable');
  const existing = agents.find(item => item.id === utterance);
  if (existing && typeof existing.name === 'string') return { name: existing.name };

  const subject = request.normalize('NFKC').trim().replace(/[。！!]+$/u, '');
  const name = Array.from(subject.replace(/(?:agent|エージェント|係)\s*(?:を\s*)?(?:作って|つくって).*$/iu, '').trim()).slice(0, 18).join('') || '自分用Agent';
  const design = {
    name, summary: subject, input: '本人が渡した作業材料と条件', outcome: '依頼に沿った確認用の成果',
    acceptance: '依頼と条件を満たし、不明な事実は明示する。外部操作は行わない。',
    steps: [{ agentId: null, role: '材料と依頼を確かめる', output: '本人が確認できる成果を作る' }],
  };
  if (!evePersonalPlan(design)) throw new Error('Agent design invalid');
  const built = await send('/__noah/models/build-agent', { plan: design }, ownerScope, 125000);
  if (!built.ok) throw new Error('Local build unavailable');
  const build = await built.json();
  const deviceBuild = readEveDeviceBuild(build.build);
  if (build.ownerScope !== ownerScope || !deviceBuild) throw new Error('Local build invalid');
  let result, answered = false;
  // ここから先は、止めても保存されうる。eve.py は「止めました」と言わない。
  tell({ saving: true });
  try {
    const saved = await send(personal, { id: utterance, plan: design, confirm: true, deviceBuild }, ownerScope);
    answered = saved.status < 500;
    if (!saved.ok) throw new Error('Agent save unavailable');
    result = await saved.json();
  } catch (error) {
    // The reply may be lost after the save. Look the same ID up once before reporting failure.
    const again = await send(`${personal}?id=${utterance}`).catch(() => null);
    result = again?.ok ? await again.json().catch(() => null) : null;
    if (!result) throw answered ? error : new Unsure();
  }
  if (result.ownerScope !== ownerScope || result.agent?.id !== utterance) throw new Error('Agent save invalid');
  return { name };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    let input = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) {
      input += chunk;
      if (input.length > 2048) throw new Error('Input limit');
    }
    process.stdout.write(JSON.stringify(await createConfirmedAgent(JSON.parse(input), process.env.NOAH_LOCAL_COOKIE)));
  } catch {
    process.stderr.write('自分用Agentを作れませんでした。\n');
    process.exitCode = 1;
  }
}
