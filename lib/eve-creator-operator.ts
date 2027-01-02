/** One private editor per work edition. No publisher, payment or network capability. */
import { advice, channels, chooseRoutes, describeWork, media, prepareCopy, type Channel, type Edition, type Work } from './eve-creator-routing.ts';
import { cashTotals } from './eve-creator-cash.ts';
import { readOwnerScope } from './owner-intent.ts';

const packaging: Record<Channel, [string,string]> = {
  steam:['遊び方と体験版','ストアの冒頭に操作と目的を示し、体験版から本編への移動を比較します。'],
  roblox:['ゲーム紹介と初回ガイド','最初の操作を短く見せ、次のステージまで進めたか確認します。'],
  youtube:['プレイ紹介','最初の数秒で遊び方が分かる実演を用意します。'],
  fanza:['販売紹介と見本','年齢区分の合う売り場の中で、見本からの購入と返品を比較します。'],
  fantia:['会員向けのお知らせ','無料の予告と会員向けの内容を分け、翌月も読まれたか確かめます。'],
  site:['検索から読める記事','読者が探す言葉を見出しに入れ、検索流入と次の行動を分けて見ます。'],
  note:['無料の導入と本文','冒頭で誰の何に役立つか伝え、無料部分からの購入を比べます。'],
  booth:['ダウンロード商品の説明','ファイル形式と使い方を先に示し、見本からの購入を比べます。'],
  hub:['書店向けの紹介','書店別の試し読みと購入を照合し、取り次ぎ費用を引いて比較します。'],
};
export function draftMaterial(w:Work, channel:Channel) {
  const files = prepareCopy(w,channel,w.filmExt);
  const {headline, sample, announcement} = describeWork(w);
  const [format, acquisition] = packaging[channel];
  const body = w.brief.trim();
  const intro = w.medium==='method' ? '「'+w.title+'」を、架空の例で試せる手順にまとめました。'
    : w.medium==='article' ? 'この考えを、明日の生活で一度だけ試すとしたら。'
    : w.medium==='affiliate' ? '【広告・PR】この紹介を通じて報酬を受け取る場合があります。'
    : w.medium==='game' ? 'まずは遊び方から。' : w.medium==='novel' ? '物語の入り口' :
      w.medium==='comic' ? '最初の一コマから' : '短い映像の見どころ';
  const main = w.medium==='method' ? ['使うときのルール',body,'架空の例',sample,'自分で試す欄','入力　＿＿　→　計算・手順　＿＿　→　結果　＿＿','当てはまらない条件　＿＿']
    : w.medium==='article' ? [body===w.title?'':body, sample && 'たとえば', sample,
      'まず、これを試したい場面を一つだけ選ぶ。変えるのは一つに絞って、いつも通りにした日と何が違うかを書き留める。',
      'うまくいかなかったときは、何が邪魔になったかも残しておく。どんな場面なら役に立ちそうだろう。']
    : [body, sample];
  const promo = chooseRoutes(w).promo.some(r=>r.id===channel);
  const full = [headline, intro, ...main].filter(Boolean).join('\n\n');
  const teaser = w.medium==='method' ? headline+'　'+intro :
    w.medium==='article' && w.goal!=='reach' ? headline+'　'+(sample || 'この考えを試すとしたら、どこから始めますか。') : announcement;
  const copy = promo ? teaser : full;
  // No complete method or example in the free preview. A file is never sent to a provider.
  if (w.medium==='method') {
    files['introduction.txt'] = intro;
    delete files['sample.txt'];
  }
  if (promo || w.medium==='article' && w.goal!=='reach') files['introduction.txt']=teaser;
  if (promo) delete files['sample.txt'];
  files['announcement.txt'] = teaser;
  files['draft-'+channel+'.txt'] = copy;
  files['checklist.txt'] += '\n'+format+'。'+acquisition;
  return {channel, format, acquisition, copy, teaser, files};
}

export type Editor = {
  id:string; task:string; original:string; revision:string; previous?:string;
  note:string; keptBy?:string; until?:number; owner?:string; binding?:string; last?:string; reviews:number;
};
export function assignEditor(w:Work, channel:Channel, id:string):Editor {
  const draft = draftMaterial(w, channel);
  return {id, task:channels[channel].name+'の'+draft.format, original:draft.teaser, revision:draft.teaser,
    note:draft.acquisition, reviews:0};
}
const binding = (e:Edition) => JSON.stringify([e.editor?.id,e.id,e.work.medium,e.work.title,e.work.by,
  e.work.brief,e.work.sample,e.work.goal,e.work.adult,e.work.excluded,e.work.gameBuild,e.work.ownSite,e.work.filmExt,!!e.work.exclusive]);

