import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { parseEveJson } from '../lib/eve-language-run.ts';

export function read(file, limit = 1024 * 1024) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > limit) throw Error(limit + 'バイト以内の通常ファイルを指定してください。');
    const bytes = Buffer.alloc(info.size);
    if (readSync(fd, bytes) !== info.size) throw Error('ファイルを読み直してください。');
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } finally {
    closeSync(fd);
  }
}

export function json(file) {
  return parseEveJson(read(file));
}

export function replayProposer(program, replay) {
  if (!replay || typeof replay !== 'object' || Array.isArray(replay) ||
      Object.keys(replay).some(k => !program.skills.some(s => s.name === k && s.via === 'agent')))
    throw Error('再生する回答には宣言済みのagent担当名を指定してください。');
  return async ({ skill }) => {
    if (!Object.hasOwn(replay, skill)) throw Error('担当の記録なし');
    return replay[skill];
  };
}
