const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
// The hosted example is part of an existing screen. Keep its local navigation
// out of the surrounding URL. Only the downloadable copy uses URL fragments.
const entry = window.frameElement?.dataset.example;
const start = ids.includes(entry) ? entry : "trip";
let example = start;
const paths = {
  scan: "M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M6 8v8m4-8v8m3-8v8m4-8v8",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  upRight: "M5 19 19 5M6 5h13v13",
  back: "M20 12H4m6-6-6 6 6 6",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  x: "M6 6l12 12M18 6 6 18",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  play: "M7 4l13 8-13 8V4z",
  check: "M4 13l5 5L20 6",
  share: "M12 15V3M7 8l5-5 5 5M5 11H3v10h18V11h-2",
  copy: "M8 8h12v13H8zM15 5V3H4v12h1",
  info: "M12 10v6m0-10v1m10 5a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  film: "M3 5h18v14H3zM7 5v14m10-14v14M3 10h4m10 0h4M3 14h4m10 0h4",
};
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>';
const points = [
  { name: "鎌倉駅", short: "鎌倉", sub: "駅前で集合", dt: 45, img: 0 },
  { name: "七里ヶ浜", short: "七里ヶ浜", sub: "海辺で写真を撮る", dt: 50, img: 0 },
  { name: "海辺の喫茶店", short: "喫茶店", sub: "クリームソーダで休憩", dt: 70, img: 1 },
  { name: "江の島", short: "江の島", sub: "海を眺めて解散", dt: 0, img: 2 },
];
const diary = [
  [
    "踏切の向こう",
    "七里ヶ浜",
    "遮断機が上がるほんの少し前。海の青と電車の緑が、いちばん近くなる。",
  ],
  ["窓ぎわの夏", "海辺の喫茶店", "電車を一本見送って、アイスが溶けるまで窓ぎわに。"],
  ["日が沈むまで", "江の島", "シャッターを切った瞬間、自転車が二台、夕日の中を横切った。"],
];
const defaults = () => ({ start: 840, photo: 0, route: [0, 1, 2, 3] });
let state = defaults(),
  selected = 0,
  route = "",
  toastId,
  tapeFrame;
const clockStr = (n) =>
  String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
const finish = () => state.route.reduce((v, i) => v + points[i].dt, state.start);
const ticketNum = () =>
  String(state.start).padStart(4, "0") + state.photo + state.route.slice(1, -1).join("");
const pass = () => [state.start, state.photo, state.route.join("")].join("-");
function loadPass(str) {
  const parts = /^(\d{3,4})-([012])-(0(?:12|21|1|2)3)$/.exec(str);
  if (!parts || +parts[1] < 420 || +parts[1] > 1080) return false;
  state = { start: +parts[1], photo: +parts[2], route: Array.from(parts[3], Number) };
  selected = state.photo;
  return true;
}
const sample = "集合は13:30に鎌倉駅で。みどりがカメラを持っていく。悠が喫茶店を予約する。";
const workSample =
  "新作は金曜日に公開。田中さんが木曜までに写真を用意する。佐藤さんが説明文を確認する。";
let note = sample,
  analysis = null,
  done = new Set();
