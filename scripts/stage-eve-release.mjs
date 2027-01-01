/** Keep the three approved task 422 adapters out of Git and out of development builds. */
import {createHash} from 'node:crypto';
import {closeSync, constants, existsSync, fstatSync, lstatSync, openSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {weights} from '../toolkits/eve-local-noah/weights.mjs';

const approved = [
  weights.design, weights.extract,
  {name: 'eve-design-lora.gguf', bytes: 14564736, sha: '665ed6a5f1de2a234f225f4c2cb25d50a9c638ec813562e5d16ec8f9066d4fda'},
];

function readVerified(directory, {name, bytes, sha}) {
  const file = join(directory, name);
  // Pin the file descriptor for both checks and the copy. Reject links and never
  // block waiting on a pipe in place of an adapter.
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size !== bytes) throw Error('Invalid Eve release file: ' + name);
    const data = readFileSync(fd);
    if (data.length !== bytes || createHash('sha256').update(data).digest('hex') !== sha) {
      throw Error('Eve release digest mismatch: ' + name);
    }
    return data;
  } finally {
    closeSync(fd);
  }
}

// Production builds may already have the pins from public/eve-local. Never replace
// local files or copy a directory wholesale. A partial release must stop the build.
export function stageEveRelease(output, source, pins = approved) {
  const names = new Set(pins.map(pin => pin.name));
  if (existsSync(output) && !lstatSync(output).isDirectory()) throw Error('Expected a real Eve output directory');
  const entries = existsSync(output) ? readdirSync(output) : [];
  for (const name of entries) {
    if (/\.(gguf|safetensors|ckpt|pt|pth)$/i.test(name) && !names.has(name)) {
      throw Error('Unapproved model in the public Eve directory');
    }
  }
  if (!source && !entries.some(name => names.has(name))) return 0;
  const verified = pins.map(pin => {
    const present = entries.includes(pin.name);
    if (!present && !source) throw Error('Incomplete Eve adapter set: ' + pin.name);
    return {pin, present, data: readVerified(present ? output : source, pin)};
  });
  mkdirSync(output, {recursive:true});
  for (const {pin, present, data} of verified) {
    if (!present) writeFileSync(join(output, pin.name), data, {flag:'wx'});
  }
  return verified.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cache = join(homedir(), '.local/share/rock/eve-approved/422');
  const source = process.env.EVE_APPROVED_ADAPTER_DIR || (existsSync(cache) ? cache : undefined);
  const count = stageEveRelease(resolve('dist/client/eve-local'), source);
  console.log(count ? 'Eve release adapters verified: ' + count :
    'No Eve adapters configured. Runtime-only build, unsuitable for an avoado.si release.');
}
