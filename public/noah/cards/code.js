// The strip carries 13 bits for a choice of photo, starting minute and route.
// Manchester encoding, asymmetric start/end markers and a CRC-8 reject unrelated images.
const routeCodes = ["0123", "0213", "013", "023"];
function crc(v) {
  let n = 0x51;
  for (const byte of [v >> 8, v & 255]) {
    n ^= byte;
    for (let j = 0; j < 8; j++) n = ((n << 1) ^ (n & 128 ? 7 : 0)) & 255;
  }
  return n;
}
function strip() {
  const v = (state.start - 420) * 12 + state.photo * 4 + routeCodes.indexOf(state.route.join(""));
  const bits = (v * 256 + crc(v)).toString(2).padStart(21, "0");
  return "11010" + Array.from(bits, (n) => (n === "0" ? "01" : "10")).join("") + "10111";
}
function readStrip(bitmap) {
  const w = bitmap.width,
    h = bitmap.height;
  if (w < 590 || Math.abs(w / h - 1200 / 630) > 0.015)
    throw Error("切符全体が入った画像を選んでください。");
  const temp = document.createElement("canvas");
  temp.width = 1200;
  temp.height = 630;
  const ctx = temp.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, 1200, 630);
  const px = ctx.getImageData(960, 498, 224, 56).data;
  for (const shift of [0, -1, 1, -2, 2]) {
    let guards = "";
    const values = [];
    for (let i = 0; i < 52; i++) {
      let sum = 0;
      for (let y = 0; y < 56; y += 2)
        for (let x = 0; x < 2; x++) {
          const at = (y * 224 + i * 4 + 9 + shift + x) * 4;
          sum += 0.3 * px[at] + 0.6 * px[at + 1] + 0.1 * px[at + 2];
        }
      values.push(sum / 56);
    }
    const low = Math.min(...values),
      high = Math.max(...values);
    if (high - low < 75) continue;
    const bits = values.map((l) => (l < (low + high) / 2 ? "1" : "0")).join("");
    if (!/^11010(?:10|01){21}10111$/.test(bits)) continue;
    const raw = parseInt(
        bits.slice(5, -5).replace(/10|01/g, (x) => x[0]),
        2,
      ),
      v = raw >> 8;
    if ((raw & 255) !== crc(v) || v >= 7932) continue;
    return [420 + Math.floor(v / 12), Math.floor((v % 12) / 4), routeCodes[v % 4]].join("-");
  }
  throw Error("切符のバーコードを読み取れません。");
}
// This 8x6 stamp is a local preset identifier. It never contains a memo, executable code or a network address.
function pack(id) {
  return opts[id].reduce((v, f, j) => v * (hi(f) - lo(f) + 1) + config[id][j] - lo(f), 0);
}
function unpack(id, v) {
  const out = [];
  for (let i = opts[id].length - 1; i >= 0; i--) {
    const f = opts[id][i],
      width = hi(f) - lo(f) + 1;
    out[i] = (v % width) + lo(f);
    v = Math.floor(v / width);
  }
  return v === 0 ? out : null;
}
function tileCode(id) {
  const payload = ids.indexOf(id) * 65536 + pack(id);
  const data =
    "101101001001" +
    payload.toString(2).padStart(20, "0") +
    crc(payload ^ (payload >> 12))
      .toString(2)
      .padStart(8, "0") +
    "00101101";
  fill(1090, 546, 90, 72, "#fffced", 6);
  for (let i = 0; i < 48; i++)
    if (data[i] === "1") fill(1099 + 9 * (i % 8), 555 + 9 * Math.floor(i / 8), 9, 9, "#172629");
}
function readAny(im) {
  if (im.width < 590 || Math.abs(im.width / im.height - 1200 / 630) > 0.015)
    throw Error("幅600px以上で、全体が入ったカードを選んでください。");
  const el = document.createElement("canvas");
  el.width = 1200;
  el.height = 630;
  const ctx = el.getContext("2d");
  ctx.drawImage(im, 0, 0, 1200, 630);
  const pixels = ctx.getImageData(1099, 555, 72, 54).data;
  let code = "";
  for (let k = 0; k < 48; k++) {
    let sum = 0;
    for (let j = 2; j < 7; j++)
      for (let x = 2; x < 7; x++) {
        const pos = 4 * ((Math.floor(k / 8) * 9 + j) * 72 + (k % 8) * 9 + x);
        sum += (pixels[pos] + pixels[pos + 1] + pixels[pos + 2]) / 3;
      }
    code += sum / 25 < 143 ? "1" : "0";
  }
  if (code.startsWith("101101001001") && code.endsWith("00101101")) {
    const value = parseInt(code.slice(12, 32), 2),
      id = ids[value >> 16];
    if (opts[id] && parseInt(code.slice(32, 40), 2) === crc(value ^ (value >> 12))) {
      let settings = unpack(id, value & 65535);
      if (settings) return { id, settings };
    }
  }
  try {
    return { id: "trip", settings: readStrip(im) };
  } catch {
    throw Error("読み取れません。この見本帳で保存したカードの画像を選んでください。");
  }
}
function readDialog() {
  modal(
    "カードを読み込む",
    '<p>この見本帳の画像から設定を復元できます。写真やメモが外部に送られることはありません。</p><button class="drop" data-act="choose">' +
      icon("scan") +
      '<b>画像を選ぶ</b><span>または、ここにドロップ</span></button><p class="fine" id="scanReport" role="status">PNG、JPEG、WebPに対応。切り抜かずに保存してください。</p>',
  );
}
let pending = null;
async function importTicket(file) {
  if (!file) return;
  if (!popup.open) readDialog();
  let map;
  try {
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 15 * 1024 * 1024
    )
      throw Error("15MB以内のPNG、JPEG、WebPを選んでください。");
    map = await createImageBitmap(file);
    const { id, settings } = readAny(map);
    if (!popup.open) return;
    pending = { id, settings };
    const previous = state,
      before = selected,
      cfg = config[id];
    if (id === "trip") loadPass(settings);
    else config[id] = settings;
    const desc =
      id === "trip"
        ? clockStr(state.start) + " 集合<br>" + state.route.map((i) => points[i].short).join(" → ")
        : opts[id].map((f, i) => displayVal(id, i)).join(" ・ ");
    popup.innerHTML =
      '<div class="row"><h2>' +
      meta[id][1] +
      "の" +
      meta[id][2] +
      '</h2><button data-act="close" class="circle" aria-label="閉じる">' +
      icon("x") +
      '</button></div><div class="scan">' +
      art(id) +
      "</div><p>" +
      desc +
      "</p>" +
      button("この設定で開く " + icon("arrow"), "restore") +
      button("キャンセル", "close", "action quiet");
    paint(popup.querySelector("canvas"));
    state = previous;
    selected = before;
    if (id !== "trip") config[id] = cfg;
  } catch (err) {
    if (!popup.open) return;
    if (!$("#scanReport")) {
      popup.close();
      readDialog();
    }
    $("#scanReport").textContent =
      err.name === "Error" ? err.message : "この画像を開けませんでした。";
    $("#scanReport").style.color = "var(--red)";
  } finally {
    map?.close();
  }
}
$("#read").onclick = readDialog;
$("#pickfile").onchange = (e) => {
  importTicket(e.target.files[0]);
  e.target.value = "";
};
document.addEventListener("dragover", (e) => {
  if (e.dataTransfer.types.includes("Files")) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    $(".drop")?.classList.add("active");
  }
});
document.addEventListener("dragleave", () => $(".drop")?.classList.remove("active"));
document.addEventListener("drop", (e) => {
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  if (popup.open) popup.close();
  importTicket(e.dataTransfer.files[0]);
});
