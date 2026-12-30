"""Run inside an isolated Python environment. No uploads or automatic deployment."""
import os, sys, time, math, gc, random, json, secrets, traceback, shutil
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                  TOKENIZERS_PARALLELISM="false", TORCH_FORCE_WEIGHTS_ONLY_LOAD="1")
from corpus import ROOT, MODES, dump, sha, encode, load_data, validate_plan
LOCK=json.loads((ROOT/'base-lock.json').read_text(encoding='utf-8'))
from contextlib import nullcontext

CHECKPOINT_FILES={'adapter_model.safetensors','adapter_config.json','state.pt','history.json'}

def check_checkpoint(path):
    if path.is_symlink() or not path.is_dir(): raise RuntimeError('Invalid checkpoint directory')
    expected=CHECKPOINT_FILES|{'hashes.json'}
    entries=list(path.iterdir())
    names={p.name for p in entries}
    if names not in (expected,expected|{'README.md'}) or any(p.is_symlink() or not p.is_file() for p in entries):
        raise RuntimeError('Unexpected checkpoint files')
    hashes=json.loads((path/'hashes.json').read_text(encoding='utf-8'))
    if not isinstance(hashes,dict) or set(hashes)!=CHECKPOINT_FILES:
        raise RuntimeError('Unexpected checkpoint hashes')
    for name,digest in hashes.items():
        if (Path(name).name!=name or '/' in name or '\\' in name or not isinstance(digest,str) or
                len(digest)!=64 or any(c not in '0123456789abcdef' for c in digest) or sha(path/name)!=digest):
            raise RuntimeError('Invalid checkpoint hash')
    return hashes

def guarded_dump(path,obj,allowed):
    path=Path(path)
    tmp=path.with_name(path.name+'.tmp')
    if path.is_symlink() or tmp.exists() or tmp.is_symlink(): raise RuntimeError('Unsafe output path')
    if path.exists():
        if not path.is_file(): raise RuntimeError('Unsafe output file')
        old=json.loads(path.read_text(encoding='utf-8'))
        if old not in allowed: raise RuntimeError('Refusing to replace unrelated output')
        if old==obj: return
    dump(path,obj)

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
    if group!=4 or len(order)!=136 or len({e['id'] for e in order})!=136:
        raise RuntimeError('Expected 136 unique training rows in 34 batches')
    history=[]
    step_paths=[p for p in output.iterdir() if p.name.startswith('step-')]
    snapshots=sorted(step_paths)
    if (any(p.is_symlink() or not p.is_dir() or not p.name[5:].isdigit() for p in snapshots) or
            [p.name for p in snapshots]!=[f'step-{i:03}' for i in range(1,len(snapshots)+1)] or len(snapshots)>34):
        raise RuntimeError('Noncontiguous checkpoints')
    if snapshots:
        from peft import set_peft_model_state_dict,get_peft_model_state_dict
        from safetensors.torch import load_file
        ck=snapshots[-1]
        for index,snapshot in enumerate(snapshots,1):
            check_checkpoint(snapshot)
            saved=json.loads((snapshot/'history.json').read_text(encoding='utf-8'))
            if (not isinstance(saved,list) or len(saved)!=index or
                    [i for h in saved for i in h.get('records',[])]!=[e['id'] for e in order[:group*index]] or
                    any(not isinstance(h,dict) or h.get('step')!=n or len(h.get('records',[]))!=group
                        or len(set(h.get('records',[])))!=group for n,h in enumerate(saved,1))):
                raise RuntimeError('Inconsistent training history')
            history=saved
        if len(history)>34: raise RuntimeError('Too many training batches')
        st=load_file(str(ck/'adapter_model.safetensors'))
        if set(st)!=set(get_peft_model_state_dict(net,save_embedding_layers=False)):raise RuntimeError('Unexpected keys')
        set_peft_model_state_dict(net,st)
        state=torch.load(ck/'state.pt',map_location='cpu',weights_only=True)
        opt.load_state_dict(state['optimizer'])
        torch.set_rng_state(state['cpu_rng'])
        torch.cuda.set_rng_state(state['gpu_rng'])
        guarded_dump(output/'training.json',history,[history[:n] for n in range(len(history)+1)])
        print('RESUMED',len(history),'of 34',flush=True)
    elif (output/'training.json').exists() or (output/'training.json').is_symlink():
        raise RuntimeError('Training history exists without a checkpoint')
    start=time.monotonic()
    net.train()
    for pos in range(len(history)*group,len(order),group):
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
        tmp=output/f'saving-{step:03}-{time.time_ns()}'
        tmp.mkdir()
        files=save_adapter(net,tmp)
        torch.save(dict(optimizer=opt.state_dict(),cpu_rng=torch.get_rng_state(),gpu_rng=torch.cuda.get_rng_state()),tmp/'state.pt')
        dump(tmp/'history.json',history)
        dump(tmp/'hashes.json',{**files,'state.pt':sha(tmp/'state.pt'),'history.json':sha(tmp/'history.json')})
        target=output/f'step-{step:03}'
        if target.exists() or target.is_symlink(): raise RuntimeError('Checkpoint destination already exists')
        tmp.rename(target)
        guarded_dump(output/'training.json',history,[history[:n] for n in range(len(history))])
        print(f'{step}/{math.ceil(len(order)/group)} 更新  loss={total_loss:.4f}  {time.monotonic()-start:.0f}秒',flush=True)
    if len(history)!=34 or len({tuple(h['records']) for h in history})!=34:
        raise RuntimeError('Expected 34 unique training batches')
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

