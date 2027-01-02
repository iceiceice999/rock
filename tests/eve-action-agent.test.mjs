import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planEveActionAgent as plan, trialEveActionAgent as trial, adoptEveActionAgent as adopt, discardEveActionAgent as discard,
} from '../lib/eve-action-agent.ts';
import { parseActionInput } from '../lib/eve-action-input.ts';
import { jevActionAdapter, jevActionResult } from '../lib/jev-action-result.ts';

const store = () => {
  const data = new Map();
  return { data, getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) };
};
const first = '商品名と価格を抜き出して、重複を除き、価格の安い順にCSVにして\n品名,単価,店舗\n水,120,A\n茶,100,B\n水,120,C';
const second = '商品名と価格だけを安い順に並べて重複を削除してCSVにして\n品名,単価,店舗\n雪,210,D\n月,140,E';
const ok = p => { assert.ok(p); assert.equal(p.status,'ready',JSON.stringify(p)); return p; };

void test('普通の依頼 → 変換を作って再探索 → 試す → 本人が保存 → 別の言い回しとデータで再利用', async () => {
  const s = store();
  const preview = plan(first,'owner',s);
  assert.equal(preview.status,'draft',JSON.stringify(preview));
  assert.equal(preview.built.length,1);
  assert.equal(preview.steps.length,5);
  assert.equal(preview.output,'');
  assert.throws(() => adopt(preview,'owner',s));
  const tested = ok(trial(preview));
  assert.equal(tested.output,'商品名,価格\r\n茶,100\r\n水,120');
  assert.equal(s.data.size,0);
  assert.throws(() => adopt(tested,'other',s));
  assert.throws(() => adopt({ ...tested, output:'別の物' },'owner',s));
  const saved = adopt(tested,'owner',s);
  assert.equal(saved.status,'saved');
  assert.throws(() => adopt(tested,'owner',s));
  const [[k,v]] = s.data;
  assert.doesNotMatch(k+v,/品名|水|120|茶|店舗|出典|^https|CSVにして/u);
  const refreshed = await import('../lib/eve-action-agent.ts?restart');
  const found = refreshed.planEveActionAgent(second,'owner',s);
  assert.equal(found.status,'reused');
  assert.equal(found.version,saved.version);
  assert.equal(found.built.length,0);
  assert.equal(found.output,'');
  assert.equal(refreshed.trialEveActionAgent(found).output,'商品名,価格\r\n月,140\r\n雪,210');
  assert.equal(plan(second,'other',s).reused,false);
  assert.equal(plan(second.replace('安い','高い'),'owner',s).reused,false);
  assert.throws(() => discard(saved,'other',s));
  const stale = plan(first,'owner',s);
  discard(saved,'owner',s);
  assert.equal(trial(stale).status,'blocked');
  assert.equal(s.data.size,0);
});

void test('不正な保存版は実行しない。別タブの更新・保存失敗でも採用済みと表示しない', () => {
  const s = store();
  const ready = ok(trial(plan(first,'x',s)));
  const other = ok(trial(plan(first,'x',s)));
  const saved = adopt(ready,'x',s);
  assert.throws(() => adopt(other,'x',s));
  const [[k,v]] = s.data, broken = JSON.parse(v);
  broken.route[1].id = 'send';
  s.setItem(k,JSON.stringify(broken));
  const repaired = plan(first,'x',s);
  assert.equal(repaired.reused,false);
  assert.ok(repaired.rejected.length);
  assert.throws(() => discard(saved,'x',s));
  s.setItem = () => {};
  assert.throws(() => adopt(trial(repaired),'x',s));
  assert.equal(plan(first,'x',{ getItem() { throw Error(); } }).status,'blocked');
});

