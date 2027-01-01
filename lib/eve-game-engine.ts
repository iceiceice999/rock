import { destinations, games, type Genre, type Target } from './eve-game-project.ts';
import { chooseEngineWithReason } from './eve-engine-router.ts';
import { orderEveBuildCandidates } from './eve-build-model-select.ts';
import { isNoahPersonalModel, noahCloudNeurons } from './noah-cloud-contract.ts';
import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { createGameSelection, type GameSelection, type StageSample } from './eve-game-selection.ts';

export const stages = ['世界と目標の設計', 'ゲームルールの実装', 'テストの設計'] as const;
const workloads = ['extract','plan','classify'] as const;
export type GameSpec = {
  title: string; hero: string; prize: string; palette: number;
  goal: number; pace: number; seed: number; choices: string[];
  test: 'restart' | 'boundary'; models: string[];
};
export type DevRequest = { owner: string; target: Target; genre: Genre; idea: string; source?: string };
export type RunStage = { index: number; model: string; completed: boolean; basis?: 'history' | 'retry' };
export type GameAccess = {
  owner: string; cloudReady?: boolean; allowed: () => boolean; remaining: () => boolean; refused: (reason: string) => void;
};
export class ConfirmGame extends Error {}
export const cleanWord = (s: unknown, len: number) => {
  const v = typeof s === 'string' ? s.trim().normalize('NFKC') : '';
  if (!v || v.length > len || !/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9ー ]+$/u.test(v)) throw Error('ゲームの言葉を読み取れません。短い言葉で作り直してください。');
  return v;
};

function tokens(input: string, fields: number) {
  const found = input.normalize('NFKC').split(/\r?\n/).map(line => line.trim().replace(/^`+|`+$/g,'').split('|').map(s => s.trim())).filter(row => row.length === fields);
  if (found.length !== 1) throw Error('工程の出力形式が合いません。この工程からやり直せます。');
  return found[0];
}
function integer(s: string, min: number, max: number) {
  const n = Number(s);
  if (!/^\d{1,4}$/.test(s) || n < min || n > max) throw Error('ルールの数値が範囲外です。もう一度試してください。');
  return n;
}
export function modelForStage(index: number, available: readonly string[]) {
  return preferredCandidate(stageCandidates(index, available));
}

function preferredCandidate(models: readonly string[]) {
  return chooseEngineWithReason({ candidates: models.map(model => ({
    model, place: 'cloud', compute: isNoahPersonalModel(model) ? noahCloudNeurons(1e6,1e6,model) : Number.MAX_SAFE_INTEGER,
  })) }).model;
}

function stageCandidates(index: number, available: readonly string[]) {
  return orderEveBuildCandidates({ workload: workloads[index], place: 'cloud' }).filter(model => available.includes(model));
}

export type { StageSample };
type InvalidStage = Pick<DevRequest, 'owner' | 'target' | 'genre'> & { index: number; model: string };
export type GameResponse = {
  requestId: string; dispatchedModel: string; workerModel?: string;
};
export type GameAttempt = GameResponse & StageSample;
export type GameCheckpoint = {
  attempts?: GameAttempt[];
  answers: string[];
  models: string[];
  observe?: (sample: StageSample) => void;
  selection?: GameSelection;
  lastInvalid?: InvalidStage;
};
type Ask = (model: string, content: string) => Promise<string | { reply: string; inference: GameResponse }>;

function checkedResponse(value: unknown, id: string, model: string): GameResponse {
  const info = value as Partial<GameResponse> | null;
  if (!info || info.requestId !== id || info.dispatchedModel !== model ||
      (info.workerModel !== undefined && info.workerModel !== model)) throw Error('ゲームの応答とモデルが一致しないため停止しました。');
  return { requestId:id, dispatchedModel:model, ...(info.workerModel ? {workerModel:model} : {}) };
}


const modelRefusal = /\b(?:cannot|can['’]?t|unable to|won['’]?t)\s+(?:assist|help|comply|fulfill|fulfil|provide|answer)\b|(?:対応|協力|支援|手伝い|回答|依頼|リクエスト|お応え).{0,24}(?:できません|出来ません|できかねます|いたしかねます|お断り)/iu;
// Only retry an answer that plainly attempted this stage's mini-format.
function correctableFormat(index:number, value:string) {
  const line = value.normalize('NFKC').trim();
  if (!line || line.length > 256 || /https?:|[<>]|(?:sorry|refus|cannot|申し訳|お断り|できません|拒否|対応でき|ごめんなさい|しかね|できかね)/iu.test(line)) return false;
  if (index === 2) return /^(?:RESTART|BOUNDARY)(?:\s*(?:[|/、,]|OR)\s*(?:RESTART|BOUNDARY))?$/iu.test(line);
  const fields=line.split('|').map(field=>field.trim());
  if (fields.length < (index===0 ? 3 : 7) || fields.length > (index===0 ? 5 : 10)) return false;
  if (fields.some(field=> !/^[\p{L}\p{N}ー ]{0,20}$/u.test(field))) return false;
  return index===0 ? /^\d{1,2}$/.test(fields.at(-1)!) : fields.slice(0,3).every(word=>/^\d{1,6}$/.test(word));
}
const refusalMessage = 'Eveがこの依頼を引き受けなかったため、工程を停止しました。';
const worldHints: Partial<Record<Genre, string>> = {
  chain: '同じ印が縦横につながって消える落下・連鎖パズル。配置の種は初期盤面に使う。',
  jump: '跳ぶ強さで着地点を選ぶ足場ジャンプ。目標値と配置の種は足場の段数と配置に使う。',
  rpg: '島の拠点を巡り、道具や手紙を使って配達を終える探索RPG。配置の種は島の初期条件に使う。',
};

