import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { deflateSync, crc32 } from 'node:zlib';
import { compactPicture, createStoryPainterBridge, SD_SERVER_PORT, STORY_PAINTER_ORIGIN, STORY_PAINTER_PATH } from '../scripts/eve-story-painter.mjs';
import { paintStoryFrame, STORY_PAINTER_BRIDGE_URL, STORY_PAINTER_SIZE, storyPngSize } from '../lib/eve-story-painter.ts';

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const head = Buffer.alloc(4), tail = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

function png(size = STORY_PAINTER_SIZE) {
  const [width, height] = size.split('x').map(Number);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(height*(1+3*width)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const BRIEF = 'A fictional adult character in a fully clothed midnight-blue coat, standing beneath a lantern in a quiet painted city street.';
const CODE = 'temporary-story-code-01';
let upstream;
let upstreamPort;
const nativeFetch=globalThis.fetch;
let calls;

function listen(server, port = 0) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise(resolve => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
    server.closeAllConnections?.();
  });
}

function rawPost(port, host, headers, brief = BRIEF) {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: '127.0.0.1', port, path: STORY_PAINTER_PATH, method: 'POST', headers: { Host: host, ...headers } }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    request.once('error', reject);
    request.end(JSON.stringify({ brief }));
  });
}

before(async () => {
  calls = [];
  upstream = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.url !== '/v1/images/generations') {
      response.writeHead(404); response.end(); return;
    }
    let raw = '';
    for await (const part of request) raw += part;
    calls.push({ headers: request.headers, body: JSON.parse(raw) });
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ created: 1, data: [{ b64_json: png().toString('base64') }] }));
  });
  upstreamPort = await listen(upstream);
  // Never bind or make test requests to the owner's running model server.
  globalThis.fetch = (url,init) => {
    const target = new URL(url);
    if (target.port === String(SD_SERVER_PORT)) {
      assert.equal(target.origin, 'http://127.0.0.1:' + SD_SERVER_PORT);
      target.port = String(upstreamPort);
    }
    return nativeFetch(target,init);
  };
});

after(async () => { globalThis.fetch=nativeFetch; await close(upstream); });

void test('loopback bridge pairs by code, forwards one safe brief, and returns a verified PNG', async () => {
  const bridge = createStoryPainterBridge({ code: CODE, port: 0, ttlMs: 60_000, maxFrames: 2 });
  const address = await bridge.listen();
  const url = `http://127.0.0.1:${address.port}${STORY_PAINTER_PATH}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { Origin: STORY_PAINTER_ORIGIN, Host: `127.0.0.1:${address.port}`, 'Content-Type': 'application/json', 'X-Eve-Pairing-Code': CODE },
    body: JSON.stringify({ brief: BRIEF }),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  const bytes = Buffer.from(body.data[0].b64_json, 'base64');
  assert.equal(storyPngSize(bytes), STORY_PAINTER_SIZE);
  assert.deepEqual(calls[0].body, { model: 'flux2-klein-4b', prompt: BRIEF + ' <sd_cpp_extra_args>{"sample_params":{"sample_steps":4}}</sd_cpp_extra_args>', n: 1, size: STORY_PAINTER_SIZE, output_format: 'png' });
  assert.equal(calls[0].body['x-eve-pairing-code'], undefined);
  await bridge.close();
});

void test('origin, host, code, safety, and expiry are enforced before sd-server is called', async () => {
  const now = 1000;
  const bridge = createStoryPainterBridge({ code: CODE, port: 0, ttlMs: 60_000, clock: () => now });
  const address = await bridge.listen();
  const url = `http://127.0.0.1:${address.port}${STORY_PAINTER_PATH}`;
  const send = (headers, brief = BRIEF) => fetch(url, { method: 'POST', headers: { Origin: STORY_PAINTER_ORIGIN, Host: `127.0.0.1:${address.port}`, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ brief }) });
  const beforeCalls = calls.length;
  assert.equal((await send({ 'X-Eve-Pairing-Code': CODE }, BRIEF+' <sd_cpp_extra_args>{}</sd_cpp_extra_args>')).status,400);
  assert.equal((await send({ Origin: 'https://evil.example', 'X-Eve-Pairing-Code': CODE })).status, 403);
  assert.equal((await rawPost(address.port, 'localhost:' + address.port, { Origin: STORY_PAINTER_ORIGIN, 'Content-Type': 'application/json', 'X-Eve-Pairing-Code': CODE })).status, 403);
  assert.equal((await send({ 'X-Eve-Pairing-Code': 'wrong-story-code-1' })).status, 401);
  assert.equal((await send({ 'X-Eve-Pairing-Code': CODE }, 'A photo of a real person, a fictional adult character, fully clothed and safe.')).status, 400);
  assert.equal(calls.length, beforeCalls);
  await bridge.close();

  let expiredNow = 1000;
  const expired = createStoryPainterBridge({ code: CODE, port: 0, ttlMs: 30_000, clock: () => expiredNow });
  const expiredAddress = await expired.listen();
  const expiredUrl = `http://127.0.0.1:${expiredAddress.port}${STORY_PAINTER_PATH}`;
  expiredNow = 40_000;
  const expiredResponse = await fetch(expiredUrl, { method: 'POST', headers: { Origin: STORY_PAINTER_ORIGIN, Host: `127.0.0.1:${expiredAddress.port}`, 'Content-Type': 'application/json', 'X-Eve-Pairing-Code': CODE }, body: JSON.stringify({ brief: BRIEF }) });
  assert.equal(expiredResponse.status, 408); // Date.now is past the synthetic clock.
  await expired.close();
});

