import { orderEveBuildCandidates } from '../../../../../lib/eve-build-model-select.ts';
import { totalmem } from 'node:os';

const EDIT = /変えて|直して|足して|追加|変更|大きく|小さく|修正/;
const MADE = '(?!くれた|くれて|くださった|下さった|もらった|いただいた|頂いた|ある|あった|おいた|いた(?!だ))';
const MAKE = new RegExp('(?:作って|つくって)' + MADE);
const MAKE_AGENT = new RegExp('(?:agent|エージェント|(?<!関)係)\\s*(?:を\\s*)?(?:作って|つくって)' + MADE, 'u');
const COMMAND = /(?:直して|足して|変えて|(?:追加|変更|修正|大きく|小さく|短く|長く)して)(?:ください|下さい|(?:くれ|もらえ|いただけ)(?:る|ない|ます|ません)?か?|(?:ほしい|欲しい)(?:です)?)?[ねよ]?[\s、。!?]*(?:お願い(?:します)?[\s、。!]*)?$/;
/** 新しく作る依頼か。「作ってくれたのを」のように、できた物を指す言い方は含めない。 */
export const making = text => MAKE.test(text.normalize('NFKC'));
/** 直前の Agent を直す依頼か。文の終わりが直しの命令の時だけ。「英語に直して」は翻訳の依頼。 */
export function editing(text) {
  const t = text.normalize('NFKC').trim();
  return COMMAND.test(t) && !MAKE.test(t) && !/(?:描いて|書いて|まとめて)[\s、。]|(?:英語|日本語)に(?:直|変え|変更|修正)して/.test(t);
}

/** previous は直前の成果。HTML の文字列か、種類（kind）を持つ記録。 */
export function intent(text, previous) {
  if (previous?.kind === 'agent' && editing(text)) return 'agent-edit';
  const t = text.normalize('NFKC').toLowerCase().trim();
  if (MAKE_AGENT.test(t)) return 'agent';
  if (/翻訳|訳して|英語に|日本語に|translate/.test(t)) return 'translate';
  if (/要約|まとめて|説明して|方法を|とは|教えて|どうやって|アドバイス/.test(t)) return 'answer';
  if (/コード|アプリ|プログラム|html|サイト|ページ|ゲーム|ボタン|カウンタ|タイマー/.test(t)) return 'code';
  if (/画像|イラスト|写真|絵を|描いて|描け|描画|風景画|壁紙|image|draw|えをかいて/.test(t)) return 'image';
  if (/検索|調べて|動画|音楽|メールを送/.test(t)) return 'unsupported';
  if (previous && previous.kind !== 'agent' && EDIT.test(t)) return 'code';
  return 'answer';
}

export function ranked(models, task) {
  const workload = { image:'extract', translate:'extract', answer:'synthesize', code:'plan' }[task];
  if (!workload) return [];
  return orderEveBuildCandidates({
    place:'device', workload, smallestFirst: task === 'code',
    profile:{compute:{ maxModelBytes: Math.floor(totalmem()/4) }},
    candidates:models.map(m => ({id:m.name, digest:m.digest?.replace(/^sha256:/,''), bytes:m.size}))
  });
}
