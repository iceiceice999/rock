"""Verify the unmodified offline release with the Python standard library."""
import hashlib,json,math,random,statistics,struct,sys
from pathlib import Path
from corpus import ROOT,sha,load_data
from eve import verify
from evaluate_samples import select

def require(ok,msg):
    if not ok:raise ValueError(msg)

def read_json(rel):return json.loads((ROOT/rel).read_text(encoding='utf-8'))

def validate():
    recorded={}
    for line in (ROOT/'SHA256SUMS').read_text(encoding='ascii').splitlines():
        digest,rel=line.split('  ',1)
        require(rel not in recorded and (ROOT/rel).resolve().is_relative_to(ROOT),'manifest')
        recorded[rel]=digest
        require(sha(ROOT/rel)==digest,rel)
    required={'report.json','training.json','adapter/adapter_model.safetensors','adapter/adapter_config.json','base-lock.json','evaluation/heldout.json','eve.py','system.txt','design_system.txt'}
    require(required<=recorded.keys(),'Missing files')
    verify()
    r=read_json('report.json')
    history=read_json('training.json')
    require(len(history)==r['recipe']['steps']==34,'Incomplete training')
    data=load_data()
    for name,digest in r['data_sha256'].items():
        require(sha(ROOT/'data'/name)==digest,name)
    rows=data['train'].copy()
    random.Random(r['recipe']['seed']).shuffle(rows)
    want=[e['id'] for e in rows]
    require(len(want)==len(set(want))==136 and r['ids']['train']==want,'Training order/coverage')
    for i,h in enumerate(history):
        require(h['step']==i+1 and h['records']==want[i*4:i*4+4],'Training sequence')
        require(all(math.isfinite(h[k]) and h[k]>0 for k in ('grad_norm','mean_loss')),'Training values')
    recovered=r['recovery']
    require(recovered['recovered_step']==20 and recovered['optimizer_reset'] and recovered['retained_rows']==80,'Recovery record')
    require(r['files']['adapter_model.safetensors']!=recovered['checkpoint_sha256'],'Partial weights')
    with (ROOT/'adapter'/'adapter_model.safetensors').open('rb') as fp:
        size=struct.unpack('<Q',fp.read(8))[0]
        require(0<size<100000,'Invalid safetensors header')
        meta=json.loads(fp.read(size))
        total=0
        tensors={k:v for k,v in meta.items() if k!='__metadata__'}
        body=fp.read()
        for k,info in sorted(tensors.items(),key=lambda kv:kv[1]['data_offsets'][0]):
            a,b=info['data_offsets']
            require('lora_' in k and a==total*4 and b-a==math.prod(info['shape'])*4 and info['dtype']=='F32',k)
            require(all(math.isfinite(val) for val, in struct.iter_unpack('<f',body[a:b])),k)
            if 'lora_B' in k:require(any(body[a:b]),k)
            total+=(b-a)//4
        require(len(tensors)==24 and total==491520 and len(body)==4*total,'Invalid LoRA shape')
    ev=read_json('evaluation/heldout.json')
    expected=[e['id'] for e in data['eval']]
    require(len(ev)==22 and [e['id'] for e in ev]==expected==r['ids']['eval'] and not set(want)&set(expected),'Eval IDs')
    for mode,num in [('chat',16),('design',6),('all',22)]:
        subset=[e for e in ev if mode=='all' or e['mode']==mode]
        require(len(subset)==num,'Eval size')
        for t in ('before','after'):
            avg=statistics.mean(e[t] for e in subset)
            require(math.isclose(avg,r[t][mode]['mean_response_loss'],rel_tol=1e-10),'Eval loss')
        require(sum(e['after']<e['before'] for e in subset)==r['improved'][mode],'Eval count')
    require(len(select())==11,'Evaluation subset')
    print(f"OK  {len(recorded)} files / {total:,} LoRA parameters / 136 distinct training examples / 34 updates / 22 held-out losses")
if __name__=='__main__':
    try:validate()
    except (ValueError,KeyError,TypeError,OSError,struct.error) as e:sys.exit(f'照合に失敗しました。{e}')
