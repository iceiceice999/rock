/**
 * Eveの相談で選べる端末内の担当。素材と検査結果は今回だけ。
 * 残すのは本人が採用した処理の版と列の位置だけで、過去の入力・合格・権限を渡さない。
 */
import { ActionInputError, explicitActionGoal, parseActionInput, type ActionInput } from './eve-action-input.ts';
import { actionTools, binding, makeFieldAdapter, renderAction, type ActionBinding, type ActionTool, type Adapter } from './eve-action-tools.ts';
import { EveGlueError } from './eve-glue.ts';
import { planEveActions, rebuildEveActions } from './eve-action-route.ts';
import { jevActionResult } from './jev-action-result.ts';
import { prepareEveResearch } from './eve-action-research.ts';

export type EveActionPreview = {
  id: string; version: string; name: string; steps: string[];
  status: 'draft' | 'ready' | 'blocked' | 'saved' | 'reused';
  message: string; output: string; missing: string[]; rejected: string[];
  built: string[]; reused: boolean; queries?: string[]; outputFormat?: ActionInput['format'];
  previousVersion?: string;
  receipt?: { version: string; rowsIn: number; rowsOut: number; retries: number; elapsedMs: number; costYen: 0 };
};

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Recipe = { schema: 'eve-action/1'; owner: string; id: string; version: string; adapter: Adapter | null; route: ActionBinding[] };
type Session = { input: ActionInput; recipe: Recipe; key: string; store: Store; previous: string | null; tools: ActionTool[] };
const sessions = new WeakMap<EveActionPreview, Session>();
const equal = (a: unknown,b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const localMessage = (e: unknown) => e instanceof ActionInputError ? e.message : 'この端末の手順を確認できませんでした。入力は送信していません。';
function show(session: Session, data: EveActionPreview): EveActionPreview {
  const preview = Object.freeze(data);
  sessions.set(preview,session);
  return preview;
}
function blocked(message: string): EveActionPreview {
  return { id: '', version: '', name: '手順の確認', steps: [], status: 'blocked', output: '',
    message, missing: [message], rejected: [], built: [], reused: false };
}

function planRequest(text: string, owner: string, store: Store): EveActionPreview | null {
  if (!owner.trim() || owner.length > 256) return null;
  const line = text.split('\n',1)[0].trim();
  if (explicitActionGoal(line) && /(?:調べて|検索して|調査して|探して|リサーチして)/u.test(line) && /中国語|中文|簡体字/u.test(line)) {
    const research = prepareEveResearch(text.slice(0,6000));
    if (research) {
      const preview = blocked('中国語の検索語を準備しました。原典の本文はまだ取得していません。');
      return { ...preview, name: '中国語の資料調査', queries: research.queries, missing: research.missing,
        output: research.sources.map(s => '提供された資料（未確認） ' + s.title + ' ' + s.url).join('\n'),
        message: research.queries.length ? preview.message : '調べたい言葉を中国語か、製品の正式名称で補ってください。' };
    }
  }
  const input = parseActionInput(text);
  if (!input) return null;
  // 位置で引くので、個人の見出し・行データ・検索語は保存しない。
  const id = [input.source,input.format,input.distinct ? 'unique' : 'all',input.order ?? 'original',
    input.conflicts ? 'review' : 'normal',input.price,input.item,input.table.columns.length,...input.selection].join('.');
  const key = 'eve:action:1:' + encodeURIComponent(owner) + ':' + id;
  const previous = store.getItem(key);
  let saved: Recipe | undefined, prior: unknown;
  if (previous && previous.length < 8192) {
    try {
      const { revision, priorVersion, ...old } = JSON.parse(previous) as Recipe & { revision: string; priorVersion?: unknown };
      prior = priorVersion;
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(revision)) throw new Error('action_revision');
      if (old?.schema === 'eve-action/1' && old.owner === owner && old.id === id && Array.isArray(old.route)) saved = old;
    } catch { /* 破損した記録は命令にせず、新しい下書きを検査する。 */ }
  }
  const tools = actionTools(input);
  const search = () => planEveActions({ have: ['input'], want: 'result', parts: tools });
  let plan = search();
  const built: string[] = [], rejected: string[] = [];
  let adapter: Adapter | null = null;
  if (!plan.steps.length && !tools.some(t => t.produces === 'fields')) {
    // 作れるのは不足した列の対応だけ。型検査とJevの独立試験後に初めて探索対象に戻す。
    const shape = { indices: input.selection, width: input.table.columns.length, batched: saved?.adapter?.batched === true };
    adapter = saved && equal(saved.adapter,shape) ? saved.adapter : shape;
    if (!adapter) return blocked('必要な列の対応を確認できませんでした。');
    tools.push(makeFieldAdapter(adapter,input));
    plan = search();
    built.push('列の変換を検査し、元の依頼に組み込みました。');
  }
  for (const skip of plan.rejected) rejected.push(skip.id + ' — ' + skip.reason);
  if (plan.missing.length || !plan.steps.length) return { ...blocked('足りない処理があるため、実行を保留しました。'), missing: plan.missing, rejected };
  const route = plan.steps.map(binding);
  const version = '1.' + route.map(step => step.version).join('.');
  const recipe: Recipe = { schema: 'eve-action/1', owner, id, version, adapter, route };
  // 保存版の接続と各道具の版をすべて照合。保存先から関数・URL・権限は読み込まない。
  const reuse = saved && equal(saved,recipe) ? saved : undefined;
  if (reuse) built.length = 0;
  if (previous !== null && !reuse) rejected.push('保存した版を確認できないため、今回は新しく組み直しました。');
  const active = reuse ?? recipe;
  const ordered = active.route.map(step => {
    const tool = tools.find(t => t.verified && equal(binding(t),step));
    if (!tool) throw new ActionInputError('使える道具の版が変わりました。');
    return tool;
  });
  const session: Session = { input, recipe: active, key, store, previous, tools: ordered };
  const name = input.conflicts ? '商品価格の照合' : input.source === 'url' ? 'URLの整理'
    : input.order ? '価格の比較' : input.distinct ? '重複の整理' : '表の組み替え';
  const previousVersion = reuse && adapter?.batched && prior === previousPlan(session)?.recipe.version ? prior : undefined;
  return show(session,{ id, version, name, previousVersion: typeof previousVersion === 'string' ? previousVersion : undefined,
    outputFormat: input.format, steps: ordered.map(t => t.label), status: reuse ? 'reused' : 'draft',
    message: (reuse ? 'この端末に保存した手順を使えます。' : 'この端末で手順を組みました。') +
      input.table.rows.length + '件を試せます。外部には送信しません。', output: '', missing: [], rejected, built, reused: Boolean(reuse) });
}

