import { emitKeypressEvents } from 'node:readline';
import { clean, clip, measure, sgr } from './eve-kit-display.mjs';
import { preference, savePreference } from './eve-kit-settings.mjs';
import { art, fileMap } from './eve-kit-art.mjs';
import { panels } from './eve-kit-panels.mjs';
import { playCards } from './eve-kit-play.mjs';
import { toolCards } from './eve-kit-tools.mjs';

const titles = {
  planets:'惑星', illusions:'錯視', space:'宇宙', animals:'動物', critters:'小さな動物', safari:'サファリ',
  working:'作業中', bones:'骨格', glitches:'グリッチ', actions:'アクション', git:'Git', wins:'成功',
  downloads:'ダウンロード', uploads:'アップロード', fails:'失敗', bars:'進捗バー', tqdm:'進捗バー',
  zoo:'動物バー', blood:'血流', toys:'おもちゃ', spinners:'スピナー', loaders:'ローダー', lines:'複数行',
  live:'動く指標', effects:'文字効果', agent:'エージェント', jobs:'ジョブ', controls:'操作', play:'遊ぶ',
  tools:'ツール', scenery:'風景',
};
export const cards = [...art, ...panels, ...playCards, ...toolCards].map(item => ({
  ...item, wait:item.id === 'stars' || !!item.wait,
  title:titles[item.group] ?? item.group,
}));
const help = [
  'Eve  terminal kit     ' + cards.length + ' 種類',
  'npm run eve -- kit                      表示を探して試す',
  'npm run eve -- kit planets/earth        名前で開く',
  'npm run eve -- kit 動物 --list          日本語や英語で絞り込む',
  'npm run eve -- kit --json               名前・分類・設定可否を取得',
  'npm run eve -- kit stars --files a.js +b.js    + は編集したファイル',
  'npm run eve -- kit charts/line --numbers 2 3 8 5',
  'npm run eve -- kit effects/wave --text "Eve"',
  'npm run eve -- kit planets/earth --save        待ち時間に使う',
  'npm run eve -- kit --reset                     既定に戻す',
  '↑↓ 選択   ←→ 分類   / 検索   Enter 操作・拡大   s 保存   Space 一時停止   q 終了',
  '見本はオフラインです。--once で静止画。EVE_SPACE=plain で静止、off で待ち表示なし。',
].join('\n');

const search = (list, query) => {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return list.filter(c => terms.every(term =>
    [c.id,c.label,c.group,c.title].join(' ').toLowerCase().includes(term)));
};
const aliases = {planet:'planets', illusion:'illusions', animal:'animals', spinner:'spinners',
  bar:'bars', loader:'loaders', chart:'charts', action:'actions', win:'wins', fail:'fails',
  glitch:'glitches', upload:'uploads', download:'downloads', print:'effects'};
const normalize = name => Object.hasOwn(aliases,name) ? aliases[name] : name;

function parse(args) {
  const flags = new Set();
  let query = '', data, values;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (['--files','--numbers','--text'].includes(arg)) {
      data = arg;
      values = args.slice(i + 1);
      break;
    }
    if (['--list','--json','--once','--save','--reset'].includes(arg)) flags.add(arg);
    else if (!arg.startsWith('-') && !query) query = clean(arg).trim();
    else throw Error(help);
  }
  const result = {flags, query, state:{}};
  const name = normalize(query.toLowerCase());
  const exact = cards.find(c => c.id.toLowerCase() === name);
  const group = cards.filter(c => c.group === name || c.id.startsWith(name + '/'));
  result.list = exact ? [exact] : group.length ? group : search(cards, name);
  if (!result.list.length) throw Error('見つかりません。npm run eve -- kit --list で一覧を表示できます。');
  if (flags.size > 1 || (data && flags.size && !flags.has('--once'))) throw Error(help);
  if (data) {
    if (!values.length || values.length > 128 || result.list.length !== 1) throw Error(help);
    const id = result.list[0].id;
    if (data === '--files' && id === 'stars') {
      result.state.files = values.map(value => {
        const name = clean(value.replace(/^\+/, '')).slice(0, 256);
        if (!name) throw Error('ファイル名を指定してください。');
        return {name, edit:value.startsWith('+')};
      });
    } else if (data === '--numbers' && id.startsWith('charts/')) {
      const numbers = values.map(Number);
      if (numbers.some(n => !Number.isFinite(n) || Math.abs(n) > 1e12) ||
        (id === 'charts/ring' && (numbers.length !== 1 || numbers[0] < 0 || numbers[0] > 1)) ||
        (id === 'charts/candles' && numbers.length % 4)) throw Error('数値を確認してください。ring は 0〜1、candles は4個単位です。');
      result.state.numbers = numbers;
    } else if (data === '--text' && (id.startsWith('effects/') || id === 'live/morse')) {
      result.state.text = clean(values.join(' ')).slice(0, 80);
    } else throw Error(help);
    result.custom = true;
  }
  return result;
}

