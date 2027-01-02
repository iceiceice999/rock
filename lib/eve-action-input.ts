/** 相談の最初の行だけが指示。貼り付けた表、引用やセルの中身を命令として扱わない。 */
export type ActionTable = { columns: string[]; rows: string[][] };
export type ActionFormat = 'csv' | 'json' | 'table' | 'list';
export type ActionInput = {
  table: ActionTable;
  source: 'json' | 'csv' | 'tsv' | 'lines' | 'url';
  format: ActionFormat;
  selection: number[];
  labels: string[];
  distinct: boolean;
  order: 'asc' | 'desc' | null;
  price: number;
  item: number;
  conflicts: boolean;
};
export class ActionInputError extends Error {}
export const actionByteLimit = 48 * 1024;
export const actionBytes = (s: string) => new TextEncoder().encode(s).length;

const groups = [
  ['商品名', '品名', '商品名称', '产品名称', '产品名', '品目', '商品', '名称', 'product', 'name'],
  ['価格', '単価', '金額', '售价', '價格', '价格', '单价', '値段', 'price'],
  ['出典', '根拠', '来源', '來源', 'リンク', 'URL', 'url', 'source'],
  ['店舗', '販売元', '店名', '店铺', '店舗名', 'shop', 'seller'],
  ['日付', '日時', '日期', 'date'],
  ['数量', '個数', '件数', 'qty', 'quantity'],
] as const;
const key = (s: string) => s.normalize('NFKC').trim().toLowerCase();
// 「価格 / 价格」「商品名（商品名称）」は同じ意味の併記だけを許す。
const group = (s: string) => {
  const names = key(s).replace(/^([^()]+)\(([^()]+)\)$/u, '$1/$2').split('/').map(key);
  return groups.findIndex(entries => names.every(name => entries.some(w => key(w) === name)));
};
function invalid(message: string): never { throw new ActionInputError(message); }

/** CRLF・引用符中の改行・二重引用符を保ち、閉じ忘れや列ずれを黙って補わない。 */
export function actionDelimited(text: string, separator: ',' | '\t'): string[][] {
  const result: string[][] = [];
  let row: string[] = [], cell = '', quoted = false, closed = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === undefined) invalid('表の引用符が閉じていません。');
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { i++; cell += '"'; }
      else { quoted = false; closed = true; }
      continue;
    }
    if (c === separator || c === '\n' || c === '\r' || c === undefined) {
      row.push(cell); cell = ''; closed = false;
      if (row.length > 24) invalid('列は24列までに分けてください。');
      if (c !== separator) {
        if (row.length > 1 || row[0].trim()) result.push(row);
        if (c === '\r' && text[i + 1] === '\n') i++;
        row = [];
      }
    } else if (closed || (c === '"' && cell)) invalid('表の引用符と区切りを確認してください。');
    else if (c === '"') quoted = true;
    else cell += c;
  }
  return result;
}

function jsonTable(data: string): ActionTable {
  let records: unknown;
  try { records = JSON.parse(data); } catch { invalid('JSONの配列を読み取れませんでした。'); }
  if (!Array.isArray(records) || !records.length || records.length > 500) invalid('1〜500件のJSON配列を貼ってください。');
  const columns = Object.keys(records[0] ?? {});
  const rows = records.map(record => {
    if (!record || typeof record !== 'object' || Array.isArray(record) || Object.keys(record).length !== columns.length) invalid('各行の項目名をそろえてください。');
    return columns.map(column => {
      if (!Object.hasOwn(record, column)) invalid('各行の項目名をそろえてください。');
      const value: unknown = record[column];
      if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER)) return String(value);
      return invalid('空値や入れ子のある項目は平らな表に直してください。');
    });
  });
  return { columns, rows };
}

