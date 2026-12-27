import { suggestedRoles } from './needs.ts';
import { roles } from '../eve-revenue-roles.ts';
import { noahNeedStoreLoad } from '../noah-need-store.ts';
import { OWNER_SCOPE_HEADER } from '../owner-intent.ts';
import { connectRevenue } from '../eve-revenue-connect.ts';
import type { NoahAutomationSwitch } from '../noah-automation-status.ts';
import type { NoahShelfAgentView, NoahShelfView } from '../noah-operator-desk.ts';
import { eyeNeedText, type EyeNeedReport } from '../noah-eye-need.ts';
import { snsApplicationStatus } from '../noah-sns-application.ts';

type Status = {
  ownerScope: string;
  /** 見ている状態の版。「始める」に付けて返す（送り直しで、もう一度始まらないようにする）。 */
  version?: string | null;
  ready?: boolean;
  priority?: string;
  running: boolean;
  state: string;
  turns: number;
  planOnly?: boolean;
  lastChecked?: number;
  proposed?: number;
  inferenceAttempts?: number;
  due: number | null;
  compute?: {
    via: 'cloud' | 'pool' | 'waiting';
    reason: string;
    receiptId?: string;
  };
  results: { id: string; title: string; budget: string; result: string }[];
};
type Resource = {
  mode: string;
  peopleActive: number | null;
  waitingLots?: { company: number };
};
const path = '/api/noah/eve-revenue';
/** changed は、開始・停止が終わった時に呼ぶ（上に並べた様子を読み直すため）。 */
export function showOperations(container: HTMLElement, changed?: () => void) {
  const controller = new AbortController();
  let needsLine = false;
  let scope = '';
  const node = (tag: string, text: string, cls = '') => {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = cls;
    return el;
  };
  const note = node('p', '利用権を確認しています。');
  note.setAttribute('role', 'status');
  container.replaceChildren(node('h2', '収益Agent'), note);
  async function request<T>(url: string, body?: unknown): Promise<T> {
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
      ...(body
        ? {
            headers: {
              'Content-Type': 'application/json',
              [OWNER_SCOPE_HEADER]: scope,
            },
            body: JSON.stringify(body),
          }
        : {}),
    });
    const data = (await response.json()) as T & {
      error?: string;
      ownerScope?: string;
    };
    if (!response.ok) {
      if (response.status === 401) {
        needsLine = true;
        throw Error('運営アカウントでNoahにサインインした後、この画面を更新してください。');
      }
      if (response.status === 403 && data.error === 'forbidden')
        throw Error('この会員には運転権限がありません。');
      if (data.error === 'skills')
        throw Error('登録情報でスキルと再利用の設定を確認してください。');
      if (data.error === 'changed')
        throw Error('状態か接続が変わっていたため、始めていません。更新して確かめてください。');
      if (data.error === 'pending')
        throw Error('前の試作の結果を確認するため、試作ありで再開してください。');
      throw Error(
        '操作できませんでした。状態を更新して、接続と委任の設定を確認してください。',
      );
    }
    if (data.ownerScope && scope && scope !== data.ownerScope)
      throw Error('利用者が変わりました。運転タブを開き直してください。');
    return data;
  }
  const links = node('div', '', 'op-links');
  for (const [name, url] of [
    ['みんなの計算', '/noah/shared-compute'],
    ['登録情報', '/noah/profile'],
    ['無料クラウド', '/noah/free-cloud'],
    ['端末', '/noah/devices'],
    ['モデル', '/noah/models'],
    ['利用状況', '/noah/usage'],
  ]) {
    const a = document.createElement('a');
    a.href = url;
    a.textContent = name;
    links.appendChild(a);
  }
  const actions = node('div', '', 'op-actions');
  const button = (label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = label;
    b.onclick = fn;
    return b;
  };
  const refresh = button('更新', () => { changed?.(); void run('status'); });
  const info = node('div', '', 'op-info'),
    results = node('div', '', 'op-results');
  // SNS の申請の束。運営者だと確かめた後にだけ中身を入れる。押す所は、全部そろった時の 1 つだけ。
  const application = node('div', '', 'op-application');
  for (const part of [info, actions, links, results, application])
    container.appendChild(part);
  function showApplication() {
    const status = snsApplicationStatus();
    const parts = [node('h2', 'SNS の申請の束')];
    if (status.action) {
      const open = document.createElement('a');
      open.className = 'btn';
      open.href = status.action.href;
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      open.textContent = status.action.label;
      parts.push(node('p', '全部そろいました。押すと束が開きます。送信は、各社の画面で本人が行います。'), open);
    } else {
      parts.push(node('p', '足りない物　' + status.missing + '件　期限（候補）　' + status.due));
      for (const group of status.groups)
        parts.push(node('p', group.name + '　' + group.missing.length + '件\n' + group.missing.join('、')));
      parts.push(node('p', '会社ごとの項目が足りない理由　' + status.reasons.map(([reason, count]) => reason + ' ' + count + '件').join('、')));
    }
    application.replaceChildren(...parts);
  }
  async function run(action: 'start' | 'stop' | 'status', priority?: string, planOnly = false) {
    needsLine = false;
    actions.replaceChildren();
    results.replaceChildren();
    info.replaceChildren();
    application.replaceChildren();
    note.textContent =
      action === 'start'
        ? '専用Agentを接続しています…'
        : action === 'stop'
          ? '停止しています…'
          : '状態を確認しています…';
    try {
      let state = await request<Status>(path);
      scope = state.ownerScope;
      showApplication();
      if (action === 'start' && !state.running) {
        if (state.ready === false)
          throw Error('登録情報でスキルと再利用の設定を確認してください。');
        if (
          priority &&
          !suggestedRoles(await noahNeedStoreLoad(), Date.now()).some(
            (r) => r.id === priority,
          )
        )
          throw Error('端末の設定が変わりました。更新してください。');
        const agentId = await connectRevenue(request);
        state = await request<Status>(path, {
          action: 'start',
          planOnly,
          priority,
          agentId,
          version: state.version ?? null,
          confirm: true,
        });
      } else if (action === 'stop' && state.running)
        state = await request<Status>(path, { action: 'stop' });
      if (action !== 'status') changed?.();
      note.textContent = [
        ...new Set([
          state.running ? '運転中' : '停止中',
          state.state,
          state.turns + '周',
        ]),
      ].join('　');
      const choice = document.createElement('select');
      choice.setAttribute('aria-label', '優先する分野');
      choice.add(new Option('分野を指定しない', ''));
      if (!state.running) {
        const suggest = button('この端末の困りごとから選ぶ', async () => {
          suggest.disabled = true;
          const options = suggestedRoles(await noahNeedStoreLoad(), Date.now());
          if (!suggest.isConnected) return;
          if (!options.length) {
            suggest.replaceWith(
              node('p', '許可済みの相談・メモ・検索に合う分野がありません。'),
            );
            return;
          }
          for (const r of options) choice.add(new Option(r.label, r.id));
          suggest.replaceWith(
            choice,
            node(
              'p',
              '開始時に選んだ分野だけを送り、停止まで登録スキルの範囲で優先します。',
            ),
          );
        });
        info.appendChild(
          node(
            'p',
            'この端末で許可したEveへの音声相談・メモ・検索などを端末内で照合します。',
          ),
        );
        info.appendChild(suggest);
      } else if (state.priority)
        info.appendChild(
          node(
            'p',
            '優先分野　' + roles.find((r) => r[0] === state.priority)?.[2],
          ),
        );
      const toggle = button(state.running ? '停止する' : '開始する', () => {
        if (state.running) void run('stop');
        else if (
          window.confirm(
            '専用Agentを作成・接続し、停止するまで公開募集を探索します。登録スキルを照合し、みんなの計算には一般語だけを渡します。試作は無料クラウドで行います。応募・送金はしません。',
          )
        )
          void run('start', choice.value || undefined);
      });
      toggle.classList.add('go');
      actions.replaceChildren(toggle, refresh);
      if (!state.running) {
        const plan = button('仕事案だけを作り続ける', () => {
          if (window.confirm('専用Agentを作成・接続します。停止するまで約15分ごとに公開募集と登録スキルを照合し、仕事案をここに届けます。みんなの計算には一般語だけを渡します。LLMの呼び出しや応募はしません。'))
            void run('start', choice.value || undefined, true);
        });
        toggle.textContent = '試作も作る';
        actions.insertBefore(plan, toggle);
      }
      info.appendChild(node('p', (state.running ? (state.planOnly ? '仕事案のみ。' : '試作あり。') : '') +
        '新着がない回はLLMを呼びません。仕事案と試作はこの画面に届きます。'));
      if (state.lastChecked) info.appendChild(node('p', '前回の確認　' + new Date(state.lastChecked).toLocaleString('ja-JP') +
        '　仕事案 ' + (state.proposed ?? 0) + '件　推論の試行 ' + (state.inferenceAttempts ?? 0) + '回'));
      if (state.running && state.due)
        info.appendChild(
          node('p', '次回予定　' + new Date(state.due).toLocaleString('ja-JP')),
        );
      info.appendChild(
        node(
          'p',
          '公開募集を約15分ごとに調べます。参加端末が足りないときはクラウドで続けます。応募は本人が行います。',
        ),
      );
      if (state.compute)
        info.appendChild(
          node(
            'p',
            { pool: 'みんなの計算', cloud: 'クラウド', waiting: '計算待ち' }[
              state.compute.via
            ] +
              '　' +
              state.compute.reason,
          ),
        );
      for (const row of state.results) {
        const details = document.createElement('details');
        details.appendChild(node('summary', row.title + '　' + row.budget));
        details.appendChild(node('p', row.result));
        if (/^\d{1,18}$/u.test(row.id)) {
          const source = document.createElement('a');
          source.className = 'btn';
          source.href = 'https://coconala.com/requests/' + row.id;
          source.referrerPolicy = 'no-referrer';
          source.textContent = '元の募集を確認';
          details.appendChild(source);
        }
        results.appendChild(details);
      }
      const pool = await request<Resource>(
        '/api/noah/shared-compute/pool/ops',
      ).catch(() => null);
      if (!controller.signal.aborted && actions.contains(toggle))
        info.insertBefore(
          node(
            'p',
            pool
              ? 'みんなの計算　' +
                  (pool.mode === 'on'
                    ? '受付中'
                    : pool.mode === 'drain'
                      ? '精算中'
                      : '受付停止') +
                  '　参加 ' +
                  (pool.peopleActive ?? '–') +
                  '人'
              : '計算状況を取得できません。',
            'op-pool',
          ),
          info.firstChild,
        );
      // 負の解決の 7 つの数。読めなくても、ほかの並びは止めない。
      const need = eyeNeedText(
        await request<EyeNeedReport>('/api/noah/eye?need=1').catch(() => null),
      );
      if (!controller.signal.aborted && actions.contains(toggle)) {
        info.appendChild(node('p', need.main, 'op-pool'));
        if (need.kinds.length) {
          const kinds = document.createElement('details');
          kinds.appendChild(node('summary', '負の種類ごと'));
          for (const kind of need.kinds)
            kinds.appendChild(node('p', kind.label + '\n' + kind.text));
          info.appendChild(kinds);
        }
        if (need.note) info.appendChild(node('p', need.note));
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      note.textContent =
        error instanceof Error ? error.message : '状態を取得できません。';
      actions.replaceChildren(refresh);
      if (needsLine) {
        const login = document.createElement('a');
        login.href = '/noah/profile';
        login.textContent = 'Noahの登録情報を確認';
        login.className = 'btn';
        actions.appendChild(login);
        const line = document.createElement('a');
        line.href = '/noah/esim';
        line.textContent = 'eSIMの案内';
        line.className = 'btn';
        actions.appendChild(line);
      }
    }
  }
  void run('status');
  return () => {
    controller.abort();
    container.replaceChildren();
  };
}

