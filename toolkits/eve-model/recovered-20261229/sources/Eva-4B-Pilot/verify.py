"""Read back the snapshot and latest adapter without importing PyTorch."""
import re, sys, json
from corpus import ROOT, sha, read
from get_model import LOCK, verify_file

def verify(root=ROOT,quick=False):
    run=read(root/'runs'/'LATEST.txt')
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,95}',run): raise ValueError('不正な実行名')
    path=root/'runs'/run
    report=json.loads(read(path/'report.json'))
    if report['revision']!=LOCK['revision'] or report['base']!=LOCK['repo']: raise ValueError('モデル版の不一致')
    for n,m in LOCK['files'].items():
        p=root/'models'/'base'/n
        if not p.is_file() or p.stat().st_size!=m['bytes'] or (not quick and not verify_file(p,m)):
            raise ValueError('元モデルが不足または変更されています。'+n)
    for n in ('adapter_config.json','adapter_model.safetensors'):
        if sha(path/'adapter'/n)!=report['files'][n]: raise ValueError('差分が一致しません。'+n)
    config=json.loads(read(path/'adapter'/'adapter_config.json'))
    if config.get('base_model_name_or_path')!=LOCK['repo'] or config.get('revision')!=LOCK['revision'] or config.get('peft_type')!='LORA':
        raise ValueError('LoRA の対応モデルを確認してください。')
    print('確認済み',run,'学習数',report['rows']['train'],'検証数',report['rows']['eval'])
    return report

if __name__=='__main__': verify(quick='--quick' in sys.argv)
