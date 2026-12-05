// Fixed programs of the Noah shared compute pool. Pure functions of their input: no
// clock, no randomness, no network, no files. Only integer arithmetic on UTF-16 code
// units, so every device and the verifying server produce the same bytes.
// The pool pins this file by its SHA-256. Any edit is a new version.

export const SIGNATURE_WORKLOAD = 'public-text-signature-v1';
const HASHES = 64;
const SHINGLE = 5;
const MAX_DOCS = 256;
const MAX_DOC_UNITS = 8192;
const MAX_TOTAL_UNITS = 65536;
const MAX_PAIRS = 400;
const PAIR_MIN = 32; // at least half of the 64 minima agree

// 64 fixed odd multipliers and offsets from one xorshift32 stream.
const MULTIPLIERS = new Int32Array(HASHES);
const OFFSETS = new Int32Array(HASHES);
{
  let x = 0x9e3779b9 | 0;
  const next = () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x | 0;
  };
  for (let i = 0; i < HASHES; i++) {
    MULTIPLIERS[i] = next() | 1;
    OFFSETS[i] = next();
  }
}

function fail(message) {
  throw new Error(message);
}

/** Validate and return the canonical input: { docs: string[] }. */
export function normalizeSignatureInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    fail('入力の形式を確認してください。');
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== 'docs' || !Array.isArray(value.docs))
    fail('入力の形式を確認してください。');
  const docs = value.docs;
  if (docs.length < 1 || docs.length > MAX_DOCS)
    fail(`文章は1〜${MAX_DOCS}件にしてください。`);
  let total = 0;
  for (const doc of docs) {
    if (typeof doc !== 'string' || doc.length < 1 || doc.length > MAX_DOC_UNITS)
      fail(`1件の文章は1〜${MAX_DOC_UNITS}文字にしてください。`);
    total += doc.length;
  }
  if (total > MAX_TOTAL_UNITS)
    fail(`文章の合計は${MAX_TOTAL_UNITS}文字までです。`);
  return { docs: docs.slice() };
}

// ASCII letters to lower case, every control, space and ideographic space to one space.
function canonicalUnits(text) {
  const out = [];
  let space = true;
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i);
    if (c <= 0x20 || c === 0x3000 || c === 0x7f) {
      if (!space) out.push(0x20);
      space = true;
      continue;
    }
    if (c >= 0x41 && c <= 0x5a) c += 0x20;
    out.push(c);
    space = false;
  }
  if (out.length && out[out.length - 1] === 0x20) out.pop();
  return out;
}

function signature(text) {
  const units = canonicalUnits(text);
  const minima = new Uint32Array(HASHES).fill(0xffffffff);
  const windows = Math.max(1, units.length - SHINGLE + 1);
  for (let start = 0; start < windows; start++) {
    // FNV-1a over the low and high byte of each code unit in the window.
    let h = 0x811c9dc5 | 0;
    const end = Math.min(units.length, start + SHINGLE);
    for (let i = start; i < end; i++) {
      h = Math.imul(h ^ (units[i] & 0xff), 0x01000193);
      h = Math.imul(h ^ (units[i] >>> 8), 0x01000193);
    }
    for (let k = 0; k < HASHES; k++) {
      const v = (Math.imul(h, MULTIPLIERS[k]) + OFFSETS[k]) >>> 0;
      if (v < minima[k]) minima[k] = v;
    }
  }
  return minima;
}

const hex = (minima) =>
  Array.from(minima, (v) => v.toString(16).padStart(8, '0')).join('');

/**
 * For each public text: a 64-value MinHash signature of its 5-character shingles.
 * Also every pair inside the lot whose signatures agree in at least 32 places
 * (estimated overlap of 50% or more), strongest first.
 */
export function runSignature(value) {
  const { docs } = normalizeSignatureInput(value);
  const all = docs.map(signature);
  const pairs = [];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      let same = 0;
      const a = all[i],
        b = all[j];
      for (let k = 0; k < HASHES; k++) if (a[k] === b[k]) same++;
      if (same >= PAIR_MIN) pairs.push([i, j, same]);
    }
  }
  pairs.sort((p, q) => q[2] - p[2] || p[0] - q[0] || p[1] - q[1]);
  return { signatures: all.map(hex), pairs: pairs.slice(0, MAX_PAIRS) };
}

/** Shape check of a returned result. Returns the canonical object or throws. */
export function normalizeSignatureResult(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    fail('結果の形式を確認できません。');
  const keys = Object.keys(value).sort();
  if (keys.length !== 2 || keys[0] !== 'pairs' || keys[1] !== 'signatures')
    fail('結果の形式を確認できません。');
  const { signatures, pairs } = value;
  if (
    !Array.isArray(signatures) ||
    signatures.length < 1 ||
    signatures.length > MAX_DOCS ||
    !signatures.every((s) => typeof s === 'string' && /^[0-9a-f]{512}$/.test(s))
  )
    fail('結果の形式を確認できません。');
  if (
    !Array.isArray(pairs) ||
    pairs.length > MAX_PAIRS ||
    !pairs.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 3 &&
        p.every((n) => Number.isInteger(n) && n >= 0) &&
        p[0] < p[1] &&
        p[1] < signatures.length &&
        p[2] >= PAIR_MIN &&
        p[2] <= HASHES,
    )
  )
    fail('結果の形式を確認できません。');
  return {
    signatures: signatures.slice(),
    pairs: pairs.map((p) => p.slice()),
  };
}

/** Points are charged by input size, never by the time a device took. */
export function signatureUnits(value) {
  const { docs } = normalizeSignatureInput(value);
  let total = 0;
  for (const doc of docs) total += doc.length;
  return Math.max(1, Math.ceil(total / 16384));
}

const WORDS = [
  'agent', 'report', 'meeting', 'invoice', 'summary', 'research', 'draft',
  'schedule', 'customer', 'review', 'budget', 'contract', 'design', 'release',
  'support', 'analysis', 'record', 'memo', 'guide', 'request', 'note', 'plan',
  '調査', '記事', '請求', '予定', '顧客', '検収', '設計', '相談', '記録', '要約',
];

/** A synthetic input with a known answer, derived from a seed. Used to test devices. */
export function sampleSignatureInput(seed, docs = 24, words = 60) {
  let x = (seed | 0) ^ 0x5bd1e995 || 1;
  const next = (n) => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) % n;
  };
  const out = [];
  for (let d = 0; d < docs; d++) {
    // Every third text reuses most of an earlier one, so some pairs are found.
    if (d % 3 === 2 && out.length) {
      const base = out[next(out.length)].split(' ');
      for (let i = 0; i < 4; i++) base[next(base.length)] = WORDS[next(WORDS.length)];
      out.push(base.join(' '));
      continue;
    }
    const text = [];
    for (let w = 0; w < words; w++) text.push(WORDS[next(WORDS.length)]);
    out.push(text.join(' '));
  }
  return { docs: out };
}
