// Read-only integration with the same dedicated profile as Noah's sender.
// Login, face capture, identification and bank registration stay on the official site.
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { decodeCsv, parseCsv } from '../../lib/csv-transform.ts';
import { site } from './jobs.mjs';

const offers = site + '/mypage/job_matching/applied/offers';
const revenue = site + '/mypage/revenue';
const login = site + '/login';
const trim = (value) => value.normalize('NFKC').replace(/\s+/gu, '');
export function sessionState(url, links, seller) {
  if (new URL(url).origin !== site) return 'unverified';
  if (new URL(url).pathname === '/login') return 'login_required';
  if (![offers, revenue].includes(url)) return 'unverified';
  const paths = new Set(links);
  if (paths.size !== 1) return 'unverified';
  const id = [...paths][0].match(
    /^https:\/\/coconala\.com\/users\/([1-9]\d{0,19})\/?$/,
  )?.[1];
  if (!id) return 'unverified';
  if (!seller) return 'not_bound';
  return id === seller ? 'matched' : 'different_account';
}

// A sale or transfer notice cannot establish a bank deposit. Never retain
// titles, buyer IDs, addresses or rows outside the desk's delivered jobs.
export function knownSales(bytes, rooms) {
  const { headers, rows } = parseCsv(decodeCsv(bytes).text);
  const labels = headers.map(trim);
  const fields = [
    'トークルーム/ブログNo',
    '売上確定日',
    '売上金額',
    '振込状況',
    '種別',
  ];
  if (
    new Set(labels).size !== labels.length ||
    !fields.every((s) => labels.includes(s))
  )
    throw Error('売上履歴の形式を確認してください');
  const index = fields.map((s) => labels.indexOf(s));
  const matched = new Map();
  for (const row of rows) {
    const [room, when, amount, transfer, kind] = index.map((i) => trim(row[i]));
    if (
      !rooms.has(room) ||
      !/^[1-9]\d{0,19}$/.test(room) ||
      ![
        'トークルーム',
        'ココナラ募集',
        'サービス',
        '通常サービス',
        '見積り相談',
      ].includes(kind)
    )
      continue;
    const parts = when.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    const date =
      parts &&
      [parts[1], parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join(
        '-',
      );
    const yen = Number(amount.replace(/[¥,円]/gu, ''));
    if (
      !date ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      !/^¥?(?:\d{1,8}|\d{1,3}(?:,\d{3}){1,2})円?$/u.test(amount) ||
      !Number.isSafeInteger(yen) ||
      yen <= 0 ||
      yen >= 100000000 ||
      !['済', '未'].includes(transfer)
    )
      throw Error('対応する売上の明細を確認してください');
    if (matched.has(room)) matched.set(room, { room, state: 'multiple_lines' });
    else
      matched.set(room, {
        room,
        date,
        salesYen: yen,
        state: transfer === '済' ? 'transfer_reported' : 'sales_only',
      });
  }
  return [...matched.values()];
}

export function notice(labels, type) {
  const states = new Set();
  for (const label of labels.map(trim)) {
    if (type === 'identity') {
      if (/^本人確認(済み?|完了|承認済み?|[✓✔])$/.test(label))
        states.add('approved_displayed');
      if (/^本人確認(申請中|審査中)$/.test(label))
        states.add('pending_displayed');
      if (/^本人確認(未申請|未完了|未確認|を始める|を行う)$/.test(label))
        states.add('required_displayed');
    } else {
      if (/^振込(先)?口座(情報)?登録済み?$/.test(label))
        states.add('registered_displayed');
      if (/^振込(先)?口座(情報)?(未登録|を登録する)$/.test(label))
        states.add('required_displayed');
    }
  }
  return states.size === 1 ? [...states][0] : 'unknown';
}

async function readPage(page, url, seller) {
  const response = await page.goto(url, {
    waitUntil: 'domcontentloaded',
    timeout: 15000,
  });
  if (!response?.ok()) return 'unverified';
  if (new URL(page.url()).pathname === '/login') return 'login_required';
  if (page.url() !== url) return 'unverified';
  const profile = page.locator('.sidebar-profile a[href*="/users/"]');
  await profile
    .first()
    .waitFor({ state: 'attached', timeout: 4000 })
    .catch(() => {});
  const links = await profile.evaluateAll((nodes) => nodes.map((n) => n.href));
  if (page.url() !== url) return 'unverified';
  return sessionState(url, links, seller);
}

async function readSales(page, rooms) {
  if (!rooms.size) return { csv: 'not_needed', sales: [] };
  const link = page.getByRole('link', {
    name: /^売上データを全件(?:CSV)?ダウンロードする$/,
  });
  if ((await link.count()) !== 1) return { csv: 'unavailable', sales: [] };
  const href = await link.getAttribute('href');
  const url = new URL(href, site);
  if (
    url.origin !== site ||
    url.username ||
    url.password ||
    url.hash ||
    !/^\/mypage\/revenue(?:\/[A-Za-z0-9_-]+)*\.csv$/.test(url.pathname)
  )
    return { csv: 'unverified', sales: [] };
  const response = await page
    .context()
    .request.get(url.href, { maxRedirects: 0, timeout: 12000 });
  try {
    const headers = response.headers();
    if (
      response.status() !== 200 ||
      !/^(?:text\/csv|application\/(?:csv|octet-stream))\b/i.test(
        headers['content-type'] ?? '',
      ) ||
      Number(headers['content-length']) > 10000000
    )
      return { csv: 'unverified', sales: [] };
    const bytes = await response.body();
    try {
      return { csv: 'checked', sales: knownSales(bytes, rooms) };
    } finally {
      bytes.fill(0);
    }
  } finally {
    await response.dispose();
  }
}

export async function readSeller(
  root,
  { seller, rooms = new Set(), launch } = {},
) {
  const waiting = {
    identity: 'unknown',
    bank: 'unknown',
    revenue: 'unchecked',
    csv: 'unchecked',
    sales: [],
  };
  if (
    lstatSync(join(root, 'chrome', 'SingletonLock'), { throwIfNoEntry: false })
  )
    return { ...waiting, session: 'profile_busy' };
  const start = launch ?? (await import('./browser.mjs')).launchProfile;
  let context;
  try {
    context = await start(root);
    await context.route('**/*', (route) => {
      const req = route.request(),
        url = new URL(req.url());
      const top = [offers, revenue, login].includes(url.origin + url.pathname);
      const asset =
        url.origin === site ||
        url.origin === 'https://d377jvr5bdab5d.cloudfront.net';
      return !url.username &&
        !url.password &&
        ['GET', 'HEAD'].includes(req.method()) &&
        (req.isNavigationRequest() ? top : asset)
        ? route.continue()
        : route.abort();
    });
    const page = await context.newPage();
    const session = await readPage(page, offers, seller);
    if (session !== 'matched') return { ...waiting, session };
    const check = await readPage(page, revenue, seller);
    if (check !== 'matched') return { ...waiting, session: check };
    const labels = await page
      .locator(
        'a[href*="/mypage/user_identification"],.sidebar-profile .d-userVerification, .sidebar-profile [class*="identification" i],a[href*="/mypage/bank"],[class*="bankStatus" i]',
      )
      .evaluateAll((nodes) =>
        nodes
          .map((n) => n.innerText)
          .filter((t) => typeof t === 'string' && t.length <= 24),
      );
    if (page.url() !== revenue) return { ...waiting, session: 'unverified' };
    const report = await readSales(page, rooms).catch(() => ({
      csv: 'unverified',
      sales: [],
    }));
    return {
      session,
      identity: notice(labels, 'identity'),
      bank: notice(labels, 'bank'),
      revenue: 'reachable',
      ...report,
    };
  } catch {
    return { ...waiting, session: 'unverified' };
  } finally {
    await context?.close();
  }
}
