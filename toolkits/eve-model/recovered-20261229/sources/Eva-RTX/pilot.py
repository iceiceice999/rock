"""Reproduce the small CPU study with a verified base. Not called by START.cmd."""
import argparse, time, os, sys, math, gc
from pathlib import Path
from train import ROOT, LOCK, config_for, fit, evaluate, save_adapter, verify_file, dump, sha, encode, load_data
from get_model import BASE
os.environ['OMP_NUM_THREADS']='6'

def cached_batches(model, rows, freeze_until):
    """Right padding follows all real positions. Qwen3 SDPA's causal mask hides it."""
    import torch
    m=model.model
    ordered=sorted(rows,key=lambda e:len(e['tokens']))
    groups=[]
    with torch.no_grad():
        for start in range(0,len(ordered),5):
            sub=ordered[start:start+5]
            length=max(len(e['tokens'])-1 for e in sub)
            ids=torch.zeros((len(sub),length),dtype=torch.long)
            for i,e in enumerate(sub):
                ids[i,:len(e['tokens'])-1]=torch.tensor(e['tokens'][:-1])
            pos=torch.arange(length).unsqueeze(0)
            x=m.embed_tokens(ids)
            groups.append([sub,x,pos,m.rotary_emb(x,pos)])
        for i in range(freeze_until):
            for g in groups:
                g[1]=m.layers[i](g[1],attention_mask=None,position_ids=g[2],
                                  position_embeddings=g[3],use_cache=False)
            print(f'prefix {i+1}/{freeze_until}',time.strftime('%T'),flush=True)
        for sub,x,_,_ in groups:
            for j,e in enumerate(sub):
                e['prefix']=x[j:j+1,:len(e['tokens'])-1].clone()

def suffix_loss(net,first,e):
    import torch
    m=net.get_base_model() if hasattr(net,'get_base_model') else net
    x=e['prefix']
    pos=torch.arange(x.shape[1]).unsqueeze(0)
    rope=m.model.rotary_emb(x,pos)
    for i in range(first,len(m.model.layers)):
        x=m.model.layers[i](x,attention_mask=None,position_ids=pos,position_embeddings=rope,use_cache=False)
    x=m.model.norm(x[:,len(e['prompt'])-1:,:])
    y=torch.tensor(e['tokens'][len(e['prompt']):])
    return torch.nn.functional.cross_entropy(m.lm_head(x).squeeze(0).float(),y)

def pilot(base,out):
    import torch
    from transformers import Qwen3ForCausalLM,AutoTokenizer
    from peft import PeftModel,get_peft_model
    torch.set_num_threads(6)
    torch.manual_seed(20261229)
    out.mkdir(exist_ok=False,parents=True)
    for n,m in LOCK['files'].items():
        if not verify_file(base/n,m): raise ValueError('Base snapshot mismatch: '+n)
    print('verified',time.strftime('%T'),flush=True)
    t=AutoTokenizer.from_pretrained(str(base),local_files_only=True)
    examples=load_data()
    ids={'train':{'chat':[1,2,3,4,5,7,9,11,13,14,38,41,45,48,90,91],
                  'design':[1,2,4,5,11,13,20,26]},
         'eval':{'chat':[1,3,5,7],'design':[1,3]}}
    selected={s:[encode(t,e) for e in examples[s] if int(e['id'][-3:]) in spec[e['mode']]] for s,spec in ids.items()}
    net=Qwen3ForCausalLM.from_pretrained(str(base),local_files_only=True,use_safetensors=True,
                        dtype=torch.bfloat16,low_cpu_mem_usage=True,attn_implementation='sdpa')
    net.config.use_cache=False
    net.eval()
    first=len(net.model.layers)-3
    params=config_for(list(range(first,len(net.model.layers))))
    cached_batches(net,selected['train']+selected['eval'],first)
    net=get_peft_model(net,params)
    def loss(e): return suffix_loss(net,first,e)
    before=evaluate(net,selected['eval'],'before',loss)
    recipe=fit(net,selected['train'],loss,out,group=2,lr=0.0002,steps_per_save=100)
    files=save_adapter(net,out/'adapter')
    clean=net.unload()
    if hasattr(clean,'peft_config'): delattr(clean,'peft_config')
    del net
    gc.collect()
    net=PeftModel.from_pretrained(clean,str(out/'adapter'),is_trainable=False,local_files_only=True)
    after=evaluate(net,selected['eval'],'after',loss)
    dump(out/'report.json',dict(base=LOCK['repo'],revision=LOCK['revision'],files=files,recipe=recipe,
          evaluation_ids=ids,rows={s:len(v) for s,v in selected.items()},device='CPU',format='BF16 frozen prefix, last three attention blocks LoRA. Not CUDA or QLoRA.',
          data_sha256={p.name:sha(p) for p in (ROOT/'data').glob('*.jsonl')},
          before=before,after=after,quality='experimental_not_accepted'))
    print('PILOT_SAVED',flush=True)

if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--base',type=Path,default=BASE)
    cli.add_argument('--out',type=Path,default=ROOT/'cpu-experiment')
    a=cli.parse_args()
    pilot(a.base,a.out)
