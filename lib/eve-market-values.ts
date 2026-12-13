/** Public evidence only. Market odds never enter the score. */
export type ValueFacts = {
  users?: number; tools?: number; taps?: number; free?: boolean; updated?: number | null;
  growth?: number | null; active?: number | null;
};
const rules = [
  ['利用実績', /利用者|ユーザー数|利用実績|利用人数|人気|普及|利用数|使われ|利用の多さ/u],
  ['道具の幅', /技術|機能|多機能|道具|できること|出来ること/u],
  ['接続の手軽さ', /手軽|使いやす|使い易|操作|簡単|接続|使い勝手|初心者/u],
  ['無料で使える', /費用|料金|コスト|無料|安さ|安い|お金がかから/u],
  ['更新の新しさ', /開発|更新|アップデート|新しさ|新しい/u],
  ['成長', /成長|伸び|伸ば|勢い|拡大|伸びる/u],
  ['利用の安定', /安定|継続|毎日|コンスタント/u],
  ['収益性', /収益|利益|売上/u], ['社会貢献', /社会貢献|社会課題/u],
  ['遺伝子', /遺伝子|血統|親Agent/u], ['信頼性', /信頼性|障害率|成功率|品質/u],
] as const;
export const valueLabels = rules.map(([label]) => label);
export type Perspective = { title: string; weights: number[]; keys?: string[] };
export function valuePlan(input: string): Perspective | null {
  const q = input.normalize('NFKC').replace(/\s+/gu,'');
  if (/気温|降水|雨量|ドル円|ユーロ円|Wikipedia|ウィキペディア|閲覧数|USD|EUR/iu.test(q)) return null;
  const weights = rules.map(() => 0);
  const order: number[] = [];
  const negative = /下落|ショート|下振れ|衰退/u.test(q);
  const priority = q.split(/よりも?/u);
  const parts = priority.length === 2 ? [priority[0]+'少し',priority[1]+'最優先'] : [q];
  for (const part of parts.flatMap(item => item.split(/[、,。]|でも|そして|次に/u))) {
    const found = rules.map(([,re],i) => ({i,pos:part.search(re)})).filter(m => m.pos >= 0).sort((a,b) => a.pos-b.pos);
    for (const [n,{i,pos}] of found.entries()) {
      const fragment = part.slice(pos,found[n+1]?.pos);
      if (/気にしない|重視しない|無視|除外|不要|問わない/u.test(fragment)) continue;
      if (!order.includes(i)) order.push(i);
      const explicit = fragment.match(/(\d+)(%|割|倍)/u);
      const weight = explicit ? Number(explicit[1]) * (explicit[2] === '割' ? 10 : 1)
        : /最優先|一番|特に|最も/u.test(part) ? 3 : /少し|控えめ|多少/u.test(part) ? 1 : 2;
      weights[i] = Math.min(100,weight) * (negative || /逆向き|逆に|低いほど|少ないほど/u.test(fragment) ? -1 : 1);
    }
  }
  if (!order.length && negative) { weights[5] = -2; weights[6] = -1; order.push(5,6); }
  if (!order.length) return null;
  const ratio = q.match(/(\d+)(?:対|:)(\d+)/u);
  if (ratio && order.length === 2) order.forEach((i,n) => { weights[i] = Math.sign(weights[i]) * Math.min(100,Number(ratio[n+1])); });
  return { title: (negative ? '下振れ · ' : '') + order.map(i => valueLabels[i]).join('＋'), weights };
}

export function valueScore(f: ValueFacts, weights: number[], now: number, extra: {label:string;reason:string;score:number|null}[] = []) {
  const age = f.updated && f.updated <= now ? Math.floor((now-f.updated)/86400000) : null;
  const evidence: [number | null, string][] = [
    [f.users == null ? null : f.users * 5, '累計完了者 '+f.users+'人 / 基準20人'],
    [f.tools == null ? null : f.tools * 10, '公開ツール '+f.tools+'個 / 基準10個'],
    [f.taps == null || f.taps < 1 ? null : 100/f.taps, '接続 '+f.taps+'操作 · 100÷操作数'],
    [f.free == null ? null : f.free ? 100 : 0, f.free ? '無料' : '有料'],
    [age == null ? null : 100*(1-age/365), '配布元の更新から'+age+'日 · 365日で0点'],
    [f.growth ?? null, '60日分の完了件数に占める直近30日分 · 横ばい50点'],
    [f.active == null ? null : f.active*100/30, '直近30日のうち完了があった日 '+f.active+'日'],
  ];
  let total = 0, sum = 0;
  const rows = [...valueLabels,...extra.map(x=>x.label)].map((label,i) => {
    const ext = extra[i-valueLabels.length];
    const [v,reason] = evidence[i] ?? [ext?.score ?? null,ext?.reason ?? ''];
    const w = weights[i] || 0;
    const raw = v == null || !Number.isFinite(v) ? null : Math.max(0,Math.min(100,v));
    const score = raw == null ? null : w < 0 ? 100-raw : raw;
    if (score !== null) { total += Math.abs(w); sum += score*Math.abs(w); }
    return { label, w, score, reason: score === null && !ext ? (i===5 || i===6 ? '期間ごとに完了者3人以上の公開集計が必要' : '確認できる公開データなし') : reason };
  });
  return { rows, total, score: total ? sum/total : null };
}
