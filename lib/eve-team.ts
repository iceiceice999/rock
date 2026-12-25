import { lexEve } from './eve-language.ts';
import { CREW_WORK, isCrewWork, type CrewWork } from './eve-crew.ts';

/** 絵を1枚作る仕事。席は足さず、指示文は文章の席が書く。 */
export const PICTURE_WORK = 'image';
export type EveWork = CrewWork | typeof PICTURE_WORK;

// Each spawn is a separate AMC task. Names are local bindings, never file paths.
export type EveChild = {
  name: string;
  role: string;
  scheme: 'think' | 'bundle' | 'pick' | 'render';
  template?:string;
  work?:EveWork;
  inputs: string[];
  goal: string;
  expect: string;
  rules: Array<{ kind:'contains' | 'quote' | 'carries'; value:string }>;
  tries: number;
};
export type EveTeam = {
  schema:'eve-language/2'; goal:string; children:EveChild[]; budget:number; deliver:string;
};

export function compileTeam(source:string): EveTeam {
  const tokens = lexEve(source);
  let i = 0;
  const at = () => tokens[i];
  const fail = (why:string): never => {
    throw new SyntaxError(at().line + '行' + at().column + '列　' + why);
  };
  function accept(value:string) {
    if (at().text !== value) return false;
    i++;
    return true;
  }
  function want(value:string) {
    if (!accept(value)) fail('「' + value + '」が必要です。');
  }
  function name() {
    const n = at().text;
    if (!/^[\p{L}_]/u.test(n) || n.length > 64 ||
      ['__proto__','prototype','constructor','eve','agent','goal','budget','spawn','role','for','expect',
        'return','tries','contains','quote','carries','think','bundle','pick','render','scheme','format'].includes(n)) fail('名前を確認してください。');
    i++;
    return n;
  }
  function literal(max=600):string {
    let value;
    try { value = JSON.parse(at().text); } catch { fail('文字列が必要です。'); }
    if (typeof value !== 'string' || !value.trim() || value.length > max || /[\p{Cc}]/u.test(value))
      fail('空白・制御文字・文字数を確認してください。');
    i++;
    return value;
  }
  function count(max:number) {
    const value = at().text;
    if (!/^[1-9][0-9]?$/u.test(value) || Number(value) > max) fail('1〜' + max + ' の整数が必要です。');
    i++;
    return Number(value);
  }
  function parameters() {
    want('(');
    const names:string[] = [];
    do {
      const param = name();
      if (names.includes(param)) fail('入力名が重複しています。');
      names.push(param);
    } while (accept(','));
    want(')');
    return names;
  }
  function conditions(inputs:string[]) {
    const rules:EveChild['rules'] = [];
    while (['contains','quote','carries'].includes(at().text)) {
      if (rules.length >= 16) fail('照合条件は16個までです。');
      if (accept('contains')) rules.push({ kind:'contains',value:literal(160) });
      else {
        const kind = accept('quote') ? 'quote' : (want('carries'), 'carries');
        const ref = name();
        if (!inputs.includes(ref)) fail('照合にはこの担当の入力を指定してください。');
        rules.push({ kind,value:ref });
      }
    }
    return rules;
  }
  function primitive():EveChild['scheme'] {
    if (accept('think')) return 'think';
    if (accept('bundle')) return 'bundle';
    if (accept('pick')) return 'pick';
    if (accept('render')) return 'render';
    return fail('未定義のスキームです。');
  }
  const schemes = new Map<string,Pick<EveChild,'inputs'|'scheme'|'tries'|'rules'>>();
  const children:EveChild[] = [];
  const available = new Set(['依頼']);
  want('eve'); want('2');
  while (accept('scheme')) {
    const id = name();
    if (schemes.has(id) || id === '依頼') fail('スキームの名前が重複しています。');
    const inputs = parameters();
    want('=');
    const scheme = primitive();
    want('{');
    const rules = conditions(inputs);
    want('tries'); const tries = count(scheme === 'think' ? 5 : 1);
    want('}');
    schemes.set(id,{inputs,scheme,rules,tries});
  }
  want('agent'); want('{');
  want('goal'); const goal = literal(1200);
  want('budget'); const budget = count(60);
  while (accept('spawn')) {
    if (children.length >= 12) fail('子Agentは12件までです。');
    const binding = name();
    if (available.has(binding) || schemes.has(binding)) fail('同じ名前を再定義できません。');
    want('=');
    const definition = schemes.get(at().text);
    if (definition) i++;
    const scheme = definition?.scheme ?? primitive();
    const inputs = parameters();
    if (inputs.some(n => !available.has(n))) fail('未定義または循環した入力です。');
    if (definition && definition.inputs.length !== inputs.length) fail('スキームの引数の数が一致しません。');
    if (scheme === 'pick' && inputs.length !== 1) fail('pick の入力は1件です。');
    want('{');
    want('role'); const role = literal(80);
    want('for'); const purpose = literal();
    want('expect'); const expect = literal();
    let work:EveWork | undefined;
    if (scheme === 'think' && accept('work')) {
      const value = at().text;
      if (!isCrewWork(value) && value !== PICTURE_WORK)
        return fail('仕事の種類は ' + [...CREW_WORK, PICTURE_WORK].join(' / ') + ' です。');
      work = value;
      i++;
    }
    const template = scheme === 'render' ? (want('format'), literal(1000)) : undefined;
    if (template) {
      const refs = [...template.matchAll(/\{([^{}]*)\}/gu)].map(m=>m[1]);
      if (refs.some(ref=>!inputs.includes(ref)) || inputs.some(ref=>!refs.includes(ref)) ||
          /[{}]/u.test(template.replace(/\{[^{}]*\}/gu,''))) fail('書式の差し込みと入力名が一致しません。');
    }
    const inherited = definition?.rules.map(r => ({ ...r, value:r.kind === 'contains' ? r.value :
      inputs[definition.inputs.indexOf(r.value)] })) ?? [];
    const rules = [...inherited,...conditions(inputs)];
    if (scheme === 'pick' && !rules.some(r=>r.kind==='contains')) fail('pick の検索語を contains で指定してください。');
    if (work === 'search' && rules.some(r=>r.kind==='quote')) fail('検索の成果は入力の原文と照合できません。');
    if (work === PICTURE_WORK && rules.some(r=>r.kind!=='contains')) fail('絵の成果は入力の原文と照合できません。');
    const tries = definition?.tries ?? (want('tries'),count(scheme === 'think' ? 5 : 1));
    want('}');
    if (scheme === 'bundle' && inputs.includes('依頼')) fail('まとめる対象には子Agentの成果を指定してください。');
    children.push({ name:binding, scheme, role, goal:purpose, expect, rules, inputs, tries,
      ...(work ? {work} : {}), ...(template ? {template} : {}) });
    available.add(binding);
  }
  want('return'); const deliver = name();
  want('}');
  if (at().text) fail('宣言の後に余分な入力があります。');
  if (!children.length || !available.has(deliver) || deliver === '依頼') fail('返す成果がありません。');
  const needed = new Set([deliver]);
  for (const child of [...children].reverse()) {
    if (!needed.has(child.name)) fail('最終成果に届かない担当があります。');
    for (const input of child.inputs) needed.add(input);
  }
  if (budget < children.length) fail('全員の初回試行に必要な枠がありません。');
  return { schema:'eve-language/2', goal, children, budget, deliver };
}

