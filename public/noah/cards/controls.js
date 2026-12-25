let category = "すべて",
  anim = 0,
  runId = 0,
  audioDevice,
  rec,
  storedY = 0,
  frameId,
  activeBtn = null;
let running = false,
  gameObj = null;
const headings = {
  music: ["夕暮れのレコード", "テンポと音色を選んで、短いループを聴いてみましょう。"],
  movie: [
    "雨の東京、6秒の短編",
    "ポスターの雨に動きをつけます。雨の強さとタイトルを選んでください。",
  ],
  art: ["花の版画を刷る", "花の数と色を選んで、好きな構図を探します。"],
  word: ["日本語の風景辞典", "6つの言葉を、3つの言語で読み比べられます。"],
  code: ["波のかたちを書く", "関数と数値を変えると、下のコードで描く波が変わります。"],
  food: ["トマトのパスタ", "人数に合わせて分量を計算します。材料は目安です。"],
  shop: ["ヘッドホンを比べる", "架空の4モデルを比較します。価格は見本です。"],
  style: ["青のジャケットを着回す", "写真の青をベースに、小物とボトムを組み替えます。"],
  lab: ["振り子を動かす", "糸の長さと重力を変えて、1往復にかかる時間を比べます。"],
  game: [
    "星あつめ",
    "指やマウスで飛行機を上下に動かし、15秒で星を集めよう。矢印キーでも遊べます。",
  ],
};
function displayVal(id, j) {
  const f = opts[id][j],
    n = config[id][j];
  if (!isNum(f)) return choice(id, j);
  if (id === "shop") return yen(n * 1000);
  return n + (units[id]?.[j] || "");
}
function home() {
  return (
    '<div class="shelfTitle"><h1 tabindex="-1">Agentの見本帳<sup>12</sup></h1><nav aria-label="種類で絞り込む">' +
    ["すべて", "創作", "暮らし", "仕事"]
      .map(
        (s) =>
          '<button data-cat="' + s + '" aria-pressed="' + (category === s) + '">' + s + "</button>",
      )
      .join("") +
    '</nav></div><div class="shelf">' +
    deck
      .map(
        ([id, name, form, hint, cat], j) =>
          '<a class="tile" href="#' +
          id +
          '" data-group="' +
          cat +
          '" ' +
          (category !== "すべて" && category !== cat ? "hidden" : "") +
          ">" +
          art(id) +
          '<div class="tagline"><span class="index">' +
          num(j + 1) +
          "</span><b>" +
          name +
          '</b><span class="sub">' +
          form +
          "</span>" +
          icon("upRight") +
          "</div></a>",
      )
      .join("") +
    "</div>"
  );
}
function arrows(id) {
  const i = ids.indexOf(id),
    prev = deck[(i + 11) % 12],
    next = deck[(i + 1) % 12];
  return (
    '<nav class="cycle"><a href="#' +
    prev[0] +
    '">' +
    icon("back") +
    prev[1] +
    "</a><small>" +
    num(i + 1) +
    ' / 12</small><a href="#' +
    next[0] +
    '">' +
    next[1] +
    icon("arrow") +
    "</a></nav>"
  );
}
function knobs(id) {
  return opts[id]
    .map(
      (f, j) =>
        "<fieldset><legend>" +
        f[0] +
        "</legend>" +
        (isNum(f)
          ? '<output for="slider' +
            j +
            '" id="val' +
            j +
            '">' +
            displayVal(id, j) +
            '</output><input type="range" id="slider' +
            j +
            '" data-range="' +
            j +
            '" aria-label="' +
            f[0] +
            '" min="' +
            f[1] +
            '" max="' +
            f[2] +
            '" value="' +
            config[id][j] +
            '">'
          : '<div class="choices">' +
            f
              .slice(1)
              .map(
                (s, n) =>
                  '<button data-setting="' +
                  j +
                  '" data-value="' +
                  n +
                  '" aria-pressed="' +
                  (n === config[id][j]) +
                  '">' +
                  s +
                  "</button>",
              )
              .join("") +
            "</div>") +
        "</fieldset>",
    )
    .join("");
}
function editor(id) {
  const [title, desc] = headings[id];
  return (
    bar(id) +
    '<div class="detail"><div class="left enter">' +
    art(id) +
    '<div class="utilities" id="utility"></div></div><section class="panel enter"><h2>' +
    title +
    "</h2><p>" +
    desc +
    "</p>" +
    knobs(id) +
    '<div id="results"></div></section></div>'
  );
}
function results(id) {
  if (id === "music")
    return (
      '<div class="keys">' +
      melodies[config.music[2]]
        .map((m, i) => '<i style="height:' + ((m - 55) * 2 + 5) + 'px" data-step="' + i + '"></i>')
        .join("") +
      "</div>"
    );
  if (id === "movie")
    return '<p id="filmtext">再生するとこの端末で映像を描きます。音声はありません。</p>';
  if (id === "art") return button("次の構図を試す " + icon("arrow"), "variation", "action quiet");
  if (id === "word") {
    const [n, l] = config.word,
      w = words[n];
    return (
      '<div class="answer"><small>' +
      w[1] +
      "</small><h3>" +
      w[2 + l] +
      "</h3><p>" +
      w[5] +
      "</p></div>" +
      button(icon("copy") + " 訳をコピー", "copyword", "action quiet")
    );
  }
  if (id === "code") {
    const [fn, f, a, n] = config.code;
    return (
      "<pre><code>const lines = " +
      n +
      "\nfunction wave(x, i, t) {\n  const u = " +
      f +
      " * x + 4 * i / lines\n  const v = u - 2.4 * t\n  return " +
      a +
      " * " +
      ["Math.sin(v)", "Math.cos(v)", "Math.sin(v) * Math.cos(x + t)"][fn] +
      "\n}</code></pre><p>線の番号 i と時間 t で位相をずらします。描画するときは両端で振幅を絞っています。</p>"
    );
  }
  if (id === "food") {
    const [n, k] = config.food;
    const rows = [
      ["スパゲッティ", 90 * n + " g"],
      ["ミニトマト", 120 * n + " g"],
      ["オリーブオイル", n + " 大さじ"],
      ["にんにく", n * 0.5 + " 片"],
      ["粉チーズ", 8 * n + " g"],
      [["バジル", "唐辛子", "レモンの皮"][k], [n * 3 + " 枚", n * 0.5 + " 本", "少々"][k]],
    ];
    return (
      '<div class="ingredients">' +
      rows
        .map(([a, b]) => '<div class="row"><span>' + a + "</span><b>" + b + "</b></div>")
        .join("") +
      "</div><h3>つくり方</h3><p>パスタをゆでる間に、オイルでにんにくを炒め、半分に切ったトマトを加えて軽くつぶします。ゆで汁を少量加え、パスタとあえます。粉チーズと" +
      rows.at(-1)[0] +
      "をのせて完成。</p>"
    );
  }
  if (id === "shop") {
    const rows = ranked();
    return rows.length
      ? "<h3>おすすめ順　" +
          rows.length +
          "件</h3><table><thead><tr><th>モデル</th><th>重さ</th><th>再生</th><th>価格</th></tr></thead><tbody>" +
          rows
            .map(
              ([name, y, w, h]) =>
                "<tr><th>" +
                name +
                "</th><td>" +
                w +
                "g</td><td>" +
                h +
                "h</td><td>" +
                yen(y) +
                "</td></tr>",
            )
            .join("") +
          "</tbody></table>"
      : "<p>予算内に入る候補がありません。上限を9,000円以上にすると表示できます。</p>";
  }
  if (id === "style") {
    const [p, m] = config.style;
    const col = ["#2049bb", tone[p], ["#2e2e31", "#9bb8d1", "#552135"][m]];
    return (
      '<div class="swatches">' +
      col
        .map(
          (color, i) =>
            '<div style="--color:' +
            color +
            '"><i></i><b>' +
            [
              "ナイロンジャケット",
              choice(id, 0) + "の" + ["スカーフ", "キャップ", "バッグ"][m],
              ["黒のワイドパンツ", "淡色のデニム", "ボルドーのスカート"][m],
            ][i] +
            "</b><small>" +
            color.toUpperCase() +
            "</small></div>",
        )
        .join("") +
      "</div><p>見本写真は共通です。タグの色見本が変わります。</p>"
    );
  }
  if (id === "lab") {
    return (
      '<div class="answer"><small>1往復の時間</small><h3>' +
      period().toFixed(2) +
      " 秒</h3>" +
      ["地球", "月", "火星"]
        .map(
          (s, i) =>
            '<div class="comparison"><b>' +
            s +
            '</b><div><i style="width:' +
            Math.min(100, period(config.lab[0], i) * 15) +
            '%"></i></div><span>' +
            period(config.lab[0], i).toFixed(2) +
            " 秒</span></div>",
        )
        .join("") +
      "</div><p>小さな振れ角を仮定した理論値です。空気抵抗を無視し、図では振れ角を拡大しています。</p>"
    );
  }
  if (id === "game")
    return '<div class="tally"><span>星 <b id="stars">0</b></span><span id="gameTime">15 秒</span></div><p id="scoreText">スタートでカードがゲーム画面に変わります。</p>';
  return "";
}
const melodies = [
  [64, 67, 71, 74, 72, 71, 67, 62, 64, 69, 72, 76, 74, 69, 67, 64],
  [69, 72, 76, 79, 72, 76, 74, 67, 69, 71, 74, 81, 79, 76, 72, 71],
  [72, 76, 79, 84, 79, 74, 71, 67, 69, 72, 76, 83, 79, 76, 74, 69],
];
function updateDetail() {
  const id = route;
  if (!headings[id]) return;
  const playLabel = {
    music: "試聴する",
    movie: "映像を再生",
    code: "波を動かす",
    game: "スタート",
    lab: "振り子を動かす",
  }[id];
  $("#utility").innerHTML = playLabel
    ? button(icon("play") + playLabel, "run") +
      (id === "movie" && window.MediaRecorder && HTMLCanvasElement.prototype.captureStream
        ? button("6秒の動画を保存", "record", "action quiet")
        : "")
    : id === "art"
      ? button(icon("download") + " 版画だけ保存", "print", "action quiet")
      : "";
  $("#results").innerHTML = results(id);
  if (id === "game") {
    $("main canvas").tabIndex = 0;
    $("main canvas").addEventListener("pointerdown", touchPlane);
    $("main canvas").addEventListener("pointermove", touchPlane);
  }
}
function adjust(j, n) {
  const id = route;
  if (!headings[id]) return;
  const f = opts[id][j];
  if (!Number.isInteger(n) || n < lo(f) || n > hi(f)) return;
  const replay = running && ["music", "code", "lab"].includes(id);
  if (!replay) stop(false);
  config[id][j] = n;
  if (isNum(f)) {
    $("#val" + j).textContent = displayVal(id, j);
    $("#slider" + j).value = n;
  } else
    $$('[data-setting="' + j + '"]').forEach((el) =>
      el.setAttribute("aria-pressed", +el.dataset.value === n),
    );
  $("#results").innerHTML = results(id);
  if (!replay || id === "music") repaint();
}
function stop(reset = true) {
  runId++;
  cancelAnimationFrame(anim);
  clearTimeout(frameId);
  running = false;
  if (audioDevice) {
    audioDevice.close().catch(() => {});
    audioDevice = null;
  }
  if (rec && rec.state !== "inactive") {
    rec.onstop = null;
    rec.stop();
    rec.stream.getTracks().forEach((k) => k.stop());
  }
  rec = null;
  gameObj = null;
  const cv = $("main canvas");
  if (cv) cv.style.touchAction = "";
  if (activeBtn?.isConnected) activeBtn.innerHTML = activeBtn.dataset.old;
  activeBtn = null;
  $$("#utility button").forEach((el) => (el.disabled = false));
  $$("[data-step]").forEach((e) => e.classList.remove("beat"));
  if (reset && cv && headings[route]) paint(cv, route);
}
async function listen(id) {
  const ac = new AudioContext();
  audioDevice = ac;
  await ac.resume();
  if (runId !== id) return;
  const peak = ac.createGain();
  peak.gain.value = 0.35;
  peak.connect(ac.destination);
  function noteAt(pitch, start, span, mag, type = "sine", octave = 1) {
    const tone = ac.createOscillator(),
      volume = ac.createGain();
    tone.type = type;
    tone.frequency.value = 440 * 2 ** ((pitch - 69) / 12) * octave;
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(mag, start + 0.017);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + span);
    tone.connect(volume);
    volume.connect(peak);
    tone.start(start);
    tone.stop(start + span + 0.02);
  }
  let step = 0,
    next = ac.currentTime + 0.04;
  const tick = () => {
    if (runId !== id) return;
    const [bpm, timbre, tune] = config.music,
      dt = 30 / bpm;
    if (next < ac.currentTime) next = ac.currentTime + 0.01;
    while (next < ac.currentTime + 0.075) {
      const n = melodies[tune][step],
        root = [48, 43, 45, 41][Math.floor(step / 4)];
      noteAt(n, next, dt * 2.9, 0.31, timbre === 2 ? "triangle" : "sine");
      noteAt(n, next, dt * 1.2, timbre === 1 ? 0.14 : 0.055, "sine", timbre === 1 ? 3 : 2);
      if (step % 2 === 0) {
        noteAt(root - 12, next, dt * 2.4, 0.24);
        noteAt(root + 7, next, dt * 2, 0.105);
      }
      $$("[data-step]").forEach((el, i) => el.classList.toggle("beat", i === step));
      next += dt;
      step = (step + 1) % 16;
    }
    frameId = setTimeout(tick, 28);
  };
  tick();
}
function saveClip(canvas) {
  const stream = canvas.captureStream(25);
  const mime = ["video/webm;codecs=vp8", "video/mp4", "video/webm"].find((k) =>
    MediaRecorder.isTypeSupported(k),
  );
  const recording = new MediaRecorder(stream, mime ? { mimeType: mime } : {}),
    chunks = [];
  rec = recording;
  recording.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  recording.onstop = () => {
    stream.getTracks().forEach((q) => q.stop());
    if (chunks.length)
      download(
        new Blob(chunks, { type: recording.mimeType }),
        "Nöah-雨の東京." + (recording.mimeType.includes("mp4") ? "mp4" : "webm"),
      );
  };
  recording.start();
}
function run(b, record = false) {
  if (running) {
    stop();
    return;
  }
  const id = ++runId,
    kind = route,
    cv = $("main canvas");
  running = true;
  activeBtn = b;
  b.dataset.old = b.innerHTML;
  b.textContent = record ? "書き出しを中止" : "停止";
  if (kind === "movie") $$("#utility button").forEach((el) => (el.disabled = el !== b));
  if (kind === "music")
    listen(id).catch(() => {
      stop();
      toast("ブラウザで音声の再生を許可してください");
    });
  if (kind === "game") {
    $("#stars").textContent = "0";
    $("#gameTime").textContent = "15 秒";
    gameObj = { y: 313, target: 313, points: 0, taken: new Set() };
    cv.style.touchAction = "none";
    cv.focus({ preventScroll: true });
    cv.scrollIntoView({ behavior: "instant", block: "nearest" });
    $("#scoreText").textContent = "上下に動かして星を集めよう。";
  }
  if (record) {
    try {
      saveClip(cv);
    } catch {
      stop();
      toast("このブラウザでは動画保存を利用できません");
      return;
    }
  }
  const start = performance.now();
  let last = -0.1;
  function frame(now) {
    if (id !== runId) return;
    const t = (now - start) / 1000;
    if (t - last >= 0.032) {
      if (kind === "game") {
        drawGame(cv, t, t - last);
        if (t >= 15) {
          finishGame();
          return;
        }
      } else if (kind === "movie" && t >= 6) {
        if (rec) {
          let r = rec;
          rec = null;
          r.stop();
        }
        stop();
        return;
      } else if (kind !== "music" || !matchMedia("(prefers-reduced-motion:reduce)").matches)
        paint(cv, kind, kind === "music" ? t * 3.49 : t);
      last = t;
    }
    anim = requestAnimationFrame(frame);
  }
  anim = requestAnimationFrame(frame);
}
function touchPlane(e) {
  if (!gameObj || route !== "game") return;
  if (e.type === "pointerdown") e.target.setPointerCapture(e.pointerId);
  const r = e.currentTarget.getBoundingClientRect();
  gameObj.target = Math.max(70, Math.min(560, ((e.clientY - r.top) * 630) / r.height));
}
document.addEventListener("keydown", (e) => {
  if (!gameObj || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  gameObj.target = Math.max(70, Math.min(560, gameObj.target + (e.key === "ArrowUp" ? -68 : 68)));
});
function drawGame(cv, t, dt) {
  c = cv.getContext("2d");
  sky(t);
  let o = gameObj,
    rate = [310, 420, 550][config.game[0]];
  o.y += (o.target - o.y) * (1 - Math.exp(-12 * dt));
  const rr = rng(71);
  for (let i = 0; i < 36; i++) {
    const x = 720 + 246 * i - t * rate,
      y = i ? 90 + rr() * 430 : 310;
    if (x > 1260) break;
    if (x < 0 || o.taken.has(i)) continue;
    if (Math.abs(x - 201) < 73 && Math.abs(y - o.y) < 57) {
      o.points++;
      o.taken.add(i);
      continue;
    }
    pixStar(x, y, 8);
  }
  plane(201, o.y, 10);
  fill(30, 26, 232, 59, "#1a103aaa", 18);
  text(
    "★ " + num(o.points) + "   " + num(Math.max(0, 15 - Math.floor(t))) + "s",
    49,
    56,
    31,
    "#fff5b0",
    mono,
  );
  $("#stars").textContent = o.points;
  $("#gameTime").textContent = Math.max(0, 15 - Math.floor(t)) + " 秒";
}
function finishGame() {
  const n = gameObj.points;
  stop(false);
  fill(0, 0, 1200, 630, "#1c134d9a");
  text("★ " + n + " 個 集めた！", 600, 307, 83, "white", sans, 800, 0, "center");
  $("#scoreText").textContent = "もう一度遊ぶにはスタートを押してください。";
}
function saveArt() {
  const cv = document.createElement("canvas");
  cv.width = 1200;
  cv.height = 630;
  c = cv.getContext("2d");
  floral();
  cv.toBlob((blob) => download(blob, "Nöah-flora.png"));
}
document.addEventListener("input", (e) => {
  if (e.target.matches("[data-range]")) adjust(+e.target.dataset.range, +e.target.value);
});
document.addEventListener("click", async (e) => {
  const link = e.target.closest("a.tile");
  if (link) storedY = window.scrollY;
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.cat) {
    category = b.dataset.cat;
    $$("[data-cat]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    $$(".tile").forEach((t) => (t.hidden = category !== "すべて" && t.dataset.group !== category));
    return;
  }
  if (b.hasAttribute("data-setting")) adjust(+b.dataset.setting, +b.dataset.value);
  const key = b.dataset.act;
  if (key === "run" || key === "record") run(b, key === "record");
  if (key === "variation") adjust(2, (config.art[2] % 99) + 1);
  if (key === "print") saveArt();
  if (key === "copyword") {
    const value = $(".answer h3").innerText;
    try {
      await navigator.clipboard.writeText(value);
      toast("訳をコピーしました");
    } catch {
      modal("訳を選んでコピー", '<textarea class="textentry" readonly aria-label="訳"></textarea>');
      popup.querySelector("textarea").value = value;
      popup.querySelector("textarea").select();
    }
  }
});
