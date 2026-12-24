"""Compare the exact firmware calculation with the pinned pool reference on a host."""
import json
from pathlib import Path
import subprocess
import tempfile

HERE = Path(__file__).resolve().parents[1]
ROOT = HERE.parents[4]
lib = HERE / '.pio/libdeps/esp32s3/ArduinoJson/src'
source = (HERE/'src/direct.h').read_text()
share = (HERE/'src/share.h').read_text()


def section(text, begin, end):
    return text[text.index(begin):text.index(end, text.index(begin))]


program = r"""
#include <ArduinoJson.h>
#include <memory>
#include <iostream>
#include <string>
#include <cstring>
using std::string; using std::cout; using std::endl; using std::cin; using std::to_string;
struct String : string {
    using string::string;
    String(const string& s):string(s){}
    bool reserve(size_t n) { string::reserve(n); return true; }
};
static bool cancel=false;
void delay(int){}
namespace share {
""" + section(share, 'struct Signature', 'static Signature sig') + '}\n'
program += section(source, 'static bool calculate', 'static bool call')
program += section(source, 'static String solve', 'static String offer')
program += r"""
int main(){
    string line;
    while(getline(cin,line)){
        DynamicJsonDocument d(24576);
        if(deserializeJson(d,line)) return 1;
        auto result=solve(d["docs"].as<JsonArray>());
        cout << (result.empty() ? "null" : result.c_str()) << endl;
    }
}
"""
reference = r"""
import {sampleSignatureInput,runSignature} from './public/noah-shared-compute/pool-programs.mjs';
const lots=[{docs:['Hello 海🌊','HELLO　海🌊','x',' ', '𠮷', 'abcde','a  b', 'a b']},
    {docs:Array(24).fill('abcd')}, ...Array.from({length:10},(_,i)=>sampleSignatureInput(i))];
console.log(JSON.stringify(lots.map(x=>[x,runSignature(x)])));
"""
cases = json.loads(subprocess.check_output(
    ['node','--input-type=module','-e',reference],cwd=ROOT))
cases.extend([({'docs': ['long']*25}, None), ({'docs':['x'*8193]},None),
              ({'docs':['a\0b']},None), ({'docs':[]},None)])
with tempfile.TemporaryDirectory() as tmp:
    exe = Path(tmp)/'test'
    subprocess.run(['c++','-std=c++17','-I',str(lib),'-x','c++','-','-o',str(exe)],
                   text=True,input=program,check=True)
    data = ''.join(json.dumps(x)+'\n' for x,_ in cases)
    lines = subprocess.check_output([str(exe)],text=True,input=data).splitlines()
    assert len(lines)==len(cases)
    for i,((_,expected),line) in enumerate(zip(cases,lines)):
        assert json.loads(line)==expected, i
print('direct calculation and bounds OK',len(cases))

# Execute the firmware's actual request, claim and complete builders against the
# isolated pool API. The only substitutes are transport, clock and Arduino String.
proto = program.split('int main()')[0]
proto = proto.replace('using string::string;', '''
    using string::string;
    String(unsigned long n):string(to_string(n)){}
    String(unsigned n):string(to_string(n)){}
    String(int n):string(to_string(n)){}
    bool startsWith(const char *s) const {return find(s)==0;}
    bool endsWith(const char *s) const {return rfind(s)==size()-strlen(s);}
''')
proto += section(source,'static const char *kind','static std::atomic')
proto += section(source,'struct Report','static Report last')
proto += section(source,'static bool hex32','static bool calculate')
proto += r"""
static unsigned millis(){ return 1; }
static bool call(Report &r,JsonDocument &data,String body="",String scope="",String query=""){
    cout << (body.empty()?"{}":body.c_str()) << endl;
    string s;
    if(!getline(cin,s)) return false;
    r.code=200;
    return !deserializeJson(data,s);
}
"""
proto += section(source,'static String failure','static String solve')
proto += section(source,'static String offer','static String session')
proto += r"""
int main(int argc,char** argv) {
    if(argc!=4) return 1;
    strcpy(request,argv[1]); strcpy(device,argv[2]); strcpy(token,argv[3]);
    Report r{};
    if(!ask(r).startsWith("DONE pairs ")) return 2;
    if(offer(r)!="RETURNED") return 3;
}
"""
with tempfile.TemporaryDirectory() as tmp:
    exe = Path(tmp)/'trial'
    subprocess.run(['c++','-std=c++17','-I',str(lib),'-x','c++','-','-o',str(exe)],
                   text=True,input=proto,check=True)
    subprocess.run(['node',str(HERE/'tests/direct_api.mjs'),str(exe)],check=True,cwd=ROOT)
