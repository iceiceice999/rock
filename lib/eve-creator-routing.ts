import { reviewCopy } from './eve-creator-clearance.ts';
import type { Editor } from './eve-creator-operator.ts';
import type { CreatorCash } from './eve-creator-cash.ts';
import { destinations } from './eve-game-project.ts';
import { handoffBlock, rules, type Origin } from './eve-studio.ts';

export const media = { comic: '漫画', film: '動画', game: 'ゲーム', novel: '小説', article: 'ブログ・記事', method:'研究・仕事で得た一般則', affiliate:'広告・紹介記事' };
export const goals = { sell: '単品販売', fans: '継続支援', reach: '読者を増やす' };
export const channels = {
  fanza: { name: 'FANZA同人', url: rules.fanza },
  fantia: { name: 'Fantia', url: rules.fantia },
  steam: destinations.steam, roblox: destinations.roblox, youtube: destinations.youtube,
  note: { name:'note', url:'https://note.com/monetization-guide' },
  booth: { name:'BOOTH', url:'https://booth.pm/guide' },
  hub: { name:'まんがハブ', url:'https://vivion.jp/extra/manga-hub/' },
  site: { name: '自分のサイト・ブログ', url: '' },
};
export type Channel = keyof typeof channels;
export type Work = {
  title: string; by: string; brief: string; sample: string;
  medium: keyof typeof media; goal: keyof typeof goals; origin: Origin;
  adult: boolean; rights: boolean; paused: boolean; ownSite: boolean;
  exclusive?: boolean; affiliateApproved?: boolean; filmExt?: string;
  cleared?: { affiliation?: boolean; publication?: boolean; privacy?: boolean };
  excluded: Channel[]; invited: boolean; gameBuild: 'pc' | 'roblox' | 'web' | 'other';
};
export function blankWork(): Work {
  return { title: '', by: '', brief: '', sample: '', medium: 'comic', goal: 'sell', origin: 'unknown',
    adult: false, rights: false, paused: false, ownSite: false, excluded: [], invited: false, gameBuild: 'pc' };
}

export type Route = { id: Channel; reason: string; blocked: string; purpose: '本編' | '告知' };
export const channelIds = Object.keys(channels) as Channel[];
function candidate(w: Work, id: Channel, ext: string): Route {
  const game = w.medium === 'game';
  const purpose = id === 'site' && w.medium !== 'affiliate' && w.goal !== 'reach' ? '告知' : '本編';
  const result = (reason: string, blocked = ''): Route => ({ id, reason, blocked, purpose });
  if (w.paused) return result('', '本人が運用を停止中です。');
  if (w.excluded.includes(id)) return result('', '本人の希望で除外しています。');
  if (w.medium === 'affiliate' && id !== 'site') return result('', 'この案件は許可を確認した自分のサイトに限定します。');
  if (id === 'note') {
    if (w.adult || !['novel','article','method'].includes(w.medium) || w.goal==='reach' && w.ownSite)
      return result('', '一般向けの文章を、単品または連載で届ける場合に使います。');
    return result(w.goal==='fans' ? '継続して渡す内容と頻度を示し、会員向け連載にします。' :
      w.goal==='sell' ? '無料で判断できる導入と購入後に読める本文を分けます。' : '公開記事で最初の読者の反応を集めます。');
  }
  if (id === 'hub') {
    if (w.medium!=='comic' || w.adult || w.goal!=='sell' || w.origin!=='human')
      return result('', 'ここでは一般向け・本人制作の販売用漫画に限定します。');
    return result('複数の書店に届ける委託候補です。重複配信、販売地域、契約と取次後の受取条件を確認してください。');
  }
  if (id === 'booth') {
    if (w.adult || w.goal!=='sell' || !(game && w.gameBuild==='web' || w.medium==='comic' || w.medium==='method' || w.medium==='film'))
      return result('', '一般向けのダウンロード商品を用意できる場合の候補です。');
    return result('購入者が開けるファイルと見本を別にします。利用条件、形式、容量と手数料を確認してください。');
  }
  if (id === 'site') {
    if (w.adult) return result('', '年齢制限を確認できないため、一般向けの掲載は控えます。');
    if (!w.ownSite) return result('', '自分で管理できる掲載先が必要です。');
    return result(purpose === '告知' ? '紹介文と本人が選んだ抜粋だけを載せます。' : '自分の掲載先で公開範囲を決め、直接読者に届けられます。');
  }
  if (id === 'fanza' || id === 'fantia') {
    if (w.medium==='method') return result('', '一般則は記事か教材として用意します。');
    if (game) return result('', 'ゲームは対応する実行形式から候補を選びます。');
    if (id === 'fanza' && (!w.adult || (w.medium !== 'comic' && w.medium !== 'film')))
      return result('', 'ここでは成人向けの創作漫画・短編動画に限定しています。');
    const block = handoffBlock({ format: w.medium === 'film' ? 'film' : 'comic',
      origin: w.origin, destination: id, title: w.title, panels: [] }, true, w.filmExt ?? ext);
    if (block) return result('', block);
    if (id === 'fanza') {
      if (w.goal === 'fans') return result('', '継続支援ではなく、単品販売の候補です。');
      return result('作品ごとに販売できます。AI区分・受付状況・ファイル形式・修正基準を公式画面で確認してください。');
    }
    return result(w.goal === 'fans' ? '連載と会員向けの特典を分けて届けられます。' : 'ファンクラブでの公開範囲や単品販売の設定を確認できます。');
  }
  if (!game) return result('', 'ゲーム専用の掲載先です。');
  if (w.adult) return result('', 'このゲームの年齢区分と配信条件は未確認です。');
  if (w.goal === 'fans') return result('', '会員向けの継続支援先は別に確認してください。');
  if (id === 'steam' && w.gameBuild !== 'pc') return result('', 'PC向けビルドが必要です。');
  if (id === 'roblox' && w.gameBuild !== 'roblox') return result('', 'Roblox Studioの作品が必要です。');
  if (id === 'youtube' && (w.gameBuild !== 'web' || !w.invited)) return result('', 'Web版と招待済みチャンネルが必要です。');
  if (w.goal === 'sell' && id !== 'steam') return result('', 'この形式の単品販売の条件を確認できていません。');
  return result(destinations[id].release + (id === 'steam' && w.origin !== 'human' ? ' AI利用内容も申告してください。' : ''));
}

