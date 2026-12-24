// Load the actual unpacked extension. All page requests are fulfilled locally.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mp3-browser-"));
const extension = path.resolve(__dirname, "../extension");
const id = "bclflikkgppciapemfeeopngekflhbga";
const registry = path.join(temp, "NativeMessagingHosts");
const name = "si.avoado.youtube_mp3";
const launcher = path.join(temp, "launch");
const video = path.join(temp, "test.webm");
const profile = path.join(temp, "test-home");
const downloads = path.join(profile, "Downloads");
fs.mkdirSync(registry);
fs.mkdirSync(profile);
// Simulate an unavailable public source without a network request.
const stub = path.join(temp, "offline.py");
fs.writeFileSync(stub, `import sys, runpy, types
class Unavailable(Exception): pass
def offline(options): raise Unavailable()
sys.modules["yt_dlp"] = types.SimpleNamespace(YoutubeDL=offline, utils=types.SimpleNamespace(DownloadError=Unavailable))
runpy.run_path(sys.argv.pop(1), run_name="__main__")
`);
fs.writeFileSync(launcher, `#!/bin/sh
export HOME="${profile}"
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin
exec python3 -I "${stub}" "${path.resolve(__dirname, "../mac/host.py")}" "$@" 2>>"${temp}/native.log"
`, { mode: 0o700 });
fs.writeFileSync(path.join(registry, name + ".json"), JSON.stringify({
  name, description: "MP3 Test", type: "stdio", path: launcher, allowed_origins: ["chrome-extension://" + id + "/"],
}));
execFileSync("ffmpeg", ["-v","error","-f","lavfi","-i","color=s=320x180:c=navy:r=5",
  "-f","lavfi","-i","sine=frequency=440","-t","6","-c:v","libvpx","-c:a","libopus",video]);

async function test() {
  const c = await chromium.launchPersistentContext(temp, {
    headless: true, channel:"chromium", args:["--disable-extensions-except=" + extension, "--load-extension=" + extension],
  });
  try {
    await c.route("**/*", route => route.fulfill({ contentType:"text/html; charset=utf-8", body:`
      <style>body{margin:16px;font:16px sans-serif}video{width:100%;max-width:720px}
      #top-level-buttons-computed{display:flex;align-items:center}html[dark]{background:#111;color:white}</style>
      <div id="movie_player"><video class="html5-main-video" controls></video></div>
      <ytd-watch-metadata><h1>テスト / 440 Hz</h1><div id="actions"><div id="actions-inner">
      <div id="top-level-buttons-computed"><button>共有</button></div></div></div></ytd-watch-metadata>
      <script>document.querySelector("video").src=URL.createObjectURL(new Blob([
        Uint8Array.fromBase64("${fs.readFileSync(video).toString("base64")}")],{type:"video/webm"}));</script>` }));
    const p = c.pages()[0];
    p.setDefaultTimeout(6500);
    await p.goto("https://www.youtube.com/watch?v=Test__id123");
    const trigger = p.locator("#avokado-mp3");
    await trigger.waitFor();
    const cdp = await c.newCDPSession(p);
    // Use Chrome's accessibility tree, including the extension's closed shadow root.
    const nodes = async () => (await cdp.send("Accessibility.getFullAXTree")).nodes;
    async function get(text, role) {
      for (let n = 0; n < 50; n++) {
        const match = (await nodes()).find(x => x.name?.value.includes(text) && (!role || x.role?.value === role));
        if (match) return match;
        await p.waitForTimeout(100);
      }
      throw Error("Missing " + text + ": " + (await nodes()).map(n => n.name?.value).filter(Boolean));
    }
    async function box(text) {
      const { backendDOMNodeId } = await get(text, "button");
      return (await cdp.send("DOM.getBoxModel", { backendNodeId:backendDOMNodeId })).model.border;
    }
    async function click(text) {
      const [x,y,,,right,bottom] = await box(text);
      await p.mouse.click((x+right)/2,(y+bottom)/2);
    }
    for (const width of [1280,390]) {
      await p.setViewportSize({width, height:820});
      await p.evaluate(dark => document.documentElement.toggleAttribute("dark",dark), width === 390);
      await trigger.click();
      for (const text of ["128 kbps","320 kbps","動画全体を保存","ここから録音"]) {
        const [x,y,,,r,b] = await box(text);
        assert.ok(x>=0 && y>=0 && r<=width && b<=820 && b-y>=44, text+" out of bounds");
      }
      await p.screenshot({path:path.join(temp,"panel-"+width+".png")});
      await p.keyboard.press("Escape");
      await p.evaluate(() => document.querySelector("#avokado-mp3").remove());
      await trigger.waitFor();
      assert.equal(await trigger.count(), 1);
    }
    await trigger.click();
    await click("ここから録音");
    await get("録音したい位置");
    await p.keyboard.press("Escape");
    for (const rate of [128,320]) {
      await p.evaluate(async () => {
        const v = document.querySelector("video");
        v.currentTime = 0;
        await v.play();
      });
      await trigger.click();
      await click(rate + " kbps");
      if (rate === 320) {
        await p.evaluate(() => { document.querySelector("video").currentTime = 3; });
        await click("動画全体を保存");
        await get("直接取得できませんでした");
        await click("最初から録音");
      } else {
        await click("ここから録音");
      }
      await get("自動保存");
      if (rate === 128) {
        await p.waitForTimeout(1600);
        await click("録音を終了して保存");
      } else {
        await p.waitForFunction(() => document.querySelector("video").ended);
      }
      await get("保存しました");
      await p.keyboard.press("Escape");
      const file = path.join(downloads, "テスト _ 440 Hz" + (rate === 320 ? " (2)" : "") + ".mp3");
      const probe = JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",file])).streams;
      assert.equal(probe.length, 1);
      assert.equal(probe[0].codec_name, "mp3");
      assert.equal(+probe[0].bit_rate, rate*1000);
      assert.ok(Math.abs(+probe[0].duration - (rate === 128 ? 1.6 : 6)) < 1);
      const pcm = execFileSync("ffmpeg",["-v","error","-i",file,"-f","s16le","-ac","1","-ar","8000","-"]);
      const samples = new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2);
      const crossings = samples.reduce((n,v,i) => n + (v>0 && samples[i-1]<=0), 0);
      const hz = Math.round(crossings*8000/samples.length);
      assert.ok(Math.abs(hz - 440) < 15, "tone "+hz);
      console.log(rate, probe[0].duration, hz+" Hz");
    }
    await p.evaluate(() => {
      history.pushState({}, "", "/");
      document.dispatchEvent(new Event("yt-navigate-finish",{bubbles:true}));
    });
    await trigger.waitFor({state:"detached"});
    await p.evaluate(() => history.back());
    await trigger.waitFor();
    assert.equal(await trigger.count(),1);
    console.log("PASS", temp);
  } catch (e) {
    console.error(temp);
    if (fs.existsSync(path.join(temp, "native.log"))) console.error(fs.readFileSync(path.join(temp, "native.log"), "utf8"));
    await c.pages()[0].screenshot({path:path.join(temp,"failure.png")});
    throw e;
  } finally { await c.close(); }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
