"""Single GPU BF16 LoRA for the text layers only. Based on Eva-RTX/train.py."""
import gc, json, math, os, random, shutil, time
os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                  TOKENIZERS_PARALLELISM="false", TORCH_FORCE_WEIGHTS_ONLY_LOAD="1")
from corpus import MODES, dump, sha, encode, load_data
from assets import REPO, REV, BASE, FILES, WEIGHT, check_space, prepare, destination, fingerprint

TARGET = r".*language_model\.layers\.\d+\.(self_attn\.(q_proj|k_proj|v_proj|o_proj)|mlp\.(down_proj|gate_proj|up_proj))"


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

def fit(net, rows, loss_fn, output, group=4, lr=1e-4, seed=20261229, steps_per_save=5):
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
    checkpoint=output/'progress.pt'
    fingerprint_id=fingerprint()[0]
    if checkpoint.is_file():
        ck=torch.load(checkpoint,map_location='cpu',weights_only=True)
        if ck['run']!=fingerprint_id: raise ValueError('学習条件が異なります。')
        names={n:p for n,p in net.named_parameters() if p.requires_grad}
        if set(ck['weights'])!=set(names): raise ValueError('LoRA の構成が異なります。')
        with torch.no_grad():
            for n,v in ck['weights'].items(): names[n].copy_(v)
        opt.load_state_dict(ck['optimizer'])
        history=ck['history']
        torch.set_rng_state(ck['cpu_rng'])
        torch.cuda.set_rng_state(ck['cuda_rng'])
        print('再開します。保存済みの更新数',len(history),flush=True)
    first_step=len(history)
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
        dump(output/'training.json',history)
        print(f'{step}/{math.ceil(len(order)/group)} 更新  loss={total_loss:.4f}  {time.monotonic()-start:.0f}秒',flush=True)
        if step-first_step>=2:
            print('残り学習の概算（評価と変換を除く）',round((time.monotonic()-start)*(math.ceil(len(order)/group)-step)/(step-first_step)),'秒',flush=True)
        if step%steps_per_save==0 or pos+group>=len(order):
            tmp=output/'progress.partial'
            torch.save(dict(run=fingerprint_id,history=history,optimizer=opt.state_dict(),
                            weights={n:p.detach().cpu() for n,p in net.named_parameters() if p.requires_grad},
                            cpu_rng=torch.get_rng_state(),cuda_rng=torch.cuda.get_rng_state()),tmp)
            tmp.replace(checkpoint)
    if not any(h['grad_norm']>0 for h in history): raise RuntimeError('勾配がすべてゼロでした。')
    opt.zero_grad(set_to_none=True)
    return {'trainable_parameters':total,'steps':len(history),'learning_rate':lr,'group_size':group,'seed':seed}

def save_adapter(net,path):
    import torch
    from safetensors.torch import load_file
    net.save_pretrained(str(path),safe_serialization=True,save_embedding_layers=False)
    cfg=path/'adapter_config.json'
    conf=json.loads(cfg.read_text(encoding='utf-8'))
    conf.update(base_model_name_or_path=REPO,revision=REV)
    dump(cfg,conf)
    saved=load_file(str(path/'adapter_model.safetensors'),device='cpu')
    if not saved or any(not torch.isfinite(v).all() for v in saved.values()):
        raise ValueError('保存した重みが不正です。')
    if not any('lora_B' in k and bool(torch.count_nonzero(v)) for k,v in saved.items()):
        raise ValueError('差分が更新されていません。')
    return {n:sha(path/n) for n in ['adapter_model.safetensors','adapter_config.json']}


def wait_for_gpu(memory, sleep=time.sleep, attempts=120):
    for attempt in range(attempts+1):
        free,total=memory()
        if free>=8*2**30:
            print(f'GPUの空き {free/2**30:.1f} GiB。学習前評価へ進みます。',flush=True)
            return
        if attempt == attempts:
            raise RuntimeError('空きVRAMが8 GiB未満です。自分の不要なGPUアプリを閉じた後、同じ場所のRESUME-EVE.cmdで再開できます。')
        print(f'GPU待機中　空き {free/2**30:.1f} GiB / 必要 8 GiB。次の確認は10秒後。学習は未開始です。',flush=True)
        sleep(10)

