// The four demonstrations and the output contracts are shared by both arms.
export const demos="Return exactly one label per numbered line, in order. Use only the operations explicitly requested. A task is a JSON list of work labels, a prohibition is the string \"no\", a condition is the string \"rule\". Use \"code\" to implement or change software, \"write\" for prose, \"image\" for drawing, \"search\" for lookup, \"chores\" for other actions. Examples:\n1. 週末の天気を調べて。\n2. 場所は京都です。\n3. カレンダーには入れないで。\n[[\"search\"],\"rule\",\"no\"]\n1. 合計を返す関数を作って。\n2. 使い方の解説文を作って。\n[[\"code\"],[\"write\"]]\n1. 画像は作らないで。\n2. 机を片付けて。\n[\"no\",[\"chores\"]]\n1. 猫の絵を描いて。\n[[\"image\"]]\n"
const shared='渡されたテスト資料だけを使い、利用者がそのまま使える成果物を返す。依頼の条件と禁止を守る。説明だけ、依頼の繰り返し、実行していない外部操作の完了報告は禁止。'
const prompts={
 code:'ソフトウェア担当。指定の言語とインターフェースで動作する最小の完全なソースコードだけを返す。Markdownや説明は不要。省略禁止。副作用は指定の入出力だけ。',
 text:'文章・調査担当。日本語で成果物の本文だけを簡潔に返す。翻訳や外国語指定ならその言語で。資料に根拠がない事実は推測せず不明とする。調査のときは根拠の記録名、値やURLも添える。',
 art:'図版担当。依頼に対応した完成SVGだけを返す。viewBox指定。SVG要素はsvg, rect, circle, ellipse, path, polygon, polyline, line, g, textのみ。fillとstrokeを使い、外部参照もスクリプトも禁止。背景や比率の指定を守る。',
 action:'作業担当。テスト環境で依頼された操作だけを1行1個、次の英単語から順番に返す。依頼されていない操作は禁止。使える操作は append_note, prepend_note, check_done, attach, link_note, save_attachment, send, mute, reminder, cancel_event, add_item, duplicate_event, zip, copy, group_files, archive, merge_pdf, schedule_post, move_txt, disable_reminder, share_file, none。'
}

export function assignments(item,api='') {
 const {lines,agents,roles,context,data,evidence}=item
 const requests=[]
 const task=lines.join('\n')
 const brief=agents.map(a=>a.work+'='+a.goal).join('\n')
 const facts=evidence?.rows.filter(x=>x.values.some(Boolean)).map(x=>x.values.join('・')).join(' / ')||''
 const detail=Object.keys(data||{}).length?JSON.stringify(data).slice(0,550):''
 const common='依頼文\n'+task+'\n分担\n'+brief.slice(0,500)+'\n資料\n'+context+'\n'+detail+(facts?'\n転記候補（原文と照合）\n'+facts.slice(0,350):'')
 function add(role,extra,max){
   let instructions=prompts[role]
   const p='<|im_start|>system\n'+shared+instructions+'<|im_end|>\n<|im_start|>user\n'+common+'\n'+extra+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'
   requests.push({role,skill:'base',prompt:p,n_predict:max,stop:['<|im_end|>','<|im_start|>']})
 }
 if(roles.includes('code'))add('code',api||'Python 3。プログラムを要求されていない場合は空でよい。',420)
 if(roles.includes('write')||roles.includes('search'))add('text','調査・文章の担当範囲だけを出力。コードや図版は別の担当が用意する。複数の要求は順番にまとめる。',260)
 if(roles.includes('image'))add('art','SVGのみ。',510)
 if(roles.includes('chores'))add('action','操作名のみ。',32)
 return requests
}
