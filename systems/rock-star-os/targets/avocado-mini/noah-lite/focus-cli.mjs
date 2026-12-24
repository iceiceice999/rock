import {focus} from './noah-focus.mjs';
let raw='';
for await (const chunk of process.stdin.setEncoding('utf8')) raw+=chunk;
const {root,request,allowEdit}=JSON.parse(raw);
process.stdout.write(JSON.stringify(await focus(root,request,allowEdit)));
