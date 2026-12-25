import { compileTeam } from './eve-team.ts';
import { detectSensitiveData, redactSensitiveData } from '../toolkits/spider-guard/detector.mjs';

// Each plan remains a normal Eve 2 program. The UI cannot approve or run its own plan.
type Step = [name:string, inputs:string, work:string, check:string, required:string];
export const plans = {
  article: {
    label: '手順記事を作る',
    example: '初めて議事録を書く人に、決まったことを一行で残す方法を伝えたい。',
    steps: [
      ['企画','依頼','読者が一度に解く課題を一つに絞り、前提と狙いを分ける','読者と達成できることが明確','読者'],
      ['根拠','依頼','確認できる事実を抽出し、推測と分ける。資料が足りない箇所は未確認と記す','依頼の外の情報を捏造しない','事実'],
      ['原稿','依頼,企画,根拠','無料で読める導入と実行手順を書き、架空の例を明示する','ひとつの作業を再現できる','手順'],
      ['校正','依頼,根拠,原稿','原稿を校正し、根拠のない断定を除いた本文と確認点を返す','本人の確認が必要な点が分かる','確認'],
      ['図解','依頼,校正','手順を一枚の図で伝える構成と代替テキストを提案する','文字だけでも内容が伝わる','代替'],
      ['振り返り','依頼,企画,校正','公開前の権利確認、次に読者が困る点、月次の見直し指標を提案する。投稿はしない','売上や読者の反応を創作しない','指標'],
    ],
  },
  decision: {
    label: '判断の根拠を確かめる',
    example: '会議の記録を自動で要約したい。今は毎回20分を使い、原本は端末から出せない。',
    steps: [
      ['分解','依頼','変えられない事実を抽出し、外せる仮定と分ける','根拠の有無を区別できる','仮定'],
      ['比較','依頼,分解','前提から作り直した案と現状維持を同じ費用と時間の軸で比較する','未計測の値を断定しない','時間'],
      ['波及','依頼,比較','直後の効果と後から出る負担、他の人への影響を時系列で考える','利益と負担の両方が分かる','影響'],
      ['反証','依頼,分解,比較','失敗を示す観測、見落とした費用、元に戻す条件を提案する','反対の結論になる条件が具体的','条件'],
      ['試行','依頼,比較,波及,反証','最小の試行と中止条件、後日比較する記録を設計する','外部で実行せず、判断を本人に戻す','中止'],
    ],
  },
  study: {
    label: '学習と復習を組む',
    example: 'Pythonの入門者が、週3時間で、手元の集計表を読んで合計を出せるようになる。',
    steps: [
      ['診断','依頼','目標を小さな技能に分け、最初に自力で答える問題を一つ作る','最初から解答を見せない','問題'],
      ['練習','依頼,診断','苦手な箇所だけを練習できる課題とヒントを用意する','実在の顧客情報を使わない','ヒント'],
      ['解説','依頼,診断,練習','自分の言葉で説明できるかを確かめる模範解答と採点基準を作る','受講や資格取得の判定を代行しない','基準'],
      ['復習','依頼,練習,解説','翌日と一週間後に異なる例で再現する計画を作る','誤答を次の練習へ反映できる','復習'],
    ],
  },
} satisfies Record<string, {label:string; example:string; steps:Step[]}>;

export type PlanKey = keyof typeof plans;

export function protectDraft(text:string) {
  // Preserve UTF-16 offsets so masking never rewrites the rest of the original.
  const plain = text.replace(/[！-～]/gu,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0))
    .replace(/(\d)\((\d{1,4})\)(?=\d)/gu,'$1-$2-');
  const findings = detectSensitiveData(text);
  if (plain !== text) {
    const seen = new Set(findings.map(f=>f.start + '-' + f.end));
    findings.push(...detectSensitiveData(plain).filter(f=>!seen.has(f.start + '-' + f.end)));
  }
  return { count: findings.length, masked: redactSensitiveData(text, findings) };
}

export function workshopProgram(kind: PlanKey, request:string, feedback = '') {
  if (!Object.hasOwn(plans, kind) || !request.trim()) throw Error('目標を入力してください。');
  const clean = (value:string)=>value.trim().replace(/\s+/gu,' ');
  const main = clean(request), note = clean(feedback);
  const goal = note ? main + '　前回の修正点　' + note : main;
  if (goal.length > 1200 || /\p{Cc}/u.test(goal)) throw Error('目標と修正点を合わせて1,200文字以内にしてください。');
  if ([request,feedback,main,note,goal].some(t=>protectDraft(t).count)) {
    throw Error('個人情報や秘密の候補を伏せてください。');
  }
  const steps = plans[kind].steps;
  const names = steps.map(([name])=>name);
  const source = [
    'eve 2', 'agent {', '  goal ' + JSON.stringify(goal), '  budget ' + (steps.length*2+1),
    ...steps.map(([name,inputs,work,check,word])=>[
      '  spawn ' + name + ' = think(' + inputs + ') {', '    role "' + name + '"',
      '    for ' + JSON.stringify(work), '    expect ' + JSON.stringify(check),
      '    contains ' + JSON.stringify(word), '    tries 2', '  }',
    ].join('\n')),
    '  spawn 成果 = bundle(' + names.join(',') + ') {', '    role "取りまとめ"',
    '    for "担当ごとに内容をまとめる"', '    expect "全員の原文を本人が確認できる"',
    ...names.map(name=>'    carries ' + name), '    tries 1', '  }', '  return 成果','}', '',
  ].join('\n');
  return { source, team: compileTeam(source) };
}