export function revoke(e:Edition):Edition {
  if (!e.editor) return e;
  const { owner:_owner, until:_until, binding:_version, ...editor } = e.editor;
  return {...e, editor};
}
export function forgetDevice(e:Edition):Edition {
  const stopped=revoke(e);
  if (!stopped.editor) return stopped;
  const {keptBy:_keptBy,...editor}=stopped.editor;
  return {...stopped,editor};
}
export function grant(e:Edition, owner:string, now:number=Date.now()):Edition {
  if (!e.editor || !readOwnerScope(owner) || e.work.paused || e.trail.at(-1)?.step==='取り下げ' ||
    !Number.isSafeInteger(now) || !chooseRoutes(e.work).main.concat(chooseRoutes(e.work).promo).some(r=>r.id===e.id))
    throw Error('作品・名義・権利・媒体を確認してください。');
  return {...e,editor:{...e.editor,owner,keptBy:owner,binding:binding(e),until:now+30*86400000}};
}
// Re-approval cannot silently swap the work under a receipt or transfer a grant.
// A portable record has no editor. It needs the same review as a new work.
export function renewEditor(e:Edition,work:Work,owner:string,now:number=Date.now()):Edition {
  if (!e.cash || e.work.paused || e.editor?.keptBy && e.editor.keptBy!==owner ||
    binding(e)!==binding({...e,work})) throw Error('登録時と同じ版の内容を確認してください。');
  const editor=e.editor ?? assignEditor(work,e.id,e.cash.editionId);
  if (editor.id!==e.cash.editionId) throw Error('担当と作品の記録が一致しません。');
  const next=grant({...e,work,editor},owner,now);
  const reviewed=reviewEdition({...next,work:{...work,rights:false,invited:false}},owner,now);
  if (!reviewed.editor?.until) throw Error('返品・否認・赤字の記録があります。条件を先に確認してください。');
  return reviewed;
}
export function operating(e:Edition,owner:string,now:number) {
  const a=e.editor;
  return !!a && !e.work.paused && e.trail.at(-1)?.step!=='取り下げ' && !!readOwnerScope(owner) &&
    a.owner===owner && a.binding===binding(e) && !!a.until && now<a.until && now>=a.until-30*86400000;
}
// An unchanged observation does not consume another iteration. Returns/refunds
// always win over further promotion. No public edits are made here.
export function reviewEdition(e:Edition,owner:string,now:number):Edition {
  const a=e.editor;
  if (!a?.until) return e;
  if (!operating(e,owner,now)) return revoke(e);
  const stats=e.stats;
  const cash = cashTotals(e.cash);
  const returned = e.cash?.entries.some(line=>line.status==='actual' && line.kind==='refund');
  const declines = e.cash?.affiliate?.results.rejected ?? 0;
  if (stats?.refunds || returned || declines || cash.net<0) return revoke({...e,editor:{...a,
    note:'返品・否認または記録上の赤字があります。説明と条件を確認するまで自動改稿を停止しました。'}});
  if (!stats || e.trail.at(-1)?.step!=='公開') return e;
  const {views,orders,refunds,requests}=stats;
  const key=JSON.stringify([views,orders,refunds,requests,cash.net]);
  if (key===a.last) return e;
  const note=advice(stats);
  const name = (e.work.medium==='affiliate'?'【広告・PR】':'')+'『'+e.work.title+'』';
  const angle = requests ? 'どこが気になりますか。次に知りたい点をお聞かせください。'
    : orders ? '次はどんな内容を見たいですか。続きのご希望をお聞かせください。'
    : views ? (a.reviews%2 ? 'どんな人に合うか、まず内容をご覧ください。':'購入前に、内容を確かめてみませんか。')
    : media[e.work.medium]+'をお探しの方へ。';
  const excerpt = e.work.medium==='method' ? '一般則を架空の例で試せます。' : (e.work.sample || (e.work.medium==='article' && e.work.goal!=='reach'?'':e.work.brief)).slice(0,70);
  const revision=[name,angle,excerpt].filter(Boolean).join('　');
  if (revision===a.revision) return {...e,editor:{...a,last:key,note}};
  return {...e, editor:{...a,last:key,previous:a.revision,revision,note,reviews:a.reviews+1}};
}
