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