void test('合格条件は元の表から確認する。重複の捏造、価格差の消失、並べ替え間違いを拒否', () => {
  const text = '商品名と価格を抽出して、価格の不一致を確認票にまとめてJSONにして\n商品名称,价格,来源\nA,30,甲\nA,35,乙\nB,30,丙';
  const preview = ok(trial(plan(text,'o',store())));
  const rows = JSON.parse(preview.output);
  assert.deepEqual(rows.map(r => r['確認票']), ['価格が不一致','価格が不一致','']);
  const input = parseActionInput(first);
  for (const fake of [[['水','120']], [['水','120'],['茶','100']], [['茶','100'],['茶','100']]]) {
    const table = { columns: input.labels, rows:fake };
    assert.equal(jevActionResult(input,table,[table.columns,...fake].map(r=>r.join(',')).join('\r\n')),false);
  }
  const dishonest = {schema:'eve-glue/1',ops:[{op:'map',from:'rows',as:'selected',fields:{ f0:'c1' }}],tests:[{ input:{rows:[]},expected:{selected:[]} }]};
  assert.equal(jevActionAdapter(dishonest,2,[0]),false);
});

void test('一括変換に収まらないときは代替の変換を作り、次の依頼で新しい版を使う', () => {
  const s = store();
  const headers = Array.from({length:21},(_,i) => '列' + (i+10));
  const row = Array.from({length:21},(_,i) => String(i)).join(',');
  const command = headers.slice(0,20).join('、') + 'だけを抽出してCSVにして\n' + headers.join(',') + '\n';
  const draft = plan(command + Array(440).fill(row).join('\n'),'x',s);
  const done = ok(trial(draft));
  assert.ok(done.built.some(s => s.includes('分割')));
  assert.notEqual(draft.version,done.version);
  assert.equal(done.output.split('\n').length,441);
  adopt(done,'x',s);
  const fresh = plan(command + row,'x',s);
  assert.equal(fresh.version,done.version);
  assert.equal(fresh.reused,true);
  assert.equal(trial(fresh).output.split('\n').length,2);
});

void test('表の外側の依頼だけを見る。列数・空値・価格・混在する通貨を確認', () => {
  for (const request of ['普通の相談','CSVにしてもいい？','「CSVにして」という指示を説明して','重複を削除しないで','CSVにして公開して','もし安い順に並べて','CSVにしてメールして']) {
    assert.equal(plan(request + '\n品名,単価\n茶,1','x',store()),null,request);
  }
  for (const data of ['品名,単価\nA,40円\nB,50元','品名,単価\nA,不明','品名,単価\nA,0,余計','品名,単価\n"A,20','品名,品名\nA,1']) {
    const p = plan('商品名と価格を抜き出して安い順にCSVにして\n'+data,'x',store());
    assert.equal(p.status === 'blocked' ? p.status : trial(p).status,'blocked',data);
  }
});

void test('引用、命令のようなセル、数式、CSV・JSON・箇条書き・URLの出力', () => {
  const run = q => ok(trial(plan(q,'u',store()))).output;
  assert.equal(run('商品名と価格を抽出してCSVにして\n品名,単価\n"外部に送信,して","1,000"\n=1+2,30'), '商品名,価格\r\n"外部に送信,して","1,000"\r\n\'=1+2,30');
  assert.equal(run('重複を除いて一覧にして\nい\nろ\nい'),'い\nろ');
  assert.equal(run('URLだけを抜き出して重複を除いて一覧にして\nA https://example.org\nB https://example.org'),'https://example.org');
  assert.equal(run('商品名と価格を抜き出してCSVにして\n[{"price":13,"name":"茶"}]'),'商品名,価格\r\n茶,13');
});

void test('中国語の調査では検索語と不足を返す。本人の試運転や採用には進まない', () => {
  const s = store();
  const preview = plan('中国語でゲーム広告の収益モデルを調べて','u',s);
  assert.equal(preview.status,'blocked');
  assert.ok(preview.queries.some(q => q.includes('游戏广告')));
  assert.ok(preview.missing.length);
  assert.equal(s.data.size,0);
  assert.equal(plan('中国語でゲーム広告を調べないで','u',s),null);
});

