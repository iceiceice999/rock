// Only the no-network APK serves this origin. Do not add a file or URL
// parameter to the native export interface; the system picker owns the path.
export const android=location.origin==='https://eve-noah.invalid'&&Boolean(window.EveExport)
export function downloadInAndroid(anchor,blob,report){
 if(!android)return
 anchor.onclick=async e=>{
  e.preventDefault()
  const bridge=window.EveExport
  if(!bridge.begin(anchor.download,blob.size)){report('書き出しを開始できません。先に開いた保存画面を閉じてください。',true);return}
  try{
   for(let i=0;i<blob.size;i+=196608){
     const b=new Uint8Array(await blob.slice(i,i+196608).arrayBuffer())
     let s=''
     for(let j=0;j<b.length;j+=8192)s+=String.fromCharCode(...b.subarray(j,j+8192))
     if(!bridge.append(btoa(s)))throw Error()
   }
   if(!bridge.choose())throw Error()
  }catch{
   bridge.abort()
   report('書き出しに失敗しました。保存履歴からやり直してください。',true)
  }
 }
}
export async function embeddedModels(weights,install,progress,signal,available){
 if(!android)throw Error('アプリ内のモデルにアクセスできません。')
 const request={cache:'no-store',signal,credentials:'omit',redirect:'error'}
 const manifest=await fetch('./models/bundled.json',request)
 if(!manifest.ok)throw Error('アプリにモデルがありません。')
 const names=await manifest.json()
 const saved=await available()
 for(const [key,part] of Object.entries(weights)){
   if(saved.includes(key)||!names.includes(part.name))continue
   progress(part.label+'を開いています…')
   const r=await fetch('./models/'+part.name,request)
   if(!r.ok)throw Error(part.label+'を読み込めません。')
   const file=new File([await r.blob()],part.name)
   if(file.size!==part.bytes)throw Error(part.label+'のサイズが一致しません。')
   await install([file],progress,signal)
 }
 if((await available()).length<3)throw Error('共通モデルと②・⑤を確認してください。')
}
