import { art, fileMap } from './eve-kit-art.mjs';
import { clean, clip, measure, sgr } from './eve-kit-display.mjs';

export function waitTheme(id) {
  if (id === 'stars') return {id, render:({state,time,color}) => fileMap(state.files, time, color, true)};
  return art.find(item => item.wait && item.id === id);
}

export function waitFrame(item, {title, detail, time, p, known, columns, rows, depth, files}) {
  const color = depth === 3 ? true : depth === 2 ? 256 : false;
  const stars = item.id === 'stars';
  if (stars && (!files.length || rows < 8 || columns < 50)) return;
  const label = title + '  ' + sgr(detail, '96', depth);
  const room = columns - measure(label) - 3;
  if (room < 4 || rows < 2) return;
  const state = {files:files.map(name => ({name:clean(name)}))};
  const frame = item.render({time, p, color, width:room, height:rows - 1, state, done:false, known, waiting:true});
  if (stars) {
    // Remove empty sky before shrinking the map on a standard 80×24 terminal.
    const sky = frame.slice(0,26);
    while (sky.length > rows - 3) {
      const i = sky.findIndex(line => !clean(line).replace(/[⠀-⣿]/gu, '').trim());
      if (i < 0) break;
      sky.splice(i,1);
    }
    return [...sky.slice(0,rows - 3),frame[28],label].map(line => clip(line, columns - 1, depth));
  }
  if (frame.length >= rows) return;
  // These upstream sheets reserve columns 33–47 for sample captions.
  const max = ['space','planets','illusions'].includes(item.group) ? 30 : 40;
  const lines = frame.map(line => clip(line, max, color));
  const size = Math.max(...lines.map(measure));
  if (room < size) return;
  const middle = Math.floor(lines.length / 2);
  lines[middle] += ' '.repeat(size - measure(lines[middle]) + 2) + label;
  return lines;
}
