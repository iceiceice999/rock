import kit from '../toolkits/eve-terminal/kit/index.js';

export const art = [];
const names = {
  space:['月','日食','土星','ブラックホール','彗星','着陸'],
  planets:['太陽','地球','火星','木星','土星','冥王星'],
  illusions:['膨らみ','らせん','トンネル','モアレ','波紋','隠し絵'],
  animals:['チーター','コウモリ','サメ','ヘビ','カエル','クモ'],
  critters:['犬','タコ','恐竜','カニ','ダチョウ','カメレオン','サル','カンガルー','ビーバー','猫','ゾウ','ペンギン'],
  safari:['フクロウ','ヒツジ','カバ','フグ','ペリカン','ユニコーン','ワニ','アルマジロ','ドラゴン','クジラ','ハムスター','アザラシ'],
};
function series(group, values, draw, wait = true) {
  const ids = Array.isArray(values) ? values : Object.keys(values);
  ids.forEach((name, index) => art.push({
    id:group + '/' + name, group, label:names[group]?.[index] ?? name,
    render:frame => draw(name, frame), wait,
  }));
}

function options({time, p, done, color, waiting, known}) {
  return {p, color, end:done ? Math.max(0, time - .45) : null, known:!waiting || known, text:'', said:''};
}
for (const [group, render] of Object.entries({
  planets:kit.planetsLines, illusions:kit.illusionsLines, space:kit.spaceLines,
  animals:kit.animalLines, critters:kit.critterLines, safari:kit.safariLines,
  working:kit.workingLines, bones:kit.bonesLines, glitches:kit.glitchLines,
  actions:kit.actionLines, git:kit.gitLines, wins:kit.winLines,
})) {
  series(group, kit[group === 'git' ? 'GITS' : group.toUpperCase()],
    (name, frame) => render(name, frame.time, options(frame)), !['git','wins'].includes(group));
}
for (const [group, render] of Object.entries({
  downloads:kit.downloadLines, uploads:kit.uploadLines, fails:kit.failLines,
})) {
  series(group, kit[group.toUpperCase()], (name, frame) =>
    render(name, frame.time, frame.p, { ...options(frame), name:'eve.txt', ok:group !== 'fails' }), false);
}

for (const group of ['bars','tqdm','zoo','blood']) {
  series(group, kit[group.toUpperCase()], (name, {p, width, time, done}) =>
    [kit.bar(name, p, Math.min(36, Math.max(16, width - 2)), Math.floor(time * 30), done ? .6 : 0)]);
}
series('toys', kit.TOYS, (name, {p,time,color,done}) =>
  kit.toy(name, p, Math.floor(time * 30), done ? .5 : 0, color));
series('spinners', kit.spinners, (name, {time}) => [kit.frame(name, Math.floor(time * 1000))]);
series('loaders', kit.LOADERS, (name, {p,time,color}) =>
  [kit.loader(name, p, {t:time, color, text:'Eve'})]);
series('lines', kit.LINE_LOADERS, (name, {p,time,color}) =>
  kit.loaderLines(name, p, {t:time, color, steps:['Eve', 'Read', 'Check', 'Report']}), false);
series('live', kit.LIVE, (name, {time,color,state}) =>
  kit.liveLines(name, time, {color, text:state.text ?? 'EVE', jobs:1}));
series('effects', kit.EFFECTS, (name, {time,color,state}) =>
  [kit.effect(name, state.text ?? 'Hello, Eve.', time % 3, {color})], false);

// Files come from the current Eve invocation or an explicit list. Only labels
// are used. No directory traversal or assistant history is involved.
export function fileMap(files, time, color, waiting = false) {
  const stars = kit.starsStart();
  const count = Math.min(files.length, Math.floor(time / .52) + 1);
  for (const file of files.slice(0, count)) {
    kit.starsTouch(stars, file);
    kit.starsStep(stars, .52);
  }
  kit.starsStep(stars, Math.max(0, time - (count - 1) * .52));
  return kit.starsLines(stars, {
    color, done:!waiting && time > files.length * .52 + .3, note:waiting ? 'Eve' : null,
  });
}
