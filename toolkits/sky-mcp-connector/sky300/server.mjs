import { createInterface } from 'node:readline';
import { tools, run } from './tools.mjs';

const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
function reply({method,params}) {
  if (method==='initialize') return {result:{
    protocolVersion:versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
    serverInfo:{name:'sky300',version:'1.0.0'}, capabilities:{tools:{}},
  }};
  if (method==='ping') return {result:{}};
  if (method==='tools/list') return {result:{tools}};
  if (method!=='tools/call') return {error:{code:-32601,message:'Method not found'}};
  try {
    const value=run(params?.name, params?.arguments);
    return {result:{content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value,isError:false}};
  } catch (err) {
    return {result:{isError:true,content:[{type:'text',text:err.message}]}};
  }
}
for await (const line of createInterface({input:process.stdin,crlfDelay:Infinity})) {
  let response, id=null;
  try {
    if (line.length>8192) throw Error();
    const message=JSON.parse(line);
    if (message?.jsonrpc!=='2.0' || typeof message.method!=='string') throw Error();
    if (!Object.hasOwn(message,'id')) continue;
    id=message.id;
    response=reply(message);
  } catch {
    response={error:{code:-32700,message:'Invalid JSON-RPC input'}};
  }
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...response})+'\n');
}
