import type { NoahReceivedResult } from './noah-result-media.ts';
export type NoahResultCard = { title: string; text: string; href?: string };
export type NoahResultPresentation = {
  kind: 'account' | 'list' | 'image' | 'text' | 'data';
  title: string;
  summary: string;
  cards: NoahResultCard[];
  fields: { label: string; value: string }[];
  count?: number;
  raw: boolean;
};
const object = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) =>
  typeof v === 'string'
    ? v
    : typeof v === 'number' || typeof v === 'boolean'
      ? String(v)
      : '';
const first = (v: Record<string, unknown>, keys: string[]) =>
  keys.map((k) => str(v[k])).find(Boolean) ?? '';
export function noahResultUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  try {
    const u = new URL(value);
    if (u.protocol === 'https:' && !u.username && !u.password) return u.href;
  } catch {
    /* Untrusted provider text stays text. */
  }
}
const labels: Record<string, string> = {
  name: '名前',
  handle: 'ユーザー名',
  status: '状態',
  description: '説明',
  title: 'タイトル',
  summary: '要点',
  count: '件数',
  total: '件数',
  message: 'メッセージ',
  url: 'リンク',
  homepage: 'ホームページ',
  email: 'メール',
  createdAt: '作成日',
  updatedAt: '更新日',
};
const fields = (value: Record<string, unknown>) =>
  Object.entries(value)
    .filter(
      ([, v]) =>
        v !== null &&
        v !== '' &&
        ['string', 'number', 'boolean'].includes(typeof v),
    )
    .slice(0, 12)
    .map(([key, value]) => ({
      label: labels[key] ?? key.replaceAll('_', ' '),
      value: str(value),
    }));
const linkKeys = ['url', 'href', 'link', 'pageUrl', 'page_url', 'html_url', 'homepage', 'website', 'sourceUrl', 'source_url'];
/** 項目の中の、題・説明・リンクのほかの値を、読める 1 行にする（最大 3 つ。ID と入れ子の値は出さない。値は作らない）。 */
const facts = (item: Record<string, unknown>, used: string[]) =>
  Object.entries(item)
    .filter(
      ([key, v]) =>
        !used.includes(key) &&
        !linkKeys.includes(key) &&
        !/(^|_)id$|Id$|^uuid$|^slug$/.test(key) &&
        ['string', 'number', 'boolean'].includes(typeof v) &&
        v !== '' &&
        !noahResultUrl(v) &&
        str(v).length <= 80,
    )
    .slice(0, 3)
    .map(([key, v]) => `${labels[key] ?? key.replaceAll('_', ' ')}: ${str(v)}`)
    .join(' · ');
/**
 * 「24 vendors tracked.」のような短い前置きの後に、行の頭から JSON が続く成果（MCP の道具に多い形）を、前置きと JSON に分ける。
 * 前置きは 3 行まで・1 行 400 字まで。後ろが `{` か `[` で始まらない時、前置きが無い時は null。
 */