export function chooseRoutes(w: Work, ext = 'mp4') {
  const stop = w.paused ? '運用を停止中です。' : !w.title.trim() ? '作品名を入力してください。'
    : w.origin === 'unknown' ? '本編にAIを使ったか教えてください。' : !w.rights ? '素材の利用権と対象年齢を確認してください。' : reviewCopy(w);
  const preferred: Channel[] = w.medium==='method' || w.medium==='article' && w.goal!=='reach' ? ['note','booth'] : w.medium==='comic' && !w.adult && w.goal==='sell' ? ['hub','booth'] : w.goal === 'reach' && w.medium !== 'game' ? ['site','fantia','fanza'] : ['fanza','fantia'];
  const ids = [...new Set([...preferred, ...channelIds])];
  const all = ids.map(id => candidate(w, id, ext));
  const available = stop ? [] : all.filter(c => !c.blocked);
  const main = available.filter(c => c.purpose === '本編');
  return { stop, main, promo: available.filter(c => c.purpose === '告知'), excluded: all.filter(c => c.blocked) };
}

export function describeWork(w: Work) {
  const name = w.by.trim();
  const headline = (w.medium==='affiliate'?'【広告・PR】':'') + (name ? name + 'の' : '') + (w.medium==='method'?'実践ガイド':media[w.medium]) + '『' + w.title.trim() + '』';
  const body = w.brief.trim();
  const target = {sell:'作品の詳細と購入方法をご確認ください。', fans:'続きは会員向けにお届けします。', reach:'ご感想をお待ちしています。'}[w.goal];
  return { headline, introduction: [headline, body].filter(Boolean).join(' '),
    announcement: [headline, Array.from(body).slice(0, 85).join('') + (Array.from(body).length > 85 ? '…' : ''), target].filter(Boolean).join(' '),
    sample: w.sample.trim() };
}

// Only fields explicitly intended for public copy. Never serialize the job journal or recipient data.
export function prepareCopy(w: Work, id: Channel, ext = 'mp4') {
  const plan = chooseRoutes(w, ext);
  const route = [...plan.main, ...plan.promo].find(row => row.id === id);
  if (!route) throw Error(plan.stop || 'この掲載先を選べません。');
  const text = describeWork(w);
  const files: Record<string, string> = {
    'introduction.txt': text.introduction,
    'announcement.txt': text.announcement,
    'checklist.txt': [channels[id].name + '｜' + route.purpose + 'の準備（未送信）', route.reason, channels[id].url,
      '名義・利用区分・年齢制限・価格・見本の範囲と最新の規約を確認し、公式画面でご自身で登録してください。'].join('\n'),
  };
  if (text.sample && w.medium!=='method') files['sample.txt'] = text.sample;
  if (w.medium==='method') files['introduction.txt'] = files['announcement.txt'] = text.headline;
  return files;
}

export const releaseSteps = ['準備中', '受付', '審査通過', '公開', '取り下げ'] as const;
export type Release = { step: typeof releaseSteps[number]; ref: string; at: string };
export type Stats = { views: number; requests: number; orders: number; refunds: number };
export type Edition = { editor?: Editor; cash?: CreatorCash; work: Work; id: Channel; trail: Release[]; stats?: Stats; };
export function advanceEdition(edition: Edition, step: Release['step'], ref: string, at: string): Edition {
  const prev = edition.trail.at(-1)?.step ?? '準備中';
  if (prev === '取り下げ' || step === '準備中' ||
    (step !== '取り下げ' && (edition.work.paused || releaseSteps.indexOf(prev) + 1 !== releaseSteps.indexOf(step))))
    throw Error('順序と停止状態を確認してください。');
  if (Date.parse(at) < Date.parse(edition.trail.at(-1)?.at ?? at)) throw Error('前の記録より後の時刻を選んでください。');
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(ref) || !Number.isFinite(Date.parse(at))) throw Error('確認用の記号を半角英数字で入力してください。');
  return { ...edition, trail: [...edition.trail, {step, ref, at}] };
}
export function advice(stats: Stats): string {
  if (!Object.values(stats).every(n => Number.isSafeInteger(n) && n >= 0) || stats.refunds > stats.orders)
    throw Error('件数を整数で入力してください。返品数は注文数以下にしてください。');
  if (stats.refunds) return '返品理由と紹介文の食い違いを確認し、追加の告知は保留します。';
  if (stats.requests) return '問い合わせを仕事の候補に移し、予算と納品条件を確認しましょう。';
  if (stats.orders) return '購入につながった内容を残し、同じテーマの続編を一つ試しましょう。';
  return stats.views ? '見られたものの注文はありません。見本の最初の一文を変えて比べましょう。' : '読者に届いたかを確認するため、掲載場所を一つに絞って試しましょう。';
}