export type VoiceLine = { chapter:string; speaker:string; text:string };
export function chapterLines(input:string):VoiceLine[] {
  if (input.length > 50000) throw Error('1回に5万文字まで読み込めます。');
  const lines:VoiceLine[] = [];
  let chapter = '本文';
  for (const row of input.split(/\r\n?|\n/u)) {
    const heading = /^#{1,3}\s+(.+)/u.exec(row.trim());
    if (heading) { chapter = heading[1]; continue; }
    const line = row.trim();
    if (!line) continue;
    const part = /^([\p{L}\p{N}・ー_ ]{1,24})(?:：|:\s+)(.+)$/u.exec(line);
    const speaker = part?.[1].trim() || '語り';
    for (const sentence of (part?.[2] ?? line).split(/(?<=[。！？!?])/u)) {
      for (const piece of sentence.match(/[\s\S]{1,120}/gu) ?? []) {
        if (piece.trim()) lines.push({chapter, speaker, text:piece.trim()});
        if (lines.length > 2000) throw Error('章を分けて2,000文以内にしてください。');
      }
    }
  }
  return lines;
}

// 無料枠を比べる表（R-company-credits-02。列と「未確認」は R-company-credits-03）。読むだけで、ここから候補の会社へはつながない。
// カードの要否と「一覧の調査日」は外部の一覧の値を読む。confirmed は公式のページで確かめた日で、一覧の調査日とは別の物。
// 公式のページで確かめた記録がある提供元だけを書く。無い提供元は書かず、画面で「未確認」と出す。
export type FreeTierRecord = { limit:string | null; until:string | null; page:string | null; confirmed:string | null };
export const freeTierRecords: Readonly<Record<string, FreeTierRecord>> = {
  // 出どころ: docs/noah/pass-cabin-ark-20261213.md（量）と docs/noah/standing-agent-20261213.md（確かめた日）。
  // 「アカウント全体で共有」は lib/noah-cloud-contract.ts の NOAH_FREE_CLOUD_LIMITS の注記。
  'cloudflare-workers-ai': {
    limit:'1日 10,000 neuron（アカウント全体で共有）', until:null,
    page:'https://developers.cloudflare.com/workers-ai/platform/pricing/', confirmed:'2026-12-13',
  },
};
/** 外部の一覧に無い物。一覧は固定した版から作り直すので、そこへは足さずここに書く。カードの要否は null が未確認。 */
export const unlistedFreeTiers:ReadonlyArray<{provider:string;model:string;card:boolean | null;flags:string[]}> = [
  { provider:'Anthropic', model:'Claude Duet', card:null, flags:[] },
];
/** 確かめた日から見直すまでの日数。30 は候補の値で、本人の決定ではない。 */
export const FREE_TIER_REVIEW_DAYS = 30;
export type FreeTierState = '未確認' | '見直しが要る' | '確認済み';

function dayNumber(value:string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = new Date(value+'T00:00:00Z');
  // 2026-02-30 のような無い日付は、別の日に読み替えずに断る。
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0,10) !== value ? null : at.getTime()/86_400_000;
}
/** today は YYYY-MM-DD。公式のページ（https:// だけ）か確かめた日が無い行、読めない日付、未来の日付は「未確認」。 */
export function freeTierState({page,confirmed}:Pick<FreeTierRecord,'page'|'confirmed'>, today:string):FreeTierState {
  const checked = dayNumber(confirmed), now = dayNumber(today);
  if (!page?.startsWith('https://') || checked === null || now === null || checked > now) return '未確認';
  return now-checked > FREE_TIER_REVIEW_DAYS ? '見直しが要る' : '確認済み';
}
/** 表の 1 行。提供元・使える物・上限・期限・カードが要るか・公式のページ・確かめた日の 7 つを、必ず返す。 */
export function freeTierRow(route:{provider:string;model:string;card:boolean | null;flags:string[]}, today:string,
  records:Readonly<Record<string, FreeTierRecord>> = freeTierRecords) {
  const record = Object.hasOwn(records,route.provider) ? records[route.provider] : null;
  const page = record?.page?.startsWith('https://') ? record.page : null, confirmed = record?.confirmed ?? null;
  const state = freeTierState({page,confirmed},today);
  // 確かめた範囲だけを札に書く。上限も期限も記録が無ければ、確かめた事にしない。
  const scope = [record?.limit && '上限',record?.until && '期限'].filter(Boolean).join('と');
  return {
    provider:route.provider, model:route.model,
    limit:record?.limit ?? '未確認',
    until:record?.until ?? (route.flags.includes('limited-time') ? '期間限定（終わる日は未確認）' : '未確認'),
    card:route.card===null ? '未確認' : (route.card ? '必要' : '不要')+'（外部の一覧）',
    page, confirmed, state:scope ? state : '未確認' as const,
    label:!scope ? '未確認' : state==='確認済み' ? scope+'は公式のページで確認済み' : state,
  };
}
