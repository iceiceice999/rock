"""Download only public, pinned upstream artifacts. No account or user data."""
import hashlib
import json
import re
import shutil
import time
from pathlib import Path
from urllib.parse import urlparse

from corpus import ROOT, sha, dump

REPO = 'huihui-ai/Huihui-Qwen3.5-0.8B-abliterated'
REV = '4813135658fe51b2e535b8e77927d2f23909ce42'
WEIGHT = 'model.safetensors-00001-of-00001.safetensors'
PIN = {
    WEIGHT: '37b0b6be0bf8e4d4ac025e229872d894d43d2b0cb946cfe237b1e60f154013ea',
    'tokenizer.json': '5f9e4d4901a92b997e463c1f46055088b6cca5ca61a6522d1b9f64c4bb81cb42',
}
FILES = ('LICENSE', 'config.json', 'tokenizer_config.json', 'chat_template.jinja',
         'merges.txt', 'vocab.json', 'preprocessor_config.json', 'video_preprocessor_config.json',
         'model.safetensors.index.json', 'tokenizer.json', WEIGHT)
BASE = ROOT/'cache'/REV[:12]
TAG = 'b13759'
COMMIT = 'fb64e154a6a6a0615c3520a5c24559a80794fd2d'
BINARY = 'd19bc55b02fa0d1ed29f3b7b5330b3b710a50a1c8bc63321d8b9d47fa9530027'
NAME = 'Eve-0.8B-Q4_K_M.gguf'


def fingerprint():
    paths = [ROOT/name for name in ('system.txt','design_system.txt','train.py','corpus.py',
                                    'assets.py','export.py','judge_compare.py','takeaway.py','pipeline.py','generation_probe.py','windows-requirements.txt')]
    paths += sorted((ROOT/'data').glob('*.jsonl'))
    parts = {p.relative_to(ROOT).as_posix():sha(p) for p in paths}
    return hashlib.sha256(json.dumps(parts,sort_keys=True).encode()).hexdigest(), parts


def destination():
    key, _ = fingerprint()
    return ROOT/'runs'/key[:12]


def check_space():
    # Allow retries of partially completed runs without counting outputs twice.
    sizes = [(BASE/WEIGHT,1746942600), (destination()/'merged'/'model.safetensors',1800000000)]
    missing = sum(size for p,size in sizes if not p.is_file())
    if shutil.disk_usage(ROOT).free < missing + 4*2**30:
        raise RuntimeError('C ドライブに空き容量が足りません。初回は 26 GiB 以上が必要です。')


def git_blob(data):
    return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()


def same(path,digest):
    if not path.is_file(): return False
    if len(digest)==64: return sha(path)==digest
    if len(digest)==40: return git_blob(path.read_bytes())==digest
    return False


def session():
    import requests
    client = requests.Session()
    client.trust_env = False  # never use the shared PC's .netrc
    client.headers.update({'Accept-Encoding':'identity'})
    return client


def fetch(client,url,path,digest=None):
    """Resume only on a validated 206. An ignored Range restarts the file."""
    if urlparse(url).scheme!='https': raise ValueError('HTTPS only')
    if digest and same(path,digest): return path
    path.parent.mkdir(exist_ok=True,parents=True)
    part=path.with_name(path.name+'.partial')
    print('取得中',path.name,flush=True)
    for attempt in range(3):
        start=part.stat().st_size if part.exists() else 0
        if start and digest and same(part,digest):
            part.replace(path)
            return path
        try:
            with client.get(url,stream=True,timeout=(20,180),
                            headers={'Range':f'bytes={start}-'} if start else {}) as resp:
                if any(urlparse(r.url).scheme!='https' for r in [*resp.history,resp]):
                    raise ValueError('unsafe redirect')
                if resp.status_code == 416:
                    part.unlink(missing_ok=True)
                    raise OSError('stale partial download')
                resp.raise_for_status()
                if resp.status_code==206:
                    if not resp.headers.get('Content-Range','').startswith(f'bytes {start}-'):
                        part.unlink(missing_ok=True)
                        raise OSError('invalid range')
                elif resp.status_code==200: start=0
                else: raise OSError('unexpected HTTP response')
                with part.open('ab' if start else 'wb') as fp:
                    for chunk in resp.iter_content(1<<20):
                        fp.write(chunk)
                        if fp.tell()%(128<<20)==0: print(fp.tell()>>20,'MiB',flush=True)
            if digest and not same(part,digest):
                part.unlink(missing_ok=True)
                raise ValueError('checksum mismatch')
            part.replace(path)
            return path
        except Exception as exc:
            if attempt==2: raise RuntimeError(f'取得失敗 {path.name} ({type(exc).__name__})') from None
            time.sleep(2**attempt)


def prepare():
    BASE.mkdir(parents=True,exist_ok=True)
    lock=BASE/'source.json'
    if lock.is_file():
        manifest=json.loads(lock.read_text(encoding='utf-8'))
    else:
        with session() as s:
            for attempt in range(3):
                try:
                    response=s.get(f'https://huggingface.co/api/models/{REPO}/revision/{REV}?blobs=true',timeout=60)
                    response.raise_for_status()
                    break
                except Exception as e:
                    if attempt==2: raise RuntimeError("元モデルの一覧を取得できません") from e
                    time.sleep(2**attempt)
            meta=response.json()
            if meta['sha']!=REV: raise ValueError('revision mismatch')
            files={e['rfilename']:e for e in meta['siblings']}
            manifest={name:(files[name].get('lfs') or {}).get('sha256') or files[name]['blobId'] for name in FILES}
            if any(manifest[n]!=h for n,h in PIN.items()): raise ValueError('upstream mismatch')
            dump(lock,manifest)
    if any(manifest[n]!=h for n,h in PIN.items()): raise ValueError('source mismatch')
    with session() as s:
        for name in FILES:
            if not re.fullmatch(r'[0-9a-f]{40}|[0-9a-f]{64}',manifest[name]): raise ValueError(name)
            fetch(s,f'https://huggingface.co/{REPO}/resolve/{REV}/{name}',BASE/name,manifest[name])
    config=json.loads((BASE/'config.json').read_text(encoding='utf-8'))
    index=json.loads((BASE/'model.safetensors.index.json').read_text(encoding='utf-8'))
    if config['architectures']!=['Qwen3_5ForConditionalGeneration'] or set(index['weight_map'].values())!={WEIGHT}:
        raise ValueError('unsupported base')


if __name__=='__main__':
    check_space()
