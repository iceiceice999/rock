// 本人の Mac にあるモデルを、同じ Wi-Fi の本人の携帯へ写す（W-eve-local-llm-2 の段 2）。道は、体験の頁を配る handout.mjs と同じ。
// 使い方: node --experimental-strip-types toolkits/noah-llm-trial/share.mjs <build.mjs の出力> [モデルのファイル] [Mac の IPv4]
import { createServer } from 'node:http';
import { pipeline } from 'node:stream';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { homedir, networkInterfaces } from 'node:os';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-generator';
import { NOAH_PHONE_MODELS } from '../../lib/noah-model-catalog.mjs';
import { createSha256 } from '../../lib/noah-model-fetch.mjs';
import { privateAddress } from '../noah-compute-trial/handout.mjs';

export const SHARE_MINUTES = 60; // 候補
// 番号を固定する（候補）。携帯の中の置き場所は住所と番号ごとなので、番号が変わると、続きから取り込めない。
export const SHARE_PORT = 47_810;
const TYPES = { 'index.html': 'text/html; charset=utf-8', 'app.js': 'text/javascript; charset=utf-8', 'wllama.wasm': 'application/wasm', 'wllama-compat.wasm': 'application/wasm' };
const CSP = "default-src 'none'; script-src 'self' blob: 'wasm-unsafe-eval'; worker-src blob:; connect-src 'self' blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** 台帳の大きさと hash に合うファイルだけを配る。 */
export async function verifyModelFile(file, model) {
  if (!existsSync(file) || statSync(file).size !== model.bytes) return false;
  const sha = createSha256();
  for await (const bytes of createReadStream(file, { highWaterMark: 1 << 20 })) sha.update(bytes);
  return sha.hex() === model.digest;
}

/** 決めたファイルだけを、推測できない道で返す。フォルダの中身は見せない。受け取り・記録はしない。 */
export function shareHandler(route, pages, file, model) {
  return (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const name = req.url === route ? 'index.html' : req.url?.startsWith(route) ? req.url.slice(route.length) : '';
    if (!['GET', 'HEAD'].includes(req.method) || (name !== 'model.gguf' && !Object.hasOwn(pages, name))) { res.writeHead(404).end(); return; }
    if (name !== 'model.gguf') {
      if (name === 'index.html') res.setHeader('Content-Security-Policy', CSP);
      res.writeHead(200, { 'Content-Type': TYPES[name], 'Content-Length': pages[name].length });
      res.end(req.method === 'GET' ? pages[name] : undefined);
      return;
    }
    const wanted = /^bytes=(\d{1,15})-(\d{1,15})$/u.exec(req.headers.range ?? ''), from = Number(wanted?.[1]), to = Math.min(Number(wanted?.[2]), model.bytes - 1);
    if (!wanted || from > to) { res.writeHead(416, { 'Content-Range': `bytes */${model.bytes}` }).end(); return; }
    res.writeHead(206, { 'Content-Type': 'application/octet-stream', 'Content-Length': to - from + 1, 'Content-Range': `bytes ${from}-${to}/${model.bytes}` });
    if (req.method === 'HEAD') { res.end(); return; }
    pipeline(createReadStream(file, { start: from, end: to }), res, () => {}); // 受け取る側が途中で切っても、ファイルを閉じる。
  };
}

export async function startModelShare({ ip, directory, file, model = NOAH_PHONE_MODELS[0], minutes = SHARE_MINUTES, port = 0 }) {
  if (ip !== '127.0.0.1' && !privateAddress(ip)) throw new Error('この回線では配布できません。');
  if (!await verifyModelFile(file, model)) throw new Error('モデルが台帳の版と合いません。配りません。');
  const pages = Object.fromEntries(Object.keys(TYPES).map(name => [name, readFileSync(join(directory, name))]));
  const route = `/${randomBytes(16).toString('hex')}/`;
  const server = createServer({ requestTimeout: 30_000, headersTimeout: 5_000 }, shareHandler(route, pages, file, model));
  server.maxConnections = 16;
  await new Promise((done, fail) => { server.once('error', fail); server.listen(port, ip, done); });
  const stop = () => { clearTimeout(timer); server.close(); server.closeAllConnections(); };
  const timer = setTimeout(stop, minutes * 60_000);
  return { url: `http://${ip}:${server.address().port}${route}`, stop };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [directory, given, address] = process.argv.slice(2), model = NOAH_PHONE_MODELS[0];
  const ip = address ?? Object.values(networkInterfaces()).flat().find(n => !n.internal && privateAddress(n.address))?.address;
  if (!directory || !ip) { console.error('build.mjs の出力のフォルダを指定し、信頼できる Wi-Fi につないでください。'); process.exit(1); }
  // Ollama が入れた qwen2.5:0.5b のファイルは、中身の hash が名前なので、そのまま使える。
  const share = await startModelShare({ ip, port: SHARE_PORT, directory: resolve(directory), file: given ? resolve(given) : join(homedir(), '.ollama/models/blobs', `sha256-${model.digest}`) });
  const qr = qrcode(0, 'M'); qr.addData(share.url); qr.make();
  console.log(qr.createASCII(1, 2)); console.log(share.url); console.log(`${SHARE_MINUTES}分間だけ配ります。終了は control + C です。`);
  process.once('SIGINT', share.stop);
}