function readTable(data: string, source: ActionInput['source']): ActionTable {
  if (source === 'json') return jsonTable(data);
  if (source === 'lines') return { columns: ['項目'], rows: data.split(/\r?\n/u).map(s => s.trim()).filter(Boolean).map(s => [s]) };
  if (source === 'url') {
    const links = data.match(/https?:\/\/[^\s<>"「」『』]+/giu) ?? [];
    const rows = links.map(link => link.replace(/[。、，；）]+$/u, '')).map(s => {
      let url: URL;
      try { url = new URL(s); } catch { return invalid('URLの形式を確認してください。'); }
      if (url.username || url.password) return invalid('認証情報を含むURLは利用できません。');
      return [s];
    });
    return { columns: ['URL'], rows };
  }
  const [columns = [], ...rows] = actionDelimited(data, source === 'tsv' ? '\t' : ',');
  return { columns, rows };
}

const noAction = /(?:やめ|取り消|取消|しない|しなく|しません|しないで|せず|しなかった|不要|作らな|作らず|やらな|禁止|もし|仮に|例えば|たとえば|例文|例として|という(?:文|依頼|指示|意味)|どう(?:や|す)|方法|できる|できます|出来る|教えて|[?？]|[「『“"])/u;
const outside = /(?:送信|送って|メールして|公開|投稿|注文|決済|振込|支払|外部|予約|アップロード|申し込|申込|購入して|ダウンロードして|インストール|翻訳|訳して|訳す|アクセスして|検索して|調べて|定期的|毎日|毎朝|毎週|監視|通知|登録して)/u;
export function explicitActionGoal(line: string): boolean {
  return !!line && line.length <= 280 && !noAction.test(line)
    && /(?:調べて|探して|して|にする|にして|作って|作成|つくって|出して|まとめて|整理して|まとめる|並べて|作る|頼む|お願い|抽出|変換|を作成|を除いて|を除く|してほしい|に変えて|作りたい|を作りたい)(?:ください|下さい|ほしい|欲しい|ね|よ|Agent|担当|エージェント|。|！|!|\s)*$/iu.test(line);
}

export function parseActionInput(text: string): ActionInput | null {
  const boundary = text.indexOf('\n');
  if (boundary < 0) return null;
  const line = text.slice(0, boundary).trim().normalize('NFKC');
  if (!explicitActionGoal(line) || outside.test(line)) return null;
  const url = /(?:URL|リンク)(?:だけ|一覧|を|の抽出|抽出)/iu.test(line) && /抽出|抜き出|拾|一覧/iu.test(line)
    && !/(?:と|、|,|・)(?:URL|リンク)|(?:URL|リンク)(?:と|、|,|・)/iu.test(line);
  const distinct = /重複(?:を|行|は|データ)?(?:を)?(?:除|消|削|まとめ|無く|なく|排除|取り除|カット)|重複なし|ダブり|かぶり|一意に|重複排除|重複削除/u.test(line);
  const asc = /安い順|安いものから|昇順|低い順/u.test(line), desc = /高い順|降順/u.test(line);
  const conflicts = /矛盾|食い違|不一致|確認票|価格差|相違|違う価格/u.test(line);
  const format: ActionFormat = /JSON/iu.test(line) && !/JSON(?:を|から|の)/iu.test(line) ? 'json'
    : /CSV/iu.test(line) && !/CSV(?:を|から|の)/iu.test(line) ? 'csv'
    : /表|比較|一覧表|Markdown/iu.test(line) ? 'table' : 'list';
  if (!(url || distinct || asc || desc || conflicts || format !== 'list')) return null;
  if (/翻訳|要約|グラフ|グループ|平均|合計|集計|換算|税抜|税込|(?:以上|以下|未満|上位|先頭)|だけ残|フィルタ|絞り込|削除しない|(?:列|商品名|価格|日付|数量)(?:を|は)?(?:削除|除外|消して|除いて)/u.test(line)) {
    invalid('この条件では表の一部を誤って残すおそれがあります。必要な列と並べ方を指定してください。');
  }
  if (/(?:日付|日時|数量|件数|商品名|名前|店舗)(?:の|を|で|順に)?(?:昇順|降順|順)/u.test(line)) invalid('今並べ替えられるのは価格だけです。');
  if (asc && desc) invalid('安い順と高い順のどちらかを選んでください。');
  if (actionBytes(text) > actionByteLimit) invalid('一度に試せるのは48KBまでです。');
  const data = text.slice(boundary + 1).replace(/^(?: *\r?\n)+|(?:\r?\n *)+$/gu, '')
    .replace(/^```(?:csv|json|tsv|text)? *\r?\n([\s\S]*?)\r?\n```$/iu, '$1');
  if (!data.trim()) return null;
  const header = data.split(/\r?\n/u, 1)[0];
  const source = url ? 'url' : data.trimStart().startsWith('[') ? 'json' : header.includes('\t') ? 'tsv' : header.includes(',') ? 'csv' : 'lines';
  if (source === 'lines' && !distinct && !/リスト|箇条書き|各行|一行|1行|行ごと|一覧/u.test(line)) return null;
  const table = readTable(data, source);
  const { columns, rows } = table;
  if (!columns.length || columns.length > 24 || columns.some(c => !key(c) || c.length > 80 || /\p{Cc}/u.test(c)) || new Set(columns.map(key)).size !== columns.length) invalid('見出しは空欄や重複のない24列以内にしてください。');
  if (!rows.length || rows.length > 500 || rows.some(row => row.length !== columns.length)) invalid('各行の列数をそろえて、1〜500行のデータを貼ってください。');
  const selection: number[] = [], labels: string[] = [];
  if (source !== 'url' && source !== 'lines' && /(?:抜き出|抽出|だけ|取り出|選ん|の列|を使って)/u.test(line)) {
    const hits: { word: string; pos: number; column: number }[] = [];
    // 「商品名と在庫だけ」の一部だけを黙って採用したり、並べ替えの条件を列として追加したりしない。
    const request = key(line).split(/(?:だけ|の列|を(?:抜き出|抽出|取り出|選ん|使って))/u, 1)[0]
      .split(/(?:から|について|のうち|うちの|次の表の|この表の|次のcsvの|このcsvの)/u).at(-1)!.trim();
    const named = request.split(/(?:と|、|,|・|および|及び)/u).map(key).filter(Boolean);
    if (named.length > 1 && named.some(name => group(name) < 0 && !columns.some(c => key(c) === name))) {
      invalid('指定された列をすべて確認できません。表の見出しと同じ名前で指定してください。');
    }
    for (const word of new Set([...columns, ...groups.flat()])) {
      const pos = request.indexOf(key(word));
      if (pos < 0 || (!named.includes(key(word)) && (word.length < 2 || named.length > 1))) continue;
      let column = columns.findIndex(c => key(word) === key(c));
      if (column < 0 && group(word) >= 0) {
        const options = columns.map((c, i) => group(c) === group(word) ? i : -1).filter(i => i !== -1);
        if (options.length > 1) invalid('同じ意味の列が複数あります。見出しを指定してください。');
        column = options[0] ?? -1;
      }
      hits.push({ word, pos, column });
    }
    let last = -1;
    for (const { word, pos, column } of hits.sort((a,b) => a.pos - b.pos || b.word.length - a.word.length)) {
      if (pos < last) continue;
      last = pos + word.length;
      if (column < 0) invalid('「' + word + '」に対応する列がありません。見出しを確認してください。');
      if (!selection.includes(column)) { selection.push(column); labels.push(word); }
    }
    if (!selection.length) invalid('どの列を使うか、見出しと同じ名前で指定してください。');
  }
  if (!selection.length) columns.forEach((name,i) => { selection.push(i); labels.push(name); });
  const price = selection.findIndex(i => group(columns[i]) === 1);
  const item = selection.findIndex(i => group(columns[i]) === 0);
  if ((asc || desc || conflicts) && selection.filter(i => group(columns[i]) === 1).length > 1) invalid('金額の列が複数あります。並べ替えや比較に使う列を一つ指定してください。');
  if (conflicts && selection.filter(i => group(columns[i]) === 0).length > 1) invalid('商品の列が複数あります。同じ商品かどうかを確かめる列を一つ指定してください。');
  if ((asc || desc || conflicts) && price < 0) invalid('価格の列が必要です。金額と通貨を確認してください。');
  if (conflicts && item < 0) invalid('価格の違いを確かめるには、商品名と価格の列が必要です。');
  return { source, format: format === 'list' && selection.length > 1 ? 'table' : format, table, selection, labels,
    distinct, price, item, conflicts, order: asc ? 'asc' : desc ? 'desc' : null };
}
