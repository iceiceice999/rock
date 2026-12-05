// 一覧のカードの動く絵は、GIF と同じ動きの軽い WebP を先に出す。GIF は残す（WebP を出せないブラウザ用）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { parseNoahPinVideo } from '../lib/noah-pin-video.ts';
import { noahAssignedPinVideos } from '../lib/noah-assigned-pin-videos.ts';

const video = {
  url: '/api/noah/pin-video/9f2c.mp4', poster: '/api/noah/pin-video/9f2c.jpg', width: 576, height: 324, seconds: 6,
  source: 'higgsfield', sourceId: 'hf-123', sourceUrl: 'https://higgsfield.ai/seedance-2-5-community', ai: true,
};

void test('a pin video may carry a lighter WebP loop, and only a WebP file is accepted there', () => {
  assert.equal(parseNoahPinVideo({ ...video, gif: '/clip.gif', webp: '/clip.webp' }).video?.webp, '/clip.webp');
  assert.equal(parseNoahPinVideo(video).video?.webp, undefined);
  for (const webp of ['/clip.gif', '/clip.webp?x=1', '//evil.example/clip.webp', 'http://cdn.example.com/clip.webp', '/a/../clip.webp', ''])
    assert.equal(parseNoahPinVideo({ ...video, webp }).error, 'webp', webp);
});

void test('every assigned cover has an animated WebP that is far lighter than its GIF', () => {
  let gifBytes = 0, webpBytes = 0;
  for (const [, clip] of noahAssignedPinVideos) {
    assert.equal(clip.webp, clip.url.slice(0, -4) + '-hq.webp');
    const file = new URL('../public' + clip.webp, import.meta.url);
    const bytes = readFileSync(file);
    assert.equal(bytes.subarray(0, 4).toString('latin1'), 'RIFF');
    assert.equal(bytes.subarray(8, 12).toString('latin1'), 'WEBP');
    assert.ok(bytes.includes(Buffer.from('ANIM')), '動く WebP である事');
    const gifFile = new URL('../public' + clip.gif, import.meta.url);
    const gifHeader = readFileSync(gifFile).subarray(0, 10);
    assert.equal(gifHeader.readUInt16LE(6), 384);
    assert.equal(gifHeader.readUInt16LE(8), 216);
    const extended = bytes.indexOf('VP8X');
    assert.ok(extended >= 0);
    assert.equal(bytes.readUIntLE(extended + 12, 3) + 1, 480);
    assert.equal(bytes.readUIntLE(extended + 15, 3) + 1, 270);
    const gif = statSync(gifFile).size;
    assert.ok(bytes.length * 2 < gif, `${clip.webp} は GIF の半分より軽い事`);
    gifBytes += gif; webpBytes += bytes.length;
  }
  assert.ok(webpBytes * 3 < gifBytes, '全部で GIF の 3 分の 1 より軽い事');
});

void test('the card offers the WebP first and falls back to the GIF, then to the still picture', () => {
  const source = readFileSync(new URL('../components/noah-art-motion.tsx', import.meta.url), 'utf8');
  const picture = source.slice(source.indexOf('function PinLoopGif('), source.indexOf('/** 資料の図解'));
  const webp = picture.indexOf('type="image/webp"'), gif = picture.indexOf('srcSet={gif}'), still = picture.indexOf('src={poster}');
  assert.ok(webp > 0 && webp < gif && gif < still);
  assert.equal(picture.match(/prefers-reduced-motion: no-preference/gu)?.length, 2, '動きを減らす設定では、どちらの動く絵も読まない');
  assert.match(picture, /setLightFailed\(true\)/u);
  assert.match(picture, /setAnimationFailed\(true\)/u);
});
