/** 本人に渡せるのは見出し画像の部品が作った PNG だけ。値を広げて写さない。 */
export async function evePublicImage(value: unknown) {
  const image = value as Record<string, unknown> | undefined;
  if (image?.mime !== 'image/png' || image.width !== 1200 || image.height !== 630 ||
    typeof image.base64 !== 'string' || image.base64.length > 350_000 || typeof image.sha256 !== 'string') throw Error('画像の形式が違います。');
  const bytes = Uint8Array.from(atob(image.base64), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  if (bytes.length < 58 || bytes.length > 256_000 || bytes.length !== image.bytes ||
    view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
    view.getUint32(12) !== 0x49484452 || view.getUint32(16) !== 1200 || view.getUint32(20) !== 630 ||
    view.getUint32(bytes.length - 8) !== 0x49454e44) throw Error('見出し画像を確認できません。');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  if (sha256 !== image.sha256) throw Error('見出し画像が変わりました。');
  return { path: 'cover.png', mime: 'image/png', sha256, base64: image.base64 };
}
