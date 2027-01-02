import { noahNextUtcDay } from './noah-allowance.ts';
import { NOAH_FREE_CLOUD_LIMITS } from './noah-cloud-contract.ts';
import type { TelegramUsage } from './eve-telegram-consult.ts';

export const telegramSettings = 'https://avoado.si/noah/engineering#eve-telegram';
export const telegramHelp = [
  '通常はEveの無料クラウド枠で1通ずつお答えします。',
  '/local 質問　自分の端末で相談。連携したブラウザで応答をオンにし、タブを開いたままにしてください。\n' + telegramSettings,
  '/local だけ送ると、この相談を端末に切り替えます。相談の期限が切れると通常に戻ります。',
  '/cloud　今の会話を引き継がず、クラウドで新しい相談を開始',
  '/pool　公開できるCSVや出典を、みんなの計算で整理する方法',
  '分けて書くときは /batch から。「まとめて相談」を押すまでAIは使いません。取り消しは /cancel です。',
  '案内を比べるときは2件転送するか、1件ずつ「/add 本文」と送ってください。資料の追加と原文の確認には枠を使いません。',
  '/usage  今日の枠を確認',
  '/last  保存した返事を読み直す',
  '/new  新しい相談を始める',
  '前の相談に戻るには、Eveの返事に返信してください。相談の続きは開始から最長24時間です。',
  '/stop  連携を解除し、Eve側のDMの記録を消す',
].join('\n');

export const telegramCompare = 'この2件の違いを、時間・場所・費用・参加条件・持ち物に沿って比べて。どちらの記載かわかるように。記載がないことや当日の空きは不明とし、選択は私に残して。';
export const telegramDraft = (n: number) => `資料${n}の相手にそのまま送れる問い合わせの下書き。前置きなしで、本文だけを2文で書いて。これまでに伝えた希望を反映し、資料に沿って条件を具体的に質問して。送信や申込みはしないで。`;

// Only strip standalone labels. A short question, or one ending with 。, may be the whole draft.
const lead = /^(?:(?:はい|承知しました|かしこまりました|わかりました|了解しました)[、。！\s]*)?(?:(?:以下|こちら|下記)(?:が|は|の|に)?\s*)?(?:そのまま送れる)?(?:お?問(?:い)?合わせ(?:の|用の|文(?:の)?)?)?(?:下書き|文案|例文|本文|文面|ドラフト|通り|とおり|こちら|下記|以下|こちらになります)?(?:は(?:こちら|以下|下記))?(?:です|となります|になります)?[\s。！!：:・*【】#\-—]*$/u;
const englishLead = /^(?:here(?:'s| is) (?:your |a )?)?(?:draft|draft message|sample message)[:.!\s]*$/iu;
export function telegramAnswer(text: string, question: string) {
  if (question !== telegramDraft(1) && question !== telegramDraft(2)) return text;
  const lines = text.trim().split(/\r?\n/u);
  const body = lines.findIndex(line => {
    const title = line.trim().replace(/^[*【#\s]+|[*】\s]+$/gu, '');
    return title.length > 100 || (!lead.test(title) && !englishLead.test(title));
  });
  if (body >= 0) return lines.slice(body).join('\n').trim();
  return '本文が返らなかったため、代わりに使える定型文を載せます。\n\nご案内を拝見し、参加を検討しています。今から参加できるか、費用と当日の持ち物もあわせて教えていただけますか。';
}

export function telegramOriginals(sources: string[]) {
  // Two complete 1,800-character sources fit in one Telegram message. Preserve exceptions and footnotes.
  return ['原文を見比べる（AIの利用なし）', ...sources.map((s, i) => `【${i + 1}件目】\n${s}`)].join('\n\n');
}

export function telegramClock(time: number) {
  const date = new Date(time + 9 * 3_600_000);
  return `${date.getUTCMonth() + 1}月${date.getUTCDate()}日 ${date.getUTCHours()}:${String(date.getUTCMinutes()).padStart(2, '0')}（日本時間）`;
}

const number = (value: number) => value.toLocaleString('ja-JP');
export function telegramUsageText(usage: TelegramUsage | null) {
  if (!usage) return '今は利用量を確認できません。/usage で再確認できます。この操作でAIの枠は使いません。';
  const { used, limit } = usage;
  const left = Math.max(0, limit - used);
  const reserve = NOAH_FREE_CLOUD_LIMITS.jobNeurons;
  return [
    '今日のEveの無料クラウド枠（WebとTelegramで共通）',
    `使用済み ${number(used)} / ${number(limit)} ニューロン\n残り ${number(left)} ニューロン`,
    `受付時に1件分として${number(reserve)}を一時的に確保します。`,
    left < reserve ? '今は1件分を確保できません。' : '同時に進めている仕事や全体の混雑、件数の上限によっては、受付を待つ場合があります。',
    '日別枠は毎朝9時（日本時間）に更新されます。/usage と /last では枠を使いません。端末で相談するには /local を送ってください。',
  ].join('\n\n');
}

export function telegramRejection(kind: 'owner' | 'global' | 'busy', question: string, now: number, expires: number) {
  const busy = kind === 'busy';
  const notice = busy ? '今は新しい相談を受け付けられません。'
    : kind === 'owner' ? 'あなたの無料枠から、この相談に必要な分を確保できませんでした。残りは /usage で確認できます。'
    : 'Eve全体の無料枠から、この相談に必要な分を確保できませんでした。';
  const reset = noahNextUtcDay(now);
  const short = Array.from(question);
  const preview = short.length > 180 ? short.slice(0, 180).join('') + '…' : question;
  const timing = !busy && reset >= expires
    ? '次の更新より先に相談の期限が来るため、更新後は質問と資料を送り直してください。'
    : '自動では送りません。再開するには「もう一度相談」を押してください。';
  return [notice, busy ? '' : `日別枠の更新は${telegramClock(reset)}です。`,
    `保留中の質問\n${preview}`, `有効期限は${telegramClock(expires)}です。${timing}`,
    'この質問を自分の端末で続けるには /local を送ってください。'].filter(Boolean).join('\n\n');
}