export function noahResultLead(text: string): { lead: string; data: string } | null {
  const match = /^((?:[^\n{[][^\n]{0,399}\n){1,3})\s*([{[][\s\S]*)$/.exec(text);
  return match ? { lead: match[1].trim(), data: match[2] } : null;
}
/** Deterministic presentation, not an invented summary or a claim that provider content is verified. */
export function noahResultPresentation(
  result: NoahReceivedResult,
): NoahResultPresentation {
  const text = result.text.trim(),
    base: NoahResultPresentation = {
      kind: 'text',
      title: '届いた文章',
      summary: text,
      cards: [],
      fields: [],
      raw: false,
    };
  if (result.images?.length)
    return {
      ...base,
      kind: 'image',
      title: '届いた画像',
      summary: /^[{[]/.test(text)
        ? ''
        : text.replace(/（画像 \d+ 件）/g, '').trim(),
      count: result.images.length + (result.imageUrls?.length ?? 0),
      raw: true,
    };
  const imageLinks = result.imageUrls?.length
    ? result.imageUrls
    : noahResultImageLinks(text);
  if (imageLinks.length)
    return {
      ...base,
      kind: 'image',
      title: '届いた画像',
      summary: '',
      count: imageLinks.length,
      raw: true,
    };
  let value: unknown,
    partial = false;
  // 前置きの後に JSON が続く成果は、前置きを要点に、JSON を一覧・項目にする（前は、全体を 1 つの文章として出していた）。
  const split = /^[{[]/.test(text) ? null : noahResultLead(text),
    data = split?.data ?? text,
    lead = split?.lead ?? '';
  try {
    value = JSON.parse(data);
  } catch {
    if (!/^[{[]/.test(data)) return base;
    // 長いので切れた一覧は、最後まで届いた項目だけを出す（切れた項目は捨て、補わない）。
    value = result.truncated ? noahResultWholeItems(data) : undefined;
    // 前置きの後ろが JSON として読めない時は、文章のまま出す（JSON だと決めつけない）。
    if (value === undefined && split) return base;
    if (value === undefined)
      return {
        ...base,
        kind: 'data',
        title: '受け取ったデータ',
        summary: result.truncated
          ? '成果の一部を表示しています'
          : '詳細を開いて内容を確認できます',
        raw: true,
      };
    partial = true;
  }
  if (
    object(value) &&
    object(value.agent) &&
    typeof value.agent.name === 'string'
  ) {
    const a = value.agent;
    return {
      ...base,
      kind: 'account',
      title: 'アカウント情報',
      summary: a.name as string,
      fields: fields(
        Object.fromEntries(
          ['handle', 'status', 'description', 'url']
            .filter((k) => a[k] != null)
            .map((k) => [k, a[k]]),
        ),
      ),
      raw: true,
    };
  }
  const list = Array.isArray(value)
    ? value
    : object(value)
      ? (['entries', 'items', 'results', 'records', 'data']
          .map((k) => value[k])
          .find(Array.isArray) ?? Object.values(value).find(Array.isArray))
      : undefined;
  if (Array.isArray(list)) {
    const cards = list.map((item, index): NoahResultCard =>
      object(item)
        ? {
            title:
              first(item, ['title', 'name', 'label', 'handle']) ||
              `${index + 1}`,
            text:
              first(item, [
                'summary',
                'description',
                'text',
                'content',
                'message',
              ]) || facts(item, ['title', 'name', 'label', 'handle']),
            href: linkKeys.map((key) => noahResultUrl(item[key])).find(Boolean),
          }
        : { title: str(item) || `${index + 1}`, text: '' },
    );
    return {
      ...base,
      kind: 'list',
      title: '届いた一覧',
      summary: partial ? '成果の一部を表示しています' : lead,
      cards,
      count: list.length,
      raw: true,
    };
  }
  if (object(value))
    return {
      ...base,
      kind: 'data',
      title: '受け取ったデータ',
      summary: partial
        ? '成果の一部を表示しています'
        : lead || first(value, ['summary', 'message', 'description']),
      fields: fields(value),
      raw: true,
    };
  return { ...base, summary: str(value), raw: true };
}

/**
 * 長いので切れた JSON から、最後まで届いた項目だけを取り出す。対象は、一番外の一覧か、一番外の物のすぐ下の一覧。
 * 項目の後ろに `,` か閉じ括弧が届いた物だけを残し、途中で切れた項目は捨てる。値を補ったり推し量ったりしない。
 * 取り出せる項目が無ければ undefined。
 */
export function noahResultWholeItems(text: string): unknown {
  const stack: string[] = [];
  const atList = () =>
    stack.join('') === '[' || stack.join('') === '{[';
  let quoted = false,
    escaped = false,
    cut = -1,
    open: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{' || c === '[') stack.push(c);
    else if (c === '}' || c === ']') {
      if (stack.pop() !== (c === '}' ? '{' : '[')) return undefined;
      if (atList()) {
        cut = i + 1;
        open = stack.slice();
      }
    } else if (c === ',' && atList()) {
      cut = i;
      open = stack.slice();
    }
  }
  if (cut < 0) return undefined;
  const close = open
    .reverse()
    .map((c) => (c === '{' ? '}' : ']'))
    .join('');
  try {
    return JSON.parse(text.slice(0, cut) + close);
  } catch {
    return undefined;
  }
}

/** Explicit image fields/Markdown only; ordinary links are not fetched as images. */
export function noahResultImageLinks(text: string): string[] {
  const links = new Set<string>();
  const add = (v: unknown, explicit = false) => {
    const url = noahResultUrl(v);
    if (!url) return;
    const parsed = new URL(url), host = parsed.hostname.replace(/\.$/, '').toLowerCase();
    // Image previews fetch automatically: do not accept IP literals or local-only host names.
    if (!host.includes('.') || host.includes(':') || /^[0-9.]+$/.test(host) || /(^|\.)(localhost|local|internal)$/.test(host)) return;
    if (explicit || /\.(png|jpe?g|webp|gif)$/i.test(parsed.pathname)) links.add(url);
  };
  function walk(v: unknown, depth = 0, explicit = false) {
    if (depth > 4 || links.size >= 8) return;
    if (typeof v === 'string') {
      add(v, explicit);
      return;
    }
    if (Array.isArray(v)) {
      for (const item of v.slice(0, 8)) walk(item, depth + 1, explicit);
      return;
    }
    if (object(v))
      for (const [key, value] of Object.entries(v).slice(0, 50)) {
        if (
          ['image_url', 'imageUrl', 'images', 'image', 'image_urls'].includes(
            key,
          )
        )
          walk(value, depth + 1, true);
        else if (key === 'url' || key === 'href') add(value, explicit);
        else if (['data', 'output', 'result', 'results'].includes(key))
          walk(value, depth + 1, explicit);
      }
  }
  try {
    walk(JSON.parse(text));
  } catch {
    for (const match of text.matchAll(/!\[[^\]]*\]\((https:\/\/[^\s)]+)\)/g))
      add(match[1], true);
    add(text.trim());
  }
  return [...links].slice(0, 8);
}
