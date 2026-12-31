"""Non-destructive, restartable packaging. Keep a portable LoRA before attempting a GGUF."""
from zipfile import ZipFile, ZIP_STORED
from pathlib import Path
import hashlib, json, os, uuid
from assets import NAME, destination, fingerprint, REPO, REV, BASE
from corpus import ROOT, sha, dump
from export import verify

def verify_zip(bundle, files):
    with ZipFile(bundle) as z:
        if sorted(z.namelist())!=sorted(files): raise ValueError('ZIPの内容が一致しません')
        for name,src in files.items():
            with z.open(name) as handle:
                digest=hashlib.file_digest(handle,'sha256').hexdigest()
            if digest!=sha(src): raise ValueError('ZIPの内容が変わっています '+name)

def packed(folder,which,files):
    for p in files.values():
        if not p.is_file() or not p.resolve().is_relative_to(folder.resolve()):
            raise ValueError('指定した出力ファイルを確認できません')
    bundle=folder/(which+'.zip')
    if bundle.is_file():
        verify_zip(bundle,files)
    else:
        partial=folder/(which+'-'+uuid.uuid4().hex+'.partial')
        with ZipFile(partial,'x',compression=ZIP_STORED) as z:
            for k,v in files.items(): z.write(v,k)
        verify_zip(partial,files)
        if bundle.exists(): raise FileExistsError(bundle)
        partial.rename(bundle)
    check=Path(str(bundle)+'.sha256')
    mark=sha(bundle)+'  '+bundle.name+'\n'
    if check.exists():
        if check.read_text(encoding='ascii')!=mark: raise ValueError('既存の照合値が異なります')
    else:
        tmp=folder/(which+'-'+uuid.uuid4().hex+'.tmp')
        with tmp.open('x',encoding='ascii',newline='\n') as f: f.write(mark)
        tmp.rename(check)
    print('保存・照合済み',bundle,flush=True)
    return bundle

def backup(base,files):
    # The adapter, not a full phone model. Avoid copying private environment details.
    manifest=base/'adapter-source.json'
    dump(manifest,dict(base=REPO,revision=REV,run=fingerprint()[0],files=files,stage='adapter_only'))
    parts={'adapter/'+k:base/'adapter'/k for k in files}
    if any(sha(base/'adapter'/n)!=h for n,h in files.items()): raise ValueError('adapter mismatch')
    parts.update({'LICENSE':BASE/'LICENSE','adapter-source.json':manifest,
                  'system.txt':ROOT/'system.txt','design_system.txt':ROOT/'design_system.txt',
                  'training.json':base/'training.json'})
    final=ROOT/'Eve-Adapter.zip'
    if final.exists():
        # A repeated save may differ at the serialization layer. Preserve the earlier verified rescue copy.
        check=Path(str(final)+'.sha256')
        if check.exists() and check.read_text(encoding='ascii').split()[0]==sha(final):
            with ZipFile(final) as z:
                record=json.loads(z.read('adapter-source.json'))
                if record['run']!=fingerprint()[0] or z.testzip() is not None: raise ValueError('rescue ZIP mismatch')
            return final
    return packed(ROOT,'Eve-Adapter',parts)

def build(base, folder):
    members=[NAME, NAME+'.sha256','LICENSE','report.json','training.json',
             'adapter/adapter_config.json','adapter/adapter_model.safetensors']
    files={name:base/name for name in members}
    files.update({name:folder/name for name in ('system.txt','design_system.txt')})
    return packed(folder,'Eve-Model',files)

def finish():
    base=destination()
    verify(base)
    package=build(base,ROOT)
    r=json.loads((base/'report.json').read_text(encoding='utf-8'))
    a,b=(r['comparison'][mode] for mode in ('before','after'))
    print('二択で正解文を優先した件数',a['correct'],'→',b['correct'],'/ 6')
    if not r.get('cpu_smoke_run'):
        print('注意：モデルの起動は未確認です。実機採用は保留。',r.get('cpu_smoke_status','unknown'))
    print('生成試験は report.json の generation を確認してください。品質は未承認です。')
    return package

if __name__=='__main__': finish()
