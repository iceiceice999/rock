import { orderEveBuildCandidates } from '../../../../../lib/eve-build-model-select.ts';
import { totalmem } from 'node:os';

const EDIT = /変えて|直して|足して|追加|変更|大きく|小さく|修正/;
/** 直前の成果を直す依頼か。新しく作る依頼と、方法の質問は含めない。 */
export function editing(text) {
  const t = text.normalize('NFKC').toLowerCase().trim();
  return EDIT.test(t) && !/作って|つくって|作り方|直し方|方法|とは|教えて|どうやって|アドバイス/.test(t);
}

/** previous は直前の成果。HTML の文字列か、種類（kind）を持つ記録。 */
export function intent(text, previous) {
  const t = text.normalize('NFKC').toLowerCase().trim();
  if (/翻訳|訳して|英語に|日本語に|translate/.test(t)) return 'translate';
  if (previous?.kind === 'agent' && editing(t)) return 'agent-edit';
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