def run_training(output):
    import torch
    from peft import get_peft_model, LoraConfig
    from transformers import AutoTokenizer, Qwen3_5ForConditionalGeneration
    if not torch.cuda.is_available() or not torch.cuda.is_bf16_supported():
        raise RuntimeError('BF16 対応 CUDA GPU を確認できませんでした。')
    gpu=torch.cuda.get_device_name()
    free,total=torch.cuda.mem_get_info()
    print(gpu, f'空き {free/2**30:.1f} / {total/2**30:.1f} GiB',flush=True)
    if 'RTX 5080' not in gpu.upper(): raise RuntimeError('RTX 5080 ではありません。別のGPUでの実行は開始していません。')
    print('モデル取得と照合を先に行います。GPUでの学習はまだ始まっていません。',flush=True)
    prepare()
    wait_for_gpu(torch.cuda.mem_get_info)
    torch.manual_seed(20261229)
    tok=AutoTokenizer.from_pretrained(str(BASE),local_files_only=True,trust_remote_code=False)
    if tok.eos_token_id!=tok.convert_tokens_to_ids('<|im_end|>'):
        raise ValueError('EOS mismatch')
    data=load_data()
    rows={s:[encode(tok,e,cap=1024) for e in examples] for s,examples in data.items()}
    print('学習・評価の件数', {k:len(v) for k,v in rows.items()},flush=True)
    core=Qwen3_5ForConditionalGeneration.from_pretrained(
        str(BASE),local_files_only=True,use_safetensors=True,
        dtype=torch.bfloat16,attn_implementation='sdpa').to('cuda')
    core.config.text_config.use_cache=False
    config=LoraConfig(task_type="CAUSAL_LM",r=8,lora_alpha=16,lora_dropout=0.05,
                      target_modules=TARGET,bias="none")
    model=get_peft_model(core,config)
    # Ignore system/user token positions altogether in the large language head.
    def response_loss(e):
        x=torch.tensor([e['tokens']],device='cuda')
        y=torch.tensor([e['tokens'][len(e['prompt']):]],device='cuda')
        with torch.autocast('cuda',torch.bfloat16):
            logits=model(input_ids=x,use_cache=False,logits_to_keep=y.size(1)+1).logits[0,:-1]
            return torch.nn.functional.cross_entropy(logits,y[0])
    before=evaluate(model,rows['eval'],'学習前',response_loss)
    from judge_compare import measure
    with torch.no_grad():
        base_score=measure(tok,model,response_loss)
    print('学習前の追加比較  正解文を優先',base_score['correct'],'/6',flush=True)
    from generation_probe import probe
    sample_before=probe(tok,model)
    print('学習前の生成検査',sample_before.get('status','記録済み'),flush=True)
    params=fit(model,rows['train'],response_loss,output)
    files=save_adapter(model,output/'adapter')
    from takeaway import backup
    backup(output,files)
    print('EVE_ADAPTER_OK  LoRA差分を保存しました。',flush=True)
    after=evaluate(model,rows['eval'],'学習後',response_loss)
    with torch.no_grad():
        tuned_score=measure(tok,model,response_loss)
    print('学習後の追加比較  正解文を優先',tuned_score['correct'],'/6',flush=True)
    sample_after=probe(tok,model)
    print('学習後の生成検査',sample_after.get('status','記録済み'),flush=True)
    merged=model.merge_and_unload(safe_merge=True)
    # Preserve the source config, tokenizer and unmodified tensors (including MTP).
    # Updating only the LoRA targets avoids PEFT/Transformers save_pretrained format drift.
    import re
    from safetensors.torch import load_file,save_file
    folder=output/'merged'
    folder.mkdir(exist_ok=True)
    weights=load_file(str(BASE/WEIGHT),device='cpu')
    names=[n for n in weights if n.endswith('.weight') and re.fullmatch(TARGET,n[:-7])]
    if len(names)!=24*3+6*4:
        raise RuntimeError(f'統合する重みが不足しています。{len(names)} / 96')
    changed=0
    for name in names:
        value=merged.get_parameter(name).detach().to(device='cpu',dtype=weights[name].dtype).contiguous()
        if not torch.isfinite(value).all(): raise ValueError(name)
        changed+=int(not torch.equal(value,weights[name]))
        weights[name]=value
    if not changed: raise ValueError('統合後の重みに変更がありません。')
    for name in FILES:
        if name not in (WEIGHT,'model.safetensors.index.json'):
            shutil.copyfile(BASE/name,folder/name)
    target=folder/'model.safetensors'
    tmp=folder/'model.partial'
    save_file(weights,str(tmp),metadata={'format':'pt'})
    tmp.replace(target)
    manifest={name:sha(folder/name) for name in ['model.safetensors']+
              [n for n in FILES if n not in (WEIGHT,'model.safetensors.index.json')]}
    report=dict(base=REPO,revision=REV,run=fingerprint()[0],input_hashes=fingerprint()[1],
                gpu=gpu,changed_tensors=changed,peak_allocated_mib=torch.cuda.max_memory_allocated()//2**20,
                recipe=params,files=files,merged=manifest,rows={k:len(v) for k,v in rows.items()},
                before=before,after=after,comparison={'before':base_score,'after':tuned_score},generation={'before':sample_before,'after':sample_after},quality='review_required',format='BF16 LoRA rank 8')
    dump(output/'training_report.json',report)
    return report


def main():
    from export import export,verify
    output=destination()
    output.mkdir(parents=True,exist_ok=True)
    print('出力先',output,flush=True)
    if (output/'report.json').exists():
        verify(output)
        return
    check_space()
    path=output/'training_report.json'
    if path.exists():
        report=json.loads(path.read_text(encoding='utf-8'))
        if report['run']!=fingerprint()[0] or any(sha(output/'merged'/n)!=h for n,h in report['merged'].items()):
            raise ValueError('統合済みモデルの再照合に失敗しました。')
    else:
        report=run_training(output)
        gc.collect()
        import torch
        torch.cuda.empty_cache()
    export(output,report)


if __name__=='__main__':
    main()
