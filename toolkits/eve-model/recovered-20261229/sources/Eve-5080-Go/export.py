"""Offline merge conversion and CPU quantization with pinned llama.cpp."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from zipfile import ZipFile

from assets import BINARY, COMMIT, NAME, TAG, destination, fetch, fingerprint, git_blob, session
from corpus import ROOT, dump, sha

SOURCE_BLOBS = {
    'convert_hf_to_gguf.py':'6fa878ce66f7f8c40d0e3247796378a40a84d002',
    'conversion/base.py':'d8fae5ea6a03adf7fc1fde7ccf32230d0d6df1a7',
    'conversion/qwen.py':'0e7418128eaae324c2b0b1c235a169875fbec730',
}


def unpack(src,binary,folder):
    """Extract only code needed from this exact commit and signed release."""
    with ZipFile(src) as z:
        prefix='llama.cpp-'+COMMIT+'/'
        for info in z.infolist():
            name=info.filename.removeprefix(prefix)
            if not info.filename.startswith(prefix) or info.is_dir(): continue
            if not (name in ('convert_hf_to_gguf.py','LICENSE') or
                name.startswith(('conversion/','gguf-py/gguf/'))): continue
            path=folder/name
            if not path.resolve().is_relative_to(folder.resolve()): raise ValueError('invalid ZIP')
            data=z.read(info)
            if name in SOURCE_BLOBS and git_blob(data)!=SOURCE_BLOBS[name]: raise ValueError(name)
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(data)
    for name in SOURCE_BLOBS:
        if not (folder/name).is_file(): raise FileNotFoundError(name)
    with ZipFile(binary) as z:
        for info in z.infolist():
            name=Path(info.filename).name
            if name.lower() in ('llama-quantize.exe','llama-completion.exe') or name.lower().endswith('.dll'):
                with z.open(info) as f,(folder/name).open('wb') as out: shutil.copyfileobj(f,out)


def header(path):
    with path.open('rb') as f:
        buf=f.read(8192)
    if not buf.startswith(b'GGUF\x03\x00\x00\x00') or b'qwen35' not in buf:
        raise ValueError('invalid qwen35 GGUF')


def verify(output):
    report=json.loads((output/'report.json').read_text(encoding='utf-8'))
    if report['run']!=fingerprint()[0]: raise ValueError('run mismatch')
    for name,h in report['files'].items():
        if sha(output/'adapter'/name)!=h: raise ValueError('adapter mismatch')
    target=output/NAME
    header(target)
    digest=sha(target)
    if digest!=report['gguf_sha256'] or (output/(NAME+'.sha256')).read_text(encoding='ascii').split()[0]!=digest:
        raise ValueError('GGUF mismatch')
    print('検証完了',target,flush=True)


def export(output,report):
    cache=ROOT/'cache'
    release=f'llama-{TAG}-bin-win-cpu-x64.zip'
    target=output/NAME
    temp=output/('writing-'+uuid.uuid4().hex+'.gguf')
    f16=output/('conversion-'+uuid.uuid4().hex+'.gguf')
    with tempfile.TemporaryDirectory(prefix='eve-') as d:
        folder=Path(d)
        with session() as s:
            src=fetch(s,'https://codeload.github.com/ggml-org/llama.cpp/zip/'+COMMIT,
                      folder/'llama-src.zip')
            binary=fetch(s,f'https://github.com/ggml-org/llama.cpp/releases/download/{TAG}/{release}',
                         cache/release,BINARY)
        unpack(src,binary,folder)
        def run(*args, timeout=1200):
            subprocess.run([str(arg) for arg in args],cwd=folder,check=True,timeout=timeout,stdin=subprocess.DEVNULL)
        run(sys.executable,'-B','-s','-X','utf8',folder/'convert_hf_to_gguf.py',
            output/'merged','--no-mtp','--outfile',f16,'--outtype','f16')
        header(f16)
        run(folder/'llama-quantize.exe',f16,temp,'Q4_K_M')
        header(temp)
        if not 300_000_000 < temp.stat().st_size < 1_100_000_000: raise ValueError('GGUF size')
        tested=(folder/'llama-completion.exe').is_file()
        smoke='missing_binary'
        if tested:
            try:
                run(folder/'llama-completion.exe','-m',temp,'-c','512','-n','4','-p','Hello','-ngl','0',timeout=90)
                smoke='process_ok'
            except (OSError,subprocess.SubprocessError) as exc:
                smoke=type(exc).__name__
                print('起動試験は未合格です。ファイルを保全し、採用を保留します。',flush=True)
                tested=False
        shutil.copyfile(output/'merged'/'LICENSE',output/'LICENSE')
        temp.replace(target)
        digest=sha(target)
        (output/(NAME+'.sha256')).write_text(digest+'  '+NAME+'\n',encoding='ascii')
        report.update(gguf_sha256=digest,gguf_bytes=target.stat().st_size,gguf=NAME,
                      converter=COMMIT,quantization='Q4_K_M',cpu_smoke_run=tested,cpu_smoke_status=smoke)
        dump(output/'report.json',report)
        f16.unlink()


if __name__=='__main__':
    verify(destination())