export function planEveActionAgent(text: string, owner: string, store: Store): EveActionPreview | null {
  try { return planRequest(text,owner,store); }
  catch (error) { return blocked(localMessage(error)); }
}

function current(session: Session, owner: string, store: Store) {
  return session.recipe.owner === owner && store === session.store && store.getItem(session.key) === session.previous;
}

/** 元の部品は現在の台帳から作り直し、保存先の処理内容や過去の合格を信用しない。 */
function previousPlan(session: Session): Session | undefined {
  if (!session.recipe.adapter?.batched) return;
  const adapter = { ...session.recipe.adapter, batched: false };
  const original = makeFieldAdapter(adapter,session.input);
  const tools = session.tools.map(t => t.tool === 'map-batches' ? original : t);
  if (!tools.includes(original)) return;
  const route = tools.map(binding), version = '1.' + route.map(step => step.version).join('.');
  return { ...session, tools, recipe: { ...session.recipe, adapter, route, version } };
}

/** 前の版を試せる下書きに戻す。再試験して採用し直すまで、現在の保存版はそのまま。 */
export function restoreEveActionAgent(preview: EveActionPreview, owner: string, store: Store): EveActionPreview {
  const session = sessions.get(preview);
  if (!session || !preview.previousVersion || !['saved','reused'].includes(preview.status) || !current(session,owner,store)) throw new Error('action_not_current');
  const prior = previousPlan(session);
  if (!prior || prior.recipe.version !== preview.previousVersion) throw new Error('action_version_unavailable');
  sessions.delete(preview);
  return show(prior,{ ...preview, version: prior.recipe.version, previousVersion: undefined, receipt: undefined,
    status: 'draft', steps: prior.tools.map(t => t.label), reused: false, output: '', built: [], rejected: [],
    message: '以前の版を今回の入力で試せます。採用するまで保存した版は変わりません。' });
}

