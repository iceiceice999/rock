// Run from this directory with esbuild available on PATH.
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
const js=execFileSync('esbuild',['browser.mjs','--bundle','--target=safari16','--format=iife','--charset=utf8'],{encoding:'utf8'})
writeFileSync(process.argv[2]||'Eve.html',readFileSync('index.html','utf8').replace('/*BUNDLE*/',()=>js.replace(/<\/script/gi,'<\\/script')))
