'use client';
import {useEffect, useRef, useState, type SetStateAction} from 'react';
import {emptyBook, type RecordBook} from '../lib/eve-creator-book';
import {deviceBook,deviceText} from '../lib/eve-creator-device';
import {ideaWork} from '../lib/eve-creator-intake';
import {reviewEdition} from '../lib/eve-creator-operator';
import {readOwnerScope} from '@/lib/owner-intent';
import type {Work} from '../lib/eve-creator-routing';

export function useCreatorDesk(scope?:string) {
  const owner=readOwnerScope(scope) ?? '';
  const [session,set]=useState(()=>({owner:'',book:emptyBook(),waiting:[] as Work[],request:false,warning:''}));
  const key='eve:creator-review:1:'+owner;
  const version=useRef('');
  const ready=!!owner && session.owner===owner;
  useEffect(()=>{
    if (!owner) return;
    const load=()=>{
      let warning='', book=emptyBook();
      try {
        version.current=window.localStorage.getItem(key)??'';
        book=deviceBook(version.current,owner,Date.now());
        if (version.current && !book.editions.length) {window.localStorage.removeItem(key); version.current='';}
      } catch {warning='端末の記録を開けませんでした。別の記録を上書きせず、この画面で準備します。';}
      set({owner,book,waiting:[],request:false,warning});
    };
    let mounted=true;
    void Promise.resolve().then(()=>{if(mounted)load();});
    // A different tab may have stopped a delegation. Never write an older copy over it.
    function changed(event:StorageEvent) {
      if (event.key!==key && event.key!==null) return;
      set(s=>s.owner===owner?{...s,warning:'別のタブで記録が変わりました。このタブの自動改稿を停止しました。記録を保存して読み直してください。'}:s);
    }
    window.addEventListener('storage',changed);
    return ()=>{mounted=false;window.removeEventListener('storage',changed);};
  },[owner,key]);

  useEffect(()=>{
    if (!ready || session.warning) return;
    function tick() {
      const now=Date.now();
      set(s=>{
        if (s.owner!==owner || s.warning) return s;
        const editions=s.book.editions.map(e=>reviewEdition(e,owner,now));
        return editions.some((v,i)=>v!==s.book.editions[i]) ? {...s,book:{...s.book,editions}}:s;
      });
    }
    tick();
    const timer=setInterval(tick,60_000);
    window.addEventListener('focus',tick);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',tick);};
  },[ready,owner,session.warning]);
  useEffect(()=>{
    if (!ready || session.warning) return;
    try {
      const text=deviceText(session.book,owner,Date.now());
      if (text===version.current) return;
      if ((window.localStorage.getItem(key)??'')!==version.current) throw Error();
      if (text) window.localStorage.setItem(key,text); else window.localStorage.removeItem(key);
      version.current=text;
    } catch {set(s=>({...s,warning:'端末に反映できません。別タブや空き容量を確認し、記録をファイルに保存してください。'}));}
  },[ready,session.book,session.warning,key,owner]);

  function update(value:SetStateAction<RecordBook>) {
    set(s=>s.owner!==owner ? s : {...s,book:typeof value==='function'?value(s.book):value});
  }
  function capture(input:Work, request=false) {
    if (!ready) return;
    const draft={...input,rights:false,invited:false,cleared:undefined,affiliateApproved:false};
    set(s=>{
      if (s.owner!==owner) return s;
      const previous=s.book.draft;
      const same=(v:Work)=>JSON.stringify(v)===JSON.stringify(draft);
      const waiting=previous.title || previous.brief || previous.sample || previous.medium==='method'
        ? [previous,...s.waiting].filter(w=>!same(w)) : s.waiting.filter(w=>!same(w));
      return {...s,book:{...s.book,draft},waiting,request};
    });
  }
  function takeIdea(text:string) {
    const draft=ideaWork(text);
    if (!draft) return false;
    if (ready) capture(draft,true);
    return true;
  }
  function open(request=true){set(s=>s.owner===owner?{...s,request}:s);}
  return {owner,ready,update,capture,takeIdea,open,book:ready?session.book:emptyBook(),
    waiting:ready?session.waiting:[],request:ready&&session.request,warning:ready?session.warning:''};
}
export type CreatorDesk=ReturnType<typeof useCreatorDesk>;
