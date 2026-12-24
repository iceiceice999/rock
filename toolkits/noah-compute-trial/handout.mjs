import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-generator';

export function privateAddress(ip) {
  return isIPv4(ip) && /^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)/.test(ip);
}

// Serve one in-memory file only. No directory access, uploads, cookies or access logs.
export function handler(route, html) {
  return (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    if (req.url !== route || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(req.method === 'GET' ? html : undefined);
  };
}

function listen(ip, route, html) {
  const server = createServer({ requestTimeout: 5000, headersTimeout: 5000 }, handler(route, html));
  server.maxConnections = 32;
  return new Promise((accept, reject) => {
    server.once('error', reject);
    server.listen(0, ip, () => accept({ server, url: 'http://' + ip + ':' + server.address().port + route }));
  });
}

async function handout() {
  const network = networkInterfaces();
  const addresses = [...(network.en0 || []), ...Object.values(network).flat()]
    .filter(n => !n.internal && privateAddress(n.address));
  const ip = process.argv[2] || addresses[0]?.address;
  if (!ip || !addresses.some(n => n.address === ip)) throw new Error('信頼できるWi-Fiに接続してからやり直してください。');
  const html = readFileSync(new URL('./Noah.html', import.meta.url));
  const session = await startHandout(ip, html);
  console.log('このMacで開くQRコードの画面', session.preview);
  console.log('15分間だけ、体験版を配ります。終了は control + C です。');
  process.once('SIGINT', session.stop);
  if (process.platform === 'darwin') {
    spawn('open', [session.preview]).on('error', () => console.log('上のURLをブラウザーで開いてください。'));
  }
}

export async function startHandout(ip, html) {
  if (ip !== '127.0.0.1' && !privateAddress(ip)) throw new Error('この回線では配布できません。');
  const path = '/' + randomBytes(16).toString('hex');
  const phone = await listen(ip, path, html);
  let local, timer;
  function stop() {
    clearTimeout(timer);
    for (const site of [phone, local]) {
      site?.server.close();
      site?.server.closeAllConnections();
    }
  }
  try {
    const qr = qrcode(0, 'M');
    qr.addData(phone.url);
    qr.make();
    const preview = '<!doctype html><html lang="ja"><meta charset="utf-8"><title>Noah の体験会</title>' +
      '<body style="max-width:700px;margin:4vh auto;text-align:center;color:#19362f;font:24px/1.6 sans-serif">' +
      '<h1>Noah を試す</h1>同じ Wi-Fi につなぎ、スマホのカメラで読み取ります。<br>' +
      qr.createSvgTag(9, 36, '体験版を開く') +
      '<p>配布は開始から15分で終了します。<br>このコードで回線の契約や計算の共有は始まりません。</p></body></html>';
    local = await listen('127.0.0.1', path, preview);
    timer = setTimeout(stop, 15 * 60 * 1000);
    return { stop, preview: local.url, url: phone.url };
  } catch (err) {
    stop();
    throw err;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  handout().catch(err => { console.error(err.message); process.exitCode = 1; });
}