void test('preflight is exact and the browser client validates its returned PNG', async () => {
  const bridge = createStoryPainterBridge({ code: CODE, port: 0, ttlMs: 60_000 });
  const address = await bridge.listen();
  const url = `http://127.0.0.1:${address.port}${STORY_PAINTER_PATH}`;
  const options = { method: 'OPTIONS', headers: {
    Origin: STORY_PAINTER_ORIGIN,
    Host: `127.0.0.1:${address.port}`,
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'Content-Type, X-Eve-Pairing-Code',
    'Access-Control-Request-Private-Network': 'true',
  } };
  const response = await fetch(url, options);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-private-network'), 'true');
  await bridge.close();

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (requestUrl, init) => {
      assert.equal(requestUrl, STORY_PAINTER_BRIDGE_URL);
      assert.equal(init.headers['x-eve-pairing-code'], CODE);
      assert.deepEqual(JSON.parse(init.body), { brief: BRIEF });
      return Response.json({ data: [{ b64_json: png().toString('base64') }] });
    };
    const file = await paintStoryFrame(CODE, BRIEF, new AbortController().signal);
    assert.equal(file.name, 'eve-story-frame.png');
    assert.equal(file.type, 'image/png');
    assert.equal(file.size, png().length);
    assert.equal(storyPngSize(new Uint8Array(await file.arrayBuffer())), STORY_PAINTER_SIZE);
  } finally { globalThis.fetch = originalFetch; }
});

void test('browser client preserves an explicit abort and rejects malformed images', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const stop = new AbortController();
    const reason = Error('owner stopped');
    globalThis.fetch = async (_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    stop.abort(reason);
    await assert.rejects(paintStoryFrame(CODE, BRIEF, stop.signal), error => error === reason);
    globalThis.fetch = async () => Response.json({ data: [{ b64_json: Buffer.from('not png').toString('base64') }] });
    await assert.rejects(paintStoryFrame(CODE, BRIEF, new AbortController().signal), /返事を確かめられません/u);
    // Reject a large base64 body by length before any grouped regex or atob
    // call; this mirrors Eve's existing split validation pattern.
    globalThis.fetch = async () => Response.json({ data: [{ b64_json: 'A'.repeat(27_000_000) }] });
    await assert.rejects(paintStoryFrame(CODE, BRIEF, new AbortController().signal), /返事を確かめられません/u);
  } finally { globalThis.fetch = originalFetch; }
});

void test('compact Mac job accepts exactly one verified 256 frame and never follows poll URLs',async()=>{
  const id='job_local_12';
  const frame=png('256x256');
  const calls=[];
  const transport=async(url,init)=>{
    calls.push(url);
    assert.equal(init.redirect,'error');
    if (init.method==='POST') {
      const body=JSON.parse(init.body);
      assert.equal(body.width,256);
      assert.equal(body.sample_params.sample_steps,4);
      return Response.json({id,poll_url:'https://example.org/forbidden'},{status:202});
    }
    if (calls.length === 2) return Response.json({id,kind:'img_gen',status:'generating'});
    return Response.json({id,kind:'img_gen',status:'completed',result:{images:[{b64_json:frame.toString('base64')}]}});
  };
  const signal=new AbortController().signal;
  assert.deepEqual(await compactPicture(BRIEF,signal,transport),frame);
  assert.deepEqual(calls,['http://127.0.0.1:8129/sdcpp/v1/img_gen','http://127.0.0.1:8129/sdcpp/v1/jobs/'+id,'http://127.0.0.1:8129/sdcpp/v1/jobs/'+id]);
  await assert.rejects(compactPicture(BRIEF,signal,async()=>Response.json({id:'../../'},{status:202})));
  const bridge=createStoryPainterBridge({code:CODE,size:'256x256',timeoutMs:900_000,ttlMs:65*60_000,maxFrames:4,port:0});
  await bridge.close();
});
