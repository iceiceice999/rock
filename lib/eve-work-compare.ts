/** Eve の月額比較。通信・時計に依存せず、読取工程の記録だけで集計と検収を行う。 */
import { parseCsv, serializeCsv } from './csv-table.ts';
import { looksLikeNoahSecret, noahPublicHttpsUrl } from './noah-connect-requirements.ts';

export type Row = { company: string; plan: string; url: string; previous: number; tax: 'included' | 'excluded' };
export type Page = { text: string; observedAt: string; error?: string };
export type Comparison = Row & {
  current: number | null; delta: number | null; status: 'verified' | 'unconfirmed';
  reason: string; evidence: string; observedAt: string;
};
export type ComparisonResult = {
  rows: Comparison[]; status: 'completed' | 'partial' | 'failed'; verified: number; csv: string;
};

const csvLimit = 32 * 1024;
const headers = ['company', 'plan', 'previous', 'current', 'delta', 'currency', 'tax', 'cycle', 'source', 'observed_at', 'status', 'reason'];
const unsafeText = /[\p{Cc}\p{Cf}\p{Cs}\uFFFD]/u;
const normalize = (value: string) => value.normalize('NFKC').replace(/\s+/g, ' ').trim();
const key = (value: string) => normalize(value).toLowerCase();

/** 構文検査のみ。読取側でも実際の接続先を検査し、転送は自動追従しない。 */
export function publicWorkUrl(raw: string): URL {
  const error = '料金ページには、ログイン情報・ポート・?・# を含まない公開 HTTPS のURLを指定してください。';
  try {
    if (typeof raw !== 'string' || !/^https:\/\/[^/:@]+(?:\/|$)/i.test(raw) ||
        raw.length > 500 || /\s/.test(raw)) throw Error();
    const decoded = decodeURIComponent(raw);
    if (unsafeText.test(decoded) || /[\\{}?#]/.test(decoded) ||
        looksLikeNoahSecret(raw) || looksLikeNoahSecret(decoded)) throw Error();
    const url = noahPublicHttpsUrl(raw);
    if (url.port || url.href.length > 500) throw Error();
    return url;
  } catch {
    throw Error(error);
  }
}

function label(input: unknown, field: string) {
  if (typeof input !== 'string' || !input.trim() || input.length > 80 || unsafeText.test(input) ||
      looksLikeNoahSecret(input) || /^[=+\-@]/.test(normalize(input))) {
    throw Error(field + 'は80文字以内で、数式や制御文字を含めずに入力してください。');
  }
  return input.trim();
}

export function validateRows(input: unknown): Row[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > 3) throw Error('料金の比較対象は1〜3件にしてください。');
  const seen = new Set<string>();
  return Array.from(input, (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('比較対象を確認してください。');
    const row = value as Record<string, unknown>;
    const company = label(row.company, '会社名'), plan = label(row.plan, 'プラン名');
    const url = publicWorkUrl(typeof row.url === 'string' ? row.url.trim() : '').href;
    const { tax, previous } = row;
    if (tax !== 'included' && tax !== 'excluded') throw Error('税込または税抜を選んでください。');
    if (typeof previous !== 'number' || !Number.isSafeInteger(previous) || previous < 0)
      throw Error('前回の月額は0円以上の整数にしてください。');
    const pair = JSON.stringify([key(company), key(plan)]);
    if (seen.has(pair)) throw Error('同じ会社の同じプランが重複しています。');
    seen.add(pair);
    return { company, plan, url, previous, tax };
  });
}

function yen(value: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) return null;
  const price = Number(value.replaceAll(',', ''));
  return Number.isSafeInteger(price) ? price : null;
}

