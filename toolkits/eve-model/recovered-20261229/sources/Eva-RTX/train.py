"""Run inside an isolated Python environment. No uploads or automatic deployment."""
import os, sys, time, math, gc, random, json, secrets, traceback, shutil
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                  TOKENIZERS_PARALLELISM="false", TORCH_FORCE_WEIGHTS_ONLY_LOAD="1")
from corpus import ROOT, MODES, dump, sha, encode, load_data, validate_plan
from get_model import LOCK, prepare, BASE, verify_file
from contextlib import nullcontext

def config_for(layers=None, rank=8):
    from peft import LoraConfig
    return LoraConfig(task_type="CAUSAL_LM",r=rank,lora_alpha=rank*2,lora_dropout=0.05,
                      target_modules=["q_proj","v_proj","o_proj","k_proj"],
                      layers_to_transform=layers,bias="none")

def evaluate(net, rows, label, loss_fn):
    import torch
    net.eval()
    result={}
    with torch.no_grad():
        for mode in MODES:
            scores=[]
            for e in rows:
                if e["mode"]==mode:
                    value=float(loss_fn(e).item())
                    if not math.isfinite(value): raise ValueError('評価値が有限ではありません')
                    scores.append(value)
            if scores: result[mode]=dict(n=len(scores), mean_response_loss=sum(scores)/len(scores))
    print(label, result,flush=True)
    return result

def fit(net, rows, loss_fn, output, group=4, lr=1e-4, seed=20261229, steps_per_save=10):
    import torch
    trainable=[p for p in net.parameters() if p.requires_grad]
    total=sum(p.numel() for p in trainable)
    if not total or any("lora_" not in name for name,p in net.named_parameters() if p.requires_grad):
        raise RuntimeError("LoRA 以外の重みが有効、または更新対象がありません。")
    print(f'LoRA 更新対象 {total:,} パラメータ',flush=True)
    opt=torch.optim.AdamW(trainable,lr=lr,weight_decay=0.01,foreach=False)
    order=list(rows)
    random.Random(seed).shuffle(order)
    history=[]
    start=time.monotonic()
    net.train()
    for pos in range(0,len(order),group):
        batch=order[pos:pos+group]
        opt.zero_grad(set_to_none=True)
        total_loss=0
        for e in batch:
            loss=loss_fn(e)/len(batch)
            if not torch.isfinite(loss): raise FloatingPointError("学習値の異常を検出。更新を中止しました。")
            loss.backward()
            total_loss+=float(loss.detach().item())
        norm=float(torch.nn.utils.clip_grad_norm_(trainable,1.0,error_if_nonfinite=True))
        opt.step()
        step=len(history)+1
        history.append(dict(step=step,mean_loss=total_loss,grad_norm=norm,records=[e['id'] for e in batch]))
        dump(output/'training.json',history)
        print(f'{step}/{math.ceil(len(order)/group)} 更新  loss={total_loss:.4f}  {time.monotonic()-start:.0f}秒',flush=True)
        if step%steps_per_save==0 and pos+group<len(order):
            save_adapter(net,output/f'partial-{step:03}')
    if not any(h['grad_norm']>0 for h in history): raise RuntimeError('勾配がすべてゼロでした。')
    opt.zero_grad(set_to_none=True)
    return {'trainable_parameters':total,'steps':len(history),'learning_rate':lr,'group_size':group,'seed':seed}

def save_adapter(net,path):
    import torch
    from safetensors.torch import load_file
    net.save_pretrained(str(path),safe_serialization=True,save_embedding_layers=False)
    cfg=path/'adapter_config.json'
    conf=json.loads(cfg.read_text(encoding='utf-8'))
    conf.update(base_model_name_or_path=LOCK['repo'],revision=LOCK['revision'])
    dump(cfg,conf)
    saved=load_file(str(path/'adapter_model.safetensors'),device='cpu')
    if not saved or any(not torch.isfinite(v).all() for v in saved.values()):
        raise ValueError('保存した重みが不正です。')
    if not any('lora_B' in k and bool(torch.count_nonzero(v)) for k,v in saved.items()):
        raise ValueError('差分が更新されていません。')
    return {n:sha(path/n) for n in ['adapter_model.safetensors','adapter_config.json']}

def comparisons(model, tok, samples, device):
    import torch
    from transformers import GenerationConfig
    model.eval()
    out=[]
    with torch.inference_mode():
        for e in samples:
            inp=torch.tensor([e['prompt']],device=device)
            cfg=GenerationConfig(do_sample=False,pad_token_id=tok.pad_token_id,
                                 eos_token_id=tok.eos_token_id,use_cache=True)
            ids=model.generate(input_ids=inp, attention_mask=torch.ones_like(inp),
                               max_new_tokens=450 if e['mode']=='design' else 128, generation_config=cfg)
            ans=tok.decode(ids[0,len(e['prompt']):].tolist(),skip_special_tokens=True).strip()
            record=dict(id=e['id'],request=e['user'],prediction=ans,reference=e['assistant'])
            if e['mode']=='design':
                try: validate_plan(e['user'],ans)
                except (ValueError,KeyError,TypeError): record['structure_ok']=False
                else: record['structure_ok']=True
            out.append(record)
    return out

