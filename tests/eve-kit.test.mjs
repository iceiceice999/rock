import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { cards, gallery, runKit, snapshot } from '../scripts/eve-kit.mjs';
import { measure, clean, clip } from '../scripts/eve-kit-display.mjs';
import { preference } from '../scripts/eve-kit-settings.mjs';
import { waitFrame, waitTheme } from '../scripts/eve-kit-wait.mjs';
import { withSpace } from '../scripts/eve-space.mjs';

async function text(args, env = {}) {
  let out = '';
  await runKit(args,{stdin:{},stdout:{write(s) { out += s; }},env});
  return out;
}
function home(t) {
  const dir = mkdtempSync(join(tmpdir(), 'eve-kit-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  return {XDG_CONFIG_HOME:dir};
}

void test('all CLI Kit cards have distinct IDs, draw monochrome and colour frames and accept their controls', async () => {
  const index = JSON.parse(await text(['--json']));
  assert.deepEqual(index.map(c => c.id), cards.map(c => c.id));
  assert.equal(new Set(index.map(c => c.id)).size, cards.length);
  assert.ok(cards.length >= 320);
  for (const item of cards) {
    const state = {};
    for (const time of [0,2.4,6]) {
      const color = time === 2.4;
      const lines = snapshot(item,time,{color,state,width:61,height:16});
      assert.ok(lines.length > 0, item.id);
      for (const line of lines) {
        assert.ok(measure(line) <= 61, item.id);
        if (!color) assert.equal(clean(line),line,item.id);
        assert.doesNotMatch(line,/\bNaN\b|\[object Object\]|Unavailable in Eve/,item.id);
      }
      for (const key of ['down','right','space','a','enter']) item.key?.(state,key);
    }
  }
});

void test('wait choices show the real duration and never display a simulated percentage', () => {
  for (const item of cards.filter(c => c.wait)) {
    const lines = waitFrame(waitTheme(item.id),{title:'資料を照合中', detail:'4秒', time:4.3,
      p:.4,known:false,columns:80,rows:40,depth:3,files:['a.eve','b.json']});
    assert.ok(lines, item.id);
    const result = clean(lines.join(' '));
    assert.match(result,/資料を照合中  4秒/,item.id);
    assert.doesNotMatch(result,/\d%|✔ done/,item.id);
  }
});

void test('plain and redirected results are bounded, inert and free of terminal codes', async () => {
  const listing = await text(['錯視','--list']);
  assert.equal(listing.trim().split('\n').length,6);
  assert.match(listing,/illusions\/tunnel/);
  const stars = await text(['stars','--files','app.js','+readme.md']);
  assert.match(stars,/app.js/);
  assert.match(stars,/readme.md/);
  assert.equal(clean(stars.replaceAll('\n','')),stars.replaceAll('\n',''));
  const sample = await text(['charts/line','--numbers','1','4','3']);
  assert.notEqual(sample,await text(['charts/line','--numbers','3','4','1']));
  await assert.rejects(text(['charts/ring','--numbers','12']));
  await assert.rejects(text(['stars','--files']));
  await assert.rejects(text(['__proto__']));
  await assert.rejects(text(['burn','--','rm','example']));
  assert.equal(clip('日本語',5,false),'日本');
  assert.equal(clip('\x1b[2Jhello\n\x1b[?25l',12,true),'hello');
});

void test('gallery navigation, search, pause and local selection survive narrow screens', async t => {
  const env = home(t);
  const view = gallery({list:cards,state:{}},env);
  for (const key of ['/','地','球','enter']) view.key(key);
  assert.equal(view.current().id,'planets/earth');
  view.key('s');
  assert.equal(preference(env),'planets/earth');
  view.key('escape');
  view.key('right');
  assert.equal(view.current().group,'illusions');
  view.key('space');
  assert.ok(view.paused);
  for (const [w,h] of [[18,3],[39,9],[80,24],[170,42]]) {
    const lines = view.draw(1,w,h,true);
    assert.ok(lines.length <= h);
    assert.ok(lines.every(line => measure(line) < w));
  }
  const panel = gallery({list:cards.filter(item => item.id === 'controls/press'),state:{}},env);
  panel.draw(0,80,20,false);
  panel.key('enter');
  for (let i = 0; i < 5; i++) panel.key('tab');
  assert.match(panel.draw(.1,80,20,false).join(' '),/button/);
  await text(['--reset'],env);
  assert.equal(preference(env),undefined);
  await assert.rejects(text(['burn','--save'],env));
});

void test('real jobs respect the preference, overrides and stderr separation', async t => {
  const env = home(t);
  await text(['critters/dog','--save'],env);
  const out = [], io = {env,stdin:{isTTY:true},stdout:{isTTY:true},stderr:{
    isTTY:true,columns:80,rows:24,write(s) { out.push(s); },
  }};
  const job = async display => {
    display.progress(1,4);
    await new Promise(resolve => setTimeout(resolve,420));
    return 42;
  };
  assert.equal(await withSpace('moon','実行中',job,undefined,io),42);
  assert.match(clean(out.join('')),/実行中  1\/4  25%/);
  assert.match(clean(out.join('')),/完了/);
  out.length = 0;
  env.EVE_SPACE = 'off';
  await withSpace('moon','実行中',job,undefined,io);
  assert.equal(out.length,0);
});

void test('TTY restores raw mode, cursor and alternate screen on quit and Ctrl-C', async t => {
  for (const end of ['q','\x03']) {
    const io = new EventEmitter();
    io.env = home(t);
    io.stdin = Object.assign(new PassThrough(), {isTTY:true,isRaw:false,setRawMode(raw) { this.isRaw = raw; }});
    let output = '';
    io.stdout = Object.assign(new EventEmitter(), {isTTY:true,write(s) { output += s; }});
    const done = runKit([],io);
    assert.equal(io.stdin.isRaw,true);
    io.stdin.write('\r');
    assert.match(clean(output), /拡大表示/);
    io.stdin.emit('keypress', '\x1b', {name:'escape',meta:true});
    assert.match(clean(output).slice(-90), /終了/);
    io.stdin.write(end);
    await done;
    assert.equal(io.stdin.isRaw,false);
    assert.equal(io.exitCode, end === 'q' ? undefined : 130);
    assert.ok(output.endsWith('\x1b[?25h\x1b[?1049l'));
    assert.equal(io.listenerCount('SIGINT'),0);
    assert.equal(io.stdout.listenerCount('resize'),0);
  }
});

void test('vendored renderers contain no upstream host or command entry points', () => {
  const dir = new URL('../toolkits/eve-terminal/kit/',import.meta.url);
  for (const name of readdirSync(dir).filter(file => file.endsWith('.js'))) {
    const code = readFileSync(new URL(name,dir),'utf8');
    assert.doesNotMatch(code,/require\.main|\bfetch\(|\bchild_process\b|\bfs\./,name);
    for (const [,id] of code.matchAll(/require\(['"]([^'"]+)['"]\)/g)) {
      assert.ok(id.startsWith('./') || ['path','string_decoder','zlib'].includes(id),name + ' ' + id);
    }
  }
});
