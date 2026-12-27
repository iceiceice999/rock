/** 見本、実行、本人への引き渡しで同じ検査を通す。作り手の合格の印には頼らない。 */
import type { EarnDownload } from './eve-earn-files.ts';
import { evePublicImage } from './eve-part-public-image.ts';

async function sha256(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}

export async function eveCheckedProductFiles(output: unknown, cover: unknown): Promise<EarnDownload[]> {
  try {
    const files = (output as { files?: unknown })?.files;
    if (!Array.isArray(files) || files.length !== 4) return [];
    const image = await evePublicImage(cover);
    const allowed = new Map([
      ['pdf', 'application/pdf'], ['csv', 'text/csv; charset=utf-8'], ['md', 'text/markdown; charset=utf-8'], ['png', 'image/png'],
    ]);
    const downloads: EarnDownload[] = [];
    for (const f of files) {
      if (typeof f.path !== 'string' || !/^[a-z][a-z0-9-]{0,48}\.(?:pdf|csv|md|png)$/u.test(f.path) ||
        typeof f.base64 !== 'string' || f.base64.length > 350_000) return [];
      const ext = f.path.split('.')[1];
      if (ext === 'png' && (f.sha256 !== image.sha256 || f.base64 !== image.base64)) return [];
      if (allowed.get(ext) !== f.mime || f.path !== (ext === 'png' ? 'cover.png' : 'product.' + ext)) return [];
      allowed.delete(ext);
      const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
      if (!bytes.length || bytes.length !== f.bytes || await sha256(bytes) !== f.sha256) return [];
      const start = new TextDecoder().decode(bytes.slice(0, 48));
      if ((ext === 'pdf' && (!start.startsWith('%PDF-') || !new TextDecoder().decode(bytes.slice(-16)).endsWith('%%EOF\n'))) ||
          (ext === 'csv' && !start.startsWith('"項目","値"\r\n')) || (ext === 'md' && !start.startsWith('# ')) ||
          (ext === 'png' && !f.base64.startsWith('iVBORw0KGgo'))) return [];
      downloads.push({ path: f.path, mime: f.mime, base64: f.base64 });
    }
    if (allowed.size !== 0) return [];
    return downloads;
  } catch { return []; }
}