export function snapshot(item, time, {width = 80, height = 32, state = {}, color = false} = {}) {
  const phase = time % 7;
  const p = Math.min(1, phase / 5.6);
  const lines = item.id === 'stars' && state.files ? fileMap(state.files, time, color)
    : item.render({time, p, done:p === 1, state, width, height, color});
  return lines.map(line => clip(line, width, color));
}

export function gallery(args, env, saved) {
  const {state:initial, custom} = args;
  const all = custom ? args.list : cards;
  let list = all, index = all.indexOf(args.list[0]), query = '', typing = false, focus = false, offset = 0;
  let message = '', state = {...initial}, paused = env.REDUCE_MOTION === '1' || env.EVE_SPACE === 'plain';
  let elapsed = paused ? (initial.files ? initial.files.length * .52 + .6 : 2.4) : 0;
  const current = () => list[index];
  function move(next) {
    index = list.length ? (next + list.length) % list.length : 0;
    elapsed = paused ? 2.4 : 0;
    offset = 0;
    state = {...initial};
    message = '';
  }
  function key(k) {
    if (typing) {
      if (k === 'escape') { query = ''; typing = false; }
      else if (k === 'enter') { typing = false; return; }
      else if (k === 'backspace') query = Array.from(query).slice(0,-1).join('');
      else if (k === 'space' || [...k].length === 1) query = (query + (k === 'space' ? ' ' : clean(k))).slice(0,48);
      list = search(all, query);
      move(0);
      return;
    }
    const item = current();
    if (k === 'escape' || (k === 'q' && !(focus && item?.key))) {
      if (focus) { focus = false; offset = 0; return; }
      if (query && k === 'escape') { query = ''; list = all; move(0); return; }
      return 'quit';
    }
    if ((k === 'pageup' || k === 'pagedown')) {
      offset = Math.max(0, offset + (k === 'pageup' ? -6 : 6));
    } else if (focus && item?.key) {
      item.key(state,k);
      if (k === 'tab' && Number.isInteger(state.focus)) offset = Math.max(0, state.focus * 5 - 2);
    }
    else if (k === 'space') paused = !paused;
    else if (k === 'enter' && item) {
      focus = !focus;
      offset = 0;
      if (focus && ['controls/press','controls/chrome'].includes(item.id)) state.focus = 0;
    }
    else if (focus) {
      if (k === 'down' || k === 'up') offset = Math.max(0, offset + (k === 'down' ? 1 : -1));
    } else if (k === '/') typing = true;
    else if (k === 'backspace') { query = ''; list = all; move(0); }
    else if (k === 's' && item?.wait) {
      try {
        const choice = saved === item.id ? null : item.id;
        savePreference(env, choice);
        saved = choice;
        message = (choice ? '保存しました' : '既定に戻しました') + (env.EVE_SPACE ? '  EVE_SPACE が優先です' : '');
      } catch { message = '保存できません。EVE_SPACE=' + item.id + ' でも使えます'; }
    } else if (k === 'r') move(index);
    else if (k === 'down' || k === 'j') move(index + 1);
    else if (k === 'up' || k === 'k') move(index - 1);
    else if (k === 'home') move(0);
    else if (k === 'end') move(list.length - 1);
    else if (item && ['left','right','tab'].includes(k)) {
      const groups = [...new Set(list.map(c => c.group))];
      const next = groups[(groups.indexOf(item.group) + (k === 'left' ? -1 : 1) + groups.length) % groups.length];
      move(list.findIndex(c => c.group === next));
    }
  }
  function draw(dt, columns, rows, color) {
    if (!paused && !typing) elapsed += dt;
    const w = Math.max(1, columns - 1);
    const cyan = s => sgr(s, '1;96', color), dim = s => sgr(s, '90', color);
    const item = current();
    if (rows < 6 || w < 26) return [clip('Eve  画面を広げる  q 終了',w,color)];
    const pos = item ? (index + 1) + '/' + list.length : '0件';
    const head = cyan('EVE') + '  ' + (typing ? '/ ' + query + '▏' : (item?.title ?? '検索') + '  ' + pos)
      + (paused ? '  Ⅱ 静止' : '') + (query && !typing ? '  / ' + query : '');
    if (!item) return [head, '', '  見つかりません', '  / 再検索   Esc 戻る'].map(line => clip(line,w,color));
    const h = Math.min(rows - 5, 100);
    const side = !focus && w >= 76 && !custom ? Math.min(25, w - 51) : 0;
    const width = w - side;
    const frame = snapshot(item, elapsed, {width, height:h, color, state});
    offset = Math.min(offset, Math.max(0, frame.length - h));
    const lines = [head, cyan(item.label) + '  ' + dim(item.id) + (custom ? '  入力値' : '  見本')
      + (item.id === saved ? '  ★ 設定中' : '')];
    const start = Math.max(0, Math.min(index - Math.floor(h / 2), list.length - h));
    const top = Math.max(0, Math.floor((h - frame.length)/2));
    const pad = ' '.repeat(Math.max(0, Math.floor((width - Math.max(0,...frame.map(measure)))/2)));
    for (let i = 0; i < h; i++) {
      let prefix = '';
      if (side) {
        const other = list[start + i];
        const text = other ? clip((other === item ? '› ' : '  ') + other.id, side - 2, false) : '';
        prefix = (other === item ? cyan(text) : dim(text)) + ' '.repeat(side - measure(text) - 1) + dim('│');
      }
      lines.push(prefix + pad + (frame[i - top + offset] ?? ''));
    }
    lines.push(message || (focus ? (item.key ? '操作中  Tab 選択  ↑↓←→  Space  Enter' : '拡大表示  ↑↓ スクロール') :
      (item.key ? 'Enter 操作する' : 'Enter 拡大') + (item.wait ? '   s ' + (saved === item.id ? '解除' : '待ち時間に使う') : ''))
      + (frame.length > h ? '  PgUp/PgDn' : ''));
    lines.push(typing ? 'Enter 決定   Esc クリア' : focus ? 'Esc 戻る' : '↑↓ 選択   ←→ 分類   / 検索   Space 静止   r 最初から   q 終了');
    return lines.map(line => clip(line, w, color));
  }
  return {key, draw, current, get paused() { return paused || typing; }};
}

