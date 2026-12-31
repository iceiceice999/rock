// Portable local-only adapter. No Ollama aliases, tools, or production enrollment.
import { model } from '../runtime.mjs';
export async function seatEngine(crew,work,options) {
  if (work !== 'design' || crew?.seats?.design !== model.file ||
      options?.verified !== model.sha || options?.consent !== model.sha)
    throw Error('この版を確認し、利用に同意してから設計を開始してください。');
  return {work,seat:'local-only',provider:'llama.cpp',model:model.file,digest:model.sha,external:false};
}
export function liveCrewChat(){throw Error('接続は端末内の指定モデルだけです。');}
