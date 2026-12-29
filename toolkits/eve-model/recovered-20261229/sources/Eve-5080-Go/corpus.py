"""Training and test data contract for the Eva chat and planning tasks."""
from pathlib import Path
import hashlib, json, unicodedata
ROOT = Path(__file__).resolve().parent
MODES = {'chat': ('', 'system.txt'), 'design': ('design_', 'design_system.txt')}

def sha(path):
    with Path(path).open('rb') as fp:
        return hashlib.file_digest(fp, 'sha256').hexdigest()

def read(path):
    return Path(path).read_text(encoding='utf-8-sig').strip()

def dump(path,obj):
    path = Path(path)
    tmp = path.with_name(path.name + '.tmp')
    tmp.write_text(json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf-8')
    tmp.replace(path)

def validate_plan(user,answer):
    d = json.loads(answer)
    if type(d) is not dict or set(d) != {'agents'} or not isinstance(d['agents'],list) or not 1 <= len(d['agents']) <= 6:
        raise ValueError('agents の件数か形式に誤りがあります')
    seen=set()
    for i,p in enumerate(d['agents']):
        if not isinstance(p,dict) or set(p) != {'role','goal','needs','expect','keyword','quote','work'}:
            raise ValueError('設計の項目が不足または過剰です')
        if not all(isinstance(p[k],str) and p[k].strip() for k in ('role','goal','expect')):
            raise ValueError('設計の必須欄に空欄があります')
        if p['role'].strip() in seen or p['needs'] not in ('request','previous','all') or (i==0 and p['needs']!='request'):
            raise ValueError('役割の重複または依存順の誤りです')
        seen.add(p['role'].strip())
        if p['work'] not in ('search','write','code','chores','design') or type(p['quote']) is not bool:
            raise ValueError('仕事の種類か引用の型に誤りがあります')
        if not isinstance(p['keyword'],str) or p['keyword'] not in user or (p['quote'] and (not p['keyword'].strip() or p['work']=='search')):
            raise ValueError('引用または指定語に誤りがあります')
    return d

def load_data(root=ROOT):
    seen=set()
    result={'train':[], 'eval':[]}
    for mode,(prefix,system_file) in MODES.items():
        system=read(root/system_file)
        if not system: raise ValueError('空のシステム指示')
        for split in result:
            path=root/'data'/(prefix+split+'.jsonl')
            lines=read(path).splitlines()
            if not lines: raise ValueError(f'空のデータ {path.name}')
            for n,line in enumerate(lines,1):
                ex=json.loads(line)
                if set(ex) != {'user','assistant'} or not all(isinstance(v,str) and v.strip() and '<|' not in v for v in ex.values()):
                    raise ValueError(f'不正な行 {path.name} {n}')
                key=''.join(unicodedata.normalize('NFKC',ex['user']).split())
                if key in seen: raise ValueError(f'重複 {path.name} {n}')
                seen.add(key)
                if mode=='design': validate_plan(ex['user'],ex['assistant'])
                result[split].append(dict(ex,system=system,mode=mode,id=f'{mode}-{split}-{n:03}'))
    return result

def encode(tok, ex, cap=768):
    prefix=tok.apply_chat_template([dict(role='system',content=ex['system']),dict(role='user',content=ex['user'])],
            tokenize=True,return_dict=False,add_generation_prompt=True,enable_thinking=False)
    if hasattr(prefix,'keys'): prefix=prefix['input_ids']
    prefix=list(prefix)
    answer=tok.encode(ex['assistant'],add_special_tokens=False)+[tok.eos_token_id]
    if len(answer)+len(prefix)>cap:
        raise ValueError(f"{ex['id']} は {cap} トークンを超過。切り捨てず停止しました。")
    return dict(ex,prompt=prefix,tokens=prefix+answer,labels=[-100]*len(prefix)+answer)

if __name__=='__main__':
    data=load_data()
    for split,rows in data.items():
        print(split,{m:sum(e['mode']==m for e in rows) for m in MODES})
