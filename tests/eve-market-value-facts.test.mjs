import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadRouteFixture } from './route-fixture.mjs';

void test('value facts return only public aggregates, exclude today and suppress each small window',async()=>{
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE noah_intake_families(id,listed,hidden_at,withdrawn_at);
    CREATE TABLE noah_connections(id,family_key,owner_id);
    CREATE TABLE noah_asks(connection_id,owner_id,work_id,state,finished_at);
    CREATE TABLE work_jobs(id,user_id);
    INSERT INTO noah_intake_families VALUES('f',1,NULL,NULL);`);
  const source = new URL('../app/api/noah/eve-chat/value-facts/route.ts',import.meta.url);
  const { GET } = loadRouteFixture(source,new Map([['@/lib/fund-store',{database:()=>({
    prepare:sql=>({bind:(...args)=>({all:()=>({results:db.prepare(sql).all(...args)})})})
  })}]]));
  const read = async()=> (await GET(new Request('https://example.org/?agent=f'))).json();
  const day = 86400000;
  const today = Math.floor((Date.now()+32400000)/day)*day-32400000;
  let id = 0;
  function add(owner,ago) {
    id++;
    db.prepare("INSERT INTO noah_connections VALUES(?,'f',?)").run(id,owner);
    db.prepare("INSERT INTO noah_asks VALUES(?,?,?,'succeeded',?)").run(id,owner,id,today-day*ago);
    db.prepare('INSERT INTO work_jobs VALUES(?,?)').run(id,owner);
  }
  add('a',1);add('a',2);add('b',1);add('c',0);
  assert.deepEqual(await read(),{growth:null,active:null});
  add('c',30);
  assert.deepEqual(await read(),{growth:null,active:3});
  add('a',31);add('b',60);add('c',45);add('c',61);
  const result=await read();
  assert.equal(result.active,3);
  assert.ok(Math.abs(result.growth-400/7)<1e-8);
  db.exec('UPDATE noah_intake_families SET hidden_at=1');
  assert.deepEqual(await read(),{growth:null,active:null});
  db.close();
});
