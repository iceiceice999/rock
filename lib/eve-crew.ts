// 本人が選ぶ役割表。仕事の種類ごとに頭脳を1つ割り当てる。
// 依頼文・Agentの設計案・モデルの返答は、仕事の種類だけを書ける。モデル名や接続先は書けない。
export const CREW_WORK = ['design', 'code', 'write', 'search', 'chores'] as const;
export type CrewWork = (typeof CREW_WORK)[number];
export const CREW_WORK_LABEL: Record<CrewWork, string> = {
  design: '設計・判断・見直し',
  code: 'コードと操作手順',
  write: '文章',
  search: 'ウェブの検索',
  chores: '抜き出し・分類・整形',
};

export type CrewEngine = {
  provider: 'claude' | 'codex' | 'local' | 'huihui';
  model: string; // local の auto は、端末にある通常版から工程別に選ぶ
  external: boolean;
  search: boolean;
};
const claude = (model: string): CrewEngine => ({ provider: 'claude', model, external: true, search: true });
const local = (model: string): CrewEngine => ({ provider: 'local', model, external: false, search: false });
export const CREW_ENGINES: Readonly<Record<string, CrewEngine>> = Object.freeze({
  fable: claude('claude-fable-5-2'),
  opus: claude('claude-opus-5-6'),
  sonnet: claude('claude-sonnet-5-6'),
  haiku: claude('claude-haiku-5-5'),
  codex: { provider: 'codex', model: 'codex', external: true, search: false },
  qwen: local('auto'),
  'qwen2.5:1.5b': local('qwen2.5:1.5b'),
  'qwen3:4b': local('qwen3:4b'),
  // 同意と版の照合が済んだ物だけ。ここに書いてあっても、同意がなければ動かない。
  huihui: { provider: 'huihui', model: 'huihui', external: false, search: false },
});

export type Crew = { name: string; seats: Partial<Record<CrewWork, string>> };
export const CREWS: Readonly<Record<string, Crew['seats']>> = Object.freeze({
  claude: { design: 'fable', code: 'opus', write: 'opus', search: 'sonnet', chores: 'sonnet' },
  mix: { design: 'huihui', code: 'codex', write: 'opus', search: 'sonnet', chores: 'qwen' },
  local: { design: 'qwen', code: 'qwen', write: 'qwen', chores: 'qwen' },
});

export const isCrewWork = (value: unknown): value is CrewWork =>
  typeof value === 'string' && (CREW_WORK as readonly string[]).includes(value);

export function checkCrew(crew: Crew): Crew {
  if (!crew || typeof crew !== 'object' || typeof crew.name !== 'string' || !crew.seats ||
      Object.keys(crew).length !== 2) throw Error('役割表の形を確認してください。');
  for (const [work, engine] of Object.entries(crew.seats)) {
    if (!isCrewWork(work)) throw Error('役割は ' + CREW_WORK.join(' / ') + ' から選んでください。');
    if (!Object.hasOwn(CREW_ENGINES, engine))
      throw Error('モデルは ' + Object.keys(CREW_ENGINES).join(' / ') + ' から選んでください。');
    if (work === 'search' && !CREW_ENGINES[engine].search) throw Error(engine + ' は検索の担当にできません。');
  }
  for (const work of CREW_WORK) {
    if (work !== 'search' && !crew.seats[work]) throw Error(work + ' の担当がありません。');
  }
  return crew;
}

// 例: claude ／ mix ／ claude+code=codex+chores=qwen
export function readCrew(spec: string): Crew {
  const [name, ...changes] = spec.split('+');
  if (!Object.hasOwn(CREWS, name)) throw Error('役割表は ' + Object.keys(CREWS).join(' / ') + ' から選んでください。');
  const seats = { ...CREWS[name] };
  for (const change of changes) {
    const [work, engine, ...rest] = change.split('=');
    if (!isCrewWork(work) || !engine || rest.length) throw Error('入れ替えは +code=codex の形で指定してください。');
    seats[work] = engine;
  }
  return checkCrew({ name: spec, seats });
}