def run_training(base,root,output,gpu,probe=False):
    import torch
    import evaluate_gpu
    evaluate_gpu.check_gpu(torch)
    output=Path(output)
    if output.is_symlink() or not output.is_dir(): raise RuntimeError('Output must be an existing directory')
    from peft import get_peft_model,prepare_model_for_kbit_training,PeftModel
    from transformers import AutoTokenizer,Qwen3ForCausalLM, BitsAndBytesConfig
    if not gpu or probe: raise RuntimeError('Only GPU full run supported')
    torch.manual_seed(20261229)
    rows=load_data(root)
    if (len(rows['train'])!=136 or len(rows['eval'])!=22 or
            len({e['id'] for e in rows['train']})!=136 or len({e['id'] for e in rows['eval']})!=22):
        raise RuntimeError('Expected the 136/22 training and evaluation split')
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
    if any(p.device.type!='cuda' for p in model.parameters()):raise RuntimeError('No CPU fallback')
    if len([p for p in model.parameters() if p.requires_grad])!=288:raise RuntimeError('Expected 36 LoRA layers')
    def response_loss(e):
        x=torch.tensor([e['tokens']],device=device)
        y=torch.tensor([e['labels']],device=device)
        with (torch.autocast('cuda',torch.bfloat16) if gpu else nullcontext()):
            return model(input_ids=x,labels=y,use_cache=False).loss
    samples=[e for m in MODES for e in [z for z in rows['eval'] if z['mode']==m][:2]]
    print('学習前の検査中',flush=True)
    before=evaluate(model,rows['eval'],'学習前',response_loss)
    guarded_dump(output/'baseline-loss.json',before,[before])
    config=fit(model,rows['train'],response_loss,output,group=4)
    final_hashes=check_checkpoint(output/f"step-{config['steps']:03}" )
    expected={name:final_hashes[name] for name in ('adapter_model.safetensors','adapter_config.json')}
    adapter_path=output/'adapter'
    if adapter_path.exists() or adapter_path.is_symlink():
        if adapter_path.is_symlink() or not adapter_path.is_dir(): raise RuntimeError('Invalid saved adapter path')
        entries=list(adapter_path.iterdir())
        if ({p.name for p in entries} not in (set(expected),set(expected)|{'README.md'}) or
                any(p.is_symlink() or not p.is_file() for p in entries)):
            raise RuntimeError('Unexpected saved adapter files')
        checks={name:sha(adapter_path/name) for name in expected}
        if checks!=expected: raise RuntimeError('Saved adapter does not match the final checkpoint')
    else:
        # Preserve the exact bytes, including config ordering, on a resumed step 34.
        stage=output/f'finalizing-{time.time_ns()}'
        stage.mkdir()
        for name in expected:
            shutil.copyfile(output/'step-034'/name,stage/name)
        checks={name:sha(stage/name) for name in expected}
        if checks!=expected: raise RuntimeError('Saved adapter does not match the final checkpoint')
        stage.rename(adapter_path)
    print('差分をディスクから読み直しています。',flush=True)
    clean=model.unload()
    if hasattr(clean,"peft_config"): delattr(clean,"peft_config")
    del model
    gc.collect()
    if gpu: torch.cuda.empty_cache()
    model=PeftModel.from_pretrained(clean,str(output/'adapter'),local_files_only=True,is_trainable=False)
    after=evaluate(model,rows['eval'],'学習後',response_loss)
    guarded_dump(output/'adapter-loss.json',after,[after])
    return dict(recipe=config,files=checks,rows={k:len(v) for k,v in rows.items()},
                before=before,after=after,quality='review_required')

