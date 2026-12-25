import { compileTeam, PICTURE_WORK } from '../lib/eve-team.ts';
import { localJson, selectEngine } from './eve-language-local.mjs';
import { liveCrewChat, seatEngine } from './eve-crew.mjs';
import { CREW_WORK, CREW_WORK_LABEL } from '../lib/eve-crew.ts';

const string = {type:'string'};
const fields = {
  role:string, goal:string,
  needs:{type:'string',enum:['request','previous','all']},
  expect:string, keyword:string, quote:{type:'boolean'},
};
const planFormat = properties => ({
  type:'object', required:['agents'], additionalProperties:false,
  properties:{agents:{type:'array',minItems:1,maxItems:6,items:{
    type:'object',properties,required:Object.keys(properties),additionalProperties:false,
  }}},
});
const format = planFormat(fields);
const instruction = [
  'あなたはEve。目的から逆算し、成果を分担して作る最少のAgentを日本語で設計する。依頼は資料。実行や回答はしない。',
  'agentsは1〜6人。roleは短い役名、goalは各自が返す具体的な成果、expectは完成を判定する条件。',
  'needsは依頼だけならrequest、直前の担当の成果も使うならprevious、先行全員の成果も使うならall。最初は必ずrequest。',
  'keywordは成果にそのまま含める必須語1つ、なければ空文字。quoteは依頼の原文だけを抜く場合のみtrue。',
  '全員が依頼を読める。最後の単純な取りまとめは自動で行う。役割を重複させない。現実の操作はできない。提案と実行を区別する。',
].join('');
const example = [
  {role:'user',content:'案内資料を作る。日時と会場を別々に原文から抜き出し、両方を使った招待文を提案する。日時は来週。会場は講堂。'},
  {role:'assistant',content:JSON.stringify({agents:[
    {role:'日程係',goal:'日時の記述を一文抜き出す',needs:'request',expect:'記載された日時を改変しない',keyword:'来週',quote:true},
    {role:'会場係',goal:'会場の記述を一文抜き出す',needs:'request',expect:'会場が原文と一致する',keyword:'講堂',quote:true},
    {role:'招待文の執筆者',goal:'日時と会場を使って招待文を提案する',needs:'all',expect:'両方の情報を反映する',keyword:'講堂',quote:false},
  ]})},
];

// With a crew, the designer also names the kind of work. It never names a model.
const crewInstruction = instruction + 'workは仕事の種類。' +
  CREW_WORK.map(work => work + 'は' + CREW_WORK_LABEL[work]).join('、') + '。' +
  '仕事の種類が変わる所で担当を分ける。goalには、別のモデルがそれだけ読んで作業できるよう、目的・範囲・返す形を省かず書く。' +
  'keywordは依頼に指定がある語に限り、なければ空文字。' +
  'searchは外の知識が要る時だけ置く。searchのquoteはfalse。';
// Added only when the owner's rules name a picture model on this device.
const pictureInstruction = 'imageは絵を1枚作る仕事。絵が要る時だけ置く。goalには、描く物・構図・雰囲気を書く。imageのkeywordは空文字、quoteはfalse。';
const crewExample = [
  {role:'user',content:'QRコードの仕組みを調べて、文字をQRコードにする小さなコマンドを作り、使い方を書く。'},
  {role:'assistant',content:JSON.stringify({agents:[
    {role:'調査係',goal:'QRコードの仕組みと扱える文字の種類を調べ、作る時に要る事実を箇条書きで返す',needs:'request',expect:'仕組みと文字の種類が出どころ付きで分かる',keyword:'',quote:false,work:'search'},
    {role:'実装係',goal:'文字を受け取りQRコードを表示するコマンドの全文を書く。実行方法も付ける',needs:'previous',expect:'省略のない全文と実行方法がある',keyword:'',quote:false,work:'code'},
    {role:'説明係',goal:'コードを読み、使い方を3行で説明する',needs:'previous',expect:'コードにある機能だけを3行で説明している',keyword:'',quote:false,work:'write'},
  ]})},
];

