"""Offline evaluation. Compare base and adapter without updating any weights."""
import argparse,json,random,statistics,math
from pathlib import Path
from corpus import load_data,encode,dump,ROOT,sha
from eve import verify,load_model

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--base',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True,help="New JSON file")
    a=p.parse_args()
    if a.out.exists():raise FileExistsError(a.out)
    ad=verify(a.base)
    import torch
    torch.set_num_threads(min(7,torch.get_num_threads()))
    meta=json.loads((ROOT/'report.json').read_text(encoding='utf-8'))
    for name,h in meta['data_sha256'].items():
        if sha(ROOT/'data'/name)!=h:raise ValueError(name)
    tok,net=load_model(a.base,ad,'cpu')
    data=load_data()
    random.Random(meta['recipe']['seed']).shuffle(data['train'])
    ev=[encode(tok,e) for e in data['eval']]
    # Reconstruct the same padding groups as the recovery run. Only score eval replies.
    rows=[encode(tok,e) for e in data['train'][80:]]+ev
    rows.sort(key=lambda e:len(e['tokens']))
    core=net.get_base_model()
    m=core.model
    groups=[]
    with torch.no_grad():
        for start in range(0,len(rows),5):
            group=rows[start:start+5]
            if not any('-eval-' in e['id'] for e in group):continue
            length=max(len(e['tokens'])-1 for e in group)
            ids=torch.zeros((len(group),length),dtype=torch.long)
            for j,e in enumerate(group):
                ids[j,:len(e['tokens'])-1]=torch.tensor(e['tokens'][:-1])
            pos=torch.arange(length).unsqueeze(0)
            x=m.embed_tokens(ids)
            groups.append([group,x,pos,m.rotary_emb(x,pos)])
        for i in range(33):
            for g in groups:
                g[1]=m.layers[i](g[1],attention_mask=None,position_ids=g[2],position_embeddings=g[3],use_cache=False)
        for group,x,_,_ in groups:
            for j,e in enumerate(group):
                if '-eval-' in e['id']:e['frozen']=x[j:j+1,:len(e['tokens'])-1].clone()
        def score(e):
            x=e['frozen']
            pos=torch.arange(x.shape[1]).unsqueeze(0)
            rope=m.rotary_emb(x,pos)
            for i in range(33,36):
                x=m.layers[i](x,attention_mask=None,position_ids=pos,position_embeddings=rope,use_cache=False)
            start=len(e['prompt'])
            logits=core.lm_head(m.norm(x[:,start-1:,:])).squeeze(0).float()
            targets=torch.tensor(e['tokens'][start:])
            loss=torch.nn.functional.cross_entropy(logits,targets).item()
            if not math.isfinite(loss):raise ValueError(e['id'])
            return loss
        with net.disable_adapter():
            before=[score(e) for e in ev]
        after=[score(e) for e in ev]
    results=[dict(id=e['id'],mode=e['mode'],target_tokens=len(e['tokens'])-len(e['prompt']),before=b,after=v,change=v-b) for e,b,v in zip(ev,before,after)]
    dump(a.out,results)
    for mode in ('chat','design','all'):
        group=[entry for entry in results if mode=='all' or entry['mode']==mode]
        print(mode,len(group),statistics.mean(x['before'] for x in group),'->',statistics.mean(x['after'] for x in group))
if __name__=='__main__':main()