const titles = {
  ...Object.fromEntries(deck.map((x) => [x[0], x[1]])),
  trip: "旅のしおり",
  profile: "青山 みどり",
  agent: "議事録アシスタント",
};
function art(kind, href = "") {
  const t = href ? "a" : "div";
  return (
    "<" +
    t +
    (href ? ' href="' + href + '" aria-label="' + titles[kind] + 'の詳細を開く"' : "") +
    ' class="art" data-card="' +
    kind +
    '"><canvas width="1200" height="630" data-kind="' +
    kind +
    '" role="img" aria-label="' +
    titles[kind] +
    '"></canvas></' +
    t +
    ">"
  );
}
function repaint() {
  $$("main canvas").forEach((el) => {
    paint(el);
    if (el.dataset.kind === "trip")
      el.setAttribute(
        "aria-label",
        "海まで、あと一駅。" +
          clockStr(state.start) +
          " 鎌倉集合、" +
          clockStr(finish()) +
          " 江の島解散。",
      );
  });
}
function toast(text) {
  clearTimeout(toastId);
  $("#toast").textContent = text;
  $("#toast").classList.add("up");
  toastId = setTimeout(() => $("#toast").classList.remove("up"), 2900);
}
function button(label, id, cls = "action") {
  return '<button type="button" data-act="' + id + '" class="' + cls + '">' + label + "</button>";
}
function film(show = true) {
  return (
    '<div class="film" role="group" aria-label="旅の表紙を選ぶ">' +
    (show ? "<span>表紙</span>" : "") +
    diary
      .map(
        ([name], i) =>
          '<button class="thumb" aria-label="表紙を「' +
          name +
          '」にする" title="' +
          name +
          '" data-act="photo' +
          i +
          '" aria-pressed="' +
          (i === state.photo) +
          '"><img data-pic="' +
          i +
          '" alt=""></button>',
      )
      .join("") +
    "</div>"
  );
}
function bar(id) {
  return (
    '<div class="row toolbar"><a class="link" href="#home">' +
    icon("back") +
    '一覧</a><h1 tabindex="-1">' +
    titles[id] +
    "</h1>" +
    '<div class="exports">' +
    button(icon("download") + "画像", "png", "link") +
    (ids.includes(id)
      ? '<button type="button" class="link handoff" data-act="handoff" aria-label="この設定で渡す" title="この設定で渡す">' +
        icon("share") +
        "</button>"
      : "") +
    "</div></div>"
  );
}
function trip() {
  return (
    bar("trip") +
    '<div class="detail"><div class="left enter">' +
    art("trip") +
    '<div class="select">' +
    film() +
    '<a href="#profile" class="link">作者の写真へ ' +
    icon("upRight") +
    "</a></div></div>" +
    '<div class="panel enter"><h2>何時に集まる？</h2><p>集合時刻と寄り道を変えると、切符も変わります。</p>' +
    '<div class="timebox"><label for="time">鎌倉駅<small>集合時刻</small></label><div class="row"><button class="circle" data-act="earlier" aria-label="15分早める">' +
    icon("minus") +
    '</button><time id="start"></time><button class="circle" data-act="later" aria-label="15分遅らせる">' +
    icon("plus") +
    "</button></div></div>" +
    '<input id="time" type="range" min="420" max="1080" step="1" value="' +
    state.start +
    '"><ul class="routes"></ul>' +
    button("この切符を渡す " + icon("share"), "give") +
    '<a class="action quiet" href="#agent">打ち合わせメモから決める ' +
    icon("arrow") +
    '</a><p class="download" style="margin:14px 0 0;font-size:12px">架空の旅程です。実際の乗車券や時刻表には使えません。</p></div></div>'
  );
}
function updateTime() {
  $("#start").textContent = clockStr(state.start);
  $("#time").value = state.start;
  $("#time").setAttribute("aria-valuetext", clockStr(state.start));
  $("[data-act=earlier]").disabled = state.start <= 420;
  $("[data-act=later]").disabled = state.start >= 1080;
  let t = state.start;
  $$(".routes time").forEach((el, k) => {
    el.textContent = clockStr(t);
    t += points[state.route[k]].dt;
  });
  repaint();
}
function updateRoute() {
  $(".routes").innerHTML = state.route
    .map((n, i) => {
      const pt = points[n],
        other = 3 - n;
      const ctrl = (action, ic, label) =>
        '<button data-act="' + action + '" aria-label="' + label + '">' + icon(ic) + "</button>";
      return (
        '<li><time></time><img class="routeImg" data-pic="' +
        pt.img +
        '" alt=""><div><b>' +
        pt.name +
        "</b><small>" +
        pt.sub +
        '</small></div><div class="control">' +
        (n === 0 || n === 3
          ? ""
          : state.route.length === 4
            ? ctrl("swap", i === 1 ? "down" : "up", pt.name + "の順番を変える") +
              ctrl("skip" + n, "x", pt.name + "を外す")
            : '<button class="join" data-act="add' +
              other +
              '">＋ ' +
              (other === 1 ? "海辺" : "喫茶店") +
              "</button>") +
        "</div></li>"
      );
    })
    .join("");
  hydrate($(".routes"));
  updateTime();
}
function profile() {
  return (
    bar("profile") +
    '<div class="detail"><div class="left enter">' +
    art("profile") +
    '<div class="captionLine"><img data-pic="3" alt="" class="avatar">青山 みどり <small>@midori</small></div></div>' +
    '<section class="panel enter"><h2>湘南、フィルムの中。</h2><p>気になる一枚を選んで、あなたの切符に。</p><figure class="showcase"><img id="frame" alt=""><figcaption><b id="caption"></b><span id="story"></span></figcaption></figure><div class="picks">' +
    diary
      .map(
        ([k, l], i) =>
          '<button data-act="pick' +
          i +
          '" aria-label="' +
          k +
          '"><img data-pic="' +
          i +
          '" alt=""><b>' +
          l +
          "</b><small>0" +
          (i + 1) +
          " / 03</small></button>",
      )
      .join("") +
    "</div>" +
    button("この写真で旅をつくる " + icon("arrow"), "apply") +
    "</section></div>"
  );
}
function showPhoto() {
  const [title, location, story] = diary[selected];
  $("#frame").src = assets[selected];
  $("#frame").alt = location;
  $("#caption").textContent = title;
  $("#story").textContent = story;
  $$(".picks button").forEach((b, i) => b.setAttribute("aria-pressed", i === selected));
}
function agent() {
  return (
    bar("agent") +
    '<div class="detail"><div class="left enter">' +
    art("agent") +
    '<div class="captionLine">' +
    icon("film") +
    " 議事録アシスタント</div></div>" +
    '<section class="panel enter"><h2><label for="memo">打ち合わせを、次の行動に。</label></h2><p>メモを直して、担当と予定を取り出してみてください。</p>' +
    '<textarea id="memo" maxlength="900" class="textentry" rows="4"></textarea><div class="row">' +
    button("旅の例文", "example", "example") +
    button("仕事の例文", "work", "example") +
    "</div>" +
    button(icon("play") + " メモを整理する", "sort", "action agentAction") +
    '<div id="answer" aria-live="polite"></div><p style="margin:14px 0 0;font-size:12px">端末内で「時刻」「名前＋が」などの書き方を読み取ります。入力は外部に送信されません。</p></section></div>'
  );
}
function parseNote(s) {
  const lines = s
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 65248))
    .split(/[。\n！!？?]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const tasks = [],
    facts = [];
  let minute = null;
  for (let a of lines) {
    const mt = a.match(
      /(?:^|[^0-9])([01]?\d|2[0-3])\s*(?:[:：]([0-5]\d)(?!\d)|時(?:([0-5]?\d)分|(半))?)/,
    );
    if (mt && /(集合|待ち合わせ|合流|出発)/.test(a) && minute === null)
      minute = Number(mt[1]) * 60 + Number(mt[2] || mt[3] || (mt[4] ? 30 : 0));
    if (/^[^、\s]{1,12}が.+/.test(a) || /^(TODO|担当|作業)[：:]/i.test(a)) tasks.push(a);
    else facts.push(a);
  }
  return { minute, tasks, facts };
}
function renderAnswer() {
  const root = $("#answer");
  root.replaceChildren();
  if (!analysis) return;
  const { tasks, facts, minute } = analysis;
  root.className = "output";
  function add(tag, s) {
    let n = document.createElement(tag);
    n.textContent = s;
    root.append(n);
    return n;
  }
  if (facts.length) {
    add("h3", "メモの要点");
    for (const line of facts) add("p", line);
  }
  if (tasks.length) {
    add("h3", "次にやること");
    tasks.forEach((task, i) => {
      const l = add("label", ""),
        check = document.createElement("input"),
        span = document.createElement("span");
      check.type = "checkbox";
      check.checked = done.has(i);
      check.onchange = () => (check.checked ? done.add(i) : done.delete(i));
      span.textContent = task;
      l.append(check, span);
    });
  } else add("p", "「みどりがカメラを持っていく」のように書くと、担当ごとの項目ができます。");
  if (minute != null && minute >= 420 && minute <= 1080)
    root.insertAdjacentHTML(
      "beforeend",
      button(clockStr(minute) + " 集合を切符に反映 " + icon("arrow"), "meet"),
    );
  else if (minute != null) add("p", "切符に反映できるのは 7:00〜18:00 の集合時刻です。");
  root.insertAdjacentHTML(
    "beforeend",
    button(icon("copy") + " 整理したメモをコピー", "copy", "action quiet"),
  );
}
function receipt() {
  return (
    '<div class="receipt enter"><a class="back link" href="#home">' +
    icon("back") +
    '一覧</a><div class="captionLine"><img data-pic="3" class="avatar" alt="">青山 みどり <small>旅のしおり</small></div><h1 tabindex="-1">鎌倉駅、' +
    clockStr(state.start) +
    "集合でどう？</h1>" +
    art("trip", "#trip") +
    '<p>切符を開くと、自分の予定に合わせて旅程を変更できます。</p><a class="action" href="#trip">旅程を開く ' +
    icon("arrow") +
    "</a></div>"
  );
}
function hydrate(base = document) {
  base.querySelectorAll("[data-pic]").forEach((el) => {
    el.src = assets[el.dataset.pic];
    el.removeAttribute("data-pic");
  });
}
function render() {
  const previous = route;
  stop(false);
  clearTimeout(toastId);
  $("#toast").classList.remove("up");
  cancelAnimationFrame(tapeFrame);
  const [r, key] = (entry ? example : location.hash.slice(1)).split("/");
  route = [...ids, "profile", "inbox"].includes(r) ? r : "home";
  if (route === "inbox" && !loadPass(key || "")) route = "home";
  $("#main").innerHTML =
    (headings[route] ? editor(route) : { home, trip, profile, agent, inbox: receipt }[route]()) +
    (!entry && ids.includes(route) ? arrows(route) : "");
  hydrate();
  repaint();
  updateDetail();
  if (route === "trip") {
    updateRoute();
    $("#time").oninput = (e) => {
      state.start = Math.round(+e.target.value / 5) * 5;
      updateTime();
    };
  }
  if (route === "profile") {
    selected = state.photo;
    showPhoto();
  }
  if (route === "agent") {
    $("#memo").value = note;
    $("#memo").oninput = (e) => {
      note = e.target.value;
      analysis = null;
      done.clear();
      renderAnswer();
    };
    renderAnswer();
  }
  if (entry) {
    const back = $('main a[href="#home"]');
    if (back && route === start) back.remove();
    else if (back) back.textContent = "最初の操作例に戻る";
    if (meta[route]) {
      const info = document.createElement("p");
      info.className = "notice";
      info.textContent = "Noahの操作例です。掲載先のAgentには送信されません。";
      $("#main").insertBefore(info, $(".detail"));
    }
  }
  document.title = "Nöah · " + (titles[route] || "Agentの見本帳");
  window.scrollTo(0, route === "home" && previous ? storedY : 0);
  if (!entry || previous) $("h1")?.focus({ preventScroll: true });
}
const popup = $("#popup");
function modal(title, body) {
  if (running) stop();
  popup.innerHTML =
    '<div class="row"><h2>' +
    title +
    '</h2><button class="circle" data-act="close" aria-label="閉じる">' +
    icon("x") +
    "</button></div>" +
    body;
  popup.showModal();
}
function give() {
  modal(
    "あなたの切符",
    art("trip") +
      "<p>" +
      clockStr(state.start) +
      " 鎌倉駅集合　／　" +
      clockStr(finish()) +
      " 江の島解散</p>" +
      '<a class="action" data-act="see" href="#inbox/' +
      pass() +
      '">受け取る側で開く ' +
      icon("arrow") +
      "</a>" +
      button(icon("download") + " 切符の画像を保存", "ticketPNG", "action quiet") +
      button(icon("download") + " 旅程付きのHTMLを保存", "html", "action quiet") +
      '<p class="download">画像のバーコードに旅程が入ります。「カードを読み込む」で復元できます。HTMLなら、そのままブラウザで開けます。</p>',
  );
  paint(popup.querySelector("canvas"));
  popup.querySelector(".art").classList.add("punch");
}
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
function handoff() {
  if (route === "trip") {
    give();
    return;
  }
  const id = route;
  modal(
    titles[id] + "を渡す",
    art(id) +
      "<p>" +
      opts[id].map((f, i) => displayVal(id, i)).join("　／　") +
      "</p>" +
      button(icon("download") + " 体験付きのHTMLを保存", "html") +
      button(icon("download") + " カードのPNGを保存", "png", "action quiet") +
      '<p class="download">HTMLをブラウザで開くと、この設定の詳細画面から始まります。PNGは見本帳の「カードを読み込む」で復元できます。' +
      (id === "agent" ? "自由入力したメモやチェックは含みません。" : "") +
      "</p>",
  );
  paint(popup.querySelector("canvas"));
}
// Only inline our shipped files, never user input or the live document.
async function portablePage() {
  if (location.protocol === "file:") return document.documentElement.cloneNode(true);
  const bytes = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw Error("file");
    return r;
  };
  const original = window.frameElement.srcdoc;
  const clone = new DOMParser().parseFromString(original, "text/html").documentElement;
  const style = document.createElement("style");
  style.textContent = await (await bytes("/noah/cards/studio.css")).text();
  clone.querySelector("link").replaceWith(style);
  const images = await Promise.all(
    assets.map(async (src) => {
      const body = await (await bytes(src)).blob();
      return new Promise((resolve, reject) => {
        const read = new FileReader();
        read.onload = () => resolve(read.result);
        read.onerror = reject;
        read.readAsDataURL(body);
      });
    }),
  );
  for (const script of clone.querySelectorAll("script[src]")) {
    const url = script.getAttribute("src");
    let js = await (await bytes(url)).text();
    if (url === "/noah/cards/catalog.js")
      js = js.replace(/const assets\s*=[^;]*;/, () => "const assets=" + JSON.stringify(images) + ";");
    script.removeAttribute("src");
    script.textContent = js;
  }
  return clone;
}
async function saveTicket() {
  const active = route,
    settings = active === "trip" ? pass() : pack(active);
  let clone;
  try {
    clone = await portablePage();
  } catch {
    toast("保存できませんでした。通信を確認してもう一度お試しください。");
    return;
  }
  clone.querySelector("#main").replaceChildren();
  clone.querySelector("dialog").replaceChildren();
  clone.querySelector("dialog").removeAttribute("open");
  clone.querySelector("#toast").replaceChildren();
  clone.querySelector("#toast").className = "";
  clone.querySelector("#logo").removeAttribute("src");
  clone.querySelector("#help").textContent = "";
  clone.querySelector("#read").textContent = "カードを読み込む";
  delete clone.dataset.invite;
  delete clone.dataset.card;
  if (active === "trip") clone.dataset.invite = settings;
  else clone.dataset.card = active + "-" + settings;
  download(
    new Blob(["<!DOCTYPE html>", clone.outerHTML], { type: "text/html;charset=utf-8" }),
    "Nöah-" + titles[active] + "-" + settings + ".html",
  );
  popup.close();
}
async function copyNote() {
  const value = [
    ...analysis.facts,
    ...analysis.tasks.map((line, i) => (done.has(i) ? "☑ " : "☐ ") + line),
  ].join("\n");
  try {
    await navigator.clipboard.writeText(value);
    toast("整理したメモをコピーしました");
  } catch {
    modal(
      "メモを選んでコピー",
      '<textarea aria-label="整理したメモ" class="textentry" rows="6" readonly></textarea>',
    );
    popup.querySelector("textarea").value = value;
    popup.querySelector("textarea").select();
  }
}
function spin() {
  const tapeCanvas = $('main [data-kind="agent"]');
  if (!tapeCanvas || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let st = performance.now();
  cancelAnimationFrame(tapeFrame);
  const loop = (t) => {
    const pct = Math.min(1, (t - st) / 1050);
    paint(tapeCanvas, "agent", Math.PI * (1 - (1 - pct) ** 2) * 2);
    if (pct < 1) tapeFrame = requestAnimationFrame(loop);
  };
  tapeFrame = requestAnimationFrame(loop);
}
function go(id) {
  if (entry) {
    example = id === "home" ? start : id;
    render();
    return;
  }
  if (location.hash === "#" + id) render();
  else location.hash = id;
}
$("#read").insertAdjacentHTML("afterbegin", icon("scan"));
$("#help").insertAdjacentHTML("afterbegin", icon("info"));
$("#help").onclick = () =>
  modal(
    "カードのしくみ",
    "<h3>カードを開く</h3><p>12枚の中から好きな1枚を押してください。音楽を再生したり、料理の分量を変えたりできます。</p><h3>画像に設定を残す</h3><p>詳細画面の「画像」でPNGを保存します。右上の「カードを読み込む」に戻すと、同じ設定でもう一度開けます。旅はバーコード、ほかのカードは右下の小さな印に設定が入っています。議事録は選んだ例文だけを記録し、入力した文章やチェックは保存しません。</p><h3>同じ設定で渡す</h3><p>「画像」の横にある共有アイコンから、選んだカードを開くHTMLも保存できます。</p><h3>SNSでの表示</h3><p>SNSで共有するときは、Agentの詳細でリンクをコピーしてください。ここで変更した設定は公開リンクには含まれません。</p>" +
      button("閉じる", "close"),
  );
$("#reset").onclick = () =>
  modal(
    "最初の状態に戻す",
    "<p>この画面で変更した12種類の設定とメモをリセットします。</p>" +
      button("リセットする", "reset") +
      button("キャンセル", "close", "action quiet"),
  );
popup.onclick = (e) => {
  if (e.target === popup) {
    const r = popup.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      popup.close();
  }
};
document.addEventListener("click", (e) => {
  const link = entry && e.target.closest('a[href^="#"]');
  if (link) {
    e.preventDefault();
    if (popup.open) popup.close();
    go(link.getAttribute("href").slice(1));
    return;
  }
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const key = b.dataset.act;
  if (key === "close" || key === "see") {
    popup.close();
    return;
  }
  if (key === "reset") {
    popup.close();
    category = "すべて";
    storedY = 0;
    config = initial();
    config.movie[0] = 1;
    state = defaults();
    note = sample;
    analysis = null;
    done.clear();
    go("home");
    return;
  }
  if (key === "choose") {
    $("#pickfile").click();
    return;
  }
  if (key === "restore" && pending) {
    const { id, settings } = pending;
    pending = null;
    popup.close();
    if (id === "trip") loadPass(settings);
    else config[id] = settings;
    if (id === "agent") {
      note = config.agent[0] ? workSample : sample;
      analysis = null;
      done.clear();
    }
    category = "すべて";
    go(id);
    toast("カードから設定を復元しました");
    return;
  }
  if (key === "handoff") {
    handoff();
    return;
  }
  if (key === "give") {
    give();
    return;
  }
  if (key === "html") {
    saveTicket();
    return;
  }
  if (key === "ticketPNG" || key === "png") {
    const el = key === "png" ? $("main canvas") : popup.querySelector("canvas");
    const imgEl = document.createElement("canvas");
    imgEl.width = 1200;
    imgEl.height = 630;
    paint(imgEl, el.dataset.kind);
    imgEl.toBlob((blob) => {
      if (blob) download(blob, "Nöah-" + titles[el.dataset.kind] + ".png");
    });
    return;
  }
  if (key.startsWith("photo")) {
    state.photo = +key.at(-1);
    $$(".thumb").forEach((el, i) => el.setAttribute("aria-pressed", i === state.photo));
    repaint();
    return;
  }
  if (key.startsWith("pick")) {
    selected = +key.at(-1);
    showPhoto();
    return;
  }
  if (key === "apply") {
    state.photo = selected;
    go("trip");
    toast("「" + diary[selected][0] + "」を表紙にしました");
    return;
  }
  if (key === "earlier" || key === "later") {
    state.start = Math.max(420, Math.min(1080, state.start + (key === "later" ? 15 : -15)));
    updateTime();
    return;
  }
  if (key === "swap" || key.startsWith("skip") || key.startsWith("add")) {
    if (key === "swap") [state.route[1], state.route[2]] = [state.route[2], state.route[1]];
    else if (key.startsWith("skip")) state.route = state.route.filter((i) => i !== +key.at(-1));
    else state.route.splice(2, 0, +key.at(-1));
    updateRoute();
    return;
  }
  if (key === "example" || key === "work") {
    config.agent[0] = key === "example" ? 0 : 1;
    note = key === "example" ? sample : workSample;
    repaint();
    $("#memo").value = note;
    analysis = null;
    done.clear();
    renderAnswer();
    return;
  }
  if (key === "sort") {
    if (!note.trim()) {
      toast("メモを入力してください");
      $("#memo").focus();
      return;
    }
    spin();
    analysis = parseNote(note);
    done.clear();
    renderAnswer();
    $("#answer").scrollIntoView({
      block: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    return;
  }
  if (key === "copy") {
    copyNote();
    return;
  }
  if (key === "meet" && analysis?.minute != null) {
    state.start = analysis.minute;
    go("trip");
    toast(clockStr(state.start) + " 集合に変更しました");
  }
});
// Drawing needs the last script (code.js), even when all pictures are cached.
document.addEventListener("DOMContentLoaded", () => Promise.all(photos.map((im) => im.decode()))
  .then(() => {
    const { invite, card } = document.documentElement.dataset;
    if (!location.hash && card) {
      const [id, n] = card.split("-");
      if (Object.hasOwn(opts, id) && /^[0-9]{1,5}$/.test(n)) {
        const saved = unpack(id, Number(n));
        if (saved) {
          config[id] = saved;
          if (id === "agent" && saved[0] === 1) note = workSample;
          history.replaceState(null, "", "#" + id);
        }
      }
    }
    if (!location.hash && invite && loadPass(invite))
      history.replaceState(null, "", "#inbox/" + pass());
    render();
    if (!entry) window.addEventListener("hashchange", render);
    if (entry === "read" || location.hash === "#read") readDialog();
  })
  .catch((err) => {
    $("#main").textContent = "画像を読み込めませんでした。操作例を開き直してください。";
    console.error(err);
  }), { once: true });
