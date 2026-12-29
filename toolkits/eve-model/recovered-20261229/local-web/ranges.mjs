// Preserve byte order while bounding buffered network data to three blocks.
export async function rangeDownload(url,size,sink,hash,signal,progress,chunk=16*1024*1024){
 const pending=new Map(),ctl=new AbortController();
 const stop=()=>ctl.abort();
 signal.addEventListener('abort',stop,{once:true});
 async function read(i){
   const end=Math.min(size,i+chunk)-1;
   let last;
   for(let k=0;k<3;k++){
     signal.throwIfAborted();ctl.signal.throwIfAborted();
     const c=new AbortController(),abort=()=>c.abort(),timer=setTimeout(abort,90000);
     ctl.signal.addEventListener('abort',abort,{once:true});
     try{
       const r=await fetch(url,{headers:{Range:'bytes='+i+'-'+end},cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:c.signal});
       if(r.status!==206){await r.body?.cancel();throw Error('HTTP '+r.status)}
       const buf=new Uint8Array(await r.arrayBuffer());
       if(buf.length!==end-i+1)throw Error('ファイルの一部が欠けています。');
       return {buf};
     }catch(e){last=e}
     finally{clearTimeout(timer);ctl.signal.removeEventListener('abort',abort)}
   }
   throw last;
 }
 try{
   for(let i=0;i<size;i+=chunk){
     for(let j=i;j<Math.min(size,i+3*chunk);j+=chunk)
       if(!pending.has(j))pending.set(j,read(j).catch(error=>({error})));
     const x=await pending.get(i);pending.delete(i);
     if(x.error)throw x.error;
     signal.throwIfAborted();
     hash.update(x.buf);
     await sink.write(x.buf);
     progress((i+x.buf.length)/size);
   }
 }finally{stop();signal.removeEventListener('abort',stop)}
}
