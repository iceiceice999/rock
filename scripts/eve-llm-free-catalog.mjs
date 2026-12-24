// Offline only. Rebuild with --prepare=<upstream data directory> > scripts/eve-llm-free-catalog.json
// The published files are data, never code, endpoints, credentials or instructions.
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isNoahUnfilteredModelName } from '../lib/noah-model-catalog.mjs';
import { eveShelfCurrent } from '../lib/eve-shelf-current.ts';
import { compareFreeCatalog } from '../lib/eve-llm-free-catalog.ts';

function prepare(directory) {
  const revision = 'be44c5d654178be46d5e28854ef7d224fa5e30d1';
  function read(name, sha256) {
    const file = join(directory, name + '.json');
    const info = statSync(file);
    if (!info.isFile() || info.size > 1_000_000) throw Error('カタログのファイルを確認してください。');
    const bytes = readFileSync(file);
    if (createHash('sha256').update(bytes).digest('hex') !== sha256)
      throw Error('カタログが指定の版と異なります。' + name);
    return JSON.parse(bytes);
  }
  const providers = read('providers', '4afde989a358ba2d632b8dd1c1dbb05be329b0daa959162aacc509b87050f628');
  const models = read('models', 'd0e87690b74067f02ee45145163bb5d69a05a9f072cfb7f396380896247ed820');
  const cloud = models.filter(m => providers.some(p => p.id === m.provider));
  const source = {
    attribution: 'Awesome Free AI APIs by @RitOnchain - https://github.com/RitOnchain/awesome-free-ai-apis',
    license: 'https://creativecommons.org/licenses/by/4.0/', revision,
    changes: '抜粋。事業者を無料枠の種類で整理し、モデルは通常の会話用で識別子がある行に限定。URLと自由記述を除外。',
    providerCount: providers.length, routeCount: cloud.length, familyCount: new Set(cloud.map(m => m.family)).size,
  };
  const rows = providers.map(p => ({
    provider: p.id, tier: p.tier, card: p.card, checked: p.verified, flags: p.flags,
    // Syntax match only. Never copy a URL or trust a route's openai_compatible flag as evidence of readiness.
    chatV1: p.openai_compatible === true && p.base_url.endsWith('/v1'),
    models: cloud.filter(m => m.provider === p.id && m.type === 'chat' && m.id &&
      ![p.id, m.id, m.family, m.name].some(isNoahUnfilteredModelName)).map(m => [m.id, m.family, m.context]),
  })).filter(p => p.models.length);
  return '{"source":' + JSON.stringify(source) + ',\n"providers":[\n' + rows.map(p => JSON.stringify(p)).join(',\n') + '\n]}\n';
}

const string = { type: 'string' };
const { values } = parseArgs({ options: {
  prepare: string, step: string, provider: string, family: string, model: string, tier: string,
  'no-card': { type: 'boolean' }, 'input-bytes': string, 'account-left': string, 'owner-left': string,
  help: { type: 'boolean' },
} });
if (values.help) {
  console.log(`node --experimental-strip-types scripts/eve-llm-free-catalog.mjs [--step=extract] [--input-bytes=4096]
  [--tier=permanent|renewable|trial] [--no-card] [--family=gpt-oss-20b] [--provider=cloudflare-workers-ai] [--model=ID]
  [--account-left=残りneuron --owner-left=本人の残りneuron]
手元での比較のみ。入力はモデルへ渡すJSON全体のバイト数。残量は取り置き分を除いた値です。
固定版の再作成は --prepare=上流のdataディレクトリ を指定し、出力を保存してください。`);
} else if (values.prepare !== undefined) {
  process.stdout.write(prepare(values.prepare));
} else {
  const count = key => {
    if (values[key] === undefined) return undefined;
    if (!/^\d+$/.test(values[key])) throw Error(key + ' は整数で指定してください。');
    return Number(values[key]);
  };
  const snapshot = JSON.parse(readFileSync(new URL('./eve-llm-free-catalog.json', import.meta.url), 'utf8'));
  const report = compareFreeCatalog(snapshot, await eveShelfCurrent(Date.now()), {
    step: values.step ?? 'extract', inputBytes: count('input-bytes') ?? 4096,
    provider: values.provider, family: values.family, model: values.model, tier: values.tier, noCard: values['no-card'],
    accountLeft: count('account-left'), ownerLeft: count('owner-left'),
  });
  console.log(JSON.stringify(report, null, 2));
}