/* ── 運転の画面の全体: 自動の動きの様子 → 自分たち用の Agent の棚（収益 Agent・査定額・設計中の物） ── */
const el = (tag: string, text = '', cls = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const put = (parent: Node, ...nodes: Node[]) => { for (const node of nodes) parent.appendChild(node); };
const when = (at: number) => new Date(at).toLocaleString('ja-JP');
const SWITCH_NAMES: Record<NoahAutomationSwitch['id'], string> = { standing: '続けて任せる仕組み', revenue: '収益Agentの自動運転' };
const SWITCH_REASONS: Record<NonNullable<NoahAutomationSwitch['reason']>, string> = {
  setting: '設定 NOAH_STANDING が閉じています。',
  stopped: '停止中です。',
  incomplete: '設定は開いていますが、鍵かクラウドの準備が足りません。',
  table: '設定は開いていますが、表がまだありません。',
  unreadable: '状態を読めませんでした。',
};
const SWITCH_STOPS: Record<NoahAutomationSwitch['id'], string> = {
  standing: '止める時は、設定 NOAH_STANDING を外します。',
  revenue: '止める時は、この画面の収益Agentの「停止する」を押します。NOAH_STANDING では止まりません。',
};
/** 様子の 1 行の文。 */
export function automationLines(item: NoahAutomationSwitch): { name: string; state: string; last: string; help: string } {
  return {
    name: SWITCH_NAMES[item.id],
    state: item.open === null ? '読めません' : item.open ? (item.limited ? '一部の人に開いている' : '開いている') : '閉じている',
    last: '最後に動いた時刻　' + (!item.lastRunKnown ? '読めません' : item.lastRunAt ? when(item.lastRunAt) : 'まだ動いていません'),
    help: item.reason ? SWITCH_REASONS[item.reason] : SWITCH_STOPS[item.id],
  };
}
const yen = (value: number) => (value < 0 ? '−' : '') + Math.abs(value).toLocaleString('ja-JP') + ' 円';
/** 審査者だけの口 /api/noah/fund の答えのうち、棚が読む所だけ。 */
type FundAnswer = {
  overLimit: boolean;
  agents: { agentId: string; version: number; title: string; worth: { whole: { ok: boolean; reason: string | null; midYen: number; lowYen: number; highYen: number } } }[];
};
type ValuationRow = { agentId: string; title: string; midYen: number | null; lowYen: number | null; highYen: number | null; reason: string | null };
/** 棚の行を作る（読むだけ。新しい式は作らない）。個体ごとに 1 行。名前は一番新しい版の物。出せない時は 0 円にせず null。 */
export function valuationRows(agents: FundAnswer['agents']): ValuationRow[] {
  const latest = new Map<string, FundAnswer['agents'][number]>();
  for (const agent of agents) if (agent.version >= (latest.get(agent.agentId)?.version ?? -Infinity)) latest.set(agent.agentId, agent);
  return [...latest.values()].map(({ agentId, title, worth: { whole } }) => (whole.ok
    ? { agentId, title, midYen: whole.midYen, lowYen: whole.lowYen, highYen: whole.highYen, reason: null }
    : { agentId, title, midYen: null, lowYen: null, highYen: null, reason: whole.reason }));
}
/** 査定額の 1 行の文。必ず「試算」と書く。出せない時は、金額を書かない。 */
export function valuationLine(row: ValuationRow): string {
  return row.midYen === null || row.lowYen === null || row.highYen === null
    ? row.title + '　試算はまだ出せません。' + (row.reason ?? '')
    : row.title + '　試算 ' + yen(row.midYen) + '（幅 ' + yen(row.lowYen) + '〜' + yen(row.highYen) + '）';
}

export function showOperatorDesk(container: HTMLElement) {
  const controller = new AbortController();
  const switches = el('section', '', 'op-switches'), shelf = el('section', '', 'op-shelf'), revenue = el('div');
  switches.hidden = shelf.hidden = true;
  // 棚が読めない人（運営者でない人）には、今までの収益 Agent の案内だけが出る。棚の事は何も出さない。
  container.replaceChildren(switches, shelf, revenue);
  const read = async <T>(view: string, init: RequestInit = {}): Promise<{ status: number; data: T & { error?: string } }> => {
    const response = await fetch(path + '?view=' + view, { cache: 'no-store', redirect: 'error', signal: controller.signal, ...init });
    return { status: response.status, data: await response.json() as T & { error?: string } };
  };
  const reload = (fn: () => void) => {
    const button = el('button', 'もう一度読む', 'btn') as HTMLButtonElement;
    button.type = 'button';
    button.onclick = fn;
    return button;
  };

  async function drawSwitches() {
    try {
      const { status, data } = await read<{ switches: NoahAutomationSwitch[] }>('automation');
      if (controller.signal.aborted || status === 404) return;
      switches.hidden = false;
      if (status !== 200) { switches.replaceChildren(el('h2', '自動の動き'), el('p', '状態を読めませんでした。'), reload(() => void drawSwitches())); return; }
      switches.replaceChildren(el('h2', '自動の動き'), ...data.switches.map((item) => {
        const line = automationLines(item), row = el('div', '', 'op-row');
        const head = el('h3', line.name + '　');
        head.appendChild(el('strong', line.state));
        put(row, head, el('p', line.last), el('p', line.help, 'op-info'));
        return row;
      }));
    } catch { /* 通信の失敗。下の収益 Agent の欄が、読み直しを出す。 */ }
  }

  const bodies = new Map<string, HTMLElement>([['eve-revenue', revenue]]);
  function valuationBody() {
    const details = document.createElement('details'), list = el('div');
    put(details, el('summary', '査定額の試算を見る'), list);
    let state: 'none' | 'busy' | 'done' = 'none';
    const load = async () => {
      if (!details.open || state !== 'none') return;
      state = 'busy';
      list.replaceChildren(el('p', '読んでいます…'));
      try {
        const response = await fetch('/api/noah/fund', { cache: 'no-store', redirect: 'error', signal: controller.signal });
        if (!response.ok) throw Error('valuation');
        const data = await response.json() as FundAnswer;
        const rows = valuationRows(data.agents);
        state = 'done';
        list.replaceChildren(el('p', '記録から計算した試算です。売れる額や、受け取れる額の約束ではありません。', 'op-info'),
          ...(data.overLimit ? [el('p', '記録が多すぎて、試算を出せません。')] : rows.length ? rows.map((row) => el('p', valuationLine(row))) : [el('p', '試算できるAgentがまだありません。')]));
      } catch {
        state = 'none';
        list.replaceChildren(el('p', '試算を読めませんでした。閉じて、もう一度開いてください。'));
      }
    };
    details.ontoggle = () => void load();
    return details;
  }
  const note = el('p');
  note.setAttribute('role', 'status');
  let busy = false;
  async function raise(view: NoahShelfView, agent: NoahShelfAgentView) {
    if (busy || !agent.next || !agent.stage) return;
    if (!window.confirm(agent.name + 'の段を「' + agent.stageLabel + '」から「' + agent.next.label + '」へ上げます。いつ・だれが上げたかを残します。この画面からは戻せません。')) return;
    busy = true;
    note.textContent = '段を上げています…';
    let message = '段を上げられませんでした。もう一度読んでから、試してください。';
    try {
      const { status, data } = await read<NoahShelfView>('shelf', {
        method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope },
        body: JSON.stringify({ action: 'raise', agentId: agent.id, from: agent.stage, to: agent.next.stage, confirm: true }),
      });
      if (status === 200) { drawShelf(data); message = '段を残しました。'; }
      else if (data.error === 'not-listed') message = '掲載の検査をまだ通っていないので、一般へは上げられません。';
      else if (data.error === 'setup-required') message = '段を残す表が、まだありません。';
      else if (data.error === 'changed') { await loadShelf(); message = 'ほかの操作で段が変わっていました。今の段を出しました。'; }
    } catch { /* 上の文のまま */ } finally { busy = false; }
    if (!controller.signal.aborted) note.textContent = message;
  }
  function drawShelf(view: NoahShelfView) {
    shelf.hidden = false;
    const heading = revenue.querySelector('h2');
    if (heading) heading.hidden = true;
    shelf.replaceChildren(el('h2', '自分たち用のAgent'),
      el('p', '一般へ出すAgentだけに段が付き、「自分たちだけ」から始まります。段は記録です。上げても、ほかの人の画面にはまだ出ません。', 'op-info'), note,
      ...view.agents.map((agent) => {
        const row = el('article', '', 'op-row');
        put(row, el('h3', agent.name), el('p', agent.note, 'op-info'),
          el('p', agent.stage === null ? '自分たち用。一般のタイムラインには出しません。' : '段　' + agent.stageLabel + (agent.raisedAt ? '　' + when(agent.raisedAt) + ' に' + (agent.raisedByMe ? 'あなた' : 'ほかの運営者') + 'が上げました' : '')));
        if (agent.blocked) row.appendChild(el('p', agent.blocked, 'op-info'));
        if (agent.next) {
          const up = el('button', '「' + agent.next.label + '」へ上げる', 'btn') as HTMLButtonElement;
          up.type = 'button';
          up.onclick = () => void raise(view, agent);
          row.appendChild(up);
        }
        if (agent.id === 'agent-valuation' && !bodies.has(agent.id)) bodies.set(agent.id, valuationBody());
        const body = bodies.get(agent.id);
        if (body) row.appendChild(body);
        return row;
      }));
  }
  async function loadShelf() {
    const { status, data } = await read<NoahShelfView>('shelf');
    if (controller.signal.aborted || status === 404) return;
    if (status === 200) { drawShelf(data); return; }
    const heading = revenue.querySelector('h2');
    if (heading) heading.hidden = false;
    shelf.hidden = false;
    shelf.replaceChildren(el('h2', '自分たち用のAgent'), el('p', '棚を読めませんでした。'), reload(() => void loadShelf().catch(() => {})));
    // 棚が読めなくても、収益 Agent の停止は押せるままにする。
    container.appendChild(revenue);
  }
  const closeRevenue = showOperations(revenue, () => void drawSwitches());
  void drawSwitches();
  void loadShelf().catch(() => {});
  return () => {
    controller.abort();
    closeRevenue();
    container.replaceChildren();
  };
}