/** 入力の5列、または前回ダウンロードした比較表を読む。余分な列は送信しない。 */
export function parsePreviousCsv(text: string): Row[] {
  if (typeof text !== 'string' || text.length > csvLimit || new TextEncoder().encode(text).length > csvLimit)
    throw Error('CSVは32 KiB以内にしてください。');
  if (text.includes('\uFFFD')) throw Error('CSVをUTF-8で保存し直してください。');
  const table = parseCsv(text.replace(/^\uFEFF/, ''));
  const names = table.headers.map(key);
  const reuse = headers.every(name => names.includes(name));
  if (new Set(names).size !== names.length || (!reuse && !['company', 'plan', 'url', 'previous', 'tax'].every(name => names.includes(name))))
    throw Error('CSVの列名は company,plan,url,previous,tax にしてください。');
  return validateRows(table.rows.map(cells => {
    const get = (name: string) => cells[names.indexOf(name)]?.trim() ?? '';
    if ((names.includes('currency') && get('currency') !== 'JPY') || (names.includes('cycle') && get('cycle') !== 'monthly'))
      throw Error('日本円・月払いの料金だけを指定してください。');
    const tax = get('tax');
    const previous = yen(get(reuse && get('status') === 'verified' ? 'current' : 'previous'));
    return { company: get('company'), plan: get('plan'), url: get(reuse ? 'source' : 'url'), previous,
      tax: tax === '税込' ? 'included' : tax === '税抜' ? 'excluded' : tax };
  }));
}

type Observation = Pick<Comparison, 'current' | 'evidence' | 'reason'>;
const missing = (reason: string): Observation => ({ current: null, evidence: '', reason });
const monthly = /月額|月々|月払|毎月|\/\s*月|月あたり|per month|\/\s*month|monthly/i;
const conditionalPrice = /年額|年間|年契約|年払|年ごと|年単位|一括|年割|12\s*[かヶカ]?月(?:分|契約)|annual|year|初月|初回|初年度|期間限定|キャンペーン|割引|お試し|無料期間|trial|promotion/i;
const introductoryPrice = /最初の|期間終了後|無料体験|トライアル|体験版|初期クレジット|無料クレジット|利用開始から|前払い|先払い|毎年|年次|年更新|半年|一[回度]限り|最低利用期間(?!なし)|契約期間(?:は|が|の)?\s*\d+|(?:日|週|月|か月|ヶ月|カ月)(?:間)?(?:のみ|限定|特価|無料)|first\s+(?:\d+|month|week)|introductory|prepaid|one[- ]time|free credits?|limited[- ]time|billed every|\d+[- ]*months?[- ]*(?:only|commitment)/i;
const included = /税込|内税|tax included/i;
const excluded = /税抜|税別|外税|税金別|tax excluded/i;
const amount = /(?:(?:¥|JPY)\s*[\d,]+(?:\s*円)?|[\d,]+\s*(?:円|JPY))/gi;
const priceWords = /月額|月々|月払い?|毎月|\/\s*月|月あたり|per month|\/\s*month|monthly|税込み?|内税|税抜き?|税別|外税|税金別|tax (?:included|excluded)|通常|料金|価格|[()・:|\s]/gi;

// プラン名に続く料金欄だけを読む。見出しの直下に分割された料金欄も、
// 金額・課税・月払い以外の語が現れた時点で止め、次のプランの行にまたがらない。
function priceDetails(lines: string[], i: number, prefix: string) {
  let details = lines[i].slice(prefix.length).replace(/^\s*(?:プラン|\bplan\b)/i, '').trim();
  let end = i;
  while (end - i < 3 && end + 1 < lines.length) {
    if (details.replace(amount, '').replace(priceWords, '')) break;
    if (details.match(amount) && monthly.test(details) && (included.test(details) || excluded.test(details))) break;
    const next = lines[end + 1];
    if (!next || next.length > 160 || next.replace(amount, '').replace(priceWords, '')) break;
    details += ' ' + next;
    end++;
  }
  return { details, evidence: lines.slice(i, end + 1).join(' '), end };
}

