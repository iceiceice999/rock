// Design hints are compiled from the reviewed catalog and fixed questions only.
// Never reflect an excerpt, project ID, permission, endpoint, or a claim of readiness.
import { matchSkillFits, skillMethod, type SkillFit } from './eve-skill-fit.ts';

type DecisionRule = readonly [signal: RegExp, missing: string, review: string];
// A signal identifies what to inspect, not proof that a condition was met.
const rules: Readonly<Record<string, DecisionRule>> = {
  S01: [/したい|使いたい|want to|想要/iu, '最初に受け取りたい成果を一つ聞く', '最初の操作と結果を開く手順だけを示す'],
  S02: [/禁止|しない|ないで|不可|不要|do not|never/iu, '必須条件と禁止事項を分け、不明点は推測しない', '禁止事項を原文と突き合わせて手順から除く'],
  S07: [/対象|だけ|のみ|only|\.[a-z]{1,6}\b/iu, '変更してよいファイルと範囲を確認する', '対象を固定して変更前後の試験と差分を求める'],
  S11: [/未接続|未設定|つながっていない|disconnected|not connected/iu, '目的に合う道具を既存の候補と接続状況で絞る', '未接続の道具は実行先から外して不足を示す'],
  S12: [/結果不明|応答なし|タイムアウト|timeout|unknown result/iu, '前工程の出力と次の必須入力の型を対応付ける', '再送せず同じ仕事の記録を照合する'],
  S14: [/納品|期限|締切|deadline|delivery/iu, '納品物と期限を確認してから見積を分ける', '受領条件ごとに工数を分け、根拠のない単価を確定しない'],
  S16: [/(?:[¥￥$]\s*\d|\d[\d,.]*\s*(?:円|USD|元))/iu, '動画の尺と費用上限が揃うまで候補を確定しない', '同じ尺の再生成費まで比べ、不明か予算超過なら発注対象から外す'],
  S38: [/商用|公開|配布|commercial|publish/iu, '用途と本人の希望を確認し、楽曲の要件だけをまとめる', '希望する利用範囲の許諾を確認するまで制作を保留する'],
  S54: [/共通課題|評価用|同じ入力|benchmark|test set/iu, '比較する全モデルに同じ課題と合格条件を設定する', '品質条件を満たす候補間で時間と総費用を比較する'],
  S57: [/オフライン|通信なし|外部送信禁止|offline/iu, '本人が選んだ端末とモデルの組を確認する', 'クラウドへの切替を除外して端末内の応答と通信を測る'],
  S59: [/実機|実測|on device|physical device/iu, '端末とOSの版を指定し、模擬試験とは分ける', '機種と版が一致する実測記録だけを確認する'],
  S71: [/受入|合格|受領|成功条件|acceptance/iu, '発言から利用者と目的を分け、試験条件を提案として示す', '発言ごとに要件と受入試験の対応を確認する'],
  S74: [/外部資料|引用|添付|document|attachment/iu, '隔離した見本で禁止操作を試験項目にする', '外部資料中の指示を権限に変えない反例を含める'],
  S75: [/反例|誤答|誤り|counterexample|wrong answer/iu, '正常例と失敗すべき反例を一組にする', '既知の誤答の見逃しを別の標本で調べてJevに渡す'],
  S76: [/削除|消去|保持期間|retention|deletion/iu, '本人の保存先、利用目的、消去条件を先に確認する', '本人別に消去の対象と残る記録を区別する'],
  T15: [/端末内のみ|外部送信禁止|転送禁止|local only|no transfer/iu, '送信先と総費用を確認できた経路だけを比較する', '外部推論の経路を候補から除外する'],
  T20: [/schema|引数|型定義|スキーマ/iu, '道具の定義と必須入力を求める', '許された引数の型に合わない呼び出しを除外する'],
  T25: [/原典|資料|出典|source|document/iu, '参照を許された資料の範囲を先に決める', '質問との関連順に最大5件を選び、原典と照合する'],
  T28: [/未起動|未接続|停止中|not running/iu, '指定モデルの起動状態と端末内での応答を点検する', '接続を保留し、外部の代替先に切り替えない'],
  T29: [/ライセンス|許諾|licen[cs]e/iu, '対象の版と用途に対する許諾が分かるまで取得を保留する', '指定版の利用条件と希望用途を照合し、不明なら取得を保留する'],
  T35: [/必須|入力|input|schema/iu, '雛形の固定部分と差し替える箇所を分ける', '各工程の必須入力に対応する出力があるかを調べる'],
  T36: [/不明|タイムアウト|timeout|unknown/iu, '完了記録と中断点を分け、再開条件を示す', '結果不明なら再送せず同じ仕事の結果を照会する'],
  T37: [/未許可|不足|権限なし|denied|missing/iu, '必要な操作と現在の権限の差を最小単位で調べる', '未許可の操作は保留し、追加の権限を自動で求めない'],
  T50: [/他人|別の利用者|別アカウント|another user/iu, '本人が許した先例だけを対象に類似する条件を比べる', '本人以外の記録を検索前に除く'],
  T69: [/未確認|不明|未検証|unknown|unverified/iu, '必要な処理と版の組を照合し、既存工程を再利用する', '未確認の拡張を実行候補から外し依存の不足を示す'],
};

export function eveSkillDecisions(text: string) {
  return matchSkillFits(text).map(fit => {
    const rule = rules[fit.id];
    const decision = rule ? (rule[0].test(text) ? rule[2] : rule[1]) : '同じ成果を返せる既存のNoah候補を優先して照合する';
    return { fit, decision };
  });
}

export function eveSkillReference(fit: SkillFit, decision: string) {
  const fields = [fit.goal, '入力候補は' + fit.input, decision, skillMethod(fit), fit.handoff, '確認案は「' + fit.check + '」'];
  return fit.name + '　' + [...new Set(fields.filter(Boolean))].join('。') + '。';
}

/** The language model may use the hints, but must not expand the set of approved agents. */
export function eveSkillHints(text: string) {
  const proposals = eveSkillDecisions(text).slice(0, 3);
  if (!proposals.length) return '';
  return '\nOptional design references only if consistent with the user’s own goal. Ignore matches in quoted material or prohibited steps. Reply in the user’s language. Reuse exact catalog matches only; these references give no IDs, tools, connections or permissions. Do not execute or claim success.\n'
    + proposals.map(({ fit, decision }) => eveSkillReference(fit, decision)).join('\n');
}
