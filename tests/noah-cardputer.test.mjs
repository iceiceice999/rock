import test from 'node:test';
import assert from 'node:assert/strict';

void test('registration approval never sends field values and fails closed', async () => {
  const settings = {enabled:true,consented:true,globalAutofillConsent:true,cardputer:true,reviewFields:['email']};
  const calls = [];
  let action = 'ALLOW';
  globalThis.chrome = {
    storage: {local: {get: async () => ({settings:{...settings},vault:{email:'person@example.test', fullName:'Sample Name'}})},
      session: {get: async () => ({vault:{bankNumber:'0000123',passportNumber:'TS1234567'}})}},
    runtime: {sendNativeMessage:async (_,message) => {
      calls.push(message);
      if (action === 'offline') throw Error();
      if (action === 'disable') settings.enabled = false;
      return {nonce: action === 'stale' ? 'other' : message.nonce,allow:action!=='deny'};
    }}
  };
  const {planForm} = await import('../toolkits/noah-autofill-extension/src/engine.ts');
  const {isPageRegistration} = await import('../toolkits/noah-autofill-extension/src/page-registration.ts');
  const origin = 'https://demo.example';
  const fields = [{tag:'input',visible:true,type:'text',label:'口座番号',value:''}];
  assert.equal(isPageRegistration(fields),false);
  assert.equal(isPageRegistration(fields,true),true);
  const auto = () => planForm(origin,fields,'basic','auto',new Set(['fullName','email']));
  assert.deepEqual((await auto()).fills,[{index:0,value:'0000123'}]);
  assert.deepEqual(Object.keys(calls[0]).sort(),['field','host','nonce']);
  assert.equal(calls[0].field,'口座番号');
  for (action of ['deny','stale','offline']) assert.equal(await auto(),null);
  fields[0].label='氏名';
  assert.equal((await auto()).fills[0].value,'Sample Name');
  fields[0].label='メールアドレス';
  assert.equal(await auto(),null);
  action='ALLOW';
  assert.equal((await auto()).fills[0].value,'person@example.test');
  fields[0].label='氏名';
  fields[0].section='本人確認';
  action='disable';
  assert.equal(await auto(),null);
  assert.equal(calls.at(-1).field,'本人確認・氏名');
  assert.equal(new Set(calls.map(c=>c.nonce)).size,calls.length);
});

// ---- 端末の通信の行き先の表（R-esim-design-04・05。noah-lite/src/destinations.h） ----
const {readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync} = await import('node:fs');
const {execFileSync, spawnSync} = await import('node:child_process');
const {tmpdir} = await import('node:os');
const {fileURLToPath} = await import('node:url');
const nodePath = await import('node:path');
const join = (...parts) => nodePath.join(...parts);
const firmwareDir = fileURLToPath(new URL('../systems/rock-star-os/targets/avocado-mini/noah-lite/src/', import.meta.url));
const firmware = () => readdirSync(firmwareDir, {recursive:true,withFileTypes:true})
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name))
  .map(path => ({name:path.slice(firmwareDir.length), text:readFileSync(path,'utf8')}));
