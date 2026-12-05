import test from 'node:test';
import assert from 'node:assert/strict';
import * as surface from '../lib/noah-surface.ts';
import { screen } from './fixtures/noah/screen.mjs';

void test('home search goes through the wish field on Noah home, whatever source is selected, and opens no tab', async () => {
  // ffa76f865（Use the Noah wish field as the only home search）から、ホームの検索は「なにがほしい？」の欄（#noah-wish-input）だけ。
  // 上の帯には、出どころ（collectionSource）を付けて送る検索の欄が無い（tests/noah-home-unification.test.mjs も同じ）。
  // 願いの欄は出どころで絞らずに、打った言葉を Noah のホームへ渡す。
  for (const source of [undefined,'noah','github','']) {
    const pushed=[];
    const ui=screen({search:source===undefined?'':`?collectionSource=${source}`,modules:{'next/navigation':{usePathname:()=>'/noah',useRouter:()=>({push:href=>pushed.push(href),replace:href=>pushed.push(href)})},'@/lib/noah-surface':surface}});
    const shell=ui.mount('components/noah-shell.tsx',{mode:'public',children:null});
    assert.equal(shell.find('form').length,0,String(source));
    const hero=ui.mount('components/noah-wish-home.tsx#NoahWishHero',{});
    const [input]=hero.find('input').filter(node=>node.props.id==='noah-wish-input');
    await hero.change(input,'BeevR');
    await hero.submit(hero.find('form')[0]);
    const url=new URL(pushed.at(-1),'https://avoado.si');
    assert.equal(url.pathname,'/noah');assert.equal(url.searchParams.get('wish'),'BeevR');
    assert.equal(url.searchParams.has('tab'),false);
    assert.equal(ui.visits.length,0);
  }
});
void test('discovery starts with all Agents and uses one result feed',async()=>{
  const ui=screen({modules:{'./noah-pin-grid':{default:()=>null},'./sky-workspace':{default:()=>null}},fetch:async()=>({body:{items:[],total:0,nextCursor:null,ownerScope:null}})});
  const page=ui.mount('components/noah-explore.tsx',{initialQuery:'BeevR'});await page.flush();
  assert.equal(page.find('input').length,1);
  assert.ok(ui.calls.length>0);assert.ok(ui.calls.every(c=>c.url.includes('/api/noah/discover?')));
  assert.equal(new URL(ui.calls.at(-1).url,'https://avoado.si').searchParams.get('source'),'');
  await page.click('接続できる');await page.flush();
  assert.equal(new URL(ui.calls.at(-1).url,'https://avoado.si').searchParams.get('source'),'noah');
  await page.type('another');await page.flush();
  const changed=new URL(ui.calls.at(-1).url,'https://avoado.si');assert.equal(changed.searchParams.get('source'),'noah');assert.equal(changed.searchParams.get('q'),'another');
});