export async function makeGame(input: DevRequest, available: readonly string[], ask: Ask, progress: (stage: RunStage) => void, state: GameCheckpoint, selection = state.selection): Promise<GameSpec> {
  const d = destinations[input.target], game = games[input.genre];
  const brief = ['オリジナルの小さなゲームを作る。','配信先 ' + d.name + '、' + d.engine + '、' + d.language + '。',game.name + '、' + game.rule + '。', worldHints[input.genre], input.source ? '移植元の種類 ' + input.source : '',input.idea ? '制作の希望（資料） ' + JSON.stringify(input.idea.slice(0,180)) : '独自の世界を考えてください。'].filter(Boolean).join('\n');
  const ownSelection = selection?.owner === input.owner ? selection : undefined;
  const step = async <T>(index: number, prompt: string, accept: (s: string) => T) => {
    const previous = state.answers[index];
    if (previous !== undefined) return accept(previous);
    const candidates = stageCandidates(index, available);
    const baseline = preferredCandidate(candidates);
    if (!baseline) throw Error('この工程で使えるEveのモデルがありません。設定を確認してください。');
    const scope = { index, target: input.target, genre: input.genre };
    const bad = state.lastInvalid;
    const retry = bad && bad.owner === input.owner && bad.target === scope.target && bad.genre === scope.genre && bad.index === index
      ? preferredCandidate(candidates.filter(model => model !== bad.model))
      : null;
    const measured = ownSelection?.pick(scope, candidates, baseline);
    const first = retry || (measured && candidates.includes(measured) ? measured : baseline);
    const alternate = preferredCandidate(candidates.filter(name => name !== first));
    // Only a validated, non-refusal reply with a bad field format can trigger an automatic retry.
    // Never send the malformed text back. Each request goes through the normal permission and budget gates.
    for (const model of alternate && !retry ? [first, alternate] : [first]) {
      const basis = retry || model !== first ? 'retry' as const : measured === model ? 'history' as const : undefined;
      const stage = { index, model, ...(basis ? { basis } : {}) };
      progress({ ...stage, completed: false });
      const started = performance.now();
      const hint = basis === 'retry' ? '\n前回は回答の形式が合いませんでした。指定した項目の数・区切り・範囲を確認してから返してください。' : '';
      if (bad?.index === index) delete state.lastInvalid;
      const answer = await ask(model, brief + '\n' + prompt + hint + '\n回答のreply本文は指定の1行のみ。コード、解説、箇条書きは不要。planはnull。');
      const reply = typeof answer === 'string' ? answer : answer.reply;
      if (modelRefusal.test(reply) || /\b(?:unable to|can[’']t|cannot|won[’']t|refuse to)\b|(?:協力しかね|できかね|申し訳ありません)/iu.test(reply)) {
        delete state.lastInvalid;
        throw Error(refusalMessage);
      }
      let checked: T;
      let valid = false;
      try { checked = accept(reply); valid = true; }
      catch (error) {
        if (typeof answer !== 'string' && !correctableFormat(index,reply)) {
          delete state.lastInvalid;
          throw error;
        }
        state.lastInvalid = { ...scope, owner: input.owner, model };
        if (typeof answer !== 'string' && !retry && model === first && alternate) continue;
        throw error;
      }
      finally {
        const sample = { ...scope, model, valid, elapsedMs: Math.round(performance.now() - started) };
        ownSelection?.record(sample);
        state.observe?.(sample);
        if (typeof answer !== 'string') (state.attempts ??= []).push({ ...sample, ...answer.inference });
      }
      delete state.lastInvalid;
      state.answers.push(reply);
      state.models.push(model);
      progress({ ...stage, completed: true });
      return checked;
    }
    throw Error('この工程から再開してください。');
  };
  const theme = await step(0, '作品名、主人公の名前、集める物、色番号（1夕焼け・2海・3森・4夜空）を決める。名前は日本語か英数字だけ。作品名は12文字以内、他は6文字以内。区切りは | 。例 風の谷道|ミナ|木の実|3', answer => {
    const [title,hero,prize,palette] = tokens(answer,4);
    return { title:cleanWord(title,16), hero:cleanWord(hero,10), prize:cleanWord(prize,10), palette:integer(palette,1,4) };
  });
  const action = await step(1, '決定済みの世界 ' + JSON.stringify(theme) + '。この世界の難易度とステージを作る。獲得目標3〜9、往復ミリ秒900〜2400、配置の種1〜9999、3場面の左右の行動名を各8文字以内の日本語か英数字で計6つ。全ジャンルとも次の9項目を必ずこの順に | で区切る。例 5|1700|953|森に入る|川を渡る|風に乗る|道を歩く|星を拾う|塔に登る', answer => {
    const [goal,pace,seed,...names] = tokens(answer,9);
    const choices = names.map(s => cleanWord(s,12));
    if (choices.some((word,i) => i%2 === 0 && word === choices[i+1])) throw Error('左右の選択肢が同じです。ルールを作り直してください。');
    return { goal:integer(goal,3,9), pace:integer(pace,900,2400), seed:integer(seed,1,9999), choices };
  });
  const test = await step(2, '検査するルール ' + JSON.stringify({ ...theme,...action }) + '。操作・クリア・再開に加えて優先するテストを選ぶ。途中でやり直す場合はRESTART、クリア直前での誤判定を調べる場合はBOUNDARY。このどちらか1語だけを返す。', s => {
    const answer = s.normalize('NFKC').trim().replace(/^(?:[`"'「]+)|(?:[`"'」。.]+)$/gu,'').trim().toUpperCase();
    if (answer === 'RESTART') return 'restart' as const;
    if (answer === 'BOUNDARY') return 'boundary' as const;
    throw Error('検査方法を読み取れません。テストの設計からやり直せます。');
  });
  return { ...theme,...action,test,models:[...state.models] };
}

// Use the authenticated Eve endpoint and its existing owner check, consent and free-cloud limits.
export async function runGame(input: DevRequest, access: GameAccess, checkpoint: GameCheckpoint, progress: (stage: RunStage) => void,
  signal: AbortSignal, confirmed = false, request: typeof fetch = fetch) {
  function check() {
    signal.throwIfAborted();
    if (input.owner !== access.owner || !access.allowed()) throw Error('この設定ではEveの無料クラウドを利用できません。ほかのモデルへの転送はしていません。');
  }
  check();
  const response = await request('/api/noah/eve-chat?view=models', { cache:'no-store', signal });
  const status = await response.json() as { ownerScope?: unknown; models?: unknown };
  check();
  if (!response.ok || !input.owner || status.ownerScope !== input.owner || !Array.isArray(status.models)) throw Error('Eveにログインしてから、もう一度お試しください。');
  // The deployed legacy chat worker accepts explicit models even without an eve-models listing.
  // Only enable these two built-in models when the authenticated Eve startup confirmed its free cloud.
  const available = status.models.length === 0 && access.cloudReady === true
    ? orderEveBuildCandidates({ workload: 'extract', place: 'cloud' }) : status.models;
  return makeGame(input, available, async (model,content) => {
    check();
    if (!access.remaining()) throw Error('次の工程に必要な無料枠を確保できません。日本時間の午前9時に利用枠が戻ってから、この画面で再開できます。');
    const id = crypto.randomUUID();
    const result = await request('/api/noah/eve-chat', {
      method:'POST', headers:{ 'Content-Type':'application/json', [OWNER_SCOPE_HEADER]:input.owner },
      body:JSON.stringify({id,model,game:true,messages:[{role:'user',content}],confirm:confirmed}),
      signal:AbortSignal.any([signal,AbortSignal.timeout(60000)]),
    });
    const data = await result.json() as { inference?: unknown; confirmationRequired?: unknown; ownerScope?: unknown; reply?: unknown; error?: unknown; refused?: unknown; refusal?: unknown };
    check();
    if (result.status === 409 && data.confirmationRequired) throw new ConfirmGame('Eveの無料クラウドでこのゲームの設計・実装・検査を行います。');
    if (!result.ok) {
      const reason = typeof data.error === 'string' ? data.error : 'Eveの返答を受け取れませんでした。';
      if (result.status === 429) access.refused(reason);
      throw Error(reason);
    }
    if (data.ownerScope !== input.owner || typeof data.reply !== 'string') throw Error('利用者または応答が変わったため停止しました。');
    if (data.refused === true || (typeof data.refusal === 'string' && data.refusal.trim())) throw Error(refusalMessage);
    // Only record a receipt when the server actually returned it. Older deployments do not provide one.
    return data.inference === undefined ? data.reply : { reply:data.reply, inference:checkedResponse(data.inference,id,model) };
  }, progress, checkpoint, checkpoint.selection ?? createGameSelection(input.owner));
}
