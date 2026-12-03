import { NoahAgentError } from './noah-agent-upload.ts';

/**
 * 送られてきた中身を、上限の大きさまでだけ読む。上限を越えたら読むのをやめて 413 を返す。
 * クラウドの収集機（scripts/noah-cloud-collector.mjs）もこの関数を読むので、このファイルは軽く保つ。
 * 収集機は必要なフォルダだけを取り出して動く（.github/workflows/noah-agent-collection.yml）。
 * 読み込み先を足す時は tests/noah-collector-sparse-checkout.test.mjs が通る事を確かめる。
 */
export async function boundedNoahBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new NoahAgentError('送信内容がありません。');
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const part = await reader.read(); if (part.done) break;
    size += part.value.byteLength;
    if (size > limit) { await reader.cancel(); throw new NoahAgentError('アップロードの上限を超えています。定義は32KiB、ファイルは10MiB、貼り付けコードは64KiBまでです。', 413); }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const part of chunks) { bytes.set(part, offset); offset += part.byteLength; }
  return bytes;
}