export function bundle(inputs:Record<string,string>) {
  return Object.entries(inputs).map(([label,value]) => '## ' + label + '\n' + value).join('\n\n');
}

export function sentences(input:string) {
  return input.split(/(?<=[。！？!?])|\n/u).map(s=>s.trim()).filter(Boolean);
}

export function compute(child:EveChild, inputs:Record<string,string>) {
  if (child.scheme === 'bundle') return bundle(inputs);
  if (child.scheme === 'render') return child.template!.replace(/\{([^{}]*)\}/gu,(_,key:string)=>inputs[key]);
  if (child.scheme !== 'pick') throw Error('think には推論担当が必要です。');
  const terms = child.rules.filter(r=>r.kind==='contains').map(r=>r.value);
  const lines = sentences(inputs[child.inputs[0]]);
  const matches = lines.filter(s=>terms.every(term=>s.includes(term)));
  return matches.length === 1 ? matches[0] : '';
}

export const PICTURE_SIZES = ['512x512', '768x768', '1024x1024', '1024x768', '768x1024'] as const;
const isPictureSize = (value:unknown) => (PICTURE_SIZES as readonly unknown[]).includes(value);

/** 絵の口。ホストは持たない（つなぐ先は、いつもこの端末の中）。 */
export type EveDraw = { port:number; model:string; size:string };
export const isPicturePort = (value:unknown):value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1024 && value <= 65535 && value !== 11434;
export const isPictureModel = (value:unknown):value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/u.test(value);
/** 計画や決まりから来た絵の口が、番号・モデルの名前・大きさの3つだけで、形が合っているか。 */
export function isDraw(value:unknown):value is EveDraw {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 3) return false;
  const { port, model, size } = value as Partial<Record<keyof EveDraw, unknown>>;
  return isPicturePort(port) && isPictureModel(model) && isPictureSize(size);
}

