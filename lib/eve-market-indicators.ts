import { DAY, iso } from './noah-market-analysis.ts';

const cities = {
  東京: [35.68,139.69], 大阪: [34.69,135.50], 福岡: [33.59,130.40], 札幌: [43.06,141.35],
  名古屋: [35.18,136.91], 仙台: [38.27,140.87], 広島: [34.39,132.46], 那覇: [26.21,127.68],
  京都: [35.01,135.77], 横浜: [35.44,139.64], 熊本: [32.80,130.71], 神戸: [34.69,135.20],
};
type City = keyof typeof cities;
type Column = { label: string; source: string; values: Map<string, number>; index: number };
type Activity = { day: number; jobs: number; people: number };
type Dependencies = {
  single?: boolean;
  fetcher: typeof fetch;
  activity: (agent: string, start: number, end: number) => Promise<Activity[]>;
  now: number;
};
export type EveIndicator = {
  name: string; text: string; target: number; weights: number[]; lag: number; market: boolean;
  sources: string[]; period: string;
};
export class IndicatorError extends Error {}
const compact = (date: string) => date.replaceAll('-', '');
const jst = 9 * 3600000;

export async function eveIndicator(prompt: string, agent: string, marketEnd: number | null, deps: Dependencies): Promise<EveIndicator> {
  const q = prompt.normalize('NFKC').replace(/\s+/gu, '');
  const wiki = q.match(/(?:Wikipedia|ウィキペディア|記事|閲覧数|話題).*?「([^」]+)」|「([^」]+)」(?:の)?(?:Wikipedia|ウィキペディア|記事|閲覧|話題)/iu);
  const topic = wiki?.[1] ?? wiki?.[2];
  if (topic && !/^[\p{L}\p{N}・ー()_-]{1,50}$/u.test(topic)) throw new IndicatorError('記事名は文字・数字・中点・丸括弧など50文字以内で指定してください。');
  const query = topic ? q.replace('「' + topic + '」','') : q;
  const temp = query.search(/気温|暑さ|寒さ/u), rain = query.search(/降水|雨量|雨の量/u);
  const usd = query.search(/ドル円|米ドル|USD\/?JPY/iu), eur = query.search(/ユーロ円|EUR\/?JPY/iu);
  const volume = /出来高|取引口数/u.test(query), probability = /確率|市場価格/u.test(query);
  const users = /利用者数|利用人数|完了人数/u.test(query), jobs = /完了件数|利用件数|仕事の数|利用回数|利用数|依頼完了/u.test(query);
  const market = volume || probability;
  if (market && (users || jobs)) throw new IndicatorError('比較先は市場か利用実績のどちらかを指定してください。');
  if (market && !marketEnd) throw new IndicatorError('選択月の取引履歴がありません。外部指標同士で比較できます。');
  if (Math.max(temp,rain,usd,eur) < 0 && !topic) throw new IndicatorError('気温、降水量、ドル円、ユーロ円、Wikipedia「記事名」から選んでください。');
  const days = Number(query.match(/(?:過去|直近|最近)(\d+)日/u)?.[1] ?? 90);
  const shift = query.match(/(\d+)日(?:間)?(?:の)?(先行|遅れ|後|前|ずら)/u);
  const lag = shift ? Number(shift[1]) * (/遅れ/u.test(shift[2]) ? -1 : 1) : 0;
  if (days < 3 || days > 365 || Math.abs(lag) > 90) throw new IndicatorError('期間は3〜365日、時間差は90日以内です。');
  const today = Math.floor((deps.now+jst)/DAY);
  const end = market && marketEnd ? Math.min(today-1,marketEnd) : today-1;
  const start = end-days+1;
  const from = iso(start), to = iso(end);
  const columns: Column[] = [];
  function column(label: string, source: string, index: number) {
    const values = new Map<string, number>();
    columns.push({ label, source, values, index });
    return (date: string, value: unknown) => {
      if (/^\d{4}-\d\d-\d\d$/u.test(date) && date >= from && date <= to && typeof value === 'number' && Number.isFinite(value) && value !== -999) values.set(date,value);
    };
  }
  async function get(url: string, source: string) {
    try {
      const { fetcher } = deps;
      const res = await fetcher(url, { redirect:'manual', signal:AbortSignal.timeout(12000),
        headers: { Accept:'application/json', 'User-Agent':'NoahIndicators/1.0 (https://avoado.si/noah)' } });
      if (!res.ok) throw new IndicatorError(source + 'が応答できません（HTTP ' + res.status + '）。');
      return await res.json();
    } catch (error) { if (error instanceof IndicatorError) throw error; throw new IndicatorError(source + 'を取得できませんでした。対象と期間を確認して再試行してください。'); }
  }
  const tasks: Promise<void>[] = [];
  if (temp >= 0 || rain >= 0) {
    const matches = (Object.keys(cities) as City[]).filter(city => query.includes(city));
    if (matches.length !== 1) throw new IndicatorError('気象は都市を1つ指定してください。' + Object.keys(cities).join('・'));
    const city = matches[0], [lat,lon] = cities[city];
    const source = 'NASA POWER · ' + city + '（現地太陽時）';
    const temperature = temp >= 0 ? column(city+'平均気温(℃)',source,temp) : null;
    const precipitation = rain >= 0 ? column(city+'降水量(mm)',source,rain) : null;
    tasks.push((async () => {
      const data = await get('https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M,PRECTOTCORR&community=AG&longitude='+lon+'&latitude='+lat+'&start='+compact(from)+'&end='+compact(to)+'&format=JSON',source) as { properties?: { parameter?: Record<string,Record<string,number>> } };
      const series = data?.properties?.parameter;
      for (let d=start; d<=end; d++) {
        const date = iso(d);
        temperature?.(date, series?.T2M?.[compact(date)]);
        precipitation?.(date, series?.PRECTOTCORR?.[compact(date)]);
      }
    })());
  }
  for (const [currency, pos] of [['USD',usd],['EUR',eur]] as const) {
    if (pos < 0) continue;
    const add = column(currency+'/JPY','Frankfurter · '+currency+'/JPY（公表日）',pos);
    tasks.push((async () => {
      const data = await get('https://api.frankfurter.dev/v1/'+from+'..'+to+'?base='+currency+'&symbols=JPY','為替') as { rates?: Record<string,{JPY:number}> };
      for (const [date,row] of Object.entries(data?.rates ?? {})) add(date,row?.JPY);
    })());
  }
  if (topic) {
    const add = column(topic+'閲覧数','Wikimedia · 日本語版「'+topic+'」（UTC）',wiki?.index ?? 0);
    tasks.push((async () => {
      const data = await get('https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/ja.wikipedia.org/all-access/user/'+encodeURIComponent(topic)+'/daily/'+compact(from)+'/'+compact(to),'Wikipediaの閲覧数') as { items?: {timestamp:string;views:number}[] };
      for (const item of data?.items ?? []) add(item.timestamp.replace(/^(\d{4})(\d\d)(\d\d)00$/u,'$1-$2-$3'),item.views);
    })());
  }
  await Promise.all(tasks);
  if (users || jobs || (!deps.single && !market && columns.length === 1)) {
    const rows = await deps.activity(agent, start*DAY-jst, (end+1)*DAY-jst);
    if (!rows.length) throw new IndicatorError('このAgentに比較可能な公開実績がありません。気温とドル円など2つの外部指標を指定できます。');
    const add = column(users ? '完了した利用者数' : '完了件数','Noah · 完了実績（日本時間、完了者3人以上の日）',-1);
    for (const row of rows) add(iso(row.day), users ? row.people : row.jobs);
  }
  columns.sort((a,b) => a.index-b.index);
  for (const col of columns) if (!col.values.size) throw new IndicatorError(col.label+'の観測値がありません。');
  const dates = [...new Set(columns.flatMap(c => [...c.values.keys()]))].sort();
  const text = ['日付,'+columns.map(c => c.label).join(','), ...dates.map(date => [date,...columns.map(c => c.values.get(date) ?? '')].join(','))].join('\n');
  const target = market ? columns.length + Number(volume) : 0;
  const factors = columns.filter((_,i) => i !== target);
  const ratio = query.match(/(\d+)対(\d+)|(\d+):(\d+)/u);
  const weights = factors.map((_,i) => ratio ? Number(ratio[i+1] ?? ratio[i+3]) : 1);
  if (ratio && (factors.length !== 2 || weights.some(w => w < 1 || w > 10))) throw new IndicatorError('比率は指標2つに対し、それぞれ1〜10で指定してください。');
  if (/反転|逆向き/u.test(query)) weights.forEach((w,i) => { weights[i] = -w; });
  return { name: factors.map(c => c.label).join('＋').slice(0,48), text, target, lag, market,
    weights: market ? [...weights,0,0] : [0,...weights], sources:[...new Set(columns.map(c => c.source))], period:from+' 〜 '+to };
}