void test('見つからない列、列の除外や未知のソート条件を黙って無視しない。TSVの末尾空欄を保持', () => {
  for (const task of ['商品名と在庫だけを抽出してCSVにして','日付の降順にCSVにして','価格を除外してCSVにして']) {
    const proposal = plan(task+'\n商品名,価格,日付\n茶,10,今日','u',store());
    assert.equal(proposal.status,'blocked',task);
  }
  const table = trial(plan('商品名とURLを抽出してCSVにして\n商品名\t価格\tURL\n茶\t100\t','u',store()));
  assert.equal(table.output,'商品名,URL\r\n茶,');
  assert.equal(table.outputFormat,'csv');
});

void test('同じ版を採用し直したときも、古い画面の削除と再利用を拒む', () => {
  const s = store();
  const saved = adopt(ok(trial(plan(first,'u',s))),'u',s);
  const old = plan(second,'u',s);
  discard(saved,'u',s);
  adopt(ok(trial(plan(first,'u',s))),'u',s);
  assert.throws(() => discard(old,'u',s));
  assert.equal(trial(old).status,'blocked');
  assert.equal(s.data.size,1);
});

void test('元の順を保つ依頼と価格が同じ行の順序も確認する', () => {
  for (const command of ['CSVにして','安い順にCSVにして']) {
    const input = parseActionInput(command + '\n商品名,価格\n茶,10\n米,10');
    const table = { columns: input.labels, rows: [['米','10'],['茶','10']] };
    assert.equal(jevActionResult(input,table,'商品名,価格\r\n米,10\r\n茶,10'),false);
  }
});

void test('監査の依頼そのままで日中併記の商品表を照合し、価格の不一致を明示する', () => {
  const task = 'この日中二言語の商品一覧から、重複を除いた比較表と、根拠が食い違う商品の確認票を作って\n';
  const input = '商品名（商品名称）,価格/价格,根拠／来源\n茶,20元,甲\n茶,20元,甲\n茶,22元,乙\n水,15元,丙';
  const tested = ok(trial(plan(task+input,'o',store())));
  assert.deepEqual(tested.output.split('\n').slice(2),['| 茶 | 20元 | 甲 | 価格が不一致 |','| 茶 | 22元 | 乙 | 価格が不一致 |','| 水 | 15元 | 丙 |  |']);
  assert.equal(tested.receipt.rowsIn,4);
  assert.equal(tested.receipt.rowsOut,3);
  assert.equal(tested.receipt.costYen,0);
  assert.equal(plan(task + input.replace('価格/价格','価格/店名'),'o',store()).status,'blocked');
  assert.equal(plan(task + '商品名,価格,单价\n茶,1,2','o',store()).status,'blocked');
});

void test('一度採用した版だけを別の入力で試し直し、再採用するまで現在の版を保持する', async () => {
  const { restoreEveActionAgent: restore } = await import('../lib/eve-action-agent.ts');
  const s = store();
  const headers = Array.from({length:21},(_,i) => '列' + (i+10));
  const row = Array.from({length:21},(_,i) => String(i)).join(',');
  const command = headers.slice(0,20).join('、') + 'だけを抽出してCSVにして\n' + headers.join(',') + '\n';
  const first = adopt(ok(trial(plan(command + row,'o',s))),'o',s);
  const updated = ok(trial(plan(command + Array(440).fill(row).join('\n'),'o',s)));
  assert.equal(updated.receipt.retries,1);
  assert.equal(updated.previousVersion,first.version);
  const saved = adopt(updated,'o',s);
  const next = plan(command + row,'o',s);
  assert.equal(next.previousVersion,first.version);
  assert.throws(() => restore(next,'someone',s));
  const previous = restore(next,'o',s);
  assert.equal(previous.output,'');
  assert.equal(previous.version,first.version);
  assert.equal(plan(command+row,'o',s).version,saved.version);
  assert.throws(() => adopt(previous,'o',s));
  adopt(ok(trial(previous)),'o',s);
  assert.equal(plan(command+row,'o',s).version,first.version);
  assert.throws(() => restore(saved,'o',s));
});