def run_training(base,root,output,gpu,probe=False):
    import torch
    from peft import get_peft_model,prepare_model_for_kbit_training,PeftModel
    from transformers import AutoTokenizer,Qwen3ForCausalLM, BitsAndBytesConfig
    torch.manual_seed(20261229)
    rows=load_data(root)
    tok=AutoTokenizer.from_pretrained(str(base),local_files_only=True,trust_remote_code=False)
    rows={s:[encode(tok,e) for e in examples] for s,examples in rows.items()}
    if probe:
        rows={s:[e for e in examples if e['mode']=='chat'][:2]+
                [e for e in examples if e['mode']=='design'][:2] for s,examples in rows.items()}
    print('学習・評価の件数', {k:len(v) for k,v in rows.items()},flush=True)
    kwargs=dict(local_files_only=True,use_safetensors=True,low_cpu_mem_usage=True,attn_implementation='sdpa')
    if gpu:
        kwargs.update(quantization_config=BitsAndBytesConfig(load_in_4bit=True,bnb_4bit_quant_type="nf4",
                      bnb_4bit_use_double_quant=True,bnb_4bit_compute_dtype=torch.bfloat16),
                      dtype=torch.bfloat16,device_map={'':0})
    print('元モデルを読み込みます。',flush=True)
    core=Qwen3ForCausalLM.from_pretrained(str(base),**kwargs)
    core.config.use_cache=False
    if gpu:
        core=prepare_model_for_kbit_training(core,use_gradient_checkpointing=True,
                gradient_checkpointing_kwargs={'use_reentrant':False})
    model=get_peft_model(core,config_for())
    device=next(model.parameters()).device
    def response_loss(e):
        x=torch.tensor([e['tokens']],device=device)
        y=torch.tensor([e['labels']],device=device)
        with (torch.autocast('cuda',torch.bfloat16) if gpu else nullcontext()):
            return model(input_ids=x,labels=y,use_cache=False).loss
    samples=[e for m in MODES for e in [z for z in rows['eval'] if z['mode']==m][:2]]
    print('学習前の検査中',flush=True)
    before=evaluate(model,rows['eval'],'学習前',response_loss)
    if not probe: dump(output/'before.json',comparisons(model,tok,samples,device))
    config=fit(model,rows['train'],response_loss,output,group=2 if probe else 4)
    checks=save_adapter(model,output/'adapter')
    print('差分をディスクから読み直しています。',flush=True)
    clean=model.unload()
    if hasattr(clean,"peft_config"): delattr(clean,"peft_config")
    del model
    gc.collect()
    if gpu: torch.cuda.empty_cache()
    model=PeftModel.from_pretrained(clean,str(output/'adapter'),local_files_only=True,is_trainable=False)
    after=evaluate(model,rows['eval'],'学習後',response_loss)
    if not probe: dump(output/'after.json',comparisons(model,tok,samples,device))
    return dict(recipe=config,files=checks,rows={k:len(v) for k,v in rows.items()},
                before=before,after=after,quality='review_required')

def activate(root,output):
    link=root/'runs'/'LATEST.txt'
    tmp=output/'pointer.tmp'
    tmp.write_text(output.name+'\n',encoding='ascii')
    tmp.replace(link)

def main():
    import torch
    if not torch.cuda.is_available(): raise RuntimeError('CUDA に接続できません。学習は始まっていません。')
    if not torch.cuda.is_bf16_supported(): raise RuntimeError('BF16 対応の GPU が必要です。')
    device=torch.cuda.get_device_name(0)
    free,total=torch.cuda.mem_get_info(0)
    print(f'{device}  空き {free/2**30:.1f} / {total/2**30:.1f} GiB。GPU 1 枚のみ使います。',flush=True)
    if free < 6.5*2**30: raise RuntimeError('GPU の空きが少なすぎます。ご自身のゲームや LM Studio を閉じて再実行してください。')
    load_data()
    prepare()
    output=ROOT/'runs'/(time.strftime('%Y%m%d-%H%M%S')+'-'+secrets.token_hex(3))
    output.mkdir(parents=True,exist_ok=False)
    print('出力先',output,flush=True)
    report=run_training(BASE,ROOT,output,True)
    report.update(base=LOCK['repo'],revision=LOCK['revision'],gpu=device,
                  peak_allocated_mib=torch.cuda.max_memory_allocated()//2**20,
                  data_sha256={p.name:sha(p) for p in (ROOT/'data').glob('*.jsonl')},
                  format='NF4 QLoRA; PEFT adapter, no merged weights')
    dump(output/'report.json',report)
    if any(sha(output/'adapter'/n)!=h for n,h in report['files'].items()):
        raise OSError('アダプターの再照合に失敗しました。')
    for name,meta in LOCK['files'].items():
        if not verify_file(BASE/name,meta): raise OSError(f'再照合に失敗 {name}')
    activate(ROOT,output)
    print('EVA_TRAINING_OK',output.name,flush=True)
    print('学習と読み直しが完了しました。評価は before.json と after.json を見比べてください。')

if __name__=='__main__':
    try: main()
    except KeyboardInterrupt: sys.exit('中断しました。途中のデータは完成扱いにしていません。')
    except Exception:
        traceback.print_exc()
        sys.exit('未完了です。表示されたエラーを確認してください。')