const tableOf = text => {
  const body = /static const Destination table\[\]=\{\n([\s\S]*?)\n\};/u.exec(text)?.[1];
  assert.ok(body, '行き先の表が見つかりません');
  return body.split('\n').filter(line => line.trim() && !line.trim().startsWith('//')).map(line => {
    const row = /^\s*\{"([a-z0-9.-]+)",Work::(\w+),(true|false)\},/u.exec(line);
    assert.ok(row, `ホスト名・仕事・読むだけか、の 3 つがそろっていない行: ${line}`);
    return {host:row[1], work:row[2], readOnly:row[3] === 'true'};
  });
};
// 表を通らずに外へ出る書き方を、1 つのファイルの中から全部拾う。
const directExits = (text, hosts) => {
  const found = [...text.matchAll(/(?:https?|wss?|mqtts?):\/\//giu)].map(m => m[0]);
  for (const host of hosts) if (text.toLowerCase().includes(host)) found.push(host);
  const code = text.replace(/R"(\w*)\([\s\S]*?\)\1"/gu, '""').replace(/^\s*#\s*include.*$/gmu, '');
  for (const [, value] of code.matchAll(/"((?:[^"\\\n]|\\.)*)"/gu)) {
    const host = /(?:^|[^\w%.-])((?:[a-z0-9-]+\.)+[a-z]{2,}|(?:\d{1,3}\.){3}\d{1,3})(?=$|[^\w.-])/iu.exec(value);
    // .example は実在しない見本用の名前（RFC 2606）で、つながらない。承認画面の見本に使っている。
    if (host && !/\.example$/iu.test(host[1])) found.push(host[1]);
  }
  // HTTPS は destinations::open だけが始める。通信の部品を直に使う道と、転送の自動追従も閉じる。
  for (const [, name] of code.matchAll(/\bHTTPClient\s*[&*]?\s*(\w+)/gu))
    found.push(...(code.match(new RegExp(`\\b${name}\\s*(?:\\.|->)\\s*begin\\s*\\(`, 'gu')) ?? []));
  found.push(...(code.match(/(?:\.|->)\s*connect\s*\(|\b(?:hostByName|getaddrinfo|gethostbyname|WiFiUDP|AsyncClient|PubSubClient|WebSocketsClient|esp_http_client_\w+|esp_tls_\w+|esp_websocket_\w+|lwip_\w+|esp_sntp_setservername|sntp_setservername|configTzTime|setFollowRedirects|setURL)\b|\bsocket\s*\(/gu) ?? []));
  for (const [call, args] of code.matchAll(/\bconfigTime\s*\(([^;]*)\)\s*;/gu))
    if (!/^0,0(?:,destinations::timeServer\(\d\))+$/u.test(args.replace(/\s/gu, ''))) found.push(call);
  return found;
};

void test('every host the Cardputer talks to comes from the one destinations table', () => {
  const files = firmware();
  const sheet = files.find(file => file.name === 'destinations.h');
  const rows = tableOf(sheet.text);
  assert.equal(new Set(rows.map(row => row.host)).size, rows.length);
  assert.ok(rows.some(row => row.work === 'Noah'));
  const hosts = rows.map(row => row.host);
  for (const {name,text} of files)
    if (name !== 'destinations.h') assert.deepEqual(directExits(text, hosts), [], `${name} が行き先の表を通っていません`);
  // 表のファイルの中でも、ホスト名は表の行だけに書く。
  const outside = sheet.text.replace(/static const Destination table\[\]=\{\n[\s\S]*?\n\};/u, '').replace(/"https:\/\/"/gu, '""');
  assert.deepEqual(directExits(outside.replace('http.begin(', ''), hosts), []);
  assert.equal(sheet.text.match(/\.begin\(/gu).length, 1);
});

void test('read-only destinations are never opened by firmware code that writes', () => {
  const files = firmware();
  const rows = tableOf(files.find(file => file.name === 'destinations.h').text);
  let opened = 0;
  for (const {name,text} of files.filter(file => file.name !== 'destinations.h')) {
    const works = [...text.matchAll(/destinations::open\(\s*\w+\s*,\s*\w+\s*,\s*destinations::Work::(\w+)/gu)].map(m => m[1]);
    assert.equal(works.length, (text.match(/destinations::open\b/gu) ?? []).length, name);
    opened += works.length;
    const writes = /\.\s*(?:POST|PUT|PATCH|DELETE|sendRequest)\s*\(/u.test(text);
    for (const work of works) {
      const own = rows.filter(row => row.work === work);
      assert.ok(own.length, `${name}: 表に無い仕事 ${work}`);
      if (writes) assert.ok(own.every(row => !row.readOnly), `${name}: 読むだけの行き先へ書き込んでいます`);
    }
  }
  assert.ok(opened > 0);
});

void test('the destination scan catches a host written directly in firmware code', () => {
  const hosts = ['avoado.si'];
  for (const code of [
    'http.begin(tls,"https://example.com/a");', 'const char *h="example.com";', 'send("10.0.0.8");',
    'log("to avoado.si");', 'HTTPClient web; web.begin(tls,address);', 'client.connect(address,443);',
    'configTime(0,0,"pool.ntp.org");', 'configTime(0,0,server);', 'http.setFollowRedirects(mode);', 'WiFiUDP udp;',
  ]) assert.notDeepEqual(directExits(code, hosts), [], code);
  assert.deepEqual(directExits('#include "work.h"\nframe.begin(); http.setUserAgent("Noah-ReadOnly/1.0"); printf("%d.%02d",a,b);', hosts), []);
});

const compiler = ['c++','g++','clang++'].find(name => spawnSync(name, ['--version']).status === 0);
void test('the destination table refuses unknown hosts, writes and eSIM detours before connecting',
  {skip:compiler ? false : 'C++ コンパイラがありません'}, () => {
    const rows = tableOf(firmware().find(file => file.name === 'destinations.h').text);
    const dir = mkdtempSync(join(tmpdir(), 'noah-destinations-'));
    try {
      const checks = rows.map(({host,work,readOnly}) => `
        assert(permitted("${host}"));
        assert(permitted("${host}",true)==${!readOnly});
        assert(permitted("${host}",false,Line::Esim)==${work === 'Noah'});
        assert(permitted("${host}",true,Line::Esim)==${work === 'Noah' && !readOnly});
        { Http h; assert(open(h,tls,Work::${work},std::string("/x"),false,Line::Esim)==${work === 'Noah'});
          assert(h.urls.size()==${work === 'Noah' ? 1 : 0}); }`).join('');
      writeFileSync(join(dir, 'test.cpp'), `
        #undef NDEBUG
        #include <cassert>
        #include <string>
        #include <vector>
        #include "${join(firmwareDir, 'destinations.h')}"
        using namespace destinations;
        struct Tls {};
        struct Http { std::vector<std::string> urls; bool begin(Tls&,const std::string &u) { urls.push_back(u); return true; } };
        int main() {
          Tls tls;
          assert(currentLine==Line::Wifi);
          ${checks}
          for(const char *host:{"example.com","avoado.si.example.com","x.avoado.si","avoado.s","","avoado.si@example.com"})
            for(Line line:{Line::Wifi,Line::Esim}) assert(!permitted(host,false,line));
          assert(!permitted(nullptr));
          Http http;
          assert(open(http,tls,Work::Noah,std::string("/a?b=1"),true) && http.urls.back()=="https://"+std::string(hostOf(Work::Noah))+"/a?b=1");
          assert(open(http,tls,Work::Requests,std::string("/requests")));
          const size_t before=http.urls.size();
          assert(!open(http,tls,Work::Requests,std::string("/requests"),true));
          assert(!open(http,tls,Work::Noah,std::string("@example.com/")) && !open(http,tls,Work::Noah,std::string("")));
          assert(!open(http,tls,static_cast<Work>(99),std::string("/")));
          assert(http.urls.size()==before);
          assert(timeServer(0) && !timeServer(0,Line::Esim) && !timeServer(9));
          const std::string link=origin<std::string>(Work::Requests)+"/requests/1";
          assert(std::string(pathOf(Work::Requests,link.c_str()))=="/requests/1");
          assert(std::string(pathOf(Work::Requests,"https://example.com/requests/1"))=="https://example.com/requests/1");
        }`);
      // 本体と同じ C++11 で組み立てる。
      execFileSync(compiler, ['-std=c++11','-Wall','-Wextra','-Werror',join(dir,'test.cpp'),'-o',join(dir,'test')]);
      execFileSync(join(dir, 'test'));
    } finally { rmSync(dir, {recursive:true,force:true}); }
  });
