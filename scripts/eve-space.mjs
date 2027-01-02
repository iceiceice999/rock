import { setTimeout as sleep } from 'node:timers/promises';
import { scenes, sky } from './eve-space-art.mjs';

const themes = Object.keys(scenes);
const interval = 80;
const color = (text, code, depth) => depth ? '\x1b[' + code + 'm' + text + '\x1b[0m' : text;
// Only fixed internal labels are drawn, never request or model text.
const width = s => [...s].reduce((n, c) => n + (c.codePointAt(0) >= 0x3000 ? 2 : 1), 0);

function capabilities({stdin, stdout, stderr, env}) {
  const choice = env.EVE_SPACE;
  const tty = stdin.isTTY && stdout.isTTY && stderr.isTTY && !env.CI && env.TERM !== 'dumb';
  const enabled = tty && choice !== 'off' && choice !== '0';
  const bits = enabled && env.NO_COLOR === undefined ? stderr.getColorDepth?.(env) ?? 4 : 0;
  return {
    enabled, plain: choice === 'plain' || env.REDUCE_MOTION === '1',
    theme: themes.includes(choice) ? choice : null,
    depth: bits >= 24 ? 3 : bits >= 8 ? 2 : bits >= 4 ? 1 : 0,
  };
}

// Redraw only the rows we wrote. The cursor remains visible and readline
// retains control of input, echo and cancellation.
function surface(out) {
  let height = 0;
  function paint(lines) {
    const count = Math.max(height, lines.length);
    if (!count) return;
    let frame = height > 1 ? '\x1b[' + (height - 1) + 'A' : '';
    for (let i = 0; i < count; i++) {
      if (i) frame += '\n';
      frame += '\r\x1b[2K' + (lines[i] ?? '');
    }
    const back = count - Math.max(1, lines.length);
    if (back) frame += '\x1b[' + back + 'A';
    out.write(frame + '\r');
    height = lines.length;
  }
  return { paint, clear: () => paint([]) };
}

function card(theme, title, detail, p, time, columns, rows, depth, finished) {
  const status = finished ? color(detail, '92', depth) : color(detail, '96', depth);
  if (rows >= 4 && columns >= 32 + Math.max(width(title), width(detail))) {
    const art = sky(theme, p, time, depth);
    art[1] += '  ' + color(title, '1', depth);
    art[2] += '  ' + status;
    return art;
  }
  const icon = finished ? '*' : '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[Math.floor(time * 10) % 10];
  if (columns > width(title) + width(detail) + 4) return [icon + ' ' + title + '  ' + status];
  return [columns > 2 + width(detail) ? icon + ' ' + status : icon];
}

export function galleryFrame(picks, p, seconds, {columns = 80, rows = 24, depth = 0} = {}) {
  const tall = rows >= picks.length * 4;
  const gap = tall && rows >= picks.length * 5 - 1;
  const lines = [];
  for (const theme of picks) {
    if (gap && lines.length) lines.push('');
    const detail = p === 1 ? '✓ done' : Math.floor(p * 100) + '%';
    lines.push(...card(theme, scenes[theme], detail, p, seconds, columns, tall ? 4 : 1, depth, p === 1));
  }
  return lines.slice(0, Math.max(rows, 1));
}

export async function previewSpace(args, io = process) {
  const usage = 'npm run eve -- space [' + themes.join('|') + ']';
  if (args.length === 1 && args[0] === '--help') {
    io.stdout.write(usage + '\nEVE_SPACE=moon などで固定、plain で静止表示、off で非表示。\n');
    return;
  }
  if (args.length > 1 || (args.length && !themes.includes(args[0]))) throw Error(usage);
  const picks = args.length ? args : themes;
  const { enabled, plain, depth } = capabilities(io);
  const out = io.stderr;
  if (!enabled || plain) {
    io.stdout.write(picks.map(id => scenes[id] + '  (EVE_SPACE=' + id + ')').join('\n') + '\n');
    return;
  }
  const display = surface(out);
  const start = performance.now();
  const cancel = new AbortController();
  const stop = () => cancel.abort();
  io.once('SIGINT', stop);
  try {
    while (!cancel.signal.aborted) {
      const time = (performance.now() - start) / 1000;
      const p = Math.min(1, time / 5.5);
      display.paint(galleryFrame(picks, p, time, {columns:out.columns, rows:out.rows, depth}));
      if (p === 1) {
        out.write('\n');
        return;
      }
      await sleep(interval, undefined, {signal:cancel.signal});
    }
  } catch (error) {
    if (!cancel.signal.aborted) throw error;
  } finally {
    io.off('SIGINT', stop);
    if (cancel.signal.aborted) {
      display.clear();
      io.exitCode = 130;
    }
  }
}

// Only foreground CLI entry points call this. Do not invent percentages for
// inference. The unmeasured animation reverses before its completion pose.
export async function withSpace(theme, title, work, outcome = () => 'done', io = process) {
  const {enabled, plain, depth, theme:preferred} = capabilities(io);
  const out = io.stderr;
  const display = surface(out);
  const files = [];
  let custom;
  if (enabled && !plain && !preferred) {
    const id = io.env.EVE_SPACE ?? (await import('./eve-kit-settings.mjs')).preference(io.env);
    if (id) {
      const { waitTheme, waitFrame } = await import('./eve-kit-wait.mjs');
      const item = waitTheme(id);
      if (item) custom = options => waitFrame(item, options);
    }
  }
  let start = performance.now();
  let timer, shown = false, count;
  const draw = () => {
    if (out.writableNeedDrain) return;
    if (plain) {
      if (!shown) out.write(title + '…\n');
    } else {
      const time = (performance.now() - start) / 1000;
      const fraction = count ? count.done / count.total : 0.5 - 0.47 * Math.cos(time * 0.85);
      const detail = count
        ? count.done + '/' + count.total + '  ' + Math.floor(fraction * 100) + '%'
        : Math.floor(time) + '秒';
      const columns = out.columns ?? 80, rows = out.rows ?? 24;
      let lines;
      if (custom) {
        try { lines = custom({title, detail, time, p:fraction, known:!!count, columns, rows, depth, files}); }
        catch { custom = undefined; } // An optional renderer must never interrupt a job.
      }
      display.paint(lines ?? card(preferred ?? theme, title, detail, fraction, time, columns, rows, depth, false));
    }
    shown = true;
  };
  function schedule() {
    if (!enabled) return;
    timer = setTimeout(() => {
      draw();
      if (!plain) timer = setInterval(draw, interval);
    }, Math.max(0, 300 - (performance.now() - start)));
  }
  schedule();
  const controls = {
    files(...names) { files.push(...names); },
    progress(done, total) {
      if (Number.isInteger(done) && Number.isInteger(total) && total > 1 && done >= 0 && done < total)
        count = {done, total};
    },
    log(text) {
      display.clear();
      out.write(text + '\n');
    },
    async pause(ask) {
      clearTimeout(timer);
      display.clear();
      const since = performance.now();
      try { return await ask(); }
      finally {
        start += performance.now() - since;
        schedule();
      }
    },
  };
  let state = 'error';
  try {
    const result = await work(controls);
    state = outcome(result);
    return result;
  } finally {
    clearTimeout(timer);
    display.clear();
    if (shown) {
      const label = state === 'done' ? color('✓ 完了', '92', depth)
        : state === 'review' ? color('要確認', '93', depth) : color('停止', '91', depth);
      out.write(label + '  ' + ((performance.now() - start) / 1000).toFixed(1) + '秒\n');
    }
  }
}
