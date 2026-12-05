// 計算資源共有から開く仕事・配給の3項目と、旧URLの互換性。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { noahManagementGroups } from '../components/noah-management-groups.ts';
import { noahManagementHref } from '../lib/noah-management-routes.ts';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import * as view from '../lib/noah-work-share-view.ts';
import { screen } from './fixtures/noah/screen.mjs';

const owner = 'owner-v1:' + 'a'.repeat(64);
const modules = { '@/lib/noah-work-share-view': view };

void test('旧URLを維持し、仕事・配給の3項目を6言語で表示できる', () => {
  const group = noahManagementGroups.find((item) => item.id === 'share');
  assert.ok(group);
  assert.equal(group.label, '仕事・配給');
  assert.deepEqual(group.items.map(([key, label]) => [key, label]), [['join', '仕事に参加する'], ['phone', 'スマホで参加する'], ['ledger', '仕事と配給の記録']]);
  assert.equal(noahManagementGroups.at(-1).id, 'share', '今ある組の順は変えず、最後に足す');
  assert.equal(mainPageStatus(noahManagementHref('share')), 200);
  for (const text of [group.label, ...group.items.map(([, label]) => label)]) {
    assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
    for (const locale of NOAH_LOCALES.filter((code) => code !== 'ja')) assert.notEqual(noahTranslate(locale, text), text, `${locale}: ${text}`);
  }
  // 「仕事を頼む」は今の画面で別の意味に使っているので、新しい入口には使わない（指示書 160 の 4.10）。
  const shown = [group.label, ...group.items.map(([, label]) => label)].join(' ');
  assert.doesNotMatch(shown, /仕事を頼む/);
});

void test('参加者画面の固定文は6言語の辞書にある', () => {
  const file = 'components/noah-work-share.tsx';
  const source = ts.createSourceFile(file, readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const literals = [];
  (function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && ts.isStringLiteral(node.arguments[0])) literals.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  })(source);
  assert.ok(literals.length >= 40, `t() の文 ${literals.length} 個`);
  for (const text of literals) assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
  // 表の値として t() に渡す文（状態・種類・説明）。
  const tables = [...source.statements].flatMap((statement) => ts.isVariableStatement(statement) ? statement.declarationList.declarations : [])
    .filter((declaration) => ['TASK_STATES', 'ORDER_STATES', 'KIND_NOTES'].includes(declaration.name.getText(source)));
  const values = tables.flatMap((declaration) => {
    const found = [];
    (function visit(node) { if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.initializer)) found.push(node.initializer.text); ts.forEachChild(node, visit); })(declaration);
    return found;
  });
  assert.equal(values.length, 12);
  for (const text of [...values, ...Object.values(view.WORK_KIND_LABELS)]) assert.equal(NOAH_MESSAGES[text]?.length, 5, text);
});

function mount(reply, { locale = 'ja', screenView = 'join' } = {}) {
  const posts = [];
  const ui = screen({
    locale,
    modules,
    fetch(request) {
      if (request.method === 'POST') {
        assert.equal(request.headers[OWNER_SCOPE_HEADER], owner);
        posts.push(request.body);
        return { body: typeof reply.post === 'function' ? reply.post(request.body) : reply.post };
      }
      assert.equal(request.url, '/api/noah/work-share');
      return { status: reply.status ?? 200, body: reply.get };
    },
  });
  const page = ui.mount('components/noah-work-share.tsx', { view: screenView });
  return { ui, page, posts };
}

const openView = (change = {}) => ({
  open: true, signedIn: true, reviewer: false, ownerScope: owner, consentVersion: view.WORK_SHARE_CONSENT,
  member: null, devices: 0, tasks: [], ledger: [], totals: { compute: 0, human: 0, referral: 0, judgment: 0 }, ...change,
});

void test('サインインしていない時・閉の時は、参加の操作を出さない', async () => {
  const signedOut = mount({ get: { open: true, signedIn: false } });
  await signedOut.page.tick(1);
  // 2026-12-05: the sign-in entrance was replaced by the Noah eSIM entitlement (docs/structure/07).
  const link = signedOut.page.find('a').find((node) => signedOut.page.text(node) === 'eSIMの利用案内');
  assert.ok(link);
  assert.match(link.props.href, /shared-compute%3Fview%3Djoin|shared-compute\?view=join/);
  assert.equal(signedOut.page.find('form').length, 0);
  const closed = mount({ get: { open: false, signedIn: true, ownerScope: owner } });
  await closed.page.tick(1);
  assert.match(closed.page.text(), /準備しています/);
  assert.equal(closed.page.find('form').length, 0);
  assert.equal(closed.page.find('button').length, 0);
});

void test('参加は、同意の印を付けてから。一度に引き受ける確認の件数を送る（端末の計算は、みんなの計算に端末を登録する）', async () => {
  const { page, posts } = mount({ get: openView(), post: (body) => openView({ member: { humanCapacity: body.humanCapacity, consentCurrent: true } }) });
  await page.tick(1);
  assert.ok(page.find('button', '参加する')[0].props.disabled, '同意の前は押せない');
  assert.ok(!page.find('input').some((node) => node.props.name === 'compute'), '端末の計算の件数は、ここでは聞かない');
  assert.match(page.text(), /みんなの計算の検収/);
  const consent = page.find('input').find((node) => node.props.type === 'checkbox');
  consent.props.onChange({ target: { checked: true } });
  page.render();
  await page.flush();
  assert.equal(page.find('button', '参加する')[0].props.disabled, false);
  page.find('form')[0].props.onSubmit({ preventDefault() {}, currentTarget: { values: { human: '4' } } });
  page.render();
  await page.flush();
  assert.deepEqual(posts, [{ action: 'join', humanCapacity: 4, consentVersion: view.WORK_SHARE_CONSENT }]);
  assert.ok(page.find('button', '件数を保存する').length);
  assert.ok(page.find('button', '参加をやめる').length);
  assert.ok(page.find('input').some((node) => node.props.value === owner), '確認コード（紹介の時に伝える）を出す');
});

