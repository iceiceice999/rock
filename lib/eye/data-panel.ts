/**
 * Eye の「データ」の欄（R-noah-eye-14・W-noah-eye-7）。台帳（lib/noah-data-inventory.ts）の行を並べる。
 * 行はサーバーから受け取る。運営者でない人には 404 が返るので、台帳の中身はこの file にも、頁にも入っていない。
 * 文字は全部 textContent で入れる（HTML として読まない）。
 */
import type { NoahDataView } from '../noah-data-inventory.ts';

export const EYE_DATA_API = '/api/noah/eye?data=1';

export const EYE_DATA_CSS = `
#p-dat{font-size:13px;line-height:1.55;overflow-wrap:anywhere}
#p-dat h2{font-size:15px;margin:18px 0 4px}
#p-dat .dat{border-top:1px solid var(--line);padding:10px 0}
#p-dat .dat b{display:block;font-size:13px}
#p-dat .dat p{margin:2px 0 0;color:var(--mut)}
#p-dat .dat .num{color:var(--ink)}
#panel header .seg{flex:0 1 auto;min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}
#panel header [data-tab]{flex:none;white-space:nowrap}
@media(min-width:701px){#panel:has([data-tab=dat]:not([hidden])){width:380px}}`;

/** 件数の言い方。null は、まだ数えていない。 */
export const eyeDataCount = (count: NoahDataView['count']) => count === null ? 'まだ数えていません' : count === 'few' ? '少ない' : `${count.toLocaleString('ja-JP')} 件`;

/** 1 行に出す文。 */
export function eyeDataLines(row: NoahDataView): string[] {
  return [
    `${eyeDataCount(row.count)}・最後に入った時: ${row.last ?? 'まだ分かりません'}`,
    `何のため: ${row.purpose}`,
    `本人の同意: ${row.consent ? '要る' : '要らない'}`,
    `置き場所: ${row.places.map(place => `${place.store} ${place.name}`).join('、')}`,
    `消える日: ${row.expires}`,
  ];
}

export async function loadEyeData(): Promise<NoahDataView[] | null> {
  try {
    const response = await fetch(EYE_DATA_API, { cache: 'no-store', credentials: 'same-origin', redirect: 'error' });
    const rows = response.ok ? (await response.json() as { rows?: NoahDataView[] }).rows : null;
    return Array.isArray(rows) ? rows : null;
  } catch { return null; }
}

/** 欄を描く。current が偽になったら（運営者でなくなった・もう一度開いた）、何も描かない。 */
export async function drawEyeData(pane: HTMLElement, current: () => boolean, load = loadEyeData): Promise<void> {
  const add = (parent: HTMLElement, tag: string, text: string, className = '') => {
    const node = pane.ownerDocument.createElement(tag); node.textContent = text; node.className = className; parent.appendChild(node); return node;
  };
  pane.textContent = '';
  pane.setAttribute('lang', 'ja');
  add(pane, 'p', '読み込んでいます。', 'note').setAttribute('role', 'status');
  const rows = await load();
  if (!current()) return;
  pane.textContent = '';
  if (!rows) { add(pane, 'p', 'データの台帳を読めませんでした。もう一度「データ」を押してください。', 'note'); return; }
  add(pane, 'p', 'Noah が集めているデータの台帳です。人の番号・本文・検索した言葉は出しません。5 人より少ない時は「少ない」と出します。', 'note');
  let source = '';
  for (const row of rows) {
    if (row.source !== source) { source = row.source; add(pane, 'h2', source); }
    const box = add(pane, 'div', '', 'dat'); add(box, 'b', row.item);
    eyeDataLines(row).forEach((line, index) => add(box, 'p', line, index === 0 ? 'num' : ''));
  }
}
