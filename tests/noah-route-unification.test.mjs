import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { NOAH_PAGES, NOAH_REDIRECTS, NOAH_LOCAL_LABS, NOAH_INLINE_DESTINATIONS, noahPageRedirect } from '../services/sky-web/noah-page-routes.mjs';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { withMiniSite } from '../services/sky-web/domain-router.mjs';
const app = withMiniSite({fetch:request=>new Response(new URL(request.url).pathname)},()=>new Response('mini'));

void test('former documents exist only as links into existing screens', async () => {
  assert.equal(new Set(NOAH_INLINE_DESTINATIONS.map(([path]) => path)).size, 21);
  for (const [path, destination] of NOAH_INLINE_DESTINATIONS) {
    const file = path === '/noah/review/stats' ? 'app/noah/(public)/review/stats/page.tsx' : path.endsWith('.html') ? 'public' + path : 'app' + path + '/page.tsx';
    assert.equal(existsSync(new URL('../' + file, import.meta.url)), false, file);
    assert.equal(mainPageStatus(path), 404, path);
    assert.equal(mainPageStatus(destination.split(/[?#]/)[0]), 200, destination);
    const response = await app.fetch(new Request('https://avoado.si' + path, { method: 'HEAD' }));
    assert.equal(response.status, 308, path);
    assert.equal(response.headers.get('location'), 'https://avoado.si' + destination);
    const preview = await app.fetch(new Request('https://preview.chatgpt.site' + path));
    assert.equal(preview.headers.get('location'), 'https://preview.chatgpt.site' + destination);
  }
  assert.equal(noahPageRedirect('/noah/cards/playXhtml'), null);
  assert.equal(noahPageRedirect('/noah/cards/app.js'), null);
  assert.equal(mainPageStatus('/noah/engineering/combinations/example'), 200);
  assert.equal(mainPageStatus('/noah/agents/example'), 200);
});

void test('shared external details open in Noah and ambiguous IDs return to the list', async () => {
  for (const [query, project] of [['id=a%2Bb%26c', 'a+b&c'], ['id=%20', null], ['id=a&id=b', null], ['', null]]) {
    const source = 'https://avoado.si/noah/discover/agent?' + query + '&project=wrong&helper=x&lang=ja&firstJob=read';
    const response = await app.fetch(new Request(source));
    assert.equal(response.status, 308);
    const target = new URL(response.headers.get('location'));
    assert.equal(target.pathname, '/noah');
    assert.deepEqual(Object.fromEntries(target.searchParams), {lang:'ja', firstJob:'read', ...(project && {project})});
  }
});

void test('each known old page moves once to its canonical page, retaining selections and fragments', async()=>{
  for(const [from,destination] of NOAH_REDIRECTS){
    const path=from.replace(/:\w+/g,'fixture');
    const response=await app.fetch(new Request('https://avoado.si'+path+'?tag=a&tag=b&source=shared#result'));
    if (mainPageStatus(destination.split(/[?#]/)[0].replace(/:\w+/g,'fixture')) === 410) {
      assert.equal(response.status,410,path);
      assert.equal(response.headers.get('location'),null);
      continue;
    }
    assert.equal(response.status,308,path);
    const target=new URL(response.headers.get('location'));
    assert.equal(target.origin,'https://avoado.si');
    assert.equal(target.pathname,destination.split(/[?#]/)[0].replace(/:\w+/g,'fixture'));
    assert.deepEqual(target.searchParams.getAll('tag'),['a','b']);
    assert.equal(target.hash,new URL(destination,'https://avoado.si').hash||'#result');
    assert.equal(noahPageRedirect(target.pathname),null,'destination cannot redirect back');
  }
});
void test('Noah pages reuse the original features, including dynamic Tool/code pages',()=>{
  for(const [source,destination] of NOAH_PAGES){
    const file=new URL('../app/noah/'+destination.replace(/:(\w+)/g,'[$1]')+'/page.tsx',import.meta.url);
    assert.equal(existsSync(file),true,destination);
    if (destination === 'sell') { assert.match(readFileSync(file,'utf8'), /redirect\('\/noah\/engineering\?/); continue; }
    if (destination === 'devices') { assert.match(readFileSync(file,'utf8'), /<SkyConnectedRuntime embedded initialAgent=/); continue; }
    if (destination === 'marketplace') { assert.match(readFileSync(file,'utf8'), /permanentRedirect\(noahMarketplaceHref/); continue; }
    assert.ok(readFileSync(file,'utf8').includes('@/app/sky/'+source.replace(/:(\w+)/g,'[$1]')+'/page'),destination);
  }
});
void test('retired AMC aliases cannot reopen the retired Eve page',async()=>{
  for(const path of ['/amc','/zema/amc']){
    const response=await app.fetch(new Request('https://avoado.si'+path+'?mode=invalid&view=invalid&job=fixture'));
    assert.equal(response.status, 410);
    assert.equal(response.headers.get('location'), null);
  }
});
void test('local labs get public guidance while local runtime and its permission checks remain reachable',async()=>{
  for(const lab of NOAH_LOCAL_LABS){
    const publicResponse=await app.fetch(new Request('https://avoado.si/os/sky/'+lab));
    assert.equal(publicResponse.status,307);assert.equal(new URL(publicResponse.headers.get('location')).pathname,'/noah');
    const localResponse=await app.fetch(new Request('http://127.0.0.1:8787/os/sky/'+lab));
    assert.equal(localResponse.status,200);assert.equal(await localResponse.text(),'/sky/'+lab);
    assert.match(readFileSync(new URL('../app/sky/'+lab+'/page.tsx',import.meta.url),'utf8'),/notFound\(/);
  }
});
void test('API routes, authentication, mutations and unknown URLs are not aliased',async()=>{
  for(const path of ['/api/sky/agents','/sky/unknown','/sky/tools/x/extra','/sky/marketplace-extra','/sky/code','//evil.invalid','/sky%2Fmarketplace']) assert.equal(noahPageRedirect(path),null);
  assert.equal(await(await app.fetch(new Request('https://avoado.si/api/sky/agents',{method:'POST',body:'fixture'}))).text(),'/api/sky/agents');
  assert.equal((await app.fetch(new Request('https://avoado.si/noah/unknown'))).status,404);
  const engineering=await app.fetch(new Request('https://avoado.si/noah/engineering'));
  assert.equal(engineering.status,200);
  assert.equal(await engineering.text(),'/noah/engineering');
  const encoded=await app.fetch(new Request('https://avoado.si/sky/tools/%2F%2Fevil.invalid?returnTo=https%3A%2F%2Fevil.invalid'));
  assert.equal(encoded.status,404);
  assert.equal(encoded.headers.get('location'),null,'encoded path separators cannot escape the document boundary');
});
