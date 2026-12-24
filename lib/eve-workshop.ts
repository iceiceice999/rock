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
