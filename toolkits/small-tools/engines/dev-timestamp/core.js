/** Unix 時刻と日時を変え合う（決まった式）。 */
const MAX_MS = 8.64e15;

/**
 * 入れた文字を、時刻（ミリ秒）として読む。
 * 数字だけの時は Unix 時刻。絶対値が 1e11 以上ならミリ秒、それより小さければ秒として読む（秒の 1e11 は西暦 5138 年）。
 * それ以外は、日時の文字（例: 2026-12-04T03:29:00+09:00）として読む。
 */
export function readTime(input) {
  const text = String(input ?? '').trim();
  if (!text) throw new Error('empty');
  let ms;
  let from;
  if (/^[+-]?\d+(?:\.\d+)?$/u.test(text)) {
    const value = Number(text);
    from = Math.abs(value) >= 1e11 ? 'milliseconds' : 'seconds';
    ms = Math.round(from === 'milliseconds' ? value : value * 1000);
  } else {
    from = 'date';
    ms = Date.parse(text);
  }
  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_MS) throw new Error('unreadable');
  return { ms, from };
}

/** 時刻（ミリ秒）を、秒・ミリ秒・UTC の日時・その場所の日時で出す。timeZone を省くと、端末の場所。 */
export function describeTime(ms, locale = 'ja', timeZone = undefined) {
  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_MS) throw new Error('unreadable');
  const date = new Date(ms);
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'long', ...(timeZone ? { timeZone } : {}) });
  return { seconds: Math.floor(ms / 1000), milliseconds: ms, iso: date.toISOString(), local: format.format(date), zone: format.resolvedOptions().timeZone };
}
