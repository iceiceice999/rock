import test from 'node:test';
import assert from 'node:assert/strict';
import * as surface from '../lib/noah-surface.ts';
import { screen } from './fixtures/noah/screen.mjs';

void test('header search opens one catalog-wide search and legacy wish links still work', async () => {
  for (const source of [undefined,'noah','github','']) {
    const pushed=[];
    const ui=screen({
      search: source ? `?collectionSource=${source}` : '?view=discover',
      modules: {'next/navigation': {usePathname: () => '/noah', useRouter: () => ({push: href => pushed.push(href)})}, '@/lib/noah-surface': surface},
    });
    const shell=ui.mount('components/noah-shell.tsx',{mode:'public',children:null});
    assert.equal(shell.find('header')[0].props['data-noah-view'], 'discover');
    await shell.press(shell.find('button').find(node => node.props['aria-label'] === '検索'));
    const search = shell.find('input').find(node => node.props.name === 'q');
    await shell.change(search, 'BeevR');
    await shell.submit(shell.find('form').find(node => shell.nodes(node).some(child => child.props.name === 'q')));
    const discovery = new URL(ui.visits.at(-1), 'https://avoado.si');
    assert.equal(discovery.pathname, '/noah');
    assert.equal(discovery.searchParams.get('view'), 'discover');
    assert.equal(discovery.searchParams.get('q'), 'BeevR');
    assert.equal(discovery.searchParams.get('collectionSource'), null);
    const hero=ui.mount('components/noah-wish-home.tsx#NoahWishHero',{});
    const [input]=hero.find('input').filter(node=>node.props.id==='noah-wish-input');
    await hero.change(input,'BeevR');
    await hero.submit(hero.find('form')[0]);
    const url=new URL(pushed.at(-1),'https://avoado.si');
    assert.equal(url.pathname,'/noah');assert.equal(url.searchParams.get('wish'),'BeevR');
    assert.equal(url.searchParams.has('tab'),false);
    assert.equal(ui.visits.length,1);
  }
});
void test('discovery starts with all Agents and uses one result feed',async()=>{
  const ui=screen({modules:{'./noah-pin-grid':{default:()=>null},'./sky-workspace':{default:()=>null}},fetch:async()=>({body:{items:[],total:0,nextCursor:null,ownerScope:null}})});
  const page=ui.mount('components/noah-explore.tsx',{initialQuery:'BeevR'});await page.flush();
  assert.equal(page.find('input').length,1);
  assert.ok(ui.calls.length>0);assert.ok(ui.calls.every(c=>c.url.includes('/api/noah/discover?')));
  assert.equal(new URL(ui.calls.at(-1).url,'https://avoado.si').searchParams.get('source'),'');
  const provider = page.find('select').find(node => node.props['aria-label'] === '提供元で絞り込む');
  assert.ok(page.find('option','接続できる').some(option => option.props.value === 'noah'));
  await page.change(provider, 'noah');await page.flush();
  assert.equal(new URL(ui.calls.at(-1).url,'https://avoado.si').searchParams.get('source'),'noah');
  await page.type('another');await page.flush();
  const changed=new URL(ui.calls.at(-1).url,'https://avoado.si');assert.equal(changed.searchParams.get('source'),'noah');assert.equal(changed.searchParams.get('q'),'another');
});