async function interactive(view, io) {
  const input = io.stdin, out = io.stdout;
  const wasRaw = !!input.isRaw, flowing = input.readableFlowing;
  const color = io.env.NO_COLOR === undefined && (out.getColorDepth?.(io.env) ?? 4) > 1;
  let last = performance.now(), timer, finish, fail;
  const completed = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
  function paint() {
    if (out.writableNeedDrain) return;
    const now = performance.now();
    try {
      const lines = view.draw(Math.min(.2, (now - last) / 1000), out.columns ?? 80, out.rows ?? 24, color);
      out.write('\x1b[H' + lines.map(line => '\x1b[2K' + line).join('\r\n') + '\x1b[J');
    } catch (error) { fail(error); }
    last = now;
  }
  const interrupt = () => { io.exitCode = 130; finish(); };
  const terminate = () => { io.exitCode = 143; finish(); };
  function press(text, key) {
    if (key.ctrl && key.name === 'c') return interrupt();
    if (key.ctrl && key.name === 'd') return finish();
    if (key.ctrl || (key.meta && key.name !== 'escape')) return;
    try {
      const k = key.name === 'return' ? 'enter' : key.name === 'space' ? 'space'
        : text && [...text].length === 1 && clean(text) ? text : key.name;
      if (k && view.key(k) === 'quit') return finish();
      paint();
    } catch (error) { fail(error); }
  }
  try {
    emitKeypressEvents(input);
    input.setRawMode(true);
    input.on('keypress', press).once('end', finish).resume();
    io.once('SIGINT', interrupt).once('SIGTERM', terminate);
    out.on('resize', paint);
    out.write('\x1b[?1049h\x1b[?25l\x1b[2J');
    paint();
    timer = setInterval(() => { if (!view.paused) paint(); }, 80);
    await completed;
  } finally {
    clearInterval(timer);
    io.off('SIGINT', interrupt).off('SIGTERM', terminate);
    out.off('resize', paint);
    input.off('keypress', press).off('end', finish);
    if (!flowing) input.pause();
    input.setRawMode(wasRaw);
    out.write('\x1b[0m\x1b[?25h\x1b[?1049l');
  }
}

export async function runKit(args, io = process) {
  const write = text => io.stdout.write(text + '\n');
  if (args.includes('--help') || args.includes('-h')) return write(help);
  const parsed = parse(args);
  const {list,flags,state} = parsed;
  const item = list[0];
  if (flags.has('--reset') || flags.has('--save')) {
    const reset = flags.has('--reset');
    if (reset ? parsed.query : (!item.wait || list.length !== 1)) throw Error('待ち表示を1件指定してください。例  kit planets/earth --save');
    savePreference(io.env, reset ? null : item.id);
    return write(reset ? '既定に戻しました。' : '待ち表示を保存しました  ' + item.id);
  }
  if (flags.has('--json')) return write(JSON.stringify(list.map(({id,group,label,wait,key}) => ({id,group,label,wait,interactive:!!key}))));
  const tty = io.stdin.isTTY && io.stdout.isTTY && io.stdin.setRawMode && io.env.TERM !== 'dumb' && !io.env.CI;
  if (flags.has('--list') || (!tty && list.length !== 1 && !flags.has('--once'))) {
    return write(list.map(c => c.id + '  ' + c.title + '  ' + c.label + (c.wait ? '  ★' : '')).join('\n'));
  }
  if (!tty || flags.has('--once')) {
    const time = state.files ? state.files.length * .52 + .6 : 2.4;
    return write([item.id + (parsed.custom ? '' : '  見本'), ...snapshot(item,time,{state})].join('\n'));
  }
  return interactive(gallery(parsed, io.env, preference(io.env)),io);
}