function observe(row: Row, page: Page): Observation {
  if (page.error || !page.text.trim()) return missing(page.error || '公開ページを読み取れませんでした。');
  if (!Number.isFinite(Date.parse(page.observedAt))) return missing('取得時刻を確認できません。');
  const lines = page.text.split(/[\r\n]+/).map(normalize).filter(Boolean);
  const prefixes = [row.company + ' ' + row.plan, row.plan].map(key);
  let reason = '指定したプランの料金欄を確認できません。';
  let match: Observation | undefined;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 240) continue;
    const prefix = prefixes.find(name => line.toLowerCase().startsWith(name));
    if (!prefix) continue;
    const { details, evidence, end } = priceDetails(lines, i, prefix);
    // 見出しや直後の注記が年契約・特別料金なら、月払いの通常料金とは断定しない。
    const context = [lines[i - 1], evidence, lines[end + 1]].join(' ');
    if (conditionalPrice.test(context) || introductoryPrice.test(context) || !monthly.test(details)) {
      reason = '月払いの通常料金を確認できません。';
      continue;
    }
    if (included.test(details) !== (row.tax === 'included') || excluded.test(details) !== (row.tax === 'excluded')) {
      reason = '指定した税込・税抜の条件を確認できません。';
      continue;
    }
    const prices = details.match(amount) ?? [];
    const value = prices.length === 1 ? yen(prices[0].replace(/¥|JPY|円|\s/gi, '')) : null;
    if (value === null || details.replace(amount, '').replace(priceWords, '') ||
        evidence.length > 300 || unsafeText.test(evidence) || looksLikeNoahSecret(evidence)) {
      reason = '通常の月額を日本円で一つに絞れません。';
      continue;
    }
    if (match && match.current !== value) return missing('同じプランに複数の月額が表示されています。');
    match = { current: value, evidence, reason: '' };
  }
  return match ?? missing(reason);
}

function comparisonCsv(rows: Comparison[]) {
  const csv = serializeCsv({ headers, rows: rows.map(row => [
    row.company, row.plan, String(row.previous), String(row.current ?? ''), String(row.delta ?? ''),
    'JPY', row.tax, 'monthly', row.url, row.observedAt, row.status, row.reason,
  ]) });
  if (new TextEncoder().encode(csv).length > csvLimit) throw Error('比較表が保存できるサイズを超えました。');
  return csv;
}

export function compareRows(input: Row[], pages: Page[]): ComparisonResult {
  const source = validateRows(input);
  if (pages.length !== source.length) throw Error('料金ページの件数と比較対象が一致しません。');
  const rows = source.map((row, i): Comparison => {
    const page = pages[i];
    const observed = observe(row, page);
    const observedAt = Number.isFinite(Date.parse(page.observedAt)) ? new Date(page.observedAt).toISOString() : '';
    return { ...row, ...observed, observedAt, status: observed.current === null ? 'unconfirmed' : 'verified',
      delta: observed.current === null ? null : observed.current - row.previous };
  });
  const verified = rows.filter(row => row.status === 'verified').length;
  return { rows, verified, status: verified === rows.length ? 'completed' : verified ? 'partial' : 'failed', csv: comparisonCsv(rows) };
}

/** 検収。保存済みの根拠から金額を読み直し、差額を逆算し、CSVの各セルまで照合する。 */
export function verifyComparison(input: Row[], pages: Page[], result: ComparisonResult): boolean {
  try {
    const source = validateRows(input);
    if (result.rows.length !== source.length || pages.length !== source.length) return false;
    const table = parseCsv(result.csv);
    if (JSON.stringify(table.headers) !== JSON.stringify(headers) || table.rows.length !== source.length ||
        new TextEncoder().encode(result.csv).length > csvLimit) return false;
    let verified = 0;
    for (const [i, row] of source.entries()) {
      const page = pages[i], item = result.rows[i], observed = observe(row, page);
      const time = Date.parse(page.observedAt);
      if (item.company !== row.company || item.plan !== row.plan || item.previous !== row.previous ||
          item.tax !== row.tax || item.url !== row.url || item.current !== observed.current ||
          item.evidence !== observed.evidence || item.reason !== observed.reason ||
          item.observedAt !== (Number.isFinite(time) ? new Date(time).toISOString() : '')) return false;
      if (observed.current === null) {
        if (item.status !== 'unconfirmed' || item.delta !== null) return false;
      } else {
        if (item.status !== 'verified' || item.delta === null || !Number.isSafeInteger(item.delta) ||
            item.delta + row.previous !== observed.current) return false;
        verified++;
      }
      const expected = [row.company, row.plan, String(row.previous), String(observed.current ?? ''),
        String(item.delta ?? ''), 'JPY', row.tax, 'monthly', row.url, item.observedAt, item.status, observed.reason];
      if (table.rows[i].length !== expected.length || table.rows[i].some((cell, index) => cell !== expected[index])) return false;
    }
    return verified === result.verified && result.status === (verified === 0 ? 'failed' : verified < source.length ? 'partial' : 'completed');
  } catch {
    return false;
  }
}