void test('届いた確認: 材料がそろうまで答えを出さず、そろったら選択肢を送る', async () => {
  const task = (state, change = {}) => ({
    taskId: '11111111-1111-4111-8111-111111111111:item1', orderId: '11111111-1111-4111-8111-111111111111', title: '公開データのCSVの整形',
    deliverable: '整形後のCSV', question: '列の並びは元のCSVと同じですか', options: ['はい', 'いいえ', 'わからない'], answer: null, state,
    material: state === 'ready' ? { text: '施設番号,名前\nT0001,第1公園トイレ', shownRows: 1, totalRows: 191 } : null, ...change,
  });
  const preparing = mount({ get: openView({ member: { humanCapacity: 5, consentCurrent: true }, tasks: [task('preparing')] }) });
  await preparing.page.tick(1);
  assert.match(preparing.page.text(), /材料の準備中/);
  assert.equal(preparing.page.find('button', 'はい').length, 0);
  const ready = mount({
    get: openView({ member: { humanCapacity: 5, consentCurrent: true }, tasks: [task('ready')] }),
    post: () => openView({ member: { humanCapacity: 5, consentCurrent: true }, tasks: [task('answered', { answer: 'はい' })] }),
  });
  await ready.page.tick(1);
  assert.match(ready.page.text(), /全 191 行のうち 1 行/);
  assert.match(ready.page.text(), /第1公園トイレ/);
  await ready.page.click('はい');
  assert.deepEqual(ready.posts, [{ action: 'answer', taskId: task('ready').taskId, option: 'はい' }]);
  assert.match(ready.page.text(), /あなたの答え: はい/);
  assert.equal(ready.page.find('button', 'いいえ').length, 0);
});

void test('スマホで参加する: 答えはスマホで。計算は、みんなの計算に登録した端末（ブラウザーと参加プログラム）', async () => {
  const { page } = mount({ get: openView({ devices: 2 }) }, { screenView: 'phone' });
  await page.tick(1);
  assert.match(page.text(), /みんなの計算に登録した端末: 2 台/);
  assert.match(page.text(), /「同意して参加する」/);
  assert.match(page.text(), /iPhoneも同じです/);
  assert.match(page.text(), /みんなの計算の検収で採用された結果だけを数えます/);
  assert.match(page.text(), /1台しか返さなかった時は、クラウドの参照計算と同じ結果が採用されます/);
  assert.ok(page.find('a').some((node) => node.props.href === '/noah/shared-compute#pool-join'));
  assert.ok(page.find('a').some((node) => node.props.href === '/noah/shared-compute?view=join#work-share-content'));
  const english = mount({ get: openView({ devices: 0 }) }, { screenView: 'phone', locale: 'en' });
  await english.page.tick(1);
  assert.match(english.page.text(), /Device computation is done by devices registered in Community Compute/);
  assert.match(english.page.text(), /“Agree and join”/);
  assert.doesNotMatch(english.page.text(), /[ぁ-んァ-ヿ]/u);
});

void test('仕事と配給の記録: 自分の貢献を種類ごとに出し、額は出さない。運営には運営の道具を出す', async () => {
  const ledger = [
    { orderId: 'o1', title: '公開データのCSVの整形', state: 'delivered', kind: 'human', device: null, units: 3 },
    { orderId: 'o1', title: '公開データのCSVの整形', state: 'delivered', kind: 'compute', device: 'abcd1234', units: 2 },
  ];
  const { page } = mount({ get: openView({ ledger, totals: { compute: 2, human: 3, referral: 1, judgment: 0 } }) }, { screenView: 'ledger' });
  await page.tick(1);
  const text = page.text();
  assert.match(text, /計算（検証を通った処理量）/);
  assert.match(text, /端末 abcd1234/);
  assert.match(text, /配給（お金や品物）への反映は、配り方の決め事が決まってから/);
  assert.doesNotMatch(text, /円|¥/, '額は出さない（単価は未定）');
  assert.doesNotMatch(text, /運営: 仕事を取ってくるAgent/);
  const operatorView = {
    capacity: { people: 3, humanFree: 15, computePeople: 2, computeFree: 20 },
    pool: { open: true, points: 200, lotCost: 10, replication: 2 },
    basis: { channel: 'coconala', text: null, source: null },
    search: false, company: '（出品者名）', orders: [],
  };
  const reviewer = mount({ get: openView({ reviewer: true, operator: operatorView }) }, { screenView: 'ledger' });
  await reviewer.page.tick(1);
  assert.match(reviewer.page.text(), /運営: 仕事を取ってくるAgentと、受けた仕事/);
  assert.match(reviewer.page.text(), /応募と送信はしません|NOAH_WORK_SHARE_PUBLIC_READ/);
  assert.match(reviewer.page.text(), /人の確認 15 件（3 人）/);
  assert.match(reviewer.page.text(), /今動いている端末の持ち主 2 人（1 つの塊に 2 人要る）· 計算枠の残り 200（1 つの塊 10。今送れる塊 20 個）/);
  assert.match(reviewer.page.text(), /根拠（coconala）は、まだありません/);
  const closedPool = mount({ get: openView({ reviewer: true, operator: { ...operatorView, pool: { ...operatorView.pool, open: false } } }) }, { screenView: 'ledger' });
  await closedPool.page.tick(1);
  assert.match(closedPool.page.text(), /みんなの計算が依頼を受け付けていません（NOAH_COMPUTE_POOL）/);
});
