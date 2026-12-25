import { suggestedRoles } from './needs.ts';
import { roles } from '../eve-revenue-roles.ts';
import { noahNeedStoreLoad } from '../noah-need-store.ts';
import { OWNER_SCOPE_HEADER } from '../owner-intent.ts';
import { connectRevenue } from '../eve-revenue-connect.ts';
import { snsApplicationStatus } from '../noah-sns-application.ts';

type Status = {
  ownerScope: string;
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
export function showOperations(container: HTMLElement) {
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
  const refresh = button('更新', () => void run('status'));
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
          confirm: true,
        });
      } else if (action === 'stop' && state.running)
        state = await request<Status>(path, { action: 'stop' });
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
