import {build} from 'esbuild'
import {readFileSync,copyFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
process.chdir(import.meta.dirname)
const runtime=process.env.EVE_RUNTIME||'../../public/eve-local'
const hash=data=>createHash('sha256').update(data).digest('hex')
const dist='dist'
mkdirSync(dist,{recursive:true})
const assets=['index.html','ui.css','manifest.webmanifest','icon.svg']
for(const f of assets)copyFileSync(f,join(dist,f))
const pins=JSON.parse(readFileSync('runtime-lock.json'))
for(const p of pins.files){
 const bytes=readFileSync(join(runtime,p.path))
 if(hash(bytes)!==p.sha256)throw Error('Wrong runtime: '+p.path)
 writeFileSync(join(dist,p.path),bytes)
}
await build({entryPoints:['app.mjs'],bundle:true,platform:'browser',target:'es2022',format:'iife',minify:true,outfile:'dist/app.js',legalComments:'eof'})
const text=f=>readFileSync(f,'utf8')
const version=hash([...assets,'app.js'].map(n=>hash(readFileSync(join(dist,n)))).join('')+JSON.stringify(pins)+text('sw.js')).slice(0,20)
writeFileSync('dist/sw.js',text('sw.js').replace('VERSION',version))
console.log('built PWA',version)

// The portable edition has no HTTP origin, install step or external dependencies.
// Keep model weights separate so they are streamed in chunks, not duplicated as strings.
const resources=['engine.js','wllama.wasm','wllama-compat.wasm'].map(name=>{
 // Module workers cannot be loaded from opaque file origins on some mobile
 // browsers. The pinned engine emits a self-contained worker (no import/export).
 let bytes=readFileSync(join(dist,name))
 if(name==='engine.js'){
   const script=bytes.toString(),pattern='new Worker(e,{type:"module"})'
   if(script.split(pattern).length!==2)throw Error('Review portable worker compatibility before changing engine version')
   bytes=Buffer.from(script.replace(pattern,'new Worker(e)'))
 }
 const data=bytes.toString('base64')
 return '<script type="application/octet-stream" id="embedded-'+name+'">'+data+'</script>'
}).join('\n')
const checker=await build({entryPoints:['device-check.mjs'],bundle:true,platform:'browser',target:'es2022',format:'iife',minify:true,write:false,legalComments:'eof'})
writeFileSync(join(dist,'verify.js'),checker.outputFiles[0].text)
writeFileSync(join(dist,'check.html'),text('device-check.html').replace('VERSION',version+'-'+hash(checker.outputFiles[0].text).slice(0,12)).replace('./app.js','./verify.js'))
for (const [page,code,name] of [['index.html',text('dist/app.js'),'Eve-Noah'],['device-check.html',checker.outputFiles[0].text,'Eve-Check']]){
const executable=code.replace(/<\/script/gi,'<\\/script')
const integrity=createHash('sha256').update(executable).digest('base64')
const standalone=text(page).replace('VERSION',version+'-'+hash(code).slice(0,12))
 .replace('<link rel="manifest" href="./manifest.webmanifest">','')
 .replace('<link rel="stylesheet" href="./ui.css">',()=>'<style>'+text('ui.css')+'</style>')
 .replace("script-src 'self' blob:", "script-src 'sha256-"+integrity+"' blob:")
 .replace("connect-src 'self' blob:", "connect-src blob:")
 .replace('<script type="module" src="./app.js"></script>',()=>resources+'\n<script>'+executable+'</script>')
if(standalone.includes('src="./app.js"')||!standalone.includes('id="embedded-engine.js"'))throw Error('Portable page is incomplete')
writeFileSync(join(dist,name+'.html'),standalone)
}
