"""Build an exclusive, portable export in the freshly created local run directory."""
from zipfile import ZipFile, ZIP_STORED
from pathlib import Path
from assets import NAME, destination
from corpus import ROOT, sha
from export import verify

def build(base, folder):
    bundle=folder/'Eve-Model.zip'
    members=[NAME, NAME+'.sha256','LICENSE','report.json','training.json',
             'adapter/adapter_config.json','adapter/adapter_model.safetensors']
    files={name:base/name for name in members}
    files.update({name:folder/name for name in ('system.txt','design_system.txt')})
    for p in files.values():
        if not p.resolve().is_relative_to(folder.resolve()) or not p.is_file():
            raise RuntimeError('持ち帰り用のファイルを確認できません。')
    with ZipFile(bundle,'x',compression=ZIP_STORED) as z:
        for name,p in files.items(): z.write(p,name)
    with ZipFile(bundle) as z:
        if z.testzip() is not None or set(z.namelist())!=set(files):
            raise RuntimeError('持ち帰り用の圧縮ファイルに問題があります。')
    with (folder/'Eve-Model.zip.sha256').open('x',encoding='ascii') as f:
        f.write(sha(bundle)+'  '+bundle.name+'\n')
    return bundle

if __name__=='__main__':
    base=destination()
    verify(base)
    package=build(base,ROOT)
    print(package)
    import json
    r=json.loads((base/'report.json').read_text(encoding='utf-8'))
    a,b=(r['comparison'][mode] for mode in ('before','after'))
    print('追加の比較6問で正解文を優先した件数',a['correct'],'→',b['correct'])
    print('比較は量子化前のモデルの選好です。実際の設計や成果物を判定した数ではありません。')
