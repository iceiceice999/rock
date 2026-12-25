import json,collections,sys
src=sys.argv[1];dst=sys.argv[2]
d=json.load(open(src))
bys={s:list(ws) for s,ws in d['bys'].items()}
secof=d['secof'];title=d['title']
KEEP={'eve-earn-phrase','eve-engine-router','eve-goal-agent','noah-home','noah-job-fetch','noah-neuron','noah-detail','noah-distribution','eve-search-to-build','noah-fees','noah-free-paid','noah-port-day'}&set(bys)
HAND={'esim-design','eve-need-resolution','noah-registration-agent','eve-on-device','eve-local-llm','noah-job-create','noah-payments','company-role'}&set(bys)
OPS={'ops-roles','ops-quality','ops-record','ops-repo','noah-timeline-readme'}&set(bys)
wave=lambda s:'keep' if s in KEEP else 'hand' if s in HAND else 'ops' if s in OPS else 'new'
TOOL={'scripts/spec-timeline.mjs','scripts/map.mjs'}
code=lambda f:not f.startswith(('docs/','codex/','data/')) and f not in TOOL
tf={w:{f for f in d['F'].get(w,[]) if code(f)} for ws in bys.values() for w in ws}
subj_of={w:s for s,ws in bys.items() for w in ws}
CAP=int(sys.argv[4]) if len(sys.argv)>4 else 15
cl=[{'subs':[s],'wave':wave(s)} for s in bys if wave(s) in('new','hand')]
size=lambda c:sum(len(bys[s]) for s in c['subs'])
files=lambda c:set().union(*[tf[w] for s in c['subs'] for w in bys[s]]) if c['subs'] else set()
while True:
    best=None
    for i in range(len(cl)):
        for j in range(i+1,len(cl)):
            a,b=cl[i],cl[j]
            if a['wave']!=b['wave'] or size(a)+size(b)>CAP:continue
            k=len(files(a)&files(b))
            if k and (best is None or (k,-(size(a)+size(b)))>best[0]):best=((k,-(size(a)+size(b))),i,j)
    if not best:break
    _,i,j=best;cl[i]['subs']+=cl[j]['subs'];del cl[j]
target={"new":int(sys.argv[3]) if len(sys.argv)>3 else 20,"hand":int(sys.argv[5]) if len(sys.argv)>5 else 5}
for wv in target:
    while sum(1 for c in cl if c['wave']==wv)>target[wv]:
        cs=sorted([c for c in cl if c['wave']==wv],key=size);best=None
        for i in range(len(cs)):
            for j in range(i+1,len(cs)):
                if size(cs[i])+size(cs[j])>CAP:continue
                same=len({secof[s] for s in cs[i]['subs']}&{secof[s] for s in cs[j]['subs']})>0
                key=(not same,size(cs[i])+size(cs[j]))
                if best is None or key<best[0]:best=(key,cs[i],cs[j])
        if not best:break
        _,a,b=best;a['subs']+=b['subs'];cl.remove(b)
grp={};meta={}
order=sorted(cl,key=lambda c:(c['wave']!='new',min(secof[s] for s in c['subs']),sorted(c['subs'])[0]))
for n,c in enumerate(order,1):
    c['id']='G%02d'%n;meta[c['id']]={'wave':c['wave'],'base':'origin/main'}
    for s in c['subs']:
        for w in bys[s]:grp[w]=c['id']
# 3 章（進め方と記録）は、道具のファイルの持ち主で 3 つに分ける
TL={'scripts/spec-timeline.mjs','tests/spec-timeline.test.mjs','data/spec-timeline.json'}
WR={'scripts/working-rules.mjs','tests/working-rules.test.mjs','scripts/precedent.mjs','tests/precedent.test.mjs','scripts/stuck-report.mjs'}
def bucket(w):
    s=subj_of[w];fs=set(d['F'].get(w,[]));b=d['body'].get(w,'')
    if s=='noah-timeline-readme':return 'TL'
    if s=='ops-roles' or fs&WR:return 'WR'
    if fs&TL:return 'TL'
    if any(k in b for k in('working-rules','ticketErrors','precedent.mjs','作業票の検査','台帳')):return 'WR'
    if '年表' in b and '点' in b:return 'TL'
    return 'ETC'
n=len(order)
ops_ids={'WR':'G%02d'%(n+1),'TL':'G%02d'%(n+2),'ETC':'G%02d'%(n+3)}
ops_name={'WR':'進め方の道具（作業の決まりの検査・辞書の道具）','TL':'仕様の年表の道具と点','ETC':'記録とリポジトリの扱い（そのほか）'}
for k,g in ops_ids.items():meta[g]={'wave':'ops','base':'PRECEDENTS','label':ops_name[k]}
for s in OPS:
    for w in bys[s]:grp[w]=ops_ids[bucket(w)]
for s in KEEP:
    for w in bys[s]:grp[w]='設計のチャット'
def cross():
    fg=collections.defaultdict(lambda:collections.defaultdict(list))
    for w,g in grp.items():
        for f in tf[w]:fg[f][g].append(w)
    return {f:v for f,v in fg.items() if len(v)>1}
gsize=lambda g:sum(1 for x in grp.values() if x==g)
moved={}
for _ in range(6):
    cr=cross();changed=False
    for f,v in sorted(cr.items(),key=lambda x:-len(x[1])):
        cand=[g for g in v if g!='設計のチャット' and meta[g]['wave']!='ops']
        if len(cand)<2:continue
        owner=max(cand,key=lambda g:(len(v[g]),gsize(g)))
        for g in cand:
            if g==owner or meta[g]['wave']!=meta[owner]['wave'] or len(v[g])>2:continue
            for w in v[g]:
                if gsize(owner)+1>CAP+3 or grp[w]!=g:continue
                before=len(cross());grp[w]=owner
                if len(cross())<before:moved[w]=(g,owner);changed=True
                else:grp[w]=g
    if not changed:break
cr=cross();out=[]
for g in sorted(meta):
    ws=sorted([w for w,x in grp.items() if x==g],key=lambda w:(subj_of[w],int(w.rsplit('-',1)[1])))
    if not ws:continue
    shared={f:sorted(x for x in v if x!=g) for f,v in cr.items() if g in v}
    own=sorted(set().union(*[tf[w] for w in ws])-set(shared))
    out.append({'id':g,**meta[g],'tasks':ws,'subjects':sorted({subj_of[w] for w in ws}),'shared':shared,'own':own})
json.dump({'groups':out,'moved':moved,'keep':sorted(KEEP),'keep_tasks':sorted(w for w,x in grp.items() if x=='設計のチャット')},open(dst,'w'),ensure_ascii=False,indent=1)
tot=collections.Counter()
for o in out:tot[o['wave']]+=len(o['tasks'])
print('groups',len(out),dict(collections.Counter(o['wave'] for o in out)),'tasks',dict(tot),'keep',sum(1 for x in grp.values() if x=='設計のチャット'),'moved',len(moved),'cross',len(cr))
for o in out:print(o['id'],o['wave'],len(o['tasks']),[(s,sum(1 for w in o['tasks'] if subj_of[w]==s)) for s in o['subjects']],'|',{f.split('/')[-1]:v for f,v in o['shared'].items()})
