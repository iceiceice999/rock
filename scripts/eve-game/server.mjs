import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';
import { executeGame, validateJob } from './core.mjs';

const origin='https://avoado.si';
const token=()=>randomBytes(24).toString('base64url');
const age=30*60*1000;
const prefix='/eve/game/v1';
const terminal=['done','blocked','failed','cancelled'];
export function gameServer({outputRoot,adapters,issue,clock=Date.now}) {
  let pairing,issued,access,expires=0,active;
  function renew() {
    pairing=token();issued=clock();access=undefined;
    issue(pairing);
  }
  renew();
  const server=createServer({maxHeaderSize:8192,requestTimeout:15000},(req,res)=>{
    function send(status,value={}) {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify(value));
    }
    const port=server.address()?.port;
    if(req.headers.host!=='127.0.0.1:'+port || req.headers.origin!==origin || !req.url?.startsWith(prefix+'/'))return send(403);
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Vary','Origin');
    if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods','POST');
      res.setHeader('Access-Control-Allow-Private-Network','true');
      return send(200);
    }
    if(req.method!=='POST'||req.headers['content-type']!=='application/json')return send(405);
    const action=req.url.slice(prefix.length+1);
    let body='';
    req.setEncoding('utf8');
    req.on('error',()=>{if(!res.writableEnded)send(400)});
    req.on('data',chunk=>{
      if(res.writableEnded)return;
      body+=chunk;
      if(body.length>8192)send(413);
    });
    req.on('end',()=>{
      if(res.writableEnded)return;
      try {
        const data=JSON.parse(body);
        if(!data||typeof data!=='object'||Array.isArray(data))return send(400);
        if(action==='pair'){
          if((pairing && clock()-issued>600000) || (access && clock()>=expires)){
            active?.controller.abort();renew();return send(403);
          }
          if(!pairing || data.code!==pairing)return send(403);
          pairing=undefined;access=token();expires=clock()+age;
          return send(200,{access});
        }
        if(!access||clock()>=expires||req.headers.authorization!=='Bearer '+access)return send(403);
        if(action==='disconnect'){
          active?.controller.abort();
          renew();
          return send(200);
        }
        if(action==='start'){
          if(active && !terminal.includes(active.state.phase))return send(409);
          const input=validateJob(data);
          const current={id:token(),state:{phase:'build',detail:'ビルドを準備中',attempt:1,history:[]},controller:new AbortController()};
          active=current;
          const onUpdate = event=>{
            const {folder,...state}=event;
            current.state=folder?{...state,folder:basename(folder)}:state;
          };
          void executeGame(input,{outputRoot,adapters,onUpdate,signal:current.controller.signal})
            .catch(()=>{current.state={phase:'failed',detail:'PCの保存先と空き容量を確認してください。',history:[]};});
          return send(202,{id:current.id});
        }
        if(!active||active.id!==data.id)return send(404);
        if(action==='stop') {
          active.controller.abort();
          return send(200);
        }
        if(action==='status')return send(200,active.state);
        return send(404);
      } catch { return send(400); }
    });
  });
  const timer=setInterval(()=>{
    if((pairing && clock()-issued>600000)||(access && clock()>=expires)){
      active?.controller.abort();renew();
    }
  },15000);
  timer.unref();
  server.on('close',()=>{clearInterval(timer);active?.controller.abort()});
  return server;
}
