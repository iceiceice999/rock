import type { EveCase } from './eve-case';

/** 自分の試作を検査する。見出しと空白を除いた本文で計測し、概数や不明な条件は合格と呼ばない。 */
export function eveArticleReview(c: EveCase, source: string) {
  const lines = source.split(/\r\n?|\n/u).map(s => s.trim()).filter(s => s && !/^#{1,6}\s/u.test(s));
  const body = lines.join('\n');
  const chars = Array.from(body.replace(/\s/gu, '')).length;
  const checks = c.wanted.size.map(({ kind, count }) => {
    const length = kind.endsWith('Chars') ? chars : lines.length;
    const min = kind.startsWith('min');
    return { label: count + (kind.endsWith('Chars') ? '字' : '行') + (min ? '以上' : '以内'), ok: min ? length >= count : length <= count };
  });
  for (const word of c.acceptance.words) checks.push({ label: '「' + word + '」を含む', ok: body.includes(word) });
  return { chars, lines: lines.length, checks };
}

type Step = { action: string; result: string };
type Sheet = { steps: Step[]; issue: string };
/** 操作と結果を対にした行だけを使う。未記入の記入例を除外し、行を黙って切り捨てない。 */
export function eveArticleSteps(source: string): Sheet {
  const steps: Step[] = [];
  for (const line of source.split(/\r\n?|\n/u)) {
    if (!/[｜|]/u.test(line)) continue;
    const [left, right, extra] = line.split(/[｜|]/u).map(s => s.trim());
    if (/^[①-⑧]?\s*[（(]\s*[）)]/u.test(left) && /^[（(]\s*[）)]/u.test(right)) continue;
    const prefix = /^([①-⑧]|[1-9][.、)）])\s*/u.exec(left);
    const action = left.slice(prefix?.[0].length ?? 0).trim();
    if (!action || !right || extra !== undefined || /[（(]\s*[）)]/u.test(action + right))
      return { steps: [], issue: '各行を「操作｜見える言葉」の形で埋めてください。' };
    if (prefix && Number(prefix[1][0].normalize('NFKC')) !== steps.length + 1)
      return { steps: [], issue: '手順の番号は1から順番に並べてください。' };
    if (steps.length >= 6 || Array.from(action).length > 26 || Array.from(right).length > 26)
      return { steps: [], issue: '一枚に6手順までです。左右それぞれ26文字以内にまとめてください。' };
    steps.push({ action, result: right });
  }
  return { steps, issue: steps.length ? '' : '操作と見える言葉を「｜」で分けて1行ずつ書くと、手順書も作れます。' };
}
const escapeText = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
/** 外部通信・スクリプト・画像なし。印刷時は2枚目を再利用できる記入用紙にする。 */
export function eveArticleSheet(title: string, source: string): string | null {
  const { steps, issue } = eveArticleSteps(source);
  if (issue || !title.trim() || Array.from(title).length > 32) return null;
  const heading = escapeText(title.trim());
  const page = (blank: boolean) => `<section><header><b>操作メモ</b><span>${blank ? '記入用' : '確認用'}　／　0${blank ? 2 : 1}</span></header>
<h1>${blank ? '調べたいこと' : heading}</h1>
<p>${blank ? '終わりの合図　_______________________' : '最後に ' + escapeText(steps.at(-1)!.result) + ' が見えたら完了です。'}</p>
<div class="labels"><b>順</b><b>すること</b><b>見えたら次へ</b></div>
${(blank ? Array.from({ length: 6 }, () => ({ action: '', result: '' })) : steps).map((step, i) =>
    `<div class="step"><b>${i + 1}</b><span>${escapeText(step.action)}</span><span>${escapeText(step.result)}</span></div>`).join('')}
<footer>違う画面が出たら、そこで止めましょう。<br>最後に合っていた番号を伝えてください。</footer></section>`;
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${heading}</title>
<style>*{box-sizing:border-box}body{margin:0;background:#e8eee9;color:#143930;font:18px/1.55 system-ui,sans-serif}section{max-width:780px;margin:22px auto;background:white;padding:5%;overflow-wrap:anywhere}header{display:flex;justify-content:space-between;font-size:15px;letter-spacing:.08em;color:#216752}h1{line-height:1.36;font-size:1.55em;margin:.8em 0 .4em}p{margin:0 0 1.5em}div{display:grid;grid-template-columns:2em 1fr 1fr;align-items:center;gap:.7em;border-bottom:1px solid #b2c7bc;padding:.55em 0}.labels{font-size:.92em;border-top:2px solid #216752;color:#216752}.step{min-height:4.6em}.step b{background:#165744;color:white;border-radius:50%;text-align:center;line-height:2;print-color-adjust:exact}footer{border-left:4px solid #bd622a;padding-left:.9em;margin-top:1.5em;font-size:.95em}
@media screen and (max-width:520px){body{font-size:17px}section{margin:0 auto 12px;padding:24px 16px}.labels{display:none}div{grid-template-columns:2em 1fr;gap:6px 14px}.step b{grid-row:1/3}.step span+span:before{content:'確認　';font-weight:bold;color:#216752}}
@page{size:A4;margin:16mm}@media print{body{background:white;font-size:12pt}section{margin:0;padding:0}section+section{break-before:page}.step{min-height:24mm;break-inside:avoid}.step b{background:white;color:#165744;border:1px solid}}</style><body>${page(false)}${page(true)}</body></html>`;
}
