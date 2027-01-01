// Integer yen. A refund reverses the proportional fee, not the fixed direct cost.
export const examples = {'06': {
  order:'注文-01', sales:1000, cost:200, feeBps:1000, authorBps:6000,
  events:[{type:'receipt',id:'TX-1',amount:1000},{type:'receipt',id:'TX-1',amount:1000},
    {type:'refund',id:'RF-1',receipt:'TX-1',amount:null}]
}}
function check(ok,message){if(!ok)throw new Error(message)}
const yen=n=>Number.isSafeInteger(n)&&n>=0
const portion=(n,bps)=>Number((BigInt(n)*BigInt(bps)+5000n)/10000n)
function estimate(gross,rule){
  const fee=portion(gross,rule.feeBps),profit=gross-rule.cost-fee
  const author=portion(Math.max(0,profit),rule.authorBps)
  return {gross,fee,profit,author,operator:Math.max(0,profit)-author,loss:Math.max(0,-profit)}
}
function key(v){check(typeof v==='string'&&v.trim()===v&&v.length&&v.length<=100,'識別子を確認してください');return v}
export function run(id,input,state,ctx){
  const {order,sales,cost,feeBps,authorBps,events=[]}=input
  key(order)
  check(Array.isArray(events),'取引は配列で指定してください')
  const books=structuredClone(state.books||[])
  let book=books.find(b=>b.order===order)
  const rule={sales,cost,feeBps,authorBps,version:1}
  if(!book){
    check(yen(sales)&&sales>0&&yen(cost)&&[feeBps,authorBps].every(n=>yen(n)&&n<=10000),'金額は整数円、比率は0～10000で入力してください')
    book={order,rule,entries:[],history:[{phase:'unpaid',at:ctx.now,received:0}]}
    books.push(book)
  }else for(const [k,v] of Object.entries(rule))check(v===undefined||v===book.rule[k],'計算条件の変更には別の注文番号が必要です')
  const rows=book.entries
  const sum=type=>rows.filter(e=>e.type===type&&e.amount!==null).reduce((s,e)=>s+e.amount,0)
  const snapshot=()=>{
    const received=sum('receipt'),refunded=sum('refund')
    const pending=rows.filter(e=>e.amount===null).map(e=>e.id)
    const phase=pending.length?'refund_unknown':refunded?'refunded':received===0?'unpaid':received===book.rule.sales?'received':'partial'
    return {phase,received,confirmedRefunds:refunded,pending,net:pending.length?null:received-refunded,
      adjusted:pending.length?null:estimate(book.rule.sales-refunded,book.rule)}
  }
  const duplicates=[]
  for(const e of events){
    const {type,amount}=e
    key(e.id)
    check(['refund','receipt'].includes(type),'未対応の取引です')
    check((yen(amount)&&amount>0)||(type==='refund'&&amount===null),'返金額不明は null にしてください')
    const receipt=type==='refund'?key(e.receipt):null
    const row={id:e.id,type,amount,receipt}
    const old=rows.find(r=>r.id===e.id)
    check(!books.some(b=>b!==book&&b.entries.some(r=>r.id===e.id)),'他の注文で使われた取引IDです')
    if(old){
      if(JSON.stringify(old)===JSON.stringify(row)){duplicates.push(e.id);continue}
      check(old.type==='refund'&&old.amount===null&&receipt===old.receipt&&type==='refund','同じ取引IDに異なる内容があります')
      old.amount=amount
    }else rows.push(row)
    if(type==='receipt')check(sum('receipt')<=book.rule.sales,'入金額が売上を超えています')
    else{
      const source=rows.find(r=>r.type==='receipt'&&r.id===receipt)
      check(source,'元入金を確認できません')
      const total=rows.filter(r=>r.receipt===receipt&&r.amount!==null).reduce((s,r)=>s+r.amount,0)
      check(total<=source.amount,'返金が元入金を超えています')
    }
    book.history.push({at:ctx.now,event:row.id,amount,...snapshot()})
  }
  state.books=books
  const current=snapshot()
  return {status:current.pending.length?'pending':'done',order,rule:book.rule,estimate:estimate(book.rule.sales,book.rule),
    ...current,duplicates,history:book.history,entries:rows,paymentExecuted:false}
}
