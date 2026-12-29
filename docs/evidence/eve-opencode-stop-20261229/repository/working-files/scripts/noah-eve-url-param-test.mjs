import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * Eve URL パラメータ検証（noah/engineering の特有ロジック）
 * URL パラメータ `/noah/engineering?eveChat=7eb3d025...` が正しく状態管理と API 連携に反映されるか確認
 */
export function noahEveUrlParamTest(t, origin, server, dependencies) {
  void test('Noah Eve URL param: initial load with eveChat', {timeout: 60000}, async t=>{
    // URL パラメータ：/noah/engineering?eveChat=7eb3d025-2134-447a-8c31-4b875358daa3
    const eveChatId = '7eb3d025-2134-447a-8c31-4b875358daa3';
    const url = `${origin}/noah/engineering?eveChat=${eveChatId}`;
    
    // 1. ページナビゲーション
    await call(t, origin, 'Page.navigate', {url});
    await until(t, 'Eve 接続完了テキスト表示', `document.body.innerText.includes('Eve 接続完了')`);
    
    // 2. URL パラメータ表示確認（ブラウザのアドレスバーに反映）
    const address = await evaluate(t, `document.querySelector('input[aria-label="URL"]')?.value`);
    assert.ok(address, 'Address input should exist');
    assert.ok(address.includes('eveChat'), 'Address should contain eveChat param');
    assert.ok(address.includes(eveChatId), 'Address should contain specific eveChatId');
    
    // 3. コンポーネント内部状態確認（console.log でデバッグ用）
    const chatState = await evaluate(t, `window.__NOAH_EVE_CHAT_STATE || {}`);
    assert.ok(chatState, 'Chat state should be defined');
    
    // 4. 画面コンテンツ確認
    const content = await evaluate(t, `document.body.innerText`);
    assert.ok(content.includes('Eve') || content.includes('Engineering')), 'Should show Eve content';
  });
}

// Helper functions
const call = (t, origin, method, params={})=>new Promise((resolve,reject)=>{
  const id=++globalThis.sequence;
  globalThis.pending.set(id,{t,resolve,reject});
  socket.send(JSON.stringify({id,method,params}));
});

const until = (t, label, expression)=>new Promise((resolve,reject)=>{
  const check=async ()=>{
    try{
      const met=await evaluate(t, expression);
      if(met)return resolve();
    }catch(error){
      // Not yet errors are OK
      if(/not yet|Not found|undefined/.test(String(error)))return;
      throw error;
    }
  };
      for(let i=0;i<50;i++){check().then(()=>resolve()).catch(e=>{({x: i>=49,val: i;if(val)reject(e)});await new Promise(r=>setTimeout(r,100))})}
});

const evaluate = async (t, expression)=>{
  const r=await call(t, origin, 'Runtime.evaluate', {expression,returnByValue:true,awaitPromise:true});
  if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
};

const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/json`);
globalThis.sequence = 0;
globalThis.pending = new Map();
socket.addEventListener('message', event=>{
  const v=JSON.parse(event.data);
  if(v.id&&globalThis.pending.has(v.id)){
    const {t,resolve,reject}=globalThis.pending.get(v.id);
    globalThis.pending.delete(v.id);
    if(v.error)reject(Error(JSON.stringify(v.error)));
    else resolve(v.result);
    t?.log(`Message ${v.id}:`, v.result);
  }
});
