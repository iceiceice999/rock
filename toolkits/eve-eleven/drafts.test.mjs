import test from 'node:test'
import assert from 'node:assert/strict'
import {drafts} from './drafts.mjs'
test('drafts survive remount without crossing owners or agent IDs',()=>{
 const map=new Map()
 const storage={setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)??null,removeItem:k=>map.delete(k)}
 const open=owner=>drafts(storage,owner,['02','03'])
 const a=open('a'),b=open('b')
 a.select('02');a.write('02','{"unfinished":');a.write('03','meeting')
 assert.equal(open('a').selected(),'02')
 assert.equal(open('a').read('02'),'{"unfinished":')
 assert.equal(b.selected(),'03')
 assert.equal(b.read('03'),null)
 b.write('03','other');a.discard('02')
 assert.equal(a.read('02'),null)
 assert.equal(a.read('03'),'meeting')
 a.clear()
 assert.equal(a.selected(),'03')
 assert.equal(a.read('03'),null)
 assert.equal(b.read('03'),'other')
})