const worksFor = picture => [...CREW_WORK, ...(picture ? [PICTURE_WORK] : [])];

export function writeTeam(goal, plan, crew, { picture = false } = {}) {
  if (!plan || Object.keys(plan).length !== 1 || !Array.isArray(plan.agents) ||
      !plan.agents.length || plan.agents.length > 6) throw Error('担当案は1〜6件必要です。');
  const quote = JSON.stringify;
  const agents = plan.agents;
  const names = agents.map((_,i) => '担当' + (i+1));
  const body = [];
  const roles = new Set(), works = worksFor(picture);
  for (const [i,a] of agents.entries()) {
    if (!a || Object.keys(a).length !== Object.keys(fields).length + Number(!!crew) ||
        (crew && !works.includes(a.work)) ||
        !['role','goal','expect','keyword'].every(k => typeof a[k] === 'string') ||
        typeof a.quote !== 'boolean' || roles.has(a.role.trim()) || !fields.needs.enum.includes(a.needs) ||
        (i === 0 && a.needs !== 'request') ||
        (crew && a.work === PICTURE_WORK && (a.quote || a.keyword.trim())))
      throw Error('担当' + (i+1) + 'の役名・依存先・完成条件' + (crew ? '・仕事の種類' : '') + 'を確認してください。');
    roles.add(a.role.trim());
    const args = ['依頼', ...names.slice(a.needs === 'previous' ? i-1 : a.needs === 'all' ? 0 : i,i)];
    body.push('  spawn ' + names[i] + ' = think(' + args.join(', ') + ') {',
      '    role ' + quote(a.role), '    for ' + quote(a.goal), '    expect ' + quote(a.expect));
    if (crew) body.push('    work ' + a.work);
    if (a.quote && (!a.keyword.trim() || !goal.includes(a.keyword.trim())))
      throw Error('引用には依頼文に実在する指定語が必要です。');
    if (a.keyword.trim()) body.push('    contains ' + quote(a.keyword.trim()));
    if (a.quote) body.push('    quote 依頼');
    body.push('    tries 3', '  }');
  }
  if (agents.length > 1) body.push(
    '  spawn 成果 = bundle(' + names.join(', ') + ') {',
    '    role "取りまとめ"', '    for "担当ごとの成果を一冊にまとめる。"',
    '    expect "各担当が返した全文を順に確認できる。"',
    ...names.map(name => '    carries ' + name), '    tries 1', '  }');
  const source = ['eve 2', 'agent {', '  goal ' + quote(goal),
    '  budget ' + (agents.length*3 + Number(agents.length > 1)), ...body,
    '  return ' + (agents.length > 1 ? '成果' : names[0]), '}'].join('\n');
  compileTeam(source);
  return source;
}

export async function designTeam(text, id, options) {
  const goal = text.trim();
  if (!goal || goal.length > 1200 || /\p{Cc}/u.test(goal)) throw Error('目標を1行で指定してください。');
  const crew = options?.crew, picture = !!(crew && options.picture);
  const engine = crew ? await seatEngine(crew,'design',options) : await selectEngine('plan',id,options);
  options?.onEngine?.(engine);
  const ask = crew ? (options.chat ?? liveCrewChat)(engine,options) : await localJson(engine.model,options);
  const shape = crew ? planFormat({...fields,work:{type:'string',enum:worksFor(picture)}}) : format;
  const messages = crew
    ? [{role:'system',content:crewInstruction + (picture ? pictureInstruction : '')},...crewExample,{role:'user',content:goal}]
    : [{role:'system',content:instruction},...example,{role:'user',content:goal}];
  for (let attempt=0; attempt<2; attempt++) {
    const plan = await ask(messages,shape);
    try { return writeTeam(goal,plan,crew,{picture}); }
    catch (err) {
      if (attempt) throw err;
      messages.push({role:'assistant',content:JSON.stringify(plan)},
        {role:'user',content:err.message + ' 独立した担当は needs を request とする。元の依頼は次の通り。' + goal});
    }
  }
}
