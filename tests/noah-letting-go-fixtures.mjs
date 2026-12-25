/**
 * Shared parts of the letting-go tests: a real .docx maker, fake models, a
 * fake Ollama, and a small home folder with the usual examples.
 */
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';

export const NOW = new Date('2026-12-13T05:50:00Z');

/** A stored (uncompressed) zip, enough to make a real .docx for the reader. */
export function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(text);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

export const docx = (text) =>
  zip({
    '[Content_Types].xml': '<Types/>',
    'word/document.xml': `<w:document><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
  });

/**
 * A fake model that answers like the prompt asks, from the words it is shown.
 * It also says "discard" for the tax paper, to prove the fixed rules win.
 */
export function fakeModel() {
  const seen = [];
  return {
    seen,
    client: {
      spec: 'fake:judge',
      local: true,
      async ask(messages) {
        // Only the user text: the system text quotes a pamphlet as an example (277 C).
        const text = messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
        seen.push(text);
        if (text.includes('テニスの集まり')) return JSON.stringify({ what: 'テニスの集まりの案内', evidence: 'テニスの集まり 新入生歓迎', q1: 'no', q2: 'not-taken', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard', question: '' });
        if (text.includes('私の修士論文')) return JSON.stringify({ what: '修士論文のメモ', evidence: '本人が書いた修士論文', q1: 'yes', q2: 'lived', q3: 'no', q4: 'no', q5: 'no', q6: 'no', q8: 'keep', question: '' });
        if (text.includes('税理士')) return JSON.stringify({ q1: 'no', q2: 'neither', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard', reason: 'いらない', question: '' });
        if (text.includes('ピアノ教室')) return JSON.stringify({ q1: 'unknown', q2: 'unknown', q3: 'unknown', q4: 'unknown', q5: 'no', q6: 'no', q8: 'unknown', reason: '', question: 'ピアノは今も続けていますか。' });
        return 'すみません、JSON ではありません';
      },
    },
  };
}

/**
 * A fake Ollama on 127.0.0.1: answers /api/version, /api/tags, /api/show and
 * /api/chat, and records every request so the body can be checked.
 */
export function fakeOllama({ running = true, installed = ['gemma4:e4b'], capabilities = ['completion'], reply = () => '{}', show } = {}) {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    const target = new URL(String(url));
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ host: target.hostname, path: target.pathname, body });
    if (!running) throw new TypeError('fetch failed');
    const json = (value) => new Response(JSON.stringify(value), { status: 200 });
    if (target.pathname === '/api/version') return json({ version: '0.13.0' });
    if (target.pathname === '/api/tags') return json({ models: installed.map((entry) => (typeof entry === 'string' ? { name: entry } : entry)) });
    if (target.pathname === '/api/show') {
      // Like Ollama: a model that is not installed answers 404 (277 K-1).
      const names = installed.map((entry) => (typeof entry === 'string' ? entry : entry.name));
      if (!names.includes(body?.model)) return new Response(JSON.stringify({ error: 'model not found' }), { status: 404 });
      return json({ capabilities, ...show?.(body?.model) });
    }
    if (target.pathname === '/api/chat') return json({ message: { content: await Promise.resolve(reply(body)) } });
    return new Response('not found', { status: 404 });
  };
  return { fetchImpl, requests };
}

/** Makes a file old. A file changed in the last 30 days is never a candidate (R-noah-letting-go-07). */
export const age = (path, day = '2020-05-01T00:00:00Z') => utimes(path, new Date(day), new Date(day));

export async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'noah-letting-go-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const docs = join(home, 'Documents');
  const state = join(home, '.state');
  await mkdir(join(docs, 'university', 'circles'), { recursive: true });
  await mkdir(join(docs, 'research'), { recursive: true });
  await mkdir(join(docs, 'Downloads'), { recursive: true });
  await mkdir(join(docs, 'tax'), { recursive: true });
  await writeFile(join(docs, 'university', 'circles', 'tennis.docx'), docx('テニスの集まり 新入生歓迎の案内 説明会 2019年4月5日 メンバー募集'));
  await writeFile(join(docs, 'research', 'thesis-notes.md'), '# 私の修士論文のメモ\nキャビテーションの泡の数値計算');
  await writeFile(join(docs, 'tax', '2023.txt'), '確定申告 2023年 控え 税理士へ送った物');
  await writeFile(join(docs, 'Downloads', 'Zoom.dmg'), 'installer bytes');
  await writeFile(join(docs, 'piano.txt'), 'ピアノ教室の月謝の表');
  const photo = 'same photo bytes '.repeat(50);
  await writeFile(join(docs, 'research', 'fieldtrip.jpg'), photo);
  await writeFile(join(docs, 'Downloads', 'fieldtrip copy.jpg'), photo);
  for (const rel of ['university/circles/tennis.docx', 'research/thesis-notes.md', 'tax/2023.txt', 'Downloads/Zoom.dmg', 'piano.txt', 'research/fieldtrip.jpg', 'Downloads/fieldtrip copy.jpg']) await age(join(docs, rel));
  return { home, docs, state };
}

export const byName = (report, name) => report.items.find((item) => item.name === name);