export type PictureNote = { file:string; size:string; sha256:string; prompt:string };
/** 絵の指示文の形。改行と制御文字の無い、20〜800文字。 */
export const isPicturePrompt = (value:string) =>
  value.length >= 20 && value.length <= 800 && !/[\p{Cc}\u2028\u2029]/u.test(value);
/** 絵の担当の成果（文字の控え）。4行。 */
export function pictureNote({ file, size, sha256, prompt }:PictureNote):string {
  return ['絵のファイル: ' + file, '大きさ: ' + size, '指紋: sha256:' + sha256, '指示文: ' + prompt].join('\n');
}
/** 控えを読む。形が合わなければ null。 */
export function readPictureNote(answer:unknown):PictureNote | null {
  if (typeof answer !== 'string') return null;
  const [, file, size, sha256, prompt] =
    /^絵のファイル: (child[1-9][0-9]?-picture\.png)\n大きさ: (\d+x\d+)\n指紋: sha256:([0-9a-f]{64})\n指示文: ([^\n]*)$/u.exec(answer) ?? [];
  return prompt !== undefined && isPictureSize(size) && isPicturePrompt(prompt) ? { file, size, sha256, prompt } : null;
}

// Whole English words, or the start of one. "Essex" and "sextant" are not hits.
const BLOCKED = [
  /(?<![a-z])(?:nude|naked|nsfw|sexy|hentai|lingerie)(?![a-z])/iu,
  /(?<![a-z])(?:porn|erotic|sexual|genital|nipple|fetish)/iu,
  /裸|ヌード|性的|エロ|アダルト/u,
];
/** この版で作らない内容（性的な内容）の言葉があるか。あらい網。決めるのは本人（作業票 367）。 */
export function pictureBlocked(prompt:string):boolean {
  const text = prompt.normalize('NFKC');
  return BLOCKED.some(words => words.test(text));
}

// Mechanical checks only. The natural-language acceptance criteria stay visible to the owner.
export function unmet(child:EveChild, inputs:Record<string,string>, answer:unknown) {
  if (typeof answer !== 'string' || !answer.trim() || answer.length > 32000 || /\p{Cc}/u.test(answer.replace(/[\n\t]/gu,'')))
    return ['成果が空か、形式または長さが不正です。'];
  const missing:string[] = [];
  if (child.work === 'search' && !/https?:\/\/[^\s]+\.[^\s]+/u.test(answer)) missing.push('確かめたページのURLを1件以上付ける。');
  if (child.work === PICTURE_WORK && !readPictureNote(answer)) missing.push('絵の控えの形が合いません。');
  if (child.scheme !== 'think' && answer !== compute(child,inputs)) missing.push('組込み処理の結果が一致しません。');
  for (const rule of child.rules) {
    if (rule.kind === 'contains' && !answer.includes(rule.value)) missing.push('「' + rule.value + '」を含める。');
    if (rule.kind === 'quote' && !sentences(inputs[rule.value]).includes(answer)) missing.push(rule.value + 'の原文から一文をそのまま抜き出す。');
    if (rule.kind === 'carries' && !answer.includes(inputs[rule.value])) missing.push(rule.value + 'の全文を残す。');
  }
  return missing;
}

