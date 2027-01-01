import {classify,organize} from './policy.mjs'
import {operate} from './ops.mjs'
import {createSha256} from '../../lib/noah-model-fetch.mjs'

const utf8=new TextEncoder()
export const hash=bytes=>createSha256().update(bytes).hex()
export const encode=s=>utf8.encode(s)
const stringify=v=>JSON.stringify(v,null,2)
const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b)
function cell(v){
 let s=String(v??'')
 if(/^[\s\uFEFF]*[=+@\-]/.test(s))s="'"+s
 return '"'+s.replaceAll('"','""')+'"'
}
export function csv(rows) {
 const columns=[...new Set(rows.flatMap(x=>Object.keys(x.fields)))]
 const table=[['分類',...columns,'根拠行'],...rows.map(x=>[x.category,...columns.map(k=>x.fields[k]),x.source])]
 return '\ufeff'+table.map(line=>line.map(cell).join(',')).join('\r\n')+'\r\n'
}
export function pathOK(name){
 return typeof name==='string' && name.length<=240 && !/[\\:\x00-\x1f\x7f]/.test(name)
 && name.split('/').every(p=>p&& !['..','.','__proto__','prototype','constructor'].includes(p))
}
function svg(s){
 const xml=s.slice(s.indexOf('<svg'),s.lastIndexOf('</svg>')+6)
 if(!xml.startsWith('<svg')||/<!|<\?|url\s*\(|javascript:|data:|https?:\/\/(?!www\.w3\.org\/2000\/svg["'])/iu.test(xml))return ''
 const root=new DOMParser().parseFromString(xml,'image/svg+xml').documentElement
 if(root.localName!=='svg'||root.querySelector('parsererror')||!root.querySelector('rect,circle,path,ellipse,polygon,polyline,line'))return ''
 const nodes=[root,...root.querySelectorAll('*')]
 if(nodes.length>300)return ''
 const attrs='viewBox width height fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray x y x1 y1 x2 y2 d cx cy r rx ry points text-anchor font-size font-weight font-family opacity transform fill-opacity stroke-opacity dominant-baseline'.split(' ')
 for(const el of nodes){
   if(!'svg rect circle ellipse path polygon polyline line g text tspan title desc'.split(' ').includes(el.tagName))return ''
   if(el.namespaceURI&&el.namespaceURI!=='http://www.w3.org/2000/svg')return ''
   for(const a of [...el.attributes]){
      if(a.name==='xmlns'&&el===root&&a.value==='http://www.w3.org/2000/svg')continue
      if(!attrs.includes(a.name)||/url|\\|[;&]|javascript|data:/iu.test(a.value))el.removeAttribute(a.name)
   }
 }
 root.setAttribute('xmlns','http://www.w3.org/2000/svg')
 return new XMLSerializer().serializeToString(root)
}
function manifest(source,result={}){
 const m={}
 for(const [side,files] of Object.entries({source,result}))for(const [name,bytes] of Object.entries(files)){
   if(!pathOK(name)||!(bytes instanceof Uint8Array))throw Error('入力ファイルを検査できません。')
   m[side+'/'+name]=hash(bytes)
 }
 return m
}
export function inspect(files,checks){
 if(Object.keys(files).length!==Object.keys(checks).length)throw Error('保存数が一致しません。')
 for(const [name,digest] of Object.entries(checks)){
   if(!pathOK(name)||!Object.hasOwn(files,name)||hash(files[name])!==digest)throw Error('保存したファイルが一致しません。')
   if(name.endsWith('.json')&&!name.startsWith('sandbox/source/')&&!name.startsWith('sandbox/result/'))JSON.parse(decode(files[name]))
 }
}
// Only the benchmark harness passes test=true. Model text and form data never set it.
export async function deliver({order,outputs,api='',source={},test=false,signal}){
 signal?.throwIfAborted()
 const {roles,lines,data}=order
 const artifacts=Object.create(null),files=[],trace=['planned']
 const put=(name,b,publish=true)=>{
   if(!pathOK(name)||Object.hasOwn(artifacts,name))throw Error('出力名が重複しています。')
   artifacts[name]=typeof b==='string'?encode(b):b
   if(publish)files.push(name)
 }
 // ⑦. Only grounded rows can enter the CSV. Code is a download, never executed.
 const rows=organize(order)
 if(rows.length){put('records.json',stringify(rows));put('records.csv',csv(rows))}
 const text=outputs.text?.trim()||''
 if(text&&(roles.includes('search')||roles.includes('write')))put('answer.txt',text)
 let code=''
 if(roles.includes('code')&&outputs.code?.trim()){
    const raw=outputs.code, match=raw.match(/```[^\n]*\n([\s\S]*?)(?:```|$)/)
    const body=(match?match[1]:raw).trim()
    const ext=/React|JSX/.test(api)?'jsx':/^(?:import .* from |const |function |export |let |class \w+ \{)|console\.log|=>\s*\{/m.test(body)?'js':'py'
    if(body){put('code.'+ext,body+'\n');code=body+'\n'}
 }
 if(roles.includes('image')&&outputs.art){const art=svg(outputs.art);if(art)put('image.svg',art)}
 const {allow,blocked}=classify(order,outputs.action,test)
 let ops=[]
 if(roles.includes('chores')||allow.length||blocked.length){
   const before=manifest(source)
   const r=await operate({actions:allow,request:lines.join(''),text,code,data,source,test})
   signal?.throwIfAborted()
   const after=manifest(r.source,r.result)
   ops=r.events
   for(const [n,b] of Object.entries(r.source))if(test)put('sandbox/source/'+n,b,false)
   for(const [n,b] of Object.entries(r.result))put('sandbox/result/'+n,b)
   const receipt={test,events:ops,before,after,state:r.state,external_writes:0}
   put('sandbox/receipt.json',stringify(receipt))
   if(!test&&ops.some(x=>x.ok))put('local-state.json',stringify(r.state))
 }
 trace.push('local-only')
 const checks=Object.fromEntries(Object.entries(artifacts).map(([k,v])=>[k,hash(v)]))
 inspect(artifacts,checks)
 return {artifacts,checks,trace,output:{files,ops,blocked,records:rows.length,externalWrites:0}}
}
