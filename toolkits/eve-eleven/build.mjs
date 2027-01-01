import {buildSync} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const site=process.argv[2]==='--site'
const js=buildSync({entryPoints:[fileURLToPath(new URL('browser.mjs',import.meta.url))],bundle:true,target:'safari16',format:'iife',charset:'utf8',write:false,minify:site}).outputFiles[0].text
let html=readFileSync(new URL('index.html',import.meta.url),'utf8').replace('/*BUNDLE*/',()=>js.replace(/<\/script/gi,'<\\/script'))
if(site)writeFileSync('public/eve-eleven.json',JSON.stringify({html:html.replace("connect-src 'none'","connect-src 'self'")}))
else writeFileSync(process.argv[2]||'Eve.html',html)
