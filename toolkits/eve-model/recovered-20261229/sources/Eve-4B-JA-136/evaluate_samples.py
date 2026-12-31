"""Offline greedy evaluation using only the prompt. No gradient updates or action execution."""
import argparse, json, time
from pathlib import Path
from eve import verify,load_model,make_input
from corpus import ROOT,dump,load_data,validate_plan,sha

# Fixed before seeing any model outputs. Single-stage design requests.
SELECTED={'chat':(1,2,5,7,8,10,12,13),'design':(1,3,5)}
def select():
    rows=load_data()['eval']
    keep=[e for e in rows if int(e['id'][-3:]) in SELECTED[e['mode']]]
    assert len(keep)==11
    return keep

def check_design(user,text):
    try: plan=validate_plan(user,text)
    except (ValueError,KeyError,TypeError):return {'structure_ok':False}
    return {'structure_ok':True,'steps':len(plan['agents'])}

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('--base',required=True,type=Path)
    cli.add_argument('--out',required=True,type=Path,help='New, non-existing JSON file')
    a=cli.parse_args()
    if a.out.exists():raise FileExistsError(a.out)
    adapter=verify(a.base)
    meta=json.loads((ROOT/'report.json').read_text(encoding='utf-8'))
    for name,h in meta['data_sha256'].items():
        if sha(ROOT/'data'/name)!=h:raise ValueError(name)
    examples=select()
    import torch
    torch.set_num_threads(min(7,torch.get_num_threads()))
    tok,net=load_model(a.base,adapter,'cpu')
    prompts=[make_input(tok,e['mode'],e['user'],[])[0] for e in examples]
    length=max(map(len,prompts))
    pad=tok.pad_token_id
    x=torch.tensor([[pad]*(length-len(p))+p for p in prompts])
    mask=torch.tensor([[0]*(length-len(p))+[1]*len(p) for p in prompts])
    eos=net.generation_config.eos_token_id or tok.eos_token_id
    ends=set(eos if type(eos)==list else [eos])
    cap=144
    start=time.monotonic()
    print('generation started',time.strftime('%T'),x.shape,flush=True)
    def render(rows,final):
        results=[]
        for e,generated in zip(examples,rows):
            text=tok.decode(generated,skip_special_tokens=True).strip()
            rec=dict(id=e['id'],mode=e['mode'],prompt=e['user'],prediction=text,
                      output_tokens=len(generated),eos_reached=bool(generated and generated[-1] in ends))
            if e['mode']=='design':rec.update(check_design(e['user'],text))
            results.append(rec)
        dump(a.out,dict(complete=final,config=dict(do_sample=False,num_beams=1,padding='left',
             max_new_tokens=cap,device='cpu',dtype='bfloat16',batch_size=len(examples),adapter_sha256=meta['files']['adapter_model.safetensors']),
             samples=results))
    class Monitor:
        def __init__(self):
            self.seq=[[] for _ in examples]
            self.step=0
        def put(self,tensor):
            if tensor.ndim==2 and tensor.shape[1]==length:return
            self.step+=1
            for seq,t in zip(self.seq,tensor.flatten().tolist()):
                if not seq or seq[-1] not in ends:seq.append(t)
            if self.step%5==0 or self.step==1:
                print('decode',self.step,'finished',sum(row[-1] in ends for row in self.seq),
                      'elapsed',round(time.monotonic()-start,1),time.strftime('%T'),flush=True)
                render(self.seq,False)
        def end(self):
            pass
    mon=Monitor()
    with torch.inference_mode():
        ids=net.generate(input_ids=x,attention_mask=mask,do_sample=False,num_beams=1,temperature=None,top_k=None,top_p=None,
                         use_cache=True,max_new_tokens=cap,pad_token_id=pad,eos_token_id=eos,streamer=mon)
    for row,out in zip(mon.seq,ids.tolist()):
        assert row==out[length:length+len(row)]
    render(mon.seq,True)
    print('generation completed',time.strftime('%T'),flush=True)
if __name__=='__main__':main()
