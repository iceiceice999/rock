import { eveLocalStore, type EveLocalChat } from './eve-chat-local.ts';
export { EVE_SUPPORT_CHANGED } from './eve-chat-local.ts';

export type SupportMoment = 'past' | 'now' | 'plan';
export type ActivityCue =
  | 'film'
  | 'short'
  | 'feature'
  | 'over15'
  | 'public'
  | 'tokyo'
  | 'ongoing'
  | 'finished'
  | 'commission'
  | 'study'
  | 'equipment'
  | 'us'
  | 'startup'
  | 'housing'
  | 'jp'
  | 'food'
  | 'mit'
  | 'doc';
export type SupportSignal = {
  id: string;
  source: 'eve' | 'device';
  label: string;
  moment: SupportMoment;
  cues: ActivityCue[];
};

type ActivityItem = {
  id: string;
  source: 'eve' | 'device';
  title: string;
  text: string;
};

const MAX_ACTIVITY_TEXT = 12_000;
const MAX_LABEL_LENGTH = 64;
const cueRules: readonly [ActivityCue, RegExp][] = [
  ['film', /短編映画|映像作品|映画制作|映画製作|自主映画|(?:撮った|作った|つくった|完成した)映画|(?:映画|短編)(?:を|が)?(?:作|つく|撮|完成|上映|公開|編集中)|記録映画|脚本|映画祭|ドキュメンタリー|映像制作|撮影計画|自主制作映画|ショートフィルム|\bshort[ -]film\b|\bfilm\b|\bmovie\b|film festival|film project|documentary|screenplay|post[ -.]production|film budget/i],
  ['short', /短編映画|短編(?:を|が)?(?:撮|上映)|ショートフィルム|\bshort[ -]film\b/i],
  ['feature', /長編(?:映画|ドキュメンタリー|記録映画)|feature[ -](?:length|film|documentary)/i],
  ['public', /上映|展示会|個展|劇場公開|映画祭|一般公開|公開上映|公開予定|screening|premiere|release|film festival|exhibition/i],
  ['tokyo', /東京|渋谷|表参道|新宿|六本木|東京都|\btokyo\b|\bshibuya\b|\bshinjuku\b/i],
  ['ongoing', /準備中|企画中|制作中|編集中|撮影中|次回作|次の作品|新作|企画書|見積|応募する|upcoming|in progress|planning|my next|next (?:film|project)|pitch deck|proposal|will (?:shoot|make)|want to|(?:映画|映像|作品|撮影|制作|上映|公開|展示|事業|出願|研究|機材|企画).{0,15}(?:予定|計画|したい|つもり)/i],
  ['finished', /作った映画|撮った映画|I (?:made|directed|shot) (?:my |a )(?:short )?(?:film|movie)|(?:映画|短編)(?:を|が)?(?:作った|つくった|撮り終えた|完成)|完成済|完成した|納品済|納品した|公開済|上映済|公開した|完成版|完成作品|final[ _-]?(?:cut|master)|finished|delivered|completed|premiered|released/i],
  ['commission', /受注|請求書|有償案件|制作依頼|受託制作|仕事を受け|依頼を受け|有料で|売上(?:が|を)|販売実績|取引先|業務委託|納品書|invoice|paid commission|client work|freelance|purchase order/i],
  ['study', /大学院|進学|留学|奨学金|出願料|大学入試|出願準備|大学出願|大学への出願|入学金|授業料|MIT.{0,12}(?:出願|受験)|applying to MIT|apply to MIT|scholarship|tuition|application fee|graduate school|college application/i],
  ['equipment', /機材|カメラレンタル|スタジオ予約|機器購入|equipment|camera rental|gear rental|studio booking/i],
  ['us', /米国|北米|アメリカ|カリフォルニア|ロサンゼルス|(?<![A-Za-z])(?:US|U\.S\.|USA|America|American|america|american|California|california|Los Angeles|los angeles)(?![A-Za-z])/u],
  ['startup', /創業|起業|開業|法人化|個人事業|事業を始|startup|founder|small business|incorporat(?:e|ion)|launch(?:ing)? a business/i],
  ['jp', /日本国内|日本で|国内の|日本在住|日本の|\bJapan\b|大阪|神奈川|福岡|京都府|埼玉|北海道|住居確保給付金|JASSO/i],
  ['food', /food stamps|food assistance|\bSNAP benefits|食料援助|食費.{0,10}(?:足りない|支援|援助)|help (?:paying )?(?:with |for )?(?:my )?groceries/i],
  ['mit', /マサチューセッツ工科大学|\bMIT\b|Massachusetts Institute of Technology/u],
  ['housing', /(?:家賃|賃料|住まい|住居費).{0,22}(?:払え|支払え|滞納|困|補助|援助|支援|相談)|住居確保給付金|(?:can't|cannot|unable to|help (?:me |with )?|trouble |struggling (?:to )?)(?:afford |pay(?:ing)? )?(?:my )?rent\b|rental assistance/i],
  ['doc', /ドキュメンタリー|記録映画|documentary/i],
];

function compact(value: unknown, max: number) {
  const text = typeof value === 'string' ? value.normalize('NFKC').replace(/\s+/gu, ' ').trim() : '';
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
}

function compactTail(value: string, max: number) {
  const text = value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (text.length <= max) return text;
  return '…' + text.slice(-(max - 1)).trimStart();
}

function textFor(item: ActivityItem) {
  // Filename separators should behave like spaces. Never decode a media file.
  const title = item.source === 'device' ? item.title.replace(/[_.-]+/gu, ' ') : item.title;
  return compact(`${title} ${item.text}`, MAX_ACTIVITY_TEXT).normalize('NFKC');
}

function momentFor(cues: readonly ActivityCue[]): SupportMoment {
  // A completed earlier work that is also being used for a next project is a
  // plan for the next step. Otherwise, explicit future language wins over a
  // past completion, and a completed-only item stays in the past.
  if (cues.includes('ongoing')) return 'plan';
  if (cues.includes('finished')) return 'past';
  return 'now';
}

/** Turn bounded, owner-approved activity text into passive support cues. */
export function activitySignals(items: ActivityItem[]): SupportSignal[] {
  const byKey = new Map<string, SupportSignal>();
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
    if (item.source !== 'eve' && item.source !== 'device') continue;
    const label = compact(item.title, MAX_LABEL_LENGTH) || (item.source === 'eve' ? 'Eveの相談' : '端末の活動');
    const text = textFor({ ...item, title: label });
    const cues = cueRules.filter(([, pattern]) => pattern.test(text)).map(([cue]) => cue);
    // Only a running time tied to the work counts. A meeting length or a timestamp is not a film length.
    const duration = /(?:^|[^0-9])(\d{1,3})\s*(?:分(?:間)?の(?:短編)?映画|[- ]?min(?:ute)?s?[- ]+(?:short )?(?:film|movie)\b)/iu.exec(text);
    if (duration && cues.includes('film')) {
      const minutes = Number(duration[1]);
      if (minutes > 15) cues.push('over15');
      else if (minutes > 0 && !cues.includes('short')) cues.push('short');
    }
    if (!cues.length) continue;
    const key = `${item.source}:${item.id}`;
    const old = byKey.get(key);
    const merged = old ? [...new Set([...old.cues, ...cues])] : cues;
    byKey.set(key, {
      id: item.id,
      source: item.source,
      label: old?.label ?? label,
      moment: momentFor(merged),
      cues: merged,
    });
  }
  return [...byKey.values()];
}

function chatActivity(chat: EveLocalChat): ActivityItem[] {
  const userTurns = chat.messages
    .filter(message => message.role === 'user')
    .map(message => compact(message.content, 3_000))
    .filter(Boolean);
  // A persisted plan name is the only assistant metadata retained here. Do
  // not include assistant replies, draft text, summaries, or acceptance prose.
  const planNames = chat.messages
    .filter(message => message.role === 'assistant' && message.plan?.name)
    .map(message => compact(message.plan?.name, 240))
    .filter(Boolean);
  const text = compactTail([...userTurns, ...planNames].join('\n'), MAX_ACTIVITY_TEXT);
  const label = compact(chat.title, MAX_LABEL_LENGTH) || compact(planNames.at(-1) || userTurns.at(-1), MAX_LABEL_LENGTH);
  return [{ id: chat.id, source: 'eve', title: label, text }];
}

/** Read only this owner's local Eve chats; no network, assistant prose, or draft is included. */
export async function readEveSupport(owner: string): Promise<SupportSignal[]> {
  if (typeof owner !== 'string' || !owner.trim()) return [];
  if (typeof indexedDB === 'undefined') throw new Error('Local history unavailable');
  const items = await eveLocalStore().listOwner(owner, chatActivity);
  return activitySignals(items);
}
