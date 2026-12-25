import json,os,re,sys
d=json.load(open('part.json'));g=json.load(open('groups.json'))
out=sys.argv[1];os.makedirs(out+'/groups',exist_ok=True)
title=d['title'];secof=d['secof'];subj=lambda w:w[2:].rsplit('-',1)[0]
gid_of={w:o['id'] for o in g['groups'] for w in o['tasks']}
MONEY={'esim-design','noah-payments','company-capital','company-role'}
REC=('CHANGELOG','07-decisions','00-index','spec-timeline.json','docs/products','README.md')
OWN={'進め方の道具（作業の決まりの検査・辞書の道具）':['scripts/working-rules.mjs','tests/working-rules.test.mjs','scripts/precedent.mjs','tests/precedent.test.mjs','scripts/stuck-report.mjs','`AGENTS.md`・`CLAUDE.md` の、作業の文が挙げている行'],
     '仕様の年表の道具と点':['scripts/spec-timeline.mjs','tests/spec-timeline.test.mjs','data/spec-timeline.json（点を直す・足す作業の時だけ）'],
     '記録とリポジトリの扱い（そのほか）':['`AGENTS.md`・`CLAUDE.md` の、作業の文が挙げている行']}
wl={'new':'今ある物を仕上げる・そのほか','hand':'設計のチャットから渡された主題','ops':'進め方と記録'}
rows=[]
for o in g['groups']:
    i=o['id'];lo=i.lower();ws=o['tasks'];subs=[]
    for w in ws:
        if subj(w) not in subs:subs.append(subj(w))
    subs.sort(key=lambda s:(secof.get(s,'9'),s))
    base='origin/claude/precedents-20261225' if o.get('base')=='PRECEDENTS' else 'origin/main'
    L=[f'# 分担 {i} の紙','',f'- 枝: `claude/w-{lo}-20261225`',f'- 土台: `{base}`',f'- 状態のファイル: `docs/precedents/split/status/{i}.md`',f'- 作業の数: {len(ws)}（主題 {len(subs)} つ）',f'- 種類: {wl[o["wave"]]}'+(f'（{o["label"]}）' if o.get('label') else ''),'- 先に [分担の決まり](../README.md) を全部読む。','','## 主題と審議の記録','','| 主題 | 呼び名 | 審議の記録（`../rock-rules/` から） | この分担の作業 |','| --- | --- | --- | --- |']
    for s in subs:L.append(f'| `{s}` | {title.get(s,s)} | `docs/precedents/rulings/{s}.md` | {sum(1 for w in ws if subj(w)==s)} |')
    L+=['','## 作業（上から順に。正本は、審議の記録の 7 章。ここは目次）','']
    for s in subs:
        L+=[f'### {title.get(s,s)}（`{s}`）','']
        for w in ws:
            if subj(w)==s:L.append(d['line'].get(w,f'- `{w}`'))
        L.append('')
    L+=['## ファイル','','### 審議の記録が名前を挙げている、この分担のファイル','']
    L+=[f'- `{f}`' for f in o['own']] or ['- （名前の出ているファイルは無い。作業の文と地図で探す）']
    L+=['','作業に要る時は、ここに無いファイルも触ってよい。決まりの 4 章のファイルは触らない。','']
    if o.get('label') in OWN:
        L+=['### このファイルは、あなたが直す（決まりの 4 章の例外）','']+[f'- {f if f.startswith("`") else "`"+f.split("（")[0]+"`"+("（"+f.split("（",1)[1] if "（" in f else "")}' for f in OWN[o['label']]]+['']
    L+=['### ほかと重なるファイル（決まりの 5 章: 足すだけ）','']
    if o['shared']:
        L+=['| ファイル | 重なる相手 |','| --- | --- |']+[f'| `{f}` | {"・".join(v)} |' for f,v in sorted(o['shared'].items())]
    else:L.append('- 無い（分かっている範囲では）。')
    N=[]
    B=lambda w:d['body'].get(w,'')+d['line'].get(w,'')
    pick=lambda c:'、'.join(f'`{w}`' for w in ws if c(B(w)))
    mv=[w for w in ws if w in g['moved']]
    if mv:N.append('ほかの分担から移ってきた作業: '+'、'.join(f'`{w}`' for w in mv)+'。同じファイルを触るので、ここに集めた。その主題の審議の記録も読む。')
    if o['wave']=='hand':N.append('**設計のチャットが、この主題に手を付けている事があります。**作業を始める前に `git ls-remote --heads origin "claude/impl-*" "claude/integrate-*"` と `git log origin/main --since="2026-12-25 00:00" --format="%h %s"` を見る。同じ `W-…` が commit の文に出ていたら、その作業は「ほかが実装」にする。')
    if any(s in MONEY or secof.get(s)=='2' for s in subs):N.append('**お金に関わる主題です。**金額・手数料・請求の計算は、審議の記録の 4 章の文のとおりに作る。迷ったら作らずに「保留」にする。まとめ役が、main に入れる前に全部読む。')
    if o['wave']=='ops':N.append('この分担は、辞書と道具が入っている枝を土台にする（main には、まだ辞書が無い）。「作業票 362 を main に入れる」「PR を main に入れる」と書いてある部分は、やらない（決まりの 7 章の 7）。')
    for lab,c,ref in [('migration に触れる作業',lambda b:'migration' in b or 'drizzle/' in b,'決まりの 6 章'),('作業票や PR の番号が出る作業',lambda b:'作業票' in b or 'PR #' in b,'決まりの 2 章の 3'),('「作らない」と書いてある作業',lambda b:'作らない' in b,'決まりの 7 章の 5'),('記録のファイルに触れる作業',lambda b:any(k in b for k in REC),'決まりの 4 章: 直さずに、状態に書く'),('`.github/workflows/` に触れる作業',lambda b:'.github/workflows' in b,'決まりの 3 章: commit しない')]:
        p=pick(c)
        if p:N.append(f'{lab}: {p}（{ref}）。')
    L+=['','## この分担で気をつける事','']+[f'- {n}' for n in N]
    open(f'{out}/groups/{i}.md','w').write('\n'.join(L)+'\n')
    rows.append(f'| [{i}](groups/{i}.md) | {wl[o["wave"]]} | {len(ws)} | {"・".join(title.get(s,s) for s in subs)} | `claude/w-{lo}-20261225` |')
open(out+'/INDEX.md','w').write('# 分担の一覧（2026-12-25）\n\n決まりは [README](README.md)。新しい版の知らせは [CHANGES](CHANGES.md)。\n\n設計のチャットが続ける主題（分担に入れていない）: '+'、'.join(f'`{s}`' for s in g['keep'])+f'（作業 {len(g["keep_tasks"])} 件）。\n\n| 分担 | 種類 | 作業 | 主題 | 枝 |\n| --- | --- | --- | --- | --- |\n'+'\n'.join(rows)+'\n')
open(out+'/CHANGES.md','w').write('# 新しい版の知らせ\n\n作業を 1 つ始める前に、毎回ここを読む（決まりの 2 章の 1）。\n\n- 2026-12-25 13:30: まだ無い。今の審議の記録は、点検の前の版。\n')
print(len(rows),'sheets')
