// 合体ラボ（試作）。式は NoahLab（リポジトリの lib/ と、机 desk.ts を、1 つにまとめた物）。このファイルは、画面の動きだけ。
// 画面の数字は、動かして試すための見本の数字。本物の記録ではない。保存はしない（開き直すと最初に戻る）。
(() => {
  'use strict';
  const L = window.NoahLab;
  let D = L.noahLabDesk();
  // 記録を引く関数は、机の物をそのまま使う（式は、この関数ごとに、計算した姿を覚えている。机を作り直したら、関数も替える）。
  let lookup = D.lookup;

  // ---------------------------------------------------------------- 小さな道具
  const $ = (selector, root = document) => root.querySelector(selector);
  function el(tag, attrs = {}, ...kids) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === false || value === null || value === undefined) continue;
      if (key === 'class') node.className = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return node;
  }
  const yen = (x) => `¥${Math.round(x).toLocaleString('ja-JP')}`;
  const pct = (x, digits = 0) => `${(x * 100).toFixed(digits)} %`;
  const share = (fraction) => L.noahFractionNumber(fraction);
  const lineOf = (ref) => L.noahGenomeLine(ref);
  const short = (ref) => ref.replace(/@1$/u, '').replace(/@(\d+)$/u, '（$1 版）');
  const lookupSpecies = (id) => L.noahCreatureSpecies(id);

  // ---------------------------------------------------------------- 状態
  const S = {
    inputs: () => D.inputs,   // 個体 → 成長の入力（見本の数字）
    selected: null,
    picks: [],                // 合体に入れる個体（最初が土台）
    units: new Map(),         // 合体に入れる個体 → 工程の数
    own: 0, topic: 'money',
    tab: 'evolve', panel: null,
    touched: false,           // 見本の机を、人が変えたか（変えていない間は、絵のセットを入れた時に、十二支の机に並べ直す）
    art: { on: false, set: null, note: [], out: null },   // 絵のセット。set は { name, style, frame, shows?, base: { 種: 絵 }, made: { 姿の鍵: 絵 } }
  };
  const inputOf = (line) => D.inputs.get(line) ?? L.NOAH_LAB_INPUT;

  /** 入力（見本の数字）から、記録の形を作る。 */
  function recordOf(line) {
    const i = inputOf(line);
    const accepted = Math.round(i.accepted), runs = Math.max(accepted, Math.round(accepted / i.rate));
    const users = Math.round(i.users);
    // 月ごとのゆれは「−ゆれ・0・＋ゆれ」をくり返す（平均は変わらない）。
    const wave = [-1, 0, 1];
    return {
      kind: i.kind, runs, accepted,
      minutes: accepted * i.minutes, costYen: accepted * i.cost, ownerMinutes: accepted * i.hands,
      users, returning: Math.round(users * i.again),
      // Noah の「王冠」（1 人 1 票）。使った人のうち、王冠を付けた人。星の評価は Noah にまだ無いので、0 件。
      endorsed: Math.round(users * i.crownRate),
      monthlyNetYen: Array.from({ length: Math.round(i.months) }, (_, m) => Math.round(i.monthly * (1 + i.swing * wave[m % 3]))),
      ratingSum: 0, ratingCount: 0,
      paperDailyReturns: Array.from({ length: Math.round(i.paperDays) }, (_, d) => (i.paperMean + i.paperSwing * (d % 2 ? 1 : -1)) / 100),
      topBuyerShare: i.buyer,
    };
  }
  /** はちまきの順位を出すための、見本の相手 99 体（ふつうの成績の並び）。 */
  const PEERS = {
    net: Array.from({ length: 99 }, (_, i) => Math.round(1500 * 1.07 ** i)),
    rating: Array.from({ length: 99 }, (_, i) => 0.5 * 1.073 ** i),
    paper: Array.from({ length: 99 }, (_, i) => i * 0.03),
  };

  // ---------------------------------------------------------------- 計算（成長・珍しさ・評価額）
  let memo = null;
  /** 机の上の全部の個体の、成長と評価をまとめて計算する（親の実績が、子の見込みと理論値に入る）。 */
  function compute() {
    const worth = new Map(), tray = D.tray;
    const stepOf = (record) => (record.accepted > 0 ? { sure: record.accepted / record.runs, minutes: record.minutes / record.accepted, costYen: record.costYen / record.accepted, ownerMinutes: record.ownerMinutes / record.accepted } : {});
    const go = (ref, rarityTop) => {
      const key = `${ref}|${rarityTop ?? ''}`;
      if (worth.has(key)) return worth.get(key);
      const genome = lookup(ref), record = recordOf(lineOf(ref));
      const count = new Map();
      const mine = (gene) => lineOf(gene.origin) === lineOf(genome.ref);
      for (const gene of genome.active) if (!mine(gene)) count.set(gene.origin, (count.get(gene.origin) ?? 0) + 1);
      const parents = [...count].map(([origin, units]) => { const parent = go(origin); return { share: units / genome.active.length, medal: parent.gear.medal ?? 0, expectedMonthlyYen: parent.valuation.expectedMonthlyYen }; });
      const steps = genome.parents.length ? genome.active.map((gene) => (mine(gene) ? {} : stepOf(recordOf(lineOf(gene.origin))))) : [];
      const result = L.noahWorth(record, { steps, parents, peers: PEERS[record.kind], rarityTop });
      worth.set(key, result);
      return result;
    };
    // 珍しさ: 机の上のほかの個体と比べる。
    const traits = new Map(tray.map((ref) => [ref, L.noahTraits(L.noahPhenotype(lookup(ref), lookup), go(ref).gear)]));
    const rarity = new Map(tray.map((ref) => [ref, L.noahRarity(traits.get(ref), L.noahCensus(tray.filter((other) => other !== ref).map((other) => traits.get(other))))]));
    const top = new Map(tray.map((ref) => [ref, (1 + tray.filter((other) => other !== ref && rarity.get(other).bits > rarity.get(ref).bits).length) / tray.length]));
    memo = { worth: (ref) => go(ref, tray.includes(ref) ? top.get(ref) : undefined), rarity: (ref) => rarity.get(ref), top: (ref) => top.get(ref) };
  }
  const worthOf = (ref) => memo.worth(ref);
  const phenotypeOf = (ref) => L.noahPhenotype(lookup(ref), lookup);

  // ---------------------------------------------------------------- 絵（図形の絵か、絵のセットか）
  const artOn = () => S.art.on && Boolean(S.art.set);
  const hasBase = (species) => Boolean(S.art.set?.base[species]);
  const hasMade = (key) => Boolean(S.art.set?.made[key]);
  /** 絵に出す部位（セットごとに決める。全身が動物の絵か、頭だけが動物の絵か）。絵に出さない部位は、絵では替えない。 */
  const shows = () => L.noahArtShows(S.art.set);
  /** その種の絵（無ければ、科の代表の絵。それも無ければ null）。 */
  function baseSrc(species) {
    const found = L.noahArtBaseSpecies(species, hasBase);
    return found ? S.art.set.base[found] : null;
  }
  /**
   * 1 体の絵。図形の絵の時は、式が描いた SVG。絵のセットの時は、
   * 1 種だけの姿 → セットの絵。合体した姿 → 描いた絵があれば、その絵。無ければ「設計図」（顔の動物の絵と、部位をくれた動物の小さな絵）。
   * size: xs（とても小さい）・s（札）・l（大きく見せる所。絵を切らない）。
   */
  function art(phenotype, { gear = {}, label = '', size = 's' } = {}) {
    const shape = () => el('span', { class: 'art', html: L.noahCreatureSvg(phenotype, { gear, label }) });
    if (!artOn()) return shape();
    const picture = L.noahArtPicture(phenotype, hasMade, shows());
    if (picture.kind === 'made') return el('span', { class: `pic pic-${size}` }, el('img', { class: 'pic-main', src: S.art.set.made[picture.key], alt: label }));
    const src = baseSrc(picture.kind === 'base' ? picture.species : picture.main);
    if (!src) return shape();   // この科の絵が、セットに無い。図形の絵で代える。
    const filter = L.noahArtToneFilter(picture.tone);
    const main = el('img', { class: 'pic-main', src, alt: picture.kind === 'base' ? label : (label ? `${label}（絵はまだ。設計図）` : ''), style: filter ? `filter:${filter}` : null });
    if (picture.kind === 'base') return el('span', { class: `pic pic-${size}` }, main);
    const shown = picture.others.slice(0, { xs: 0, s: 2, l: 3 }[size]), rest = picture.others.length - shown.length;
    return el('span', { class: `pic pic-${size} pic-plan`, title: '絵はまだありません。設計図です。' }, main,
      shown.length || rest > 0 ? el('span', { class: 'pic-others', 'aria-hidden': 'true' },
        shown.map((item) => { const other = baseSrc(item.species); return el('span', { class: 'pic-other' }, other ? el('img', { src: other, alt: '' }) : el('i', { text: lookupSpecies(item.species).name.slice(0, 1) }), el('b', { text: String(item.seats) })); }),
        rest > 0 ? el('span', { class: 'pic-more', text: `+${rest}` }) : null) : null,
      size === 'l' ? el('span', { class: 'pic-flag', text: '絵はまだ（設計図）' }) : el('span', { class: 'pic-dot', 'aria-hidden': 'true' }));
  }
  const artOf = (ref, options = {}) => art(phenotypeOf(ref), { ...options, gear: options.gear === false ? {} : worthOf(ref).gear });

  /** 机を作り直す。kind は full（図形の絵の見本）か zodiac（十二支の 12 体）。 */
  function reseed(kind) {
    D = L.noahLabDesk();
    lookup = D.lookup;
    S.selected = D.seed(kind);
    S.picks = []; S.units.clear(); S.own = 0; S.touched = false; S.tab = 'evolve';
  }
  /** 今のセットの中身を替える（絵を 1 枚足す・絵の型を変える など）。前に書き出した注文書の箱は、古くなるので、片付ける。 */
  function changeSet(next) { S.art.set = next; S.art.out = null; }
  /** 絵のセットを入れる。見本の机を人が変えていなければ、十二支の机に並べ直す。 */
  function applySet(set, note = []) {
    S.art = { on: true, set, note, out: null };
    if (!S.touched) reseed('zodiac');
    render();
  }

  const MAX_SIDE = 768;
  function readImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), image = new Image();
      image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`絵として読めません: ${file.name}`)); };
      image.src = url;
    });
  }
  /** 絵を、長い辺 768 px までに縮めて、WebP（だめなら JPEG）の文字列にする。元のファイルは変えない。 */
  async function shrink(file) {
    const image = await readImage(file);
    const width = image.naturalWidth || 512, height = image.naturalHeight || 512, scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL('image/webp', 0.86);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.88);
  }
  const emptySet = () => ({ name: '名前の無いセット', style: '', frame: 'full', base: {}, made: {} });
  /**
   * えらんだ絵を、動物に割り当てて、セットに入れる（名前で見分ける。見分けられない絵は、十二支の順に入れる）。
   * 今のセットに足す（同じ動物の絵は、入れ替える）。今のセットが見本の時は、新しいセットを始める。
   */
  async function loadBase(files) {
    const set = S.art.set && !S.art.set.sample ? { ...S.art.set, base: { ...S.art.set.base } } : emptySet();
    const byName = new Map(files.map((file) => [file.name, file]));
    const assignment = L.noahArtAssign([...byName.keys()]);
    const note = [];
    try {
      for (const [species, name] of Object.entries(assignment.picks)) set.base[species] = await shrink(byName.get(name));
    } catch (error) { note.push(String(error.message ?? error)); }
    const nameOf = (species) => lookupSpecies(species).name;
    if (assignment.guessed.length) note.push(`名前で動物を見分けられなかった絵が ${assignment.guessed.length} 枚あります。十二支の空いている所へ、名前の順に入れました。下の並びで確かめてください。`);
    if (assignment.extra.length) note.push(`使わなかった絵: ${assignment.extra.join('、')}`);
    const missing = L.NOAH_ART_BASE.filter((item) => !set.base[item.species]);
    if (missing.length) note.push(`絵が無い動物: ${missing.map((item) => `${item.kanji} ${nameOf(item.species)}`).join('、')}（図形の絵で代えます）`);
    if (set.name === '名前の無いセット' && files.length) set.name = `えらんだ絵（${Object.keys(set.base).length} 枚）`;
    applySet(set, note);
  }
  /** 見本のセット: 図形の絵を、12 枚の絵として入れる（絵のセットの動きを、絵が無くても試せる）。 */
  function sampleSet() {
    const desk = L.noahLabDesk(), base = {};
    for (const item of L.NOAH_ART_BASE) base[item.species] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(L.noahCreatureSvg(L.noahPhenotype(desk.spawn(item.species), desk.lookup)))}`;
    return { name: '見本（図形の絵を、12 枚の絵として使う）', style: '', frame: 'full', base, made: {}, sample: true };
  }
  /** 外から来たセット（ファイル・組み立ての時に入れた物）を確かめる。絵は、data:image/ で始まる文字列だけを通す（外の URL は読まない）。 */
  function cleanSet(raw) {
    if (!raw || raw.schema !== L.NOAH_ART_SET_SCHEMA) throw new Error('絵のセットのファイルではありません。');
    const pictures = (map, ok) => Object.fromEntries(Object.entries(map ?? {}).filter(([key, value]) => ok(key) && typeof value === 'string' && value.startsWith('data:image/')));
    const species = new Set(L.NOAH_SPECIES_LIST.map((kind) => kind.id));
    const set = { name: String(raw.name ?? '名前の無いセット').slice(0, 80), style: String(raw.style ?? '').slice(0, 600), frame: raw.frame === 'head' ? 'head' : 'full', base: pictures(raw.base, (key) => species.has(key)), made: pictures(raw.made, (key) => /^look-[0-9a-f]{12}$/u.test(key)) };
    // 絵に出す部位を、自分で決めた並び（フォルダの set.json の shows）。知らない名前は捨てる。
    if (Array.isArray(raw.shows)) set.shows = L.NOAH_SLOTS.filter((slot) => raw.shows.includes(slot));
    return set;
  }
  const exportSet = () => JSON.stringify({ schema: L.NOAH_ART_SET_SCHEMA, name: S.art.set.name, style: S.art.set.style, frame: S.art.set.frame, shows: S.art.set.shows, base: S.art.set.base, made: S.art.set.made });
  const promptOf = (order) => (S.art.set?.style ? `${order.prompt}\nArt style: ${S.art.set.style}` : order.prompt);
  /** 机の上の個体の、絵の注文書（まだ絵が無い姿だけ。土台の絵が先に来る順）。 */
  const ordersNow = () => D.orders(hasMade, shows());
  const exportOrders = () => JSON.stringify({
    schema: 'noah-creature-orders/1', set: S.art.set.name, style: S.art.set.style, shows: shows(),
    orders: ordersNow().map((order) => ({ ...order, prompt: promptOf(order), images: L.noahArtOrderImages(order, hasBase) })),
  }, null, 2);
  // Claude のアーティファクトの中では、ページが自分で始める保存は、止められる。そこが用意した保存の口（downloads）がある時は、それを使う。
  // 手元で開いたファイルには window.claude が無いので、ふつうの保存（リンク）を使う。
  const FRAMED = typeof window.claude?.use === 'function';
  let saver = null;
  if (FRAMED) Promise.resolve().then(() => window.claude.use('downloads')).then((downloads) => { saver = downloads; }, () => {});
  /** ファイルとして保存する。保存できない所のために、小さい物（box が true）は、コピーできる箱にも出す。押した時に、そのまま呼ぶ。 */
  async function save(name, text, box) {
    if (box) S.art.out = { name, text };
    if (saver) {
      // 保存してよいかは、見ている人が決める。断った時（declined）は、何もしない。
      try { await saver.save({ filename: name, data: text }); } catch (error) {
        if (error?.code !== 'declined') { S.art.note = [`保存できませんでした: ${name}${box ? '。下の箱からコピーしてください。' : ''}`]; render(); }
      }
      return;
    }
    if (FRAMED) { S.art.note = [`この画面では、ファイルを保存できません: ${name}${box ? '。下の箱からコピーしてください。' : ''}`]; return; }
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), link = el('a', { href: url, download: name });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch { /* 保存できない所では、下の箱からコピーする。 */ }
  }
  /** 絵をえらぶ押す所。input は、札の上に透明に重ねる（押せる。キーボードでも選べる）。 */
  function filePick(label, { multiple = false, accept = 'image/*', cls = 'secondary', onfiles }) {
    return el('label', { class: `file ${cls}` }, el('span', { text: label }),
      el('input', { type: 'file', accept, multiple, 'aria-label': label, onchange: async (event) => { const files = [...event.target.files]; event.target.value = ''; if (files.length) await onfiles(files); } }));
  }

  // ---------------------------------------------------------------- 机（個体の並び）
  function renderTray() {
    const list = $('#tray-list');
    list.replaceChildren(...D.tray.map((ref) => {
      const phenotype = phenotypeOf(ref), worth = worthOf(ref), order = S.picks.indexOf(ref);
      return el('article', { class: `card${ref === S.selected ? ' is-selected' : ''}${order >= 0 ? ' is-picked' : ''}` },
        el('button', { class: 'card-face', type: 'button', 'aria-pressed': String(ref === S.selected), 'aria-label': `${phenotype.name}（${phenotype.generation} 代目）を見る`, onclick: () => { S.selected = ref; render(); if (window.matchMedia('(max-width: 899px)').matches) $('#sheet').scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
          el('span', { class: 'card-art' }, artOf(ref)),
          el('span', { class: 'card-name', text: phenotype.name }),
          el('span', { class: 'card-meta', text: `${phenotype.generation} 代目・Lv ${worth.level}` })),
        el('button', { class: 'card-pick', type: 'button', 'aria-pressed': String(order >= 0), 'aria-label': order >= 0 ? `${phenotype.name}を合体から外す` : `${phenotype.name}を合体に入れる`, onclick: () => togglePick(ref) },
          order >= 0 ? (order === 0 ? '土台' : String(order + 1)) : '＋'));
    }));
    $('#tray-count').textContent = `${D.tray.length} 体`;
    const fuseButton = $('#fuse-open');
    fuseButton.disabled = S.picks.length < 1;
    fuseButton.textContent = S.picks.length ? `合体する（${S.picks.length} 体）` : '合体する（まず個体を選ぶ）';
    $('#art-open').textContent = artOn() ? '絵のセット（入っています）' : '絵のセット';
    $('#foot').textContent = artOn()
      ? '動物は、現実の動物の名前です。絵は、読み込んだ絵のセットです。合体した姿の絵は、画像モデルが描いた絵を読み込むまで、設計図（顔の動物の絵と、部位をくれた動物の小さな絵）を出します。式は、リポジトリの lib/ と同じ物です。'
      : '動物は、現実の動物の名前です。絵は、数の表から式で描いた Noah 独自の絵です。式は、リポジトリの lib/noah-genome.ts・lib/noah-creature.ts・lib/noah-creature-svg.ts・lib/noah-agent-worth.ts・lib/noah-creature-art.ts と同じ物です。';
  }
  function togglePick(ref) {
    if (S.picks.includes(ref)) { S.picks = S.picks.filter((item) => item !== ref); S.units.delete(ref); } else if (S.picks.length < 6) { S.picks.push(ref); S.units.set(ref, 1); }
    if (S.picks.length && S.panel !== 'fuse') { S.panel = 'fuse'; S.topic = lookup(S.picks[0]).topic; }
    if (!S.picks.length && S.panel === 'fuse') S.panel = null;
    render();
  }

  // ---------------------------------------------------------------- 生む・合体する・絵のセット
  function renderPanel() {
    const host = $('#panel');
    if (S.panel === 'spawn') {
      // 絵のセットの時は、絵がある動物だけを並べる（絵が 1 枚も無い科は、代表を図形の絵で出す）。
      const listed = (family) => {
        const all = L.NOAH_SPECIES_LIST.filter((kind) => kind.family === family);
        if (!artOn()) return all;
        const pictured = all.filter((kind) => hasBase(kind.id));
        return pictured.length ? pictured : all.slice(0, 1);
      };
      host.replaceChildren(el('div', { class: 'panel' },
        el('div', { class: 'panel-head' }, el('h3', { text: '1 代目を生む' }), el('button', { class: 'ghost', type: 'button', onclick: () => { S.panel = null; render(); } }, '閉じる')),
        el('p', { class: 'note', text: '本番では、動物は選べません。分野で科（十二支）が決まり、その中の種・色あい・印は、台帳が決めます。ここは試作なので、選んで生めます。' }),
        ...L.NOAH_FAMILIES.map((family) => el('div', { class: 'family' },
          el('div', { class: 'family-name' }, el('b', { text: L.NOAH_FAMILY_VIEW[family].kanji }), ` ${L.NOAH_FAMILY_VIEW[family].topicLabel}`),
          el('div', { class: 'chips' }, listed(family).map((kind) => el('button', { class: 'chip', type: 'button', onclick: () => { S.selected = D.spawn(kind.id).ref; S.touched = true; S.tab = 'evolve'; render(); } }, kind.name)))))));
      return;
    }
    if (S.panel === 'art') { host.replaceChildren(artPanel()); return; }
    if (S.panel === 'fuse' && S.picks.length) {
      const parts = S.picks.map((ref) => [lookup(ref), S.units.get(ref) ?? 1]);
      const draft = D.draft(parts, S.own, S.topic);
      const phenotype = L.noahPhenotype(draft, lookup);
      const stepper = (value, set, min, max, label) => el('span', { class: 'stepper' },
        el('button', { type: 'button', 'aria-label': `${label}を減らす`, disabled: value <= min, onclick: () => { set(value - 1); render(); } }, '−'),
        el('output', { text: String(value) }),
        el('button', { type: 'button', 'aria-label': `${label}を増やす`, disabled: value >= max, onclick: () => { set(value + 1); render(); } }, '＋'));
      host.replaceChildren(el('div', { class: 'panel' },
        el('div', { class: 'panel-head' }, el('h3', { text: '合体する' }), el('button', { class: 'ghost', type: 'button', onclick: () => { S.picks = []; S.units.clear(); S.own = 0; S.panel = null; render(); } }, 'やめる')),
        el('div', { class: 'fuse-grid' },
          el('div', { class: 'fuse-list' },
            ...parts.map(([genome, count], index) => el('div', { class: 'fuse-row' },
              el('span', { class: 'fuse-art' }, artOf(genome.ref, { gear: false, size: 'xs' })),
              el('span', { class: 'fuse-name' }, el('b', { text: phenotypeOf(genome.ref).name }), el('small', { text: index === 0 ? '土台（顔・体の色・胴が残る）' : `${index + 1} 番目` })),
              el('span', { class: 'fuse-count' }, stepper(count, (value) => S.units.set(genome.ref, value), 1, 6, `${phenotypeOf(genome.ref).name}の工程`), el('small', { text: '工程' })))),
            el('div', { class: 'fuse-row' },
              el('span', { class: 'fuse-name' }, el('b', { text: '自分で書く工程' }), el('small', { text: '書いた分だけ、自分の分野の動物が入る' })),
              el('span', { class: 'fuse-count' }, stepper(S.own, (value) => { S.own = value; }, 0, 6, '自分で書く工程'), el('small', { text: '工程' }))),
            el('label', { class: 'fuse-row' },
              el('span', { class: 'fuse-name' }, el('b', { text: '生まれる個体の分野' }), el('small', { text: '札の色と、自分で書いた工程の動物が決まる' })),
              el('select', { id: 'fuse-topic', onchange: (event) => { S.topic = event.target.value; render(); } }, L.NOAH_FAMILIES.map((family) => el('option', { value: L.NOAH_FAMILY_VIEW[family].topic, selected: L.NOAH_FAMILY_VIEW[family].topic === S.topic }, `${L.NOAH_FAMILY_VIEW[family].kanji} ${L.NOAH_FAMILY_VIEW[family].topicLabel}`))))),
          el('div', { class: 'fuse-preview' },
            el('span', { class: 'fuse-result' }, art(phenotype, { size: 'l' })),
            el('b', { class: 'fuse-result-name', text: phenotype.name }),
            el('span', { class: 'note', text: `${phenotype.generation} 代目。土台から ${phenotype.changed.length} つの部位が変わる。` }),
            el('span', { class: 'note', text: phenotype.species.filter((item) => item.seats > 0).map((item) => `${lookupSpecies(item.id).name} ${item.seats}`).join('・') }),
            el('button', { class: 'primary', type: 'button', onclick: () => { const genome = D.commit(draft); S.touched = true; S.selected = genome.ref; S.picks = []; S.units.clear(); S.own = 0; S.panel = null; S.tab = artOn() ? 'art' : 'evolve'; render(); } }, '合体を記録する')))));
      return;
    }
    host.replaceChildren();
  }

  /** 絵のセットの箱。絵を 12 枚えらぶ・見本で試す・書き出す・読み込む。 */
  function artPanel() {
    const set = S.art.set, on = artOn();
    const count = set ? L.NOAH_ART_BASE.filter((item) => set.base[item.species]).length : 0;
    const orders = on ? ordersNow() : [];
    const slot = (item) => {
      const src = set?.base[item.species];
      return el('label', { class: 'file art-slot', title: `${item.kanji} ${item.name} の絵を替える` },
        src ? el('span', { class: 'pic pic-s' }, el('img', { class: 'pic-main', src, alt: '' })) : el('span', { class: 'art-empty', 'aria-hidden': 'true', text: item.kanji }),
        el('b', { text: `${item.order}. ${item.kanji} ${item.name}` }),
        el('small', { text: `${L.NOAH_FAMILY_VIEW[item.family].topicLabel}・${src ? '替える' : '入れる'}` }),
        el('input', { type: 'file', accept: 'image/*', 'aria-label': `${item.kanji} ${item.name} の絵をえらぶ`, onchange: async (event) => {
          const file = event.target.files[0]; event.target.value = '';
          if (!file) return;
          const next = set ? { ...set, base: { ...set.base }, sample: false } : emptySet();
          try { next.base[item.species] = await shrink(file); applySet(next, []); } catch (error) { S.art.note = [String(error.message ?? error)]; render(); }
        } }));
    };
    return el('div', { class: 'panel' },
      el('div', { class: 'panel-head' }, el('h3', { text: '絵のセット' }), el('button', { class: 'ghost', type: 'button', onclick: () => { S.panel = null; render(); } }, '閉じる')),
      el('p', { class: 'note', text: '十二支の動物の絵を 12 枚えらぶと、机の上の全部の個体が、その絵で出ます。1 代目は、絵をそのまま出します。合体した姿は、1 枚の絵からは作れないので、画像モデルに描かせます。描くまでは、設計図を出します。絵は、この画面の中だけで使います（どこにも送りません）。' }),
      el('div', { class: 'actions' },
        filePick('絵を 12 枚えらぶ', { multiple: true, cls: 'primary', onfiles: loadBase }),
        el('button', { class: 'secondary', type: 'button', onclick: () => applySet(sampleSet(), ['見本のセットです。図形の絵を、12 枚の絵として入れました。自分の絵を入れる時は「絵を 12 枚えらぶ」を押します。']) }, '見本で試す'),
        set ? el('button', { class: 'secondary', type: 'button', onclick: () => { S.art.on = !S.art.on; if (!S.touched) reseed(S.art.on ? 'zodiac' : 'full'); render(); } }, on ? '図形の絵に戻す' : '絵のセットで見る') : null),
      el('p', { class: 'note', text: 'ファイルの名前で動物を見分けます。01〜12 の番号（十二支の順）、動物の名前（ウシ・bull・丑 など）のどれかを、名前に入れてください。入っていない絵は、名前の順に、空いている所へ入れます。' }),
      S.art.note.length ? el('ul', { class: 'notes art-note', role: 'status' }, S.art.note.map((text) => el('li', { text }))) : null,
      el('div', { class: 'art-grid' }, L.NOAH_ART_BASE.map(slot)),
      set ? el('p', { class: 'note', text: `「${set.name}」: 十二支の絵 ${count} / 12 枚。合体した姿の絵 ${Object.keys(set.made).length} 枚。まだ絵が無い姿 ${orders.length}（机の上）。` }) : null,
      set ? el('div', { class: 'art-frame' },
        el('span', { class: 'note', text: '絵に出す部位（絵の型）' }),
        el('div', { class: 'seg', role: 'group', 'aria-label': '絵に出す部位' }, Object.entries(L.NOAH_ART_FRAMES).map(([id, frame]) => {
          const on = !set.shows && set.frame === id;
          return el('button', { type: 'button', class: on ? 'is-on' : '', 'aria-pressed': String(on), onclick: () => { const next = { ...set, frame: id }; delete next.shows; changeSet(next); render(); } }, frame.label);
        })),
        el('span', { class: 'note', text: set.shows
          ? `このセットは、絵に出す部位を自分で決めています: ${shows().map((part) => L.NOAH_SLOT_LABELS[part]).join('・')}。`
          : set.frame === 'head'
            ? '頭だけが動物の絵（体は、服を着た人）に使います。絵で替えるのは、顔・耳・つの・目・毛・模様・色です。胴の形・足・しっぽ・背中は、絵では替えません（記録と血すじには、そのまま残ります）。'
            : '全身が動物の絵に使います。12 の部位を全部、絵で替えます。服を着た人の体に、動物の頭が付いた絵の時は「頭だけが動物」を選びます。' }),
        Object.keys(set.made).length ? el('span', { class: 'note', text: 'ここを変えると、姿の鍵が変わります。前に描いた絵は、合わなくなることがあります。絵を描き始める前に決めてください。' }) : null) : null,
      set ? el('label', { class: 'art-style' }, el('span', { text: '絵の様子（画像モデルへの指示の最後に足す文。英語がおすすめ。空でもよい）' }),
        el('textarea', { rows: 2, maxlength: 600, placeholder: '例: vintage screen-print poster, muted teal and sand colors, grainy texture', onchange: (event) => { changeSet({ ...set, style: event.target.value.trim() }); render(); } }, set.style)) : null,
      set ? el('div', { class: 'actions' },
        el('button', { class: 'secondary', type: 'button', disabled: !orders.length, onclick: () => { void save('noah-creature-orders.json', exportOrders(), true); render(); } }, `絵の注文書を書き出す（${orders.length} 件）`),
        filePick('描いた絵をまとめて読み込む', { multiple: true, onfiles: loadMade }),
        el('button', { class: 'secondary', type: 'button', onclick: () => { void save('noah-creature-set.json', exportSet(), false); render(); } }, 'セットを 1 つのファイルに書き出す')) : null,
      el('div', { class: 'actions' },
        filePick('セットのファイルを読み込む', { accept: 'application/json,.json', onfiles: async ([file]) => { try { applySet(cleanSet(JSON.parse(await file.text())), ['セットのファイルを読み込みました。']); } catch (error) { S.art.note = [String(error.message ?? error)]; render(); } } })),
      S.art.out ? el('label', { class: 'art-style' }, el('span', { text: `${S.art.out.name}（保存できなかった時は、ここからコピーしてください）` }), el('textarea', { rows: 6, readonly: true }, S.art.out.text)) : null);
  }
  /** 描いた絵を、名前の中の「姿の鍵」（look-…）で見分けて入れる。 */
  async function loadMade(files) {
    const set = { ...S.art.set, made: { ...S.art.set.made } }, note = [];
    let added = 0;
    for (const file of files) {
      const key = /look-[0-9a-f]{12}/u.exec(file.name)?.[0];
      if (!key) { note.push(`名前に姿の鍵（look-…）が無いので、入れませんでした: ${file.name}`); continue; }
      try { set.made[key] = await shrink(file); added += 1; } catch (error) { note.push(String(error.message ?? error)); }
    }
    note.unshift(`描いた絵を ${added} 枚入れました。`);
    applySet(set, note);
  }

  // ---------------------------------------------------------------- 1 体の記録
  const TABS = [['evolve', '進化'], ['blood', '血すじ'], ['parts', '部位'], ['grow', '成長と評価'], ['art', '絵'], ['record', '記録']];
  function heroBits(phenotype, worth) {
    const face = lookupSpecies(phenotype.slots.head.species);
    const gear = artOn() ? worth.why.filter((item) => item.level).map((item) => `${item.label}${item.key === 'item' ? '' : ` ${item.level}`}`) : [];
    return {
      meta: `${phenotype.generation} 代目・Lv ${worth.level}・顔は${face.name}${phenotype.updates ? `・更新 ${phenotype.updates} 回` : ''}`,
      // 絵のセットの時は、飾りを絵に描けないので、言葉で出す。
      gear: gear.length ? `飾り: ${gear.join('・')}` : '',
    };
  }
  function renderSheet() {
    const ref = S.selected, genome = lookup(ref), phenotype = phenotypeOf(ref), worth = worthOf(ref), rarity = memo.rarity(ref);
    const tone = phenotype.lines.find((item) => item.line === phenotype.slots.color1.line)?.innate.tone;
    const value = worth.valuation, bits = heroBits(phenotype, worth);
    $('#sheet-head').replaceChildren(
      el('span', { class: 'hero-art' }, art(phenotype, { gear: worth.gear, label: `${phenotype.name}。${phenotype.generation} 代目`, size: 'l' })),
      el('div', { class: 'hero-text' },
        el('h2', { id: 'sheet-title', text: phenotype.name }),
        el('p', { class: 'hero-meta', text: bits.meta }),
        el('p', { class: 'hero-gear note', text: bits.gear, hidden: !bits.gear }),
        el('div', { class: 'chips' },
          rarity?.first && phenotype.generation > 1 ? el('span', { class: 'tag tag-new', text: 'この机で初めての組み合わせ' }) : null,
          tone && tone !== 'plain' ? el('span', { class: 'tag', text: L.NOAH_TONES.find((item) => item.id === tone).label }) : null,
          el('span', { class: 'tag', text: `姿に出ている動物 ${phenotype.species.filter((item) => item.seats > 0).length}` }),
          el('span', { class: 'tag', text: `先祖の Agent ${phenotype.lines.length}` })),
        el('p', { class: 'hero-value' }, el('small', { text: '試算の評価額' }), value.ok ? el('b', { text: yen(value.midYen) }) : el('b', { class: 'is-none', text: 'まだ出せない' }), value.ok ? el('small', { text: `幅 ${yen(value.lowYen)} 〜 ${yen(value.highYen)}` }) : null)));
    $('#tabs').replaceChildren(...TABS.map(([id, label]) => el('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(S.tab === id), class: S.tab === id ? 'is-on' : '', onclick: () => { S.tab = id; render(); } }, label)));
    const body = $('#tab-body');
    body.setAttribute('aria-labelledby', `tab-${S.tab}`);
    body.replaceChildren(...({ evolve: tabEvolve, blood: tabBlood, parts: tabParts, grow: tabGrow, art: tabArt, record: tabRecord }[S.tab])(genome, phenotype, worth));
  }

  function tabEvolve(genome, phenotype) {
    const line = L.noahEvolutionLine(genome, lookup);
    const count = new Map();
    for (const gene of genome.active) { const key = lineOf(gene.origin) === lineOf(genome.ref) ? genome.ref : gene.origin; count.set(key, (count.get(key) ?? 0) + 1); }
    const recipe = [...count].map(([origin, units]) => (origin === genome.ref ? `自分で書いた工程 × ${units}` : `${phenotypeOf(origin).name} × ${units} 工程`));
    return [
      el('h3', { text: '進化の道すじ' }),
      el('p', { class: 'note', text: line.length > 1 ? `土台にした親を、1 代目までさかのぼった列です。${line.length} 体。押すと、その個体を見られます。` : 'この個体は 1 代目です。生まれつきの姿のままです。合体すると、ここに道すじが伸びます。' }),
      el('div', { class: 'strip', tabindex: '0', role: 'group', 'aria-label': '進化の道すじ' }, line.flatMap((item, index) => {
        const step = phenotypeOf(item.ref);
        return [index ? el('span', { class: 'arrow', 'aria-hidden': 'true', text: '→' }) : null,
          el('button', { class: `strip-item${item.ref === genome.ref ? ' is-now' : ''}`, type: 'button', onclick: () => { if (D.tray.includes(item.ref)) { S.selected = item.ref; render(); } } },
            el('span', { class: 'strip-art' }, artOf(item.ref, { gear: false })),
            el('b', { text: `${step.generation} 代目` }), el('small', { text: step.name }))];
      })),
      el('h3', { text: 'この個体の材料' }),
      genome.parents.length
        ? el('p', { text: `${recipe.join(' ＋ ')}。土台は「${phenotype.main ? phenotypeOf(phenotype.main).name : '自分の生まれつきの姿'}」。` })
        : el('p', { text: '親はいません（1 代目）。' }),
      phenotype.changed.length ? el('p', { text: `土台から変わった部位（${phenotype.changed.length} つ）: ${phenotype.changed.map((slot) => L.NOAH_SLOT_LABELS[slot]).join('・')}。変わる数は、血が変わった分だけです。` }) : null,
    ];
  }

  function bar(rows, colorOf) {
    return el('div', { class: 'bar', role: 'img', 'aria-label': rows.map((row) => `${row.label} ${pct(share(row.share), 1)}`).join('、') },
      rows.map((row) => el('span', { style: `flex:${share(row.share)} 1 0;background:${colorOf(row)}`, title: `${row.label} ${pct(share(row.share), 1)}` })));
  }
  function rowsOf(rows, extra = () => '') {
    return el('ul', { class: 'rows' }, rows.map((row) => el('li', {}, el('span', { class: 'row-name', text: row.label }), el('span', { class: 'row-extra', text: extra(row) }), el('span', { class: 'row-num', text: pct(share(row.share), 1) }), el('span', { class: 'row-frac', text: L.noahFractionText(row.share) }))));
  }
  function tabBlood(genome, phenotype) {
    const ancestry = L.noahAncestry(genome, lookup);
    const seats = new Map(phenotype.species.map((item) => [item.id, item.seats]));
    const speciesOfLine = new Map(phenotype.lines.map((item) => [item.line, lookupSpecies(item.innate.species)]));
    return [
      el('h3', { text: '動物ごとの血の割合' }),
      el('p', { class: 'note', text: '働いている単位を、持ち込んだ個体までさかのぼって数えた割合です。合計は、いつもちょうど 100 %。右の分数が、正確な値です。' }),
      bar(ancestry.species, (row) => lookupSpecies(row.key).c1),
      rowsOf(ancestry.species, (row) => (seats.get(row.key) ? `部位 ${seats.get(row.key)}` : '姿には出ない')),
      el('h3', { text: '先祖の Agent ごと' }),
      rowsOf(ancestry.lines.map((row) => ({ ...row, label: row.label })), (row) => speciesOfLine.get(row.key)?.name ?? ''),
      el('h3', { text: '単位を作った人ごと' }),
      el('p', { class: 'note', text: '働く部品を作った人の割合です。組み合わせただけの人は、ここには入りません（下の「組み合わせた人」に残ります）。' }),
      rowsOf(ancestry.makers),
      el('h3', { text: '組み合わせた人' }),
      ancestry.combiners.length
        ? el('ul', { class: 'rows' }, ancestry.combiners.map((item) => el('li', {}, el('span', { class: 'row-name', text: item.maker }), el('span', { class: 'row-extra', text: phenotypeOf(item.ref).name }), el('span', { class: 'row-num', text: `${item.generation} 代目` }))))
        : el('p', { text: 'まだ、だれも組み合わせていません。' }),
    ];
  }

  function tabParts(genome, phenotype) {
    const parts = L.noahPhenotypeParts(phenotype);
    return [
      el('h3', { text: '12 の部位と、その出どころ' }),
      el('p', { class: 'note', text: '体を 12 の部位に分け、血の割合で配ります。血が薄い動物の部位は、小さく・うすく出ます。印の付いた行は、土台から変わった部位です。' }),
      el('div', { class: 'table-wrap' }, el('table', {},
        el('thead', {}, el('tr', {}, ['部位', '動物', 'どの先祖から', '出方の強さ'].map((text) => el('th', { scope: 'col', text })))),
        el('tbody', {}, parts.map((part) => el('tr', { class: part.changed ? 'is-changed' : '' },
          el('th', { scope: 'row' }, part.label, part.changed ? el('span', { class: 'dot', title: '土台から変わった' }) : null),
          el('td', {}, el('span', { class: 'swatch', style: `background:${part.species.c1}` }), part.species.name),
          el('td', { text: short(part.ref) }),
          el('td', { class: 'num', text: pct(part.strength) })))))),
    ];
  }

  // 成長の入力（見本の数字を動かす）。
  const SLIDERS = {
    net: [
      ['accepted', '合格した回数', 0, 3000, 1, (v) => `${v} 回`],
      ['rate', '合格の割合', 0.5, 1, 0.01, (v) => pct(v)],
      ['monthly', '月の純収入（確かめられた入金 − 費用）', 0, 1000000, 5000, yen],
      ['months', '記録の長さ', 0, 36, 1, (v) => `${v} か月`],
      ['swing', '月ごとのゆれ', 0, 1, 0.05, (v) => pct(v)],
      ['buyer', '一番大きい買い手の割合', 0, 1, 0.05, (v) => pct(v)],
      ['users', '使った人', 0, 500, 1, (v) => `${v} 人`],
      ['again', 'また使った人の割合', 0, 1, 0.01, (v) => pct(v)],
    ],
    rating: [
      ['accepted', '合格した回数', 0, 3000, 1, (v) => `${v} 回`],
      ['rate', '合格の割合', 0.5, 1, 0.01, (v) => pct(v)],
      ['users', '使った人', 0, 2000, 1, (v) => `${v} 人`],
      ['crownRate', '王冠を付けた人の割合（使った人のうち）', 0, 1, 0.01, (v) => pct(v)],
      ['again', 'また使った人の割合', 0, 1, 0.01, (v) => pct(v)],
    ],
    paper: [
      ['accepted', '合格した回数', 0, 3000, 1, (v) => `${v} 回`],
      ['rate', '合格の割合', 0.5, 1, 0.01, (v) => pct(v)],
      ['paperDays', '検証売買の日数', 0, 500, 1, (v) => `${v} 日`],
      ['paperMean', '1 日の成績の平均', -0.2, 0.3, 0.01, (v) => `${Number(v).toFixed(2)} %`],
      ['paperSwing', '1 日のゆれ', 0.1, 3, 0.1, (v) => `${Number(v).toFixed(1)} %`],
    ],
  };
  const PRESETS = [
    ['生まれたばかり', {}],
    ['使われ始めた', { accepted: 30, users: 10, again: 0.5, monthly: 15000, months: 2, crownRate: 0.3, paperDays: 30 }],
    ['よく使われている', { accepted: 400, rate: 0.94, users: 90, again: 0.65, monthly: 90000, months: 12, crownRate: 0.5, paperDays: 200 }],
    ['分野の人気者', { accepted: 2500, rate: 0.98, users: 400, again: 0.85, monthly: 600000, months: 30, swing: 0.1, buyer: 0.1, crownRate: 0.8, paperDays: 450, paperMean: 0.12, paperSwing: 0.6 }],
  ];
  function tabGrow(genome) {
    const line = lineOf(genome.ref), input = { ...inputOf(line) };
    const set = (change) => { D.inputs.set(line, { ...inputOf(line), ...change }); };
    const controls = el('div', { class: 'controls' },
      el('div', { class: 'seg', role: 'group', 'aria-label': '成果の種類' }, [['net', 'お金'], ['rating', '評価'], ['paper', '検証売買']].map(([kind, label]) => el('button', { type: 'button', class: input.kind === kind ? 'is-on' : '', 'aria-pressed': String(input.kind === kind), onclick: () => { set({ kind }); render(); } }, label))),
      el('div', { class: 'chips' }, PRESETS.map(([label, change]) => el('button', { class: 'chip', type: 'button', onclick: () => { D.inputs.set(line, { ...L.NOAH_LAB_INPUT, kind: input.kind, ...change }); render(); } }, label))),
      SLIDERS[input.kind].map(([key, label, min, max, step, show]) => {
        const id = `in-${key}`, out = el('output', { for: id, text: show(input[key]) });
        return el('label', { class: 'slider', for: id }, el('span', { class: 'slider-top' }, el('span', { text: label }), out),
          el('input', { id, type: 'range', min, max, step, value: input[key], oninput: (event) => { const value = Number(event.target.value); set({ [key]: value }); out.textContent = show(value); compute(); renderGrowOut(genome); renderSheetHead(); renderTray(); } }));
      }));
    return [
      el('h3', { text: '成長（確かめられた実績で、飾りが増える）' }),
      el('p', { class: 'note', text: 'ここの数字は、動かして試すための見本です。本番では、Jev の合格・外部の入金の記録・利用の記録だけを数えます。本人の申告は数えません。' }),
      controls,
      el('div', { id: 'grow-out' }, growOut(genome)),
    ];
  }
  function growOut(genome) {
    const ref = genome.ref, worth = worthOf(ref), rarity = memo.rarity(ref), value = worth.valuation;
    const show = (stat) => {
      if (stat.value === null) return '記録なし';
      if (stat.unit === '割合') return pct(stat.value, 1);
      if (stat.unit === '円') return `${yen(stat.value)}/月`;
      if (stat.unit === '円/回') return `${yen(stat.value)}/回`;
      if (stat.unit === '分/回') return `${stat.value.toFixed(1)} 分/回`;
      if (stat.unit === '人') return `${stat.value.toFixed(1)} 人`;
      return stat.value.toFixed(2);
    };
    const theory = (stat) => (stat.theory === null ? '' : stat.unit === '割合' ? `理論値 ${pct(stat.theory, 1)}` : stat.unit === '円/回' ? `理論値 ${yen(stat.theory)}/回` : `理論値 ${stat.theory.toFixed(1)} 分/回`);
    return [
      el('div', { class: 'level' }, el('b', { text: `Lv ${worth.level}` }), el('span', { class: 'note', text: worth.nextLevelAt ? `合格 ${worth.nextLevelAt} 回で、次のレベル（レベルの 3 乗）。` : '一番上のレベルです。' }), el('span', { class: 'total', text: `能力値の合計 ${worth.total} / 600` })),
      el('ul', { class: 'stats' }, worth.stats.map((stat) => el('li', {},
        el('span', { class: 'stat-name', text: stat.label }),
        el('span', { class: 'meter', role: 'img', 'aria-label': `${stat.label} ${Math.round(stat.score)} 点` }, el('span', { class: 'meter-fill', style: `width:${stat.score.toFixed(1)}%` }), stat.theoryScore === null ? null : el('span', { class: 'meter-mark', style: `left:${Math.min(100, stat.theoryScore).toFixed(1)}%`, title: theory(stat) })),
        el('span', { class: 'stat-num', text: String(Math.round(stat.score)) }),
        el('span', { class: 'stat-value' }, show(stat), stat.theory === null ? null : el('small', { text: theory(stat) }))))),
      worth.stats.some((stat) => stat.theory !== null) ? el('p', { class: 'note', text: '▲ は理論値です。部品の実績から出る上限で、これより上へは、部品を替えないと行けません（たしかさは部品の掛け算、時間・費用・手間は部品の足し算）。ここは見本の数字を自由に動かせるので、理論値を超える数字にもできます。本番では起きません。' }) : null,
      el('h3', { text: '飾り' }),
      el('ul', { class: 'gear' }, worth.why.map((item) => el('li', { class: item.level ? 'is-on' : '' }, el('b', { text: `${item.label}${item.key === 'item' ? '' : ` ${item.level} / 3`}` }), el('span', { text: item.text })))),
      el('h3', { text: '珍しさ（この机の上で）' }),
      el('p', {}, `出にくさの合計は ${rarity.bits.toFixed(1)}。机の上の ${D.tray.length} 体の中で、上から ${pct(memo.top(ref))}。`, rarity.first ? ' この動物の組み合わせは、机の上でこの 1 体だけです。' : ''),
      el('p', { class: 'note', text: '珍しさは、お金の評価額には足しません。実際の売買の記録がたまってから、珍しさで値段がどれだけ変わるかを測ります。' }),
      el('h3', { text: '試算の評価額' }),
      value.ok
        ? el('div', { class: 'value' },
          el('p', { class: 'value-main' }, el('b', { text: yen(value.midYen) }), el('span', { text: `幅 ${yen(value.lowYen)} 〜 ${yen(value.highYen)}` })),
          el('p', { class: 'value-sub', text: `利回り 年 ${Math.round(value.yieldRate * 100)} %（${value.years.toFixed(2)} 年ぶんの純収入）。根拠は「${{ record: '自分の実績', pedigree: '親の実績からの見込みだけ', mixed: '自分の実績と、親からの見込み' }[value.basis]}」。` }),
          el('ul', { class: 'notes' }, value.notes.map((note) => el('li', { text: note }))))
        : el('p', { class: 'value-none', text: value.reason }),
    ];
  }
  function renderGrowOut(genome) { const host = $('#grow-out'); if (host) host.replaceChildren(...growOut(genome)); }

  /** 絵の札。1 体の絵が、どこから来るか。合体した姿には、画像モデルへの注文書（渡す絵の並びと、指示の文）を出す。 */
  function tabArt(genome, phenotype) {
    const open = el('button', { class: 'secondary', type: 'button', onclick: () => { S.panel = 'art'; render(); $('#panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } }, '絵のセットを開く');
    if (!artOn()) {
      return [
        el('h3', { text: '絵' }),
        el('p', { text: '今は、式が図形で描いた絵です。十二支の動物の絵を 12 枚入れると、全部の個体を、その絵で見られます。' }),
        el('p', { class: 'note', text: '1 枚の絵は、耳・しっぽ・胴に分かれていません。だから、合体した姿の絵は、絵を切り貼りしては作れません。合体の結果（どの部位が、どの動物か）を、画像モデルへの注文書にします。画像モデルが描いた絵を読み込むと、その個体の絵になります。' }),
        el('div', { class: 'actions' }, open),
      ];
    }
    const picture = L.noahArtPicture(phenotype, hasMade, shows()), set = S.art.set;
    const nameOf = (species) => lookupSpecies(species).name;
    if (picture.kind === 'base') {
      return [
        el('h3', { text: 'この個体の絵' }),
        el('p', { text: `${nameOf(picture.species)} の絵を、そのまま出しています。${genome.parents.length ? '合体で変わった部位は、このセットで絵に出す部位には、ありません。' : ''}${hasBase(picture.species) ? '' : baseSrc(picture.species) ? 'この種の絵がセットに無いので、科の代表の絵を出しています。' : 'この科の絵がセットに無いので、図形の絵を出しています。'}` }),
        picture.tone === 'plain' ? null : el('p', { class: 'note', text: `色あい（${L.NOAH_TONES.find((item) => item.id === picture.tone).label}）は、絵の上に色を重ねて出しています。絵そのものは変えていません。` }),
        el('div', { class: 'actions' }, open),
      ];
    }
    const order = L.noahArtOrder(genome, lookup, shows());
    const key = picture.key;
    const loadOne = filePick(picture.kind === 'made' ? 'この個体の絵を入れ替える' : 'この個体の絵を読み込む', { cls: 'primary', onfiles: async ([file]) => { try { const src = await shrink(file); changeSet({ ...set, made: { ...set.made, [key]: src } }); } catch (error) { S.art.note = [String(error.message ?? error)]; } render(); } });
    const head = [
      el('h3', { text: 'この個体の絵' }),
      picture.kind === 'made'
        ? el('p', { text: '画像モデルが描いた絵を出しています。同じ姿（部位ごとの動物と色あいが同じ）の個体は、同じ絵を使います。' })
        : el('p', { text: '絵は、まだありません。設計図（顔の動物の絵と、部位をくれた動物の小さな絵）を出しています。下の注文書どおりに画像モデルで描いて、読み込むと、絵に替わります。' }),
      el('p', { class: 'note' }, '保存する時の名前（姿の鍵）: ', el('span', { class: 'mono', text: key })),
    ];
    if (!order) return [...head, el('p', { class: 'note', text: 'この姿は、土台と同じ絵を使います（絵に出す部位は、土台から変わっていません）。' }), el('div', { class: 'actions' }, loadOne, open)];
    const images = L.noahArtOrderImages(order, hasBase);
    const thumb = (image) => {
      const made = image.source.kind === 'made';
      const src = made ? set.made[image.source.key] : baseSrc(image.source.species);
      const label = image.image === 1 ? `${order.baseName}（土台）` : nameOf(image.wanted);
      // セットに、その種の絵が無い時は、同じ科の代表の絵を渡す。
      const stand = !made && src && image.wanted !== image.source.species ? `${nameOf(image.source.species)}の絵で代える` : '';
      return el('div', { class: 'order-image' },
        src ? el('span', { class: 'pic pic-s' }, el('img', { class: 'pic-main', src, alt: '' })) : el('span', { class: 'art-empty', 'aria-hidden': 'true', text: '？' }),
        el('b', { text: `IMAGE ${image.image}` }), el('small', { text: label }),
        stand ? el('small', { text: stand }) : null,
        src ? null : el('small', { class: 'bad', text: made ? '先に、この絵を描く' : '絵が無い' }));
    };
    const text = promptOf(order);
    const area = el('textarea', { rows: 10, readonly: true, 'aria-label': '画像モデルへの指示' }, text);
    const need = order.needs.filter((item) => !hasMade(item));
    return [
      ...head,
      el('div', { class: 'order' },
        el('h3', { text: '絵の注文書' }),
        el('p', { text: order.summary }),
        need.length ? el('p', { class: 'bad', text: `先に、土台（${order.baseName}）の絵を描きます。土台の絵が、この絵の元になります。` }) : null,
        el('p', { class: 'note', text: '画像モデルに、下の絵をこの順に渡します。IMAGE 1 が元の絵で、IMAGE 2 から後が、部位をくれる動物の絵です。' }),
        el('div', { class: 'order-images' }, images.map(thumb)),
        el('label', { class: 'art-style' }, el('span', { text: '画像モデルへの指示（英語）' }), area),
        el('div', { class: 'actions' },
          el('button', { class: 'secondary', type: 'button', onclick: async (event) => { try { await navigator.clipboard.writeText(text); event.target.textContent = 'コピーしました'; } catch { area.focus(); area.select(); event.target.textContent = '選びました。コピーしてください'; } } }, '指示をコピーする'),
          loadOne,
          picture.kind === 'made' ? el('button', { class: 'ghost', type: 'button', onclick: () => { const made = { ...set.made }; delete made[key]; changeSet({ ...set, made }); render(); } }, '絵を外す') : null,
          open)),
    ];
  }

  function tabRecord(genome) {
    const problems = L.noahGenomeVerify(genome, lookup);
    const blood = L.noahBloodTotal(L.noahBlood(genome, lookup));
    const origin = (gene) => (lineOf(gene.origin) === lineOf(genome.ref) ? '自分の単位' : `${phenotypeOf(gene.origin).name}（${short(gene.origin)}）`);
    const change = (keep) => { const next = D.update(genome, keep); S.picks = S.picks.map((ref) => (ref === genome.ref ? next.ref : ref)); S.touched = true; S.selected = next.ref; render(); };
    return [
      el('h3', { text: '記録（書き換えると分かる形で残す）' }),
      el('dl', { class: 'facts' },
        el('dt', { text: '名前' }), el('dd', { text: genome.ref }),
        el('dt', { text: '作った人' }), el('dd', { text: genome.maker }),
        el('dt', { text: '記録の指紋' }), el('dd', { class: 'mono', text: genome.hash.slice(0, 16) + '…' }),
        el('dt', { text: '親' }), el('dd', {}, genome.parents.length ? genome.parents.map((parent) => el('div', {}, `${{ part: '部品', base: '元にした親', previous: '前の版' }[parent.relation]}: ${phenotypeOf(parent.ref).name}（${short(parent.ref)}） `, el('span', { class: 'mono', text: parent.hash.slice(0, 8) }))) : 'なし（1 代目）'),
        el('dt', { text: '検査' }), el('dd', { class: problems.length ? 'bad' : 'good', text: problems.length ? problems.map((problem) => problem.message).join(' ') : `問題なし。親の単位は 1 つも消えていません。血の割合の合計は ${L.noahFractionText(blood)}。` })),
      el('h3', { text: `働いている単位（${genome.active.length}）` }),
      el('ul', { class: 'units' }, genome.active.map((gene) => el('li', {}, el('span', { text: gene.key }), el('small', { text: origin(gene) }),
        genome.active.length > 1 ? el('button', { class: 'ghost', type: 'button', onclick: () => change(genome.active.filter((item) => item !== gene)) }, '外して更新') : null))),
      el('h3', { text: `眠っている単位（${genome.dormant.length}）` }),
      genome.dormant.length
        ? el('ul', { class: 'units' }, genome.dormant.map((gene) => el('li', { class: 'is-asleep' }, el('span', { text: gene.key }), el('small', { text: `${origin(gene)}（${short(gene.from)} から）` }),
          genome.active.some((item) => item.key === gene.key) ? null : el('button', { class: 'ghost', type: 'button', onclick: () => change([...genome.active, gene]) }, '起こして更新'))))
        : el('p', { class: 'note', text: '眠っている単位はありません。上の「外して更新」を押すと、外した単位はここに眠って残ります（消えません）。起こすと、元の持ち主の単位として戻ります。' }),
    ];
  }

  // ---------------------------------------------------------------- 描き直し
  function renderSheetHead() {
    const ref = S.selected, phenotype = phenotypeOf(ref), worth = worthOf(ref), value = worth.valuation, bits = heroBits(phenotype, worth);
    const host = $('#sheet-head .hero-art');
    if (host) host.replaceChildren(art(phenotype, { gear: worth.gear, label: `${phenotype.name}。${phenotype.generation} 代目`, size: 'l' }));
    const meta = $('#sheet-head .hero-meta');
    if (meta) meta.textContent = bits.meta;
    const gear = $('#sheet-head .hero-gear');
    if (gear) { gear.textContent = bits.gear; gear.hidden = !bits.gear; }
    const money = $('#sheet-head .hero-value');
    if (money) money.replaceChildren(el('small', { text: '試算の評価額' }), value.ok ? el('b', { text: yen(value.midYen) }) : el('b', { class: 'is-none', text: 'まだ出せない' }), value.ok ? el('small', { text: `幅 ${yen(value.lowYen)} 〜 ${yen(value.highYen)}` }) : null);
  }
  function render() {
    compute();
    if (!D.tray.includes(S.selected)) S.selected = D.tray[0];
    renderTray();
    renderPanel();
    renderSheet();
  }

  // ---------------------------------------------------------------- 押す所
  const openPanel = (id) => { S.panel = S.panel === id ? null : id; render(); if (S.panel) $('#panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  $('#spawn-open').addEventListener('click', () => openPanel('spawn'));
  $('#art-open').addEventListener('click', () => openPanel('art'));
  $('#fuse-open').addEventListener('click', () => { if (S.picks.length) { S.panel = 'fuse'; render(); $('#panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } });
  $('#auto-evolve').addEventListener('click', () => {
    S.selected = D.evolve(S.selected); S.touched = true; S.tab = 'evolve'; S.panel = S.picks.length ? 'fuse' : null;
    render();
    $('#sheet').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // 組み立ての時に入れた絵のセット（scripts/noah-fusion-lab.mjs の --set）があれば、最初から、その絵で出す。
  let built = null;
  try { if (window.NOAH_LAB_SET) built = cleanSet(window.NOAH_LAB_SET); } catch (error) { S.art.note = [String(error.message ?? error)]; }
  if (built) { S.art = { on: true, set: built, note: [`組み立ての時に入れたセット「${built.name}」です。`], out: null }; S.selected = D.seed('zodiac'); } else S.selected = D.seed('full');
  render();
})();