export function trialEveActionAgent(preview: EveActionPreview): EveActionPreview {
  const session = sessions.get(preview);
  if (!session || !(preview.status === 'draft' || (preview.status === 'reused' && !preview.output))) return blocked('依頼をもう一度確認してください。');
  try {
    if (!current(session,session.recipe.owner,session.store)) return blocked('保存した版が変わりました。もう一度依頼してください。');
    const started = performance.now();
    const { input, tools } = session;
    let table = input.table, material = 'input';
    let active = session, tested = preview;
    for (const [index,tool] of tools.entries()) {
      if (!tool.verified || !equal(tool.consumes,[material])) return blocked('前の工程の出力を確認できません。');
      try { table = tool.run(table); }
      catch (error) {
        // 再開は一度だけ。成功済みの読み込みを捨てず、失敗した変換だけを別の実装に替える。
        if (!(error instanceof EveGlueError) || tool.tool !== 'map-fields' || !session.recipe.adapter) throw error;
        const adapter = { ...session.recipe.adapter, batched: true };
        const replacement = makeFieldAdapter(adapter,input);
        const plan = rebuildEveActions({ have: [material], want: 'result', parts: [...tools.slice(index),replacement], failed: tool.id });
        const next = [replacement,...tools.slice(index+1)];
        if (!equal(plan.steps.map(binding),next.map(binding))) return blocked('別の手順を確認できません。');
        const revised = [...tools.slice(0,index),...next], route = revised.map(binding);
        const version = '1.' + route.map(step => step.version).join('.');
        active = { ...session, tools: revised, recipe: { ...session.recipe, adapter, route, version } };
        tested = { ...preview, version, previousVersion: preview.reused ? preview.version : undefined, steps: revised.map(t => t.label), reused: false,
          built: [...preview.built, '変換を分割し、読み込み済みのデータから再開しました。'],
          rejected: [...preview.rejected, '一括変換では出力が上限を超えました。'] };
        table = replacement.run(table);
      }
      material = tool.produces;
    }
    if (material !== 'result') return blocked('出力を準備できません。');
    const output = renderAction(input,table);
    if (!jevActionResult(input,table,output)) return blocked('元の行・並び・形式と結果が一致しないか、出力が64KBを超えたため採用できません。');
    sessions.delete(preview);
    return show(active, { ...tested, output, status: tested.reused ? 'reused' : 'ready',
      receipt: { version: tested.version, rowsIn: input.table.rows.length, rowsOut: table.rows.length,
        retries: active === session ? 0 : 1, elapsedMs: Math.round(performance.now() - started), costYen: 0 },
      message: '元の' + input.table.rows.length + '件と結果の' + table.rows.length + '件を照合しました。' +
        (tested.reused ? '保存済みの手順を新しい入力で実行しました。' : '保存するのは手順だけです。') });
  } catch (error) { return blocked(localMessage(error)); }
}

export function adoptEveActionAgent(preview: EveActionPreview, owner: string, store: Store): EveActionPreview {
  const session = sessions.get(preview);
  if (!session || preview.status !== 'ready' || !preview.output || !current(session,owner,store)) throw new Error('action_not_ready');
  // 別のタブで削除・再採用された同じ版を、古い画面から消せないようにする。
  const saved = JSON.stringify({ ...session.recipe, priorVersion: preview.previousVersion, revision: crypto.randomUUID() });
  store.setItem(session.key,saved);
  if (store.getItem(session.key) !== saved) throw new Error('action_readback_failed');
  sessions.delete(preview);
  return show({ ...session, previous: saved },{ ...preview, status: 'saved', message: 'この端末に保存しました。同じ種類の依頼で別のデータにも使えます。' });
}

export function discardEveActionAgent(preview: EveActionPreview, owner: string, store: Store): void {
  const session = sessions.get(preview);
  if (!session || !['reused','saved'].includes(preview.status) || !current(session,owner,store)) throw new Error('action_not_current');
  store.removeItem(session.key);
  if (store.getItem(session.key) !== null) throw new Error('action_not_removed');
  sessions.delete(preview);
}
