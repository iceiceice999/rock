import subprocess,re,json,collections,sys
g=lambda *a:subprocess.run(['git',*a],capture_output=True,text=True).stdout
B=sys.argv[2] if len(sys.argv)>2 else 'origin/claude/precedents-20261225'
q=g('show',f'{B}:docs/precedents/work-queue.md')
sec=None;subj=None;subj_of={};title={};secof={};line_of={}
for l in q.splitlines():
    if l.startswith('## '):sec=l[3:5].strip('. ')
    m=re.match(r'### \[(.+?)\]\(rulings/(.+?)\.md\)',l)
    if m:subj=m[2];title[subj]=m[1];secof[subj]=sec
    m=re.match(r'- `(W-[a-z0-9-]+-\d+)`',l)
    if m:subj_of[m[1]]=subj;line_of[m[1]]=l
allw=set(subj_of)
def ids(rng):
    r=set()
    for m in re.finditer(r'(W-[a-z][a-z0-9-]*?-)(\d+(?:[・、]\d+)*)',g('log',*rng,'--format=%s%n%b')):
        for n in re.findall(r'\d+',m[2]):r.add(m[1]+n)
    return r&allw
M=ids(['origin/main','--since=2026-12-25T08:00:00+09:00']);P=ids(['origin/main..origin/claude/integrate-impl5-20261225'])-M
done=M|P
# files per task from rulings ch.7
F=collections.defaultdict(set);body={}
pat=re.compile(r'(?:app|lib|components|scripts|db|docs|tests|toolkits|systems|data|codex|sites|services|android|os|contracts)/[\w./\[\]()@-]+\.\w+')
for s in title:
    t=g('show',f'{B}:docs/precedents/rulings/{s}.md');cur=None
    for l in t.splitlines():
        m=re.search(r'(W-[a-z][a-z0-9-]*-\d+)',l)
        if m and re.match(r'\s*(?:[-*|]|#+|\d+\.)?\s*[`*| ]*W-',l) and m[1] in allw:cur=m[1];body[cur]=''
        elif l.startswith('## '):cur=None
        if cur:F[cur].update(pat.findall(l));body[cur]+=l+'\n'
rem=sorted(w for w in allw if w not in done and secof[subj_of[w]]!='5')
later=[w for w in allw if secof[subj_of[w]]=='5']
code=lambda f:not f.startswith(('docs/','codex/','data/'))
tool={'scripts/spec-timeline.mjs','scripts/precedent.mjs','scripts/map.mjs'}
bys=collections.defaultdict(list)
for w in rem:bys[subj_of[w]].append(w)
fs=collections.defaultdict(set)
for w in rem:
    for f in F[w]:
        if code(f) and f not in tool:fs[f].add(subj_of[w])
par={s:s for s in bys}
def find(x):
    while par[x]!=x:par[x]=par[par[x]];x=par[x]
    return x
cross={f:v for f,v in fs.items() if len(v)>1}
for f,v in cross.items():
    v=sorted(v)
    for o in v[1:]:par[find(o)]=find(v[0])
comp=collections.defaultdict(list)
for s in bys:comp[find(s)].append(s)
print('all',len(allw),'done main',len(M),'done pending',len(P),'sec5',len(later),'remaining',len(rem),'subjects',len(bys))
print('tasks/subject (remaining):',sorted((len(v) for v in bys.values()),reverse=True))
print('cross-subject code files:',len(cross))
for f,v in sorted(cross.items(),key=lambda x:-len(x[1]))[:40]:print('  ',f,sorted(v))
cs=sorted(comp.values(),key=lambda c:-sum(len(bys[s]) for s in c))
print('components',len(cs))
for c in cs:print(sum(len(bys[s]) for s in c),[ (s,secof[s],len(bys[s])) for s in sorted(c,key=lambda s:(secof[s],s))])
json.dump({'bys':bys,'secof':secof,'title':title,'comp':cs,'F':{k:sorted(v) for k,v in F.items()},'done_main':sorted(M),'done_pending':sorted(P),'line':line_of,'body':body,'cross':{f:sorted(v) for f,v in cross.items()}},open(sys.argv[1],'w'),ensure_ascii=False)
