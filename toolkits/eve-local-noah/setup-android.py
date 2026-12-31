"""One-time USB transfer to a selected Android phone. No inference or external server."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from subprocess import run,check_output
import hashlib,json,os,shutil,sys,threading
ROOT=Path(__file__).resolve().parent
WEB=ROOT/'dist'
PORT=18367
types={'html':'text/html; charset=utf-8','wasm':'application/wasm','js':'text/javascript','webmanifest':'application/manifest+json','css':'text/css','svg':'image/svg+xml'}
allowed={'index.html','app.js','engine.js','ui.css','wllama.wasm','wllama-compat.wasm','sw.js','manifest.webmanifest','icon.svg'}
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        name=urlsplit(self.path).path.lstrip('/') or 'index.html'
        if name not in allowed or self.headers.get('Host')!='127.0.0.1:'+str(PORT):
            self.send_error(404);return
        f=WEB/name
        self.send_response(200)
        self.send_header('Content-Type',types[f.suffix[1:]])
        self.send_header('Content-Length',str(f.stat().st_size))
        self.send_header('Cache-Control','no-cache')
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers()
        with f.open('rb') as src:shutil.copyfileobj(src,self.wfile)
    def log_message(self,*a):pass
def main():
    if not shutil.which('adb'):sys.exit('Android Platform Tools の adb が必要です。')
    phones=[l.split()[0] for l in check_output(['adb','devices'],text=True).splitlines()[1:] if len(l.split())>1 and l.split()[1]=='device']
    if len(phones)!=1:sys.exit('USBデバッグを許可したAndroid端末を1台だけつないでください。')
    adb=['adb','-s',phones[0]]
    def call(*args):run([*adb,*map(str,args)],check=True)
    assert all((WEB/f).is_file() for f in allowed)
    models=json.loads((ROOT/'models.json').read_text())
    entries=[]
    for k,w in models.items():
        f=ROOT/'models'/w['name']
        if k=='update' and not f.exists():continue
        with f.open('rb') as fp:
            if hashlib.file_digest(fp,'sha256').hexdigest()!=w['sha']:sys.exit('モデルの照合に失敗しました。'+w['name'])
        entries.append(f)
    target='/sdcard/Download/Eve-'+os.urandom(4).hex()
    host='tcp:'+str(PORT)
    with ThreadingHTTPServer(('127.0.0.1',PORT),Handler) as server:
        call('reverse','--no-rebind',host,host)
        try:
            call('shell','mkdir',target)
            for f in entries:call('push',f,target+'/')
            threading.Thread(target=server.serve_forever,daemon=True).start()
            call('shell','am','start','-a','android.intent.action.VIEW','-d','http://127.0.0.1:'+str(PORT)+'/index.html','-p','com.android.chrome')
            print('端末の「モデルを選ぶ」で ダウンロード 内の '+target.split('/')[-1]+' を開き、全GGUFを選択してください。')
            print('ホーム画面に追加し、準備後に同じ画面を再読み込みしてからEnterを押してください。')
            input()
        finally:
            call('reverse','--remove',host)
if __name__=='__main__':main()
