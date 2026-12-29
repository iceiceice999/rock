"""Fetch the fixed public snapshot. No credentials, repository code, or uploads."""
from pathlib import Path
import json, os, shutil, time, urllib.request
from corpus import ROOT, read, sha
LOCK=json.loads(read(ROOT/'base-lock.json'))
BASE=ROOT/'models'/'base'

def verify_file(p,meta):
    return p.is_file() and p.stat().st_size==meta['bytes'] and sha(p)==meta['sha256']

def fetch(p, meta):
    if p.exists():
        if verify_file(p,meta): return
        raise RuntimeError(f'{p.name} は配布版と一致しません。元ファイルを別に保管し、新しいフォルダで起動してください。')
    tmp=p.with_name(p.name+'.part')
    url=f"https://huggingface.co/{LOCK['repo']}/resolve/{LOCK['revision']}/{p.name}"
    for attempt in range(4):
        try:
            have=tmp.stat().st_size if tmp.exists() else 0
            if have!=meta['bytes']:
                headers={'Range':f'bytes={have}-'} if have else {}
                with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=120) as r:
                    if r.status==206:
                        if not r.headers.get('Content-Range','').startswith(f'bytes {have}-'):
                            raise IOError('unexpected content range')
                    elif r.status==200: have=0
                    else: raise IOError('unexpected download status')
                    last=-1
                    with tmp.open('ab' if have else 'wb') as out:
                        while True:
                            block=r.read(2**20)
                            if not block: break
                            out.write(block)
                            have+=len(block)
                            if have>meta['bytes']: raise IOError('excess download size')
                            percent=100*have//meta['bytes']
                            if meta['bytes']>100_000_000 and percent//5>last:
                                print(f'{p.name} {percent}%  {have//1_000_000} MB',flush=True)
                                last=percent//5
                        out.flush()
                        os.fsync(out.fileno())
            if tmp.stat().st_size<meta['bytes']: raise IOError('incomplete download')
            if not verify_file(tmp,meta):
                tmp.replace(tmp.with_name(tmp.name+'.corrupt-'+str(time.time_ns())))
                raise ValueError(f'{p.name} の照合に失敗。再実行してください。')
            tmp.replace(p)
            return
        except (OSError,TimeoutError) as exc:
            if attempt==3: raise OSError(f'{p.name} の取得に失敗。回線と空き容量を確認して再実行してください。') from exc
            print(f'再試行 {attempt+1}/3 ({type(exc).__name__})',flush=True)
            time.sleep(2**attempt)

def prepare(space_only=False):
    BASE.mkdir(parents=True,exist_ok=True)
    required=0
    for n,m in LOCK['files'].items():
        p=BASE/n
        part=p.with_name(n+'.part')
        if not p.exists(): required+=max(0,m['bytes']-(part.stat().st_size if part.exists() else 0))
    if shutil.disk_usage(BASE).free < required+1024**3:
        raise OSError('SSD の空き容量が不足しています。初回は 10 GB 以上を目安にしてください。')
    if space_only: return
    for n,m in LOCK['files'].items():
        if Path(n).name!=n or n in ('.','..'): raise ValueError('invalid filename')
        fetch(BASE/n,m)
    print('元モデル全ファイルの容量と SHA-256 が一致しました。',flush=True)

if __name__=='__main__':
    import sys
    prepare('--space-only' in sys.argv)