export type EveThink = (request:{
  child:EveChild; inputs:Record<string,string>; attempt:number; feedback:string[]; previous:string|null;
}) => Promise<unknown>;

// In-memory interpreter. Durable jobs use the same compiler and checks inside AMC.
export async function runTeam(source:string, think?:EveThink) {
  const p = compileTeam(source);
  const known = new Map([['依頼',p.goal]]);
  const trace:Array<{name:string; attempt:number; missing:string[]; spent:number; remaining:number; elapsedMs:number}> = [];
  const pending = new Set(p.children);
  const blocked = new Map<string,string>();
  const rejected = new Map<string,{attempt:number; feedback:string[]; previous:string|null}>();
  let spent = 0;

  // Reserve attempts in declaration order, without relying on response timing.
  // Failed children retain their own feedback and never populate shared inputs.
  while (pending.size) {
    const ready = [...pending].filter(c => c.inputs.every(k => known.has(k)));
    if (!ready.length) break;
    const batch = [];
    let untried = [...pending].filter(c => !rejected.has(c.name)).length;
    for (const child of ready) {
      const retry = rejected.get(child.name);
      if (child.scheme === 'think' && !think) {
        blocked.set(child.name, '推論担当が未接続です。');
        pending.delete(child);
        untried--;
        continue;
      }
      if (retry && spent + untried >= p.budget) {
        blocked.set(child.name, retry.feedback.join(' '));
        pending.delete(child);
        continue;
      }
      if (!retry) untried--;
      const inputs:Record<string,string> = Object.fromEntries(child.inputs.map(k=>[k,known.get(k)!]));
      batch.push({child, inputs, attempt:(retry?.attempt ?? 0)+1, feedback:retry?.feedback ?? [],
        previous:retry?.previous ?? null, spent:++spent});
      if (batch.length === 2) break;
    }
    const answers = await Promise.all(batch.map(async ({spent:reserved, ...request}) => {
      const start = Date.now();
      let answer:unknown, missing:string[], interrupted = false;
      try {
        answer = request.child.scheme === 'think'
          ? await think!(structuredClone(request))
          : compute(request.child, request.inputs);
        missing = unmet(request.child, request.inputs, answer);
      } catch {
        interrupted = true;
        missing = ['担当の応答を確認できません。'];
      }
      return { ...request, answer, missing, interrupted, reserved, elapsedMs:Math.max(0,Date.now()-start) };
    }));
    for (const {child, attempt, answer, missing, interrupted, reserved, elapsedMs} of answers) {
      trace.push({name:child.name, attempt, missing, spent:reserved, remaining:p.budget-reserved, elapsedMs});
      if (!missing.length) known.set(child.name, answer as string);
      else if (!interrupted && attempt < child.tries) {
        rejected.set(child.name, {attempt, feedback:missing, previous:typeof answer === 'string' && answer.length<=32000 ? answer : null});
        continue;
      } else blocked.set(child.name,missing.join(' '));
      pending.delete(child);
    }
  }
  const waiting = p.children.filter(c=>!known.has(c.name)).map(c=>({
    name:c.name, reason:blocked.get(c.name) ?? '依存する成果を待っています。',
  }));
  return {status:known.has(p.deliver) ? 'review' : 'waiting', goal:p.goal, spent, trace, waiting,
    output:known.get(p.deliver) ?? null, evaluated:false};
}
