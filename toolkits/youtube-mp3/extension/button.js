(() => {
  const videoId = () => {
    const id = new URL(location.href).searchParams.get("v");
    return location.pathname === "/watch" && /^[\w-]{11}$/.test(id || "") ? id : null;
  };
  const errors = {
    unavailable: "直接取得できませんでした。再生できる動画は、先頭から実際の再生時間で録音できます。",
    setup: "Macの補助プログラムに接続できません。install.command を実行してください。",
    disk: "ダウンロードフォルダの空き容量と書き込み権限を確認してください。",
    audio: "音声を保存できませんでした。動画を再生してからお試しください。",
    ad: "広告中は録音できません。動画に戻ってからお試しください。",
    paused: "録音したい位置から動画を再生し、もう一度押してください。",
    limit: "入力が512 MBを超えました。短い範囲で録音してください。",
    input: "保存できない形式です。ページを読み込み直してください。",
  };

  const host = document.createElement("div");
  host.id = "avokado-mp3";
  const root = host.attachShadow({ mode: "closed" });
  function add(parent, tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    parent.append(node);
    return node;
  }

  add(root, "style", `
    :host { all:initial; display:inline-flex; flex:none; margin-inline-start:8px !important; align-self:center;
      --fg:#0f0f0f; --bg:#fff; --muted:#606060; --tint:#0000000d; --hover:#0000001a; --accent:#065fd4; }
    :host([dark]) { --fg:#fff; --bg:#212121; --muted:#bbb; --tint:#ffffff1a; --hover:#fff3; --accent:#65b8ff; }
    * { box-sizing:border-box; color:var(--fg); font:500 14px/1.45 Roboto,"Hiragino Sans",sans-serif; }
    button { border:none; cursor:pointer; background:var(--tint); padding:0 14px; min-height:44px;
      border-radius:24px; display:flex; align-items:center; justify-content:center; gap:7px; white-space:nowrap; }
    button:hover { background:var(--hover) }
    button:focus-visible { outline:2px solid var(--accent); outline-offset:2px }
    .trigger { position:relative; background:transparent; isolation:isolate; font-weight:600; }
    .trigger::after { content:""; position:absolute; inset:2px 0; border-radius:24px; background:var(--tint); z-index:-1 }
    .trigger:hover::after, .trigger[aria-expanded=true]::after { background:var(--hover) }
    .trigger[aria-busy=true]::after { background:var(--accent); opacity:.14 }
    .trigger[aria-busy=true] { color:var(--accent) }
    .icon { width:19px; height:19px; background:currentColor;
      clip-path:polygon(45% 4%,55% 4%,55% 59%,77% 38%,84% 45%,50% 79%,16% 45%,23% 38%,45% 59%,45% 4%,0 4%,0 88%,96% 88%,96% 98%,4% 98%,4% 88%,0 88%,0 4%) }
    section { inset:auto; position:fixed; margin:0; width:min(318px, 100vw - 24px); max-height:calc(100vh - 24px);
      padding:16px 18px 18px; border:1px solid var(--tint); border-radius:18px;
      box-shadow:0 5px 32px #0002,0 2px 6px #0001; background:var(--bg); }
    header { display:flex; align-items:center; justify-content:space-between; }
    strong { font-size:18px; font-weight:700; }
    .close { background:none; margin:-6px -10px -6px 0; padding:0; width:44px; font-size:24px; font-weight:400; }
    p { margin:6px 0 14px; color:var(--muted); font-size:13px; overflow-wrap:anywhere; }
    .rates { display:flex; padding:3px; background:var(--tint); border-radius:14px; margin-top:14px; }
    .rates button { flex:1; border-radius:11px; background:transparent; }
    .rates button[aria-pressed=true] { color:var(--accent); background:var(--bg); box-shadow:0 1px 5px #0002; }
    .action { width:100%; margin-top:8px; }
    .primary { background:var(--fg); color:var(--bg); font-weight:600; }
    .primary:hover { background:var(--fg); opacity:.85 }
    .note { margin:13px 4px 0; font-size:12px; line-height:1.55; }
    [hidden] { display:none !important; }
  `);
  const trigger = add(root, "button", "", "trigger");
  trigger.setAttribute("aria-label", "MP3で保存");
  trigger.setAttribute("aria-expanded", "false");
  add(trigger, "span", "", "icon");
  const label = add(trigger, "span", "MP3");
  const panel = add(root, "section");
  panel.popover = "auto";
  panel.setAttribute("aria-label", "MP3で保存");
  const header = add(panel, "header");
  const heading = add(header, "strong", "MP3で保存");
  const close = add(header, "button", "×", "close");
  close.setAttribute("aria-label", "閉じる");
  const status = add(panel, "p");
  status.setAttribute("role", "status");
  const choices = add(panel, "div");
  const rates = add(choices, "div", "", "rates");
  const normal = add(rates, "button", "128 kbps");
  const high = add(rates, "button", "320 kbps");
  const size = add(choices, "p", "", "note");
  const full = add(choices, "button", "動画全体を保存", "action primary");
  const record = add(choices, "button", "ここから録音", "action");
  add(choices, "p", "保存が許可されている動画にお使いください。録音は再生した部分だけを保存します。", "note");
  const stop = add(panel, "button", "録音を終了して保存", "action primary");
  const cancel = add(panel, "button", "中止", "action");
  const done = add(panel, "button", "閉じる", "action primary");

  let current = null;
  let job = null;
  let rate = 128;
  let offerRecording = false;
  function choose(value) {
    rate = value;
    normal.setAttribute("aria-pressed", String(rate === 128));
    high.setAttribute("aria-pressed", String(rate === 320));
    size.textContent = rate === 128 ? "1分あたり約1 MB" : "1分あたり約2.4 MB。音質は元の音声によります。";
    place();
  }
  function place() {
    if (!panel.matches(":popover-open")) return;
    const box = trigger.getBoundingClientRect();
    const height = panel.offsetHeight;
    const top = box.bottom + 7 + height <= innerHeight - 12 ? box.bottom + 7 : box.top - height - 7;
    panel.style.left = Math.max(12, Math.min(innerWidth - panel.offsetWidth - 12, box.right - panel.offsetWidth)) + "px";
    panel.style.top = Math.max(12, Math.min(innerHeight - height - 12, top)) + "px";
  }
  function show(state = "idle", message = "") {
    const busy = ["full", "record", "convert"].includes(state);
    full.textContent = offerRecording ? "最初から録音" : "動画全体を保存";
    choices.hidden = busy || state === "saved";
    done.hidden = state !== "saved";
    stop.hidden = state !== "record";
    cancel.hidden = !busy || state === "convert";
    heading.textContent = ({ full:"音声を取得中", record:"録音中", convert:"MP3に変換中",
      saved:"保存しました", error:"保存できませんでした" })[state] || "MP3で保存";
    label.textContent = ({ full:"取得中", record:"録音中", convert:"変換中", saved:"保存済", error:"再試行" })[state] || "MP3";
    trigger.setAttribute("aria-busy", String(busy));
    trigger.setAttribute("aria-label", state === "idle" ? "MP3で保存" : heading.textContent);
    status.textContent = message || "このMacの「ダウンロード」に保存します。";
    place();
  }
  function toggle() {
    if (panel.matches(":popover-open")) panel.hidePopover();
    else {
      if (!done.hidden) show();
      panel.showPopover({ source: trigger });
      place();
    }
  }
  trigger.onclick = (event) => { if (event.isTrusted) toggle(); };
  close.onclick = done.onclick = () => { panel.hidePopover(); trigger.focus(); };
  panel.ontoggle = () => trigger.setAttribute("aria-expanded", String(panel.matches(":popover-open")));
  normal.onclick = () => choose(128);
  high.onclick = () => choose(320);
  full.onclick = (event) => start(event, offerRecording ? "rewind" : "full");
  record.onclick = (event) => start(event, "record");
  stop.onclick = () => job?.stop?.();
  cancel.onclick = () => finish();
  window.addEventListener("scroll", place, { passive:true });
  new ResizeObserver(place).observe(panel);

  function finish(state, message) {
    const old = job;
    job = null;
    old?.cleanup?.();
    old?.port.disconnect();
    show(state, message);
  }
  function start(event, mode) {
    if (!event.isTrusted || !panel.matches(":popover-open") || job || !current || current !== videoId()) return;
    const title = document.querySelector("ytd-watch-metadata h1")?.textContent.trim() || document.title.replace(/ - YouTube$/, "");
    const port = chrome.runtime.connect({ name: "mp3" });
    const rewind = mode === "rewind";
    if (rewind) mode = "record";
    const active = job = { port, rewind };
    show(mode, mode === "record" ? "録音の準備中…" : "");
    port.onDisconnect.addListener(() => {
      if (job === active) finish("error", errors.setup);
    });
    port.onMessage.addListener((reply) => {
      if (job !== active) return;
      if (reply.error === "unavailable") offerRecording = true;
      if (reply.error) finish("error", errors[reply.error] || errors.audio);
      else if (reply.ready) capture(active);
      else if (reply.converting) show("convert");
      else if (reply.saved) finish("saved", "ダウンロード ／ " + reply.saved);
    });
    port.postMessage({ id:current, title:title.slice(0, 200), rate, mode });
  }

  async function capture(active) {
    const video = document.querySelector("#movie_player video.html5-main-video, #movie_player video");
    const ad = () => document.querySelector("#movie_player.ad-showing");
    if (ad()) return finish("error", errors.ad);
    if (!video || (!active.rewind && (video.paused || video.ended))) return finish("error", errors.paused);
    if (video.mediaKeys || !video.captureStream) return finish("error", errors.audio);
    let stream, recorder;
    const controller = new AbortController();
    const { signal } = controller;
    const fail = () => { if (job === active) finish("error", errors.audio); };
    active.cleanup = () => {
      controller.abort();
      if (recorder && recorder.state !== "inactive") recorder.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
    try {
      if (active.rewind) {
        if (!Number.isFinite(video.duration)) return fail();
        video.pause();
        video.currentTime = 0;
        if (video.seeking) await new Promise((resolve, reject) => {
          video.addEventListener("seeked", resolve, { once:true, signal });
          video.addEventListener("error", reject, { once:true, signal });
          signal.addEventListener("abort", reject, { once:true });
        });
        if (job !== active || ad() || video.mediaKeys || current !== videoId()) return fail();
      }
      stream = video.captureStream();
      stream.getVideoTracks().forEach((track) => track.stop());
      const tracks = stream.getAudioTracks();
      if (!tracks.length) return fail();
      recorder = new MediaRecorder(new MediaStream(tracks), { mimeType:"audio/webm;codecs=opus", audioBitsPerSecond:192000 });
      let pending = Promise.resolve();
      recorder.ondataavailable = ({ data }) => {
        // Keep large/late MediaRecorder chunks ordered and below Chrome's message limit.
        pending = pending.then(async () => {
          for (let i = 0; i < data.size && job === active; i += 98304) {
            const bytes = new Uint8Array(await data.slice(i, i + 98304).arrayBuffer());
            if (job === active) active.port.postMessage({ audio:bytes.toBase64() });
          }
        }).catch(fail);
      };
      recorder.onstop = () => pending.then(() => {
        if (job === active) active.port.postMessage({ finish:true });
      });
      recorder.onerror = fail;
      active.stop = () => {
        if (recorder.state !== "inactive") recorder.stop();
        show("convert");
      };
      video.addEventListener("ended", active.stop, { signal });
      video.addEventListener("error", fail, { signal });
      video.addEventListener("pause", () => {
        if (recorder.state === "recording") recorder.pause();
      }, { signal });
      video.addEventListener("playing", () => {
        if (recorder.state === "paused") recorder.resume();
      }, { signal });
      video.addEventListener("timeupdate", () => {
        if (ad() || video.mediaKeys || current !== videoId()) fail();
      }, { signal });
      recorder.start(1000);
      if (active.rewind) await video.play();
      if (job !== active) return;
      show("record", "動画の最後で自動保存します。途中で終了しても保存できます。");
    } catch { fail(); }
  }

  function mount() {
    const id = videoId();
    if (id !== current) {
      if (panel.matches(":popover-open")) panel.hidePopover();
      offerRecording = false;
      finish();
      current = id;
    }
    const metadata = id && document.querySelector("ytd-watch-metadata");
    if (!metadata) { host.remove(); return; }
    const buttons = metadata.querySelector("#top-level-buttons-computed");
    const target = buttons?.offsetWidth ? buttons : metadata.querySelector("#actions-inner") || metadata.querySelector("#actions") || metadata;
    host.toggleAttribute("dark", document.documentElement.hasAttribute("dark"));
    if (host.parentNode !== target) target.append(host);
  }
  choose(128);
  show();
  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; mount(); place(); });
  }
  new MutationObserver(schedule).observe(document.documentElement, { childList:true, subtree:true });
  new MutationObserver(schedule).observe(document.documentElement, { attributes:true, attributeFilter:["dark"] });
  window.addEventListener("yt-navigate-finish", schedule);
  window.addEventListener("popstate", schedule);
  window.addEventListener("resize", schedule);
  mount();
})();
