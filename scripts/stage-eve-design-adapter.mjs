import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { EVE_BROWSER_SKILL } from '../lib/eve-browser-design-artifact.mjs';

const { url, bytes, digest } = EVE_BROWSER_SKILL;

function check(contents) {
  if (contents.length !== bytes || createHash('sha256').update(contents).digest('hex') !== digest) {
    throw Error('Eve design adapter size or SHA-256 does not match the release pin.');
  }
  return contents;
}

async function readPublishedAdapter() {
  const response = await fetch(new URL(url, 'https://avoado.si'), {
    redirect: 'error',
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok || !response.body) {
    throw Error('Eve design adapter is missing. Set EVE_DESIGN_LORA_FILE to the approved GGUF for the first release.');
  }
  let offset = 0;
  const contents = Buffer.alloc(bytes);
  for await (const chunk of response.body) {
    if (offset + chunk.length > bytes) throw Error('Published Eve design adapter exceeds the release size.');
    contents.set(chunk, offset);
    offset += chunk.length;
  }
  return check(contents.subarray(0, offset));
}

/** Include the pinned adapter in the deployment archive without committing model weights. */
export async function stageEveDesignAdapter(root, source = process.env.EVE_DESIGN_LORA_FILE) {
  const target = resolve(root, 'dist/client', url.slice(1));
  if (!source) {
    try {
      check(await readFile(target));
      return target;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const contents = source ? check(await readFile(source)) : await readPublishedAdapter();
  await mkdir(dirname(target), { recursive: true });
  const temporary = target + '.stage-' + process.pid;
  await writeFile(temporary, contents, { flag: 'wx' });
  try {
    await rename(temporary, target);
  } finally {
    await unlink(temporary).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
  check(await readFile(target));
  return target;
}
