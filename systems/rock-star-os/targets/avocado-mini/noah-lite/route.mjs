import { orderEveBuildCandidates } from '../../../../../lib/eve-build-model-select.ts';
import { totalmem } from 'node:os';

export function intent(text, previous) {
  const t = text.normalize('NFKC').toLowerCase().trim();
  if (/(?:agent|エージェント|(?<!関)係)\s*(?:を\s*)?(?:作って|つくって)/u.test(t)) return 'agent';
  if (/翻訳|訳して|英語に|日本語に|translate/.test(t)) return 'translate';
  if (/要約|まとめて|説明して|方法を|とは|教えて|どうやって|アドバイス/.test(t)) return 'answer';
  if (/コード|アプリ|プログラム|html|サイト|ページ|ゲーム|ボタン|カウンタ|タイマー/.test(t)) return 'code';
  if (/画像|イラスト|写真|絵を|描いて|描け|描画|風景画|壁紙|image|draw|えをかいて/.test(t)) return 'image';
  if (/検索|調べて|動画|音楽|メールを送/.test(t)) return 'unsupported';
  if (previous && /変えて|直して|追加|変更|大きく|小さく|修正/.test(t)) return 'code';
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
