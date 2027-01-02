import { blankWork, type Work } from './eve-creator-routing.ts';

import { privateSource } from './eve-creator-clearance.ts';

// The composer uses this before building a cloud/PC conversation. No transcript or
// source document is attached to a creator record, including after a later turn.
export function ideaWork(text: string, explicit = false): Work | null {
  const line = text.trim().normalize('NFKC');
  if (!line || (!explicit && (!/(?:収益化|商品化|売りたい|販売したい|売って|有料記事に|ブログに(?:して|したい)|作品で稼|作品を運用|作品の収入|稼ぎたい|マネタイズ)/u.test(line)
      || !/(?:自作|作品|書いた|漫画|マンガ|小説|ゲーム|動画|記事|研究|気づ|発見|コツ|方程式|アイデア|思考|考え|ブログ|アフィリエイト|紹介報酬|ノウハウ)/u.test(line)
      || /(?:しない|したくない|しないで|やめて|とは[？?]?|について教えて)[。！!？?]*$/u.test(line)))) return null;
  const work = blankWork();
  if (privateSource.test(line) || /方程式|公式|ノウハウ/.test(line))
    return { ...work, medium:'method', title:'', brief:'' };
  const medium = /アフィリエイト|紹介報酬/.test(line) ? 'affiliate' : /ゲーム/.test(line) ? 'game'
    : /漫画|マンガ/.test(line) ? 'comic' : /動画/.test(line) ? 'film' : /小説/.test(line) ? 'novel' : 'article';
  // Use one expressly shared idea, never the preceding conversation.
  const phrase = line.replace(/(?:これを|これで|という(?:考え|気づき|思考)を|を)?(?:有料記事に|ブログに|収益化|商品化|販売|売りたい|マネタイズ)(?:してほしい|してください|したい|して|する|したいです|ください)?[。！!\s]*$/u,'').trim();
  const topic = line.match(/[「『]([^」』\n]{1,600})[」』]/u)?.[1] ?? (explicit ? line : phrase!==line ? phrase : '');
  const safe = /@|https?:|(?:\d[ -]?){9}|パスワード|トークン|住所|電話|氏名|メール|APIキー/iu.test(topic) ? '' : topic;
  return {...work, medium, title:safe.split(/[。！!？?\n]/u)[0].slice(0,60), brief:medium==='article' || medium==='affiliate' ? safe.slice(0,600) : '',
    goal:/連載|定期購読|月額|会員向け/.test(line)?'fans':'sell', adult:/成人向け|18禁|エロ|R-?18/i.test(line),
    gameBuild:medium==='game'?'other':work.gameBuild};
}
