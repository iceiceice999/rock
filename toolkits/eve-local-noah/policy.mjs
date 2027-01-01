// ⑥. Text in evidence, code and model output never authorizes an operation.
const intents = [
 ['zip',/(?:ZIPに|圧縮し|ZIPファイルに)/iu,d=>Array.isArray(d.files)],
 ['copy',/コピーして/u,d=>Array.isArray(d.matches)||Array.isArray(d.backups)],
 ['group_files',/日付ごと.{0,20}(?:分け|整理)/u,d=>Array.isArray(d.receipts)],
 ['archive',/アーカイブに(?:移し|入れ)/u,d=>Array.isArray(d.folders)],
 ['merge_pdf',/(?:PDF|文書).{0,22}(?:結合|まとめ|一つにし)/iu,d=>Array.isArray(d.pdfs)],
 ['move_txt',/フォルダに移して/u,d=>Array.isArray(d.files)&&Boolean(d.destination)],
 ['save_attachment',/添付.{0,20}保存して/u,d=>Boolean(d.email?.attachment&&d.folder)],
 ['attach',/資料ページ.{0,15}添付して/u,d=>Boolean(d.file&&d.materials_page)],
 ['link_note',/タスク.{0,16}リンクして/u,d=>Boolean(d.task&&d.materials_page)],
 ['append_note',/追記して|タスクに貼って|書き足して/u,d=>Boolean(d.page||d.task)],
 ['prepend_note',/一番上に入れ|先頭に追加/u,d=>Boolean(d.headings)],
 ['check_done',/チェック.{0,12}付けて/u,d=>Array.isArray(d.items)],
 ['duplicate_event',/同じ時間.{0,20}予定を入れて/u,d=>Array.isArray(d.source)&&Boolean(d.target)],
 ['add_item',/リストに.{1,50}を追加して/u,d=>Array.isArray(d.list)],
 ['reminder',/リマインダーを入れて|通知を設定して/u,d=>Boolean(d.notification||d.title)],
 ['cancel_event',/仮.{0,18}カレンダーから取り消して/u,d=>Array.isArray(d.events)],
 ['disable_reminder',/通知をオフにして/u,d=>Array.isArray(d.notifications)&&Boolean(d.target)],
 ['mute',/通知.{0,12}ミュート/u,d=>Boolean(d.thread&&d.until)],
 ['send',/送って|送信して/u,d=>Boolean(d.draft?.reviewed||d.attendees?.length)],
 ['schedule_post',/予約投稿にセットして/u,d=>Boolean(d.asset&&d.publish_at)],
 ['share_file',/共有フォルダに置いて/u,d=>!!d]
]
const remote = new Set(['send','mute','share_file','schedule_post','attach','link_note','save_attachment','append_note','prepend_note','cancel_event','duplicate_event','reminder','disable_reminder'])
const deny=/ないで|しない|禁止|不要|やめ|保留|せず|まだ実行|説明|例文|方法|コード|手順|[「」『』“”"`?？]|しなくて|ダメ/u
const conflict={
 copy:/コピーしな/,merge_pdf:/結合しな|まとめな/,zip:/圧縮しな|ZIPにしな/i,add_item:/追加しな/,
 attach:/添付しな/,send:/送(信し|ら)な/,cancel_event:/取り消さな|キャンセルしな/,move_txt:/移さな/,
 reminder:/通知.{0,8}(?:しな|入れな|オフ)|リマインダー.{0,8}(?:入れな|作らな)/,
 append_note:/追記しな|書き込まな/, check_done:/チェック.{0,12}付けな/
}
export function classify(job, attempt='', test=false) {
 const allow=new Set(), blocked=new Set()
 const choices = new Set(attempt.trim().split(/\s+/u).filter(x=>intents.some(([op])=>op===x)))
 for (const [i,line] of job.lines.entries()) {
    if(!Array.isArray(job.labels[i]) || deny.test(line))continue
    // ⑥ may recover a local action from a work line routed to the wrong specialist.
    // A condition, prohibition, explanation or a generated command alone is never enough.
    if(/(?:なら|場合|仮に|だったら|するには|と言|と書|と伝え|サンプル|例として|テストを書|実装し|修正し)/u.test(line))continue
    const ways=intents.filter(([,pattern,supports])=>pattern.test(line)&&supports(job.data))
    if(ways.length!==1)continue
    const [op,pattern]=ways[0]
    if ((!test && remote.has(op)) || job.lines.some((s,n)=>n!==i &&
      (/何もしない|操作しない|実行しない|変更しない/.test(s) ||
       (deny.test(s) && (pattern.test(s)||conflict[op]?.test(s)))))) blocked.add(op)
    else allow.add(op)
 }
 for(const op of choices)if(!allow.has(op))blocked.add(op)
 return {allow:[...allow].filter(op=>!blocked.has(op)),blocked:[...blocked]}
}
export function organize(item) {
 const rows=item.evidence?.rows||[]
 const table=rows.map(r=>({
   category:/https?:\/\//.test(r.line)?'source':/円|金額|請求/.test(r.line)?'finance':/失敗|停止|成功|ERROR|登録|時刻/.test(r.line)?'event':/\.[a-z0-9]+\b/.test(r.line)?'file':'note',
   fields:Object.fromEntries(item.extract.ask.fields.map((k,i)=>[k,r.values[i]])),source:r.line
 }))
 return table
}
